-- -----------------------------------------------------------------------------
-- Remediación integral del sistema global de plantillas documentales:
-- 1. Campos reales en dealers, financieras, clientes, vehículos, permutas y órdenes.
-- 2. Contexto operativo persistido en sale_orders.operation_context.
-- 3. Ciclo real de cumplimiento documental y evidencias externas (sale_document_compliance + documents).
-- 4. Sincronización de reglas globales/dealer en validate_sale_order_documents.
-- -----------------------------------------------------------------------------

alter table public.dealers
  add column if not exists legal_representative text,
  add column if not exists default_warranty_days integer,
  add column if not exists default_warranty_months integer,
  add column if not exists default_warranty_mileage integer,
  add column if not exists default_warranty_coverage text;

alter table public.dealer_financial_entities
  add column if not exists rnc text;

alter table public.customers
  add column if not exists nationality text,
  add column if not exists civil_status text;

alter table public.vehicles
  add column if not exists vehicle_type text,
  add column if not exists plate text;

alter table public.sale_orders
  add column if not exists operation_context jsonb not null default '{}'::jsonb;

alter table public.sale_trade_ins
  add column if not exists settlement_mode text not null default 'agreed_value',
  add column if not exists has_pending_loan boolean not null default false,
  add column if not exists pending_loan_amount numeric(12,2) not null default 0;

alter table public.sale_trade_ins
  drop constraint if exists sale_trade_ins_settlement_mode_check,
  add constraint sale_trade_ins_settlement_mode_check
    check (settlement_mode in ('agreed_value', 'consignment_for_initial'));

-- Extender documents para vincular copia firmada a artefacto, evidencias externas y revisión manual.
-- Importante: los adjuntos antiguos conservan review_status = 'pending_review' y is_signed_copy = false.
alter table public.documents
  add column if not exists artifact_id uuid references public.sale_document_artifacts(id) on delete set null,
  add column if not exists review_status text not null default 'pending_review',
  add column if not exists reviewed_by uuid references public.profiles(id) on delete set null,
  add column if not exists reviewed_at timestamptz,
  add column if not exists review_notes text,
  add column if not exists is_signed_copy boolean not null default false,
  add column if not exists is_external_evidence boolean not null default false,
  add column if not exists evidence_entity_type text,
  add column if not exists evidence_entity_id uuid;

alter table public.documents
  drop constraint if exists documents_review_status_check,
  add constraint documents_review_status_check
    check (review_status in ('pending_review', 'accepted', 'rejected', 'superseded'));

create index if not exists documents_order_code_review_idx
  on public.documents (dealer_id, sale_order_id, sale_document_code, review_status);

-- Tabla de cumplimiento documental por orden y código (sin mutar sale_document_artifacts).
create table if not exists public.sale_document_compliance (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers(id) on delete cascade,
  sale_order_id uuid not null,
  document_code text not null,
  status text not null check (status in (
    'pending_generation',
    'generated',
    'pending_signature',
    'signed_pending_review',
    'accepted',
    'rejected',
    'outdated',
    'pending_evidence'
  )),
  latest_artifact_id uuid references public.sale_document_artifacts(id) on delete set null,
  signed_document_id uuid references public.documents(id) on delete set null,
  review_status text not null default 'pending_review' check (review_status in ('pending_review', 'accepted', 'rejected', 'superseded')),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_notes text,
  is_stale boolean not null default false,
  stale_reason text,
  updated_at timestamptz not null default now(),
  unique (dealer_id, sale_order_id, document_code),
  constraint sale_document_compliance_order_fkey
    foreign key (dealer_id, sale_order_id) references public.sale_orders(dealer_id, id) on delete cascade
);

create index if not exists sale_document_compliance_order_idx
  on public.sale_document_compliance (dealer_id, sale_order_id, status);

alter table public.sale_document_compliance enable row level security;

revoke all on public.sale_document_compliance from public, anon, authenticated;
grant select, insert, update on public.sale_document_compliance to authenticated;
grant all on public.sale_document_compliance to service_role;

drop policy if exists sale_document_compliance_select on public.sale_document_compliance;
create policy sale_document_compliance_select on public.sale_document_compliance
  for select to authenticated
  using (
    public.is_superadmin()
    or (
      dealer_id = public.current_dealer_id()
      and public.has_role(array['owner', 'admin', 'manager', 'sales', 'finance', 'viewer']::text[])
    )
  );

drop policy if exists sale_document_compliance_write on public.sale_document_compliance;
create policy sale_document_compliance_write on public.sale_document_compliance
  for all to authenticated
  using (
    dealer_id = public.current_dealer_id()
    and public.has_role(array['owner', 'admin', 'manager', 'sales']::text[])
  )
  with check (
    dealer_id = public.current_dealer_id()
    and public.has_role(array['owner', 'admin', 'manager', 'sales']::text[])
  );

-- Validación sincronizada de etapas: combina políticas explícitas, reglas activas del catálogo
-- global/dealer y el estado real de cumplimiento en sale_document_compliance.
create or replace function public.validate_sale_order_documents(
  p_order_id uuid,
  p_dealer_id uuid,
  p_stage text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_order public.sale_orders%rowtype;
  v_base_modality text;
  v_has_dealer_additional boolean;
  v_modalities text[];
  v_modality text;
  v_policy_id uuid;
  v_missing_codes text[] := array[]::text[];
  v_policy_missing_codes text[];
  v_missing_modalities text[] := array[]::text[];
  v_catalog_missing_codes text[];
  v_has_active_catalog boolean := false;
  v_has_trade_in boolean := false;
  v_ctx jsonb;
  v_payment_mode text;
begin
  if p_stage is null or p_stage not in ('before_confirm', 'before_invoice', 'before_delivery') then
    return jsonb_build_object('allowed', false, 'message', 'Etapa documental inválida.', 'missing_codes', array[]::text[]);
  end if;

  select * into v_order
  from public.sale_orders o
  where o.id = p_order_id and o.dealer_id = p_dealer_id;

  if not found then
    return jsonb_build_object('allowed', false, 'message', 'La orden no existe para este dealer.', 'missing_codes', array[]::text[]);
  end if;

  v_ctx := coalesce(v_order.operation_context, '{}'::jsonb);

  v_base_modality := case
    when v_order.sale_type::text = 'cash' then 'bank_cash'
    when (
      coalesce(v_order.dealer_financed_amount, 0) > 0
      and coalesce(v_order.financed_amount, 0) <= coalesce(v_order.dealer_financed_amount, 0)
    ) or lower(btrim(coalesce(v_order.financing_institution, ''))) like '%financiamiento propio%'
      then 'financing'
    else 'bank'
  end;

  v_payment_mode := case
    when v_base_modality = 'bank_cash' then 'cash'
    when v_base_modality = 'financing' then 'internal_financing'
    else 'bank'
  end;

  v_has_dealer_additional := coalesce(v_order.dealer_financed_amount, 0) > 0
    and coalesce(v_order.financed_amount, 0) > coalesce(v_order.dealer_financed_amount, 0);

  select exists (
    select 1 from public.sale_trade_ins t
    where t.dealer_id = p_dealer_id and t.sale_order_id = p_order_id
  ) into v_has_trade_in;

  select exists (
    select 1
    from public.document_templates dt
    where dt.status = 'active'
      and ((dt.scope = 'dealer' and dt.dealer_id = p_dealer_id) or (dt.scope = 'global' and dt.dealer_id is null))
      and coalesce(dt.rules->>'stage', '') = p_stage
      and dt.process_code <> 'recuperacion_incumplimiento'
  ) into v_has_active_catalog;

  v_modalities := array[v_base_modality];
  if v_has_dealer_additional then
    v_modalities := array_append(v_modalities, 'bank_additional');
  end if;

  foreach v_modality in array v_modalities loop
    select p.id into v_policy_id
    from public.sale_document_policies p
    where p.dealer_id = p_dealer_id and p.modality = v_modality and p.status = 'active';

    if not found then
      if not v_has_active_catalog then
        v_missing_modalities := array_append(v_missing_modalities, v_modality);
      end if;
      continue;
    end if;

    select coalesce(array_agg(r.document_code order by r.document_code), array[]::text[])
      into v_policy_missing_codes
    from public.sale_document_policy_requirements r
    where r.dealer_id = p_dealer_id
      and r.policy_id = v_policy_id
      and r.stage = p_stage
      and r.document_code not in (
        'autorizacion_incautar_vehiculo',
        'autorizacion_venta_entrega_voluntaria',
        'contrato_venta_blanco'
      )
      and (
        exists (
          select 1
          from public.sale_document_compliance c
          where c.dealer_id = p_dealer_id
            and c.sale_order_id = p_order_id
            and c.document_code = r.document_code
            and (c.is_stale or c.status <> 'accepted')
        )
        or (
          not exists (
            select 1
            from public.sale_document_compliance c
            where c.dealer_id = p_dealer_id
              and c.sale_order_id = p_order_id
              and c.document_code = r.document_code
          )
          and not exists (
            select 1
            from public.documents d
            where d.dealer_id = p_dealer_id
              and d.sale_order_id = p_order_id
              and d.sale_document_code = r.document_code
              and d.review_status not in ('rejected', 'superseded')
          )
        )
      );

    v_missing_codes := v_missing_codes || v_policy_missing_codes;
  end loop;

  -- Si no hay política explícita para la modalidad pero sí catálogo activo con reglas en BD,
  -- evaluar las plantillas activas del catálogo (override del dealer tiene prioridad sobre global).
  if v_has_active_catalog then
    with effective_templates as (
      select distinct on (dt.code)
        dt.code,
        dt.process_code,
        dt.fulfillment_mode,
        dt.rules
      from public.document_templates dt
      where dt.status = 'active'
        and ((dt.scope = 'dealer' and dt.dealer_id = p_dealer_id) or (dt.scope = 'global' and dt.dealer_id is null))
      order by dt.code, case when dt.scope = 'dealer' then 0 else 1 end
    )
    select coalesce(array_agg(et.code order by et.code), array[]::text[])
      into v_catalog_missing_codes
    from effective_templates et
    where coalesce(et.rules->>'stage', '') = p_stage
      and et.process_code <> 'recuperacion_incumplimiento'
      and et.code not in ('autorizacion_incautar_vehiculo', 'autorizacion_venta_entrega_voluntaria', 'contrato_venta_blanco')
      and (
        (et.process_code = 'financiamiento_interno' and (v_payment_mode = 'internal_financing' or v_has_dealer_additional))
        or (et.process_code = 'financiamiento_bancario' and v_payment_mode = 'bank')
        or (et.process_code = 'recepcion_vehiculo_pago' and v_has_trade_in)
        or (et.process_code not in ('financiamiento_interno', 'financiamiento_bancario', 'recepcion_vehiculo_pago')
            and coalesce((et.rules->>'always_required')::boolean, false))
      )
      and exists (
        select 1
        from public.sale_document_compliance c
        where c.dealer_id = p_dealer_id
          and c.sale_order_id = p_order_id
          and c.document_code = et.code
          and (c.is_stale or c.status not in ('accepted', 'generated'))
      );

    v_missing_codes := v_missing_codes || coalesce(v_catalog_missing_codes, array[]::text[]);
  end if;

  select coalesce(array_agg(distinct code order by code), array[]::text[])
    into v_missing_codes
  from unnest(v_missing_codes) as missing(code);

  if cardinality(v_missing_modalities) > 0 then
    return jsonb_build_object(
      'allowed', false,
      'message', format(
        'No existe una política documental activa para modalidad %s en etapa %s; crea y aprueba la configuración antes de continuar.',
        array_to_string(v_missing_modalities, ', '), p_stage
      ),
      'missing_codes', v_missing_codes
    );
  end if;

  if cardinality(v_missing_codes) > 0 then
    return jsonb_build_object(
      'allowed', false,
      'message', format(
        'Faltan documentos obligatorios para avanzar la etapa (%s): %s.',
        p_stage, array_to_string(v_missing_codes, ', ')
      ),
      'missing_codes', v_missing_codes
    );
  end if;

  return jsonb_build_object('allowed', true, 'message', null, 'missing_codes', array[]::text[]);
end;
$function$;
