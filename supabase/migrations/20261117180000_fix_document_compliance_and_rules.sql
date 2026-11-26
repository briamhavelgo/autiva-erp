-- -----------------------------------------------------------------------------
-- Corrección integral del sistema global de plantillas y cumplimiento documental:
-- 1. Restricciones de integridad para vinculación de adjuntos, emisiones y cumplimiento.
-- 2. Revocación de escrituras directas en sale_document_compliance (solo RPCs).
-- 3. Evaluación unificada de contexto operativo y reglas (UI <-> SQL).
-- 4. Bloqueo de requisitos sin fila de cumplimiento, pending_review y firma faltante.
-- 5. Triggers selectivos de desactualización por cambios relevantes en BD.
-- 6. RPCs atómicos e idempotentes para generación, carga y revisión.
-- -----------------------------------------------------------------------------

-- 1. Integridad referencial compuesta entre artefactos, documentos y cumplimiento
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'sale_document_artifacts_dealer_order_code_id_key'
  ) then
    alter table public.sale_document_artifacts
      add constraint sale_document_artifacts_dealer_order_code_id_key
      unique (dealer_id, sale_order_id, document_code, id);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'documents_dealer_order_code_id_key'
  ) then
    alter table public.documents
      add constraint documents_dealer_order_code_id_key
      unique (dealer_id, sale_order_id, sale_document_code, id);
  end if;
end $$;

alter table public.documents
  drop constraint if exists documents_artifact_requires_order_code_check,
  add constraint documents_artifact_requires_order_code_check
    check (artifact_id is null or (sale_order_id is not null and sale_document_code is not null));

alter table public.documents
  drop constraint if exists documents_artifact_same_order_code_fkey,
  add constraint documents_artifact_same_order_code_fkey
    foreign key (dealer_id, sale_order_id, sale_document_code, artifact_id)
    references public.sale_document_artifacts (dealer_id, sale_order_id, document_code, id)
    on delete set null;

alter table public.sale_document_compliance
  drop constraint if exists sale_document_compliance_latest_artifact_fkey,
  add constraint sale_document_compliance_latest_artifact_fkey
    foreign key (dealer_id, sale_order_id, document_code, latest_artifact_id)
    references public.sale_document_artifacts (dealer_id, sale_order_id, document_code, id)
    on delete set null;

alter table public.sale_document_compliance
  drop constraint if exists sale_document_compliance_signed_document_fkey,
  add constraint sale_document_compliance_signed_document_fkey
    foreign key (dealer_id, sale_order_id, document_code, signed_document_id)
    references public.documents (dealer_id, sale_order_id, sale_document_code, id)
    on delete set null;

-- 2. Restringir escrituras directas sobre sale_document_compliance
revoke insert, update, delete on public.sale_document_compliance from public, anon, authenticated;
drop policy if exists sale_document_compliance_write on public.sale_document_compliance;

-- 3. Contexto operativo unificado desde registros persistidos
create or replace function public.resolve_sale_operation_context(
  p_order_id uuid,
  p_dealer_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_order public.sale_orders%rowtype;
  v_vehicle_source text := 'purchase';
  v_trade_in record;
  v_has_trade_in boolean := false;
  v_trade_in_mode text := 'none';
  v_trade_in_loan boolean := false;
  v_has_active_payments boolean := false;
  v_has_deposits boolean := false;
  v_bank_portion numeric := 0;
  v_dealer_financed numeric := 0;
  v_financed numeric := 0;
  v_payment_mode text := 'bank';
  v_has_internal_additional boolean := false;
  v_ctx jsonb;
  v_process text := 'sale';
  v_has_discount boolean := false;
  v_has_bank_check boolean := false;
  v_has_pending_reg boolean := false;
  v_credit_approved boolean := false;
begin
  select * into v_order
  from public.sale_orders o
  where o.id = p_order_id and o.dealer_id = p_dealer_id;

  if not found then
    return '{}'::jsonb;
  end if;

  if v_order.vehicle_id is not null then
    select coalesce(v.source::text, 'purchase') into v_vehicle_source
    from public.vehicles v
    where v.id = v_order.vehicle_id and v.dealer_id = p_dealer_id;
    if not found then
      v_vehicle_source := 'purchase';
    end if;
  end if;

  select t.settlement_mode, t.has_pending_loan
    into v_trade_in
  from public.sale_trade_ins t
  where t.dealer_id = p_dealer_id and t.sale_order_id = p_order_id
  limit 1;

  if found then
    v_has_trade_in := true;
    v_trade_in_mode := case
      when v_trade_in.settlement_mode = 'consignment_for_initial' then 'consignment_for_initial'
      else 'agreed_value'
    end;
    v_trade_in_loan := coalesce(v_trade_in.has_pending_loan, false);
  end if;

  select exists (
    select 1 from public.payments p
    where p.dealer_id = p_dealer_id
      and p.sale_order_id = p_order_id
      and p.record_status = 'active'
  ) into v_has_active_payments;

  v_has_deposits := coalesce(v_order.down_payment, 0) > 0 or v_has_active_payments;

  v_financed := coalesce(v_order.financed_amount, 0);
  v_dealer_financed := coalesce(v_order.dealer_financed_amount, 0);
  v_bank_portion := greatest(0, v_financed - v_dealer_financed);

  v_payment_mode := case
    when v_order.sale_type::text = 'cash' then 'cash'
    when lower(btrim(coalesce(v_order.financing_institution, ''))) like '%financiamiento propio%'
      or (v_dealer_financed > 0 and v_bank_portion <= 0)
      then 'internal_financing'
    else 'bank'
  end;

  v_has_internal_additional := v_dealer_financed > 0 and v_bank_portion > 0;

  v_ctx := coalesce(v_order.operation_context, '{}'::jsonb);
  v_process := case when v_ctx->>'process' = 'recovery' then 'recovery' else 'sale' end;
  v_has_discount := coalesce((v_ctx->>'has_discount')::boolean, false);
  v_has_bank_check := case
    when jsonb_typeof(v_ctx->'has_bank_check_or_commission') = 'boolean'
      then (v_ctx->>'has_bank_check_or_commission')::boolean
    else (v_payment_mode = 'bank')
  end;
  v_has_pending_reg := case
    when jsonb_typeof(v_ctx->'has_pending_registration') = 'boolean'
      then (v_ctx->>'has_pending_registration')::boolean
    else (v_vehicle_source = 'import')
  end;
  v_credit_approved := coalesce((v_ctx->>'credit_approved')::boolean, false);

  return jsonb_build_object(
    'process', v_process,
    'vehicle_source', v_vehicle_source,
    'payment_mode', v_payment_mode,
    'has_internal_additional', v_has_internal_additional,
    'trade_in_mode', v_trade_in_mode,
    'has_trade_in', v_has_trade_in,
    'has_trade_in_loan_payoff', v_trade_in_loan,
    'has_discount', v_has_discount,
    'has_deposits', v_has_deposits,
    'has_bank_check_or_commission', v_has_bank_check,
    'has_pending_registration', v_has_pending_reg,
    'credit_approved', v_credit_approved
  );
end;
$function$;

-- 4. Evaluador declarativo unificado de reglas (equivalente exacto a evaluateDocumentRule en TS)
create or replace function public.document_rule_applies(
  p_process_code text,
  p_rules jsonb,
  p_ctx jsonb
)
returns boolean
language plpgsql
immutable
set search_path = ''
as $function$
declare
  v_rules jsonb := coalesce(p_rules, '{}'::jsonb);
  v_process text := coalesce(p_ctx->>'process', 'sale');
  v_payment_mode text := coalesce(p_ctx->>'payment_mode', 'bank');
  v_has_internal_add boolean := coalesce((p_ctx->>'has_internal_additional')::boolean, false);
  v_trade_in_mode text := coalesce(p_ctx->>'trade_in_mode', 'none');
  v_has_trade_in boolean := v_trade_in_mode <> 'none';
  v_has_trade_in_loan boolean := coalesce((p_ctx->>'has_trade_in_loan_payoff')::boolean, false);
  v_has_discount boolean := coalesce((p_ctx->>'has_discount')::boolean, false);
  v_has_deposits boolean := coalesce((p_ctx->>'has_deposits')::boolean, false);
  v_has_bank_check boolean := coalesce((p_ctx->>'has_bank_check_or_commission')::boolean, false);
  v_has_pending_reg boolean := coalesce((p_ctx->>'has_pending_registration')::boolean, false);
  v_vehicle_source text := coalesce(p_ctx->>'vehicle_source', 'purchase');
  v_rule_process text;
  v_has_explicit_cond boolean := false;
  v_matched_payment boolean := false;
begin
  if coalesce((v_rules->>'disabled')::boolean, false) then
    return false;
  end if;

  v_rule_process := coalesce(
    nullif(v_rules->>'process', ''),
    case when p_process_code = 'recuperacion_incumplimiento' then 'recovery' else 'sale' end
  );

  if v_rule_process <> v_process then
    return false;
  end if;

  -- Si el proceso es recuperación, aplica cuando el contexto es recovery
  if v_rule_process = 'recovery' then
    return true;
  end if;

  -- Evaluar condiciones declarativas si existen en rules
  if jsonb_typeof(v_rules->'payment_modes') = 'array' then
    v_has_explicit_cond := true;
    select exists (
      select 1
      from jsonb_array_elements_text(v_rules->'payment_modes') as pm(val)
      where pm.val = v_payment_mode
    ) into v_matched_payment;

    if not v_matched_payment and not (
      coalesce((v_rules->>'include_internal_additional')::boolean, false)
      and v_has_internal_add
      and exists (
        select 1
        from jsonb_array_elements_text(v_rules->'payment_modes') as pm(val)
        where pm.val = 'internal_financing'
      )
    ) then
      return false;
    end if;
  end if;

  if coalesce((v_rules->>'requires_internal_additional')::boolean, false) then
    v_has_explicit_cond := true;
    if not v_has_internal_add then return false; end if;
  end if;

  if coalesce((v_rules->>'requires_non_cash')::boolean, false) then
    v_has_explicit_cond := true;
    if v_payment_mode = 'cash' and not v_has_internal_add then return false; end if;
  end if;

  if jsonb_typeof(v_rules->'trade_in_modes') = 'array' then
    v_has_explicit_cond := true;
    if not exists (
      select 1 from jsonb_array_elements_text(v_rules->'trade_in_modes') as tm(val)
      where tm.val = v_trade_in_mode
    ) then
      return false;
    end if;
  end if;

  if coalesce((v_rules->>'requires_trade_in')::boolean, false) then
    v_has_explicit_cond := true;
    if not v_has_trade_in then return false; end if;
  end if;

  if coalesce((v_rules->>'requires_trade_in_loan_payoff')::boolean, false) then
    v_has_explicit_cond := true;
    if not (v_has_trade_in and v_has_trade_in_loan) then return false; end if;
  end if;

  if coalesce((v_rules->>'requires_discount')::boolean, false) then
    v_has_explicit_cond := true;
    if not v_has_discount then return false; end if;
  end if;

  if coalesce((v_rules->>'requires_deposits')::boolean, false) then
    v_has_explicit_cond := true;
    if not v_has_deposits then return false; end if;
  end if;

  if coalesce((v_rules->>'deposits_or_internal_financing')::boolean, false) then
    v_has_explicit_cond := true;
    if not (v_has_deposits or v_payment_mode = 'internal_financing' or v_has_internal_add) then
      return false;
    end if;
  end if;

  if coalesce((v_rules->>'requires_bank_check_or_commission')::boolean, false) then
    v_has_explicit_cond := true;
    if not (v_payment_mode = 'bank' and v_has_bank_check) then
      return false;
    end if;
  end if;

  if coalesce((v_rules->>'bank_check_or_internal_financing')::boolean, false) then
    v_has_explicit_cond := true;
    if not ((v_payment_mode = 'internal_financing' or v_has_internal_add) or (v_payment_mode = 'bank' and v_has_bank_check)) then
      return false;
    end if;
  end if;

  if coalesce((v_rules->>'requires_pending_registration')::boolean, false) then
    v_has_explicit_cond := true;
    if not v_has_pending_reg then return false; end if;
  end if;

  if coalesce((v_rules->>'import_or_pending_registration')::boolean, false) then
    v_has_explicit_cond := true;
    if not (v_vehicle_source = 'import' or v_has_pending_reg) then return false; end if;
  end if;

  if coalesce((v_rules->>'any_financing_or_trade_in')::boolean, false) then
    v_has_explicit_cond := true;
    if not (v_payment_mode <> 'cash' or v_has_internal_add or v_has_trade_in) then return false; end if;
  end if;

  if coalesce((v_rules->>'always_required')::boolean, false) then
    return true;
  end if;

  if v_has_explicit_cond then
    return true;
  end if;

  -- Respaldo por process_code si una plantilla nueva solo definió process_code sin condiciones finas
  if p_process_code = 'financiamiento_interno' then
    return v_payment_mode = 'internal_financing' or v_has_internal_add;
  elsif p_process_code = 'financiamiento_bancario' then
    return v_payment_mode = 'bank';
  elsif p_process_code = 'recepcion_vehiculo_pago' then
    return v_has_trade_in;
  elsif p_process_code = 'registro_depositos' then
    return v_has_deposits;
  end if;

  return false;
end;
$function$;

-- 5. Validación autoritativa de etapas documentales (sin EXISTS permisivo ni pending_review implícito)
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
  v_ctx jsonb;
  v_payment_mode text;
  v_has_internal_add boolean;
  v_base_modality text;
  v_modalities text[];
  v_modality text;
  v_policy_id uuid;
  v_missing_codes text[] := array[]::text[];
  v_policy_missing_codes text[];
  v_missing_modalities text[] := array[]::text[];
  v_catalog_missing_codes text[];
  v_has_active_catalog boolean := false;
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

  v_ctx := public.resolve_sale_operation_context(p_order_id, p_dealer_id);
  v_payment_mode := coalesce(v_ctx->>'payment_mode', 'bank');
  v_has_internal_add := coalesce((v_ctx->>'has_internal_additional')::boolean, false);

  v_base_modality := case
    when v_payment_mode = 'cash' then 'bank_cash'
    when v_payment_mode = 'internal_financing' then 'financing'
    else 'bank'
  end;

  select exists (
    select 1
    from public.document_templates dt
    where dt.status = 'active'
      and ((dt.scope = 'dealer' and dt.dealer_id = p_dealer_id) or (dt.scope = 'global' and dt.dealer_id is null))
      and coalesce(dt.rules->>'stage', '') = p_stage
      and coalesce((dt.rules->>'disabled')::boolean, false) = false
  ) into v_has_active_catalog;

  v_modalities := array[v_base_modality];
  if v_has_internal_add then
    v_modalities := array_append(v_modalities, 'bank_additional');
  end if;

  -- A) Evaluación de políticas explícitas del dealer (si existen)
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

    with effective_templates as (
      select distinct on (dt.code)
        dt.code,
        dt.status,
        dt.fulfillment_mode,
        dt.rules
      from public.document_templates dt
      where ((dt.scope = 'dealer' and dt.dealer_id = p_dealer_id) or (dt.scope = 'global' and dt.dealer_id is null))
      order by
        dt.code,
        case
          when dt.scope = 'dealer' and (dt.status = 'active' or coalesce((dt.rules->>'disabled')::boolean, false)) then 0
          when dt.scope = 'global' and dt.status = 'active' then 1
          when dt.scope = 'dealer' then 2
          else 3
        end
    )
    select coalesce(array_agg(r.document_code order by r.document_code), array[]::text[])
      into v_policy_missing_codes
    from public.sale_document_policy_requirements r
    left join effective_templates et on et.code = r.document_code
    left join public.sale_document_compliance c
      on c.dealer_id = p_dealer_id
     and c.sale_order_id = p_order_id
     and c.document_code = r.document_code
    where r.dealer_id = p_dealer_id
      and r.policy_id = v_policy_id
      and r.stage = p_stage
      and r.document_code not in (
        'autorizacion_incautar_vehiculo',
        'autorizacion_venta_entrega_voluntaria',
        'contrato_venta_blanco'
      )
      and coalesce((et.rules->>'disabled')::boolean, false) = false
      and (
        -- Sin fila de cumplimiento: siempre bloquea
        c.id is null
        -- Desactualizado: siempre bloquea
        or c.is_stale = true
        -- Generable sin firma: basta generated/accepted con artefacto existente
        or (
          et.fulfillment_mode = 'generable'
          and coalesce((et.rules->>'requires_signature')::boolean, true) = false
          and (
            c.status not in ('generated', 'accepted')
            or c.latest_artifact_id is null
            or not exists (
              select 1 from public.sale_document_artifacts a
              where a.id = c.latest_artifact_id
                and a.dealer_id = p_dealer_id
                and a.sale_order_id = p_order_id
                and a.document_code = r.document_code
            )
          )
        )
        -- Generable con firma: exige accepted + documento firmado aceptado vinculado a emisión vigente
        or (
          et.fulfillment_mode = 'generable'
          and coalesce((et.rules->>'requires_signature')::boolean, true) = true
          and (
            c.status <> 'accepted'
            or c.review_status <> 'accepted'
            or c.signed_document_id is null
            or not exists (
              select 1
              from public.documents d
              join public.sale_document_artifacts a
                on a.id = d.artifact_id
               and a.dealer_id = p_dealer_id
               and a.sale_order_id = p_order_id
               and a.document_code = r.document_code
              where d.id = c.signed_document_id
                and d.dealer_id = p_dealer_id
                and d.sale_order_id = p_order_id
                and d.sale_document_code = r.document_code
                and d.review_status = 'accepted'
                and d.is_signed_copy = true
                and (c.latest_artifact_id is null or d.artifact_id = c.latest_artifact_id)
            )
          )
        )
        -- Pending content, external evidence o requisito sin plantilla: exige accepted + documento aceptado
        or (
          coalesce(et.fulfillment_mode, 'pending_content') <> 'generable'
          and (
            c.status <> 'accepted'
            or c.review_status <> 'accepted'
            or c.signed_document_id is null
            or not exists (
              select 1
              from public.documents d
              where d.id = c.signed_document_id
                and d.dealer_id = p_dealer_id
                and d.sale_order_id = p_order_id
                and d.sale_document_code = r.document_code
                and d.review_status = 'accepted'
            )
          )
        )
      );

    v_missing_codes := v_missing_codes || v_policy_missing_codes;
  end loop;

  -- B) Evaluación del catálogo efectivo global/dealer en BD
  with effective_templates as (
    select distinct on (dt.code)
      dt.code,
      dt.status,
      dt.process_code,
      dt.fulfillment_mode,
      dt.rules
    from public.document_templates dt
    where ((dt.scope = 'dealer' and dt.dealer_id = p_dealer_id) or (dt.scope = 'global' and dt.dealer_id is null))
    order by
      dt.code,
      case
        when dt.scope = 'dealer' and (dt.status = 'active' or coalesce((dt.rules->>'disabled')::boolean, false)) then 0
        when dt.scope = 'global' and dt.status = 'active' then 1
        when dt.scope = 'dealer' then 2
        else 3
      end
  )
  select coalesce(array_agg(et.code order by et.code), array[]::text[])
    into v_catalog_missing_codes
  from effective_templates et
  left join public.sale_document_compliance c
    on c.dealer_id = p_dealer_id
   and c.sale_order_id = p_order_id
   and c.document_code = et.code
  where et.status = 'active'
    and coalesce(et.rules->>'stage', '') = p_stage
    and et.code <> 'contrato_venta_blanco'
    and public.document_rule_applies(et.process_code, et.rules, v_ctx)
    and (
      c.id is null
      or c.is_stale = true
      or (
        et.fulfillment_mode = 'generable'
        and coalesce((et.rules->>'requires_signature')::boolean, true) = false
        and (
          c.status not in ('generated', 'accepted')
          or c.latest_artifact_id is null
          or not exists (
            select 1 from public.sale_document_artifacts a
            where a.id = c.latest_artifact_id
              and a.dealer_id = p_dealer_id
              and a.sale_order_id = p_order_id
              and a.document_code = et.code
          )
        )
      )
      or (
        et.fulfillment_mode = 'generable'
        and coalesce((et.rules->>'requires_signature')::boolean, true) = true
        and (
          c.status <> 'accepted'
          or c.review_status <> 'accepted'
          or c.signed_document_id is null
          or not exists (
            select 1
            from public.documents d
            join public.sale_document_artifacts a
              on a.id = d.artifact_id
             and a.dealer_id = p_dealer_id
             and a.sale_order_id = p_order_id
             and a.document_code = et.code
            where d.id = c.signed_document_id
              and d.dealer_id = p_dealer_id
              and d.sale_order_id = p_order_id
              and d.sale_document_code = et.code
              and d.review_status = 'accepted'
              and d.is_signed_copy = true
              and (c.latest_artifact_id is null or d.artifact_id = c.latest_artifact_id)
          )
        )
      )
      or (
        et.fulfillment_mode <> 'generable'
        and (
          c.status <> 'accepted'
          or c.review_status <> 'accepted'
          or c.signed_document_id is null
          or not exists (
            select 1
            from public.documents d
            where d.id = c.signed_document_id
              and d.dealer_id = p_dealer_id
              and d.sale_order_id = p_order_id
              and d.sale_document_code = et.code
              and d.review_status = 'accepted'
          )
        )
      )
    );

  v_missing_codes := v_missing_codes || coalesce(v_catalog_missing_codes, array[]::text[]);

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

-- 6. Invalidación selectiva en servidor por cambios relevantes (Triggers)
create or replace function public.document_code_matches_scopes(
  p_code text,
  p_scopes text[]
)
returns boolean
language sql
immutable
set search_path = ''
as $sql$
  select case p_code
    when 'conduce_vehiculo' then p_scopes && array['parties', 'vehicle', 'dates']
    when 'conduce_vehiculo_en_proceso_venta' then p_scopes && array['parties', 'vehicle', 'dates']
    when 'declaracion_responsabilidad_recepcion' then p_scopes && array['parties', 'vehicle', 'dates']
    when 'declaracion_garantia_vehiculo' then p_scopes && array['parties', 'vehicle', 'warranty', 'dates']
    when 'reconocimiento_garantia_vehiculo' then p_scopes && array['parties', 'vehicle', 'warranty', 'dates']
    when 'cuadre_operacion' then p_scopes && array['parties', 'vehicle', 'pricing', 'financing', 'tradeIn', 'dates']
    when 'cierre_operacion' then p_scopes && array['parties', 'vehicle', 'pricing', 'financing', 'tradeIn', 'dates']
    when 'cierre_ventas' then p_scopes && array['parties', 'vehicle', 'pricing', 'financing', 'tradeIn', 'dates']
    when 'declaracion_depositos_cliente' then p_scopes && array['parties', 'pricing', 'dates']
    when 'reconocimiento_descuento' then p_scopes && array['parties', 'pricing', 'dates']
    when 'reconocimiento_operacion' then p_scopes && array['parties', 'vehicle', 'pricing', 'financing', 'dates']
    when 'contrato_venta_vehiculo' then p_scopes && array['parties', 'vehicle', 'pricing', 'financing', 'warranty', 'tradeIn', 'dates']
    when 'contrato_garantia_mobiliaria' then p_scopes && array['parties', 'vehicle', 'financing', 'dates']
    when 'pagare_notarial' then p_scopes && array['parties', 'vehicle', 'financing', 'dates']
    when 'pagare_notarial_con_descripcion' then p_scopes && array['parties', 'vehicle', 'financing', 'dates']
    when 'pagare_notarial_sin_descripcion' then p_scopes && array['financing', 'dates']
    when 'declaracion_jurada_terminos_adquisicion' then p_scopes && array['parties', 'vehicle', 'financing', 'dates']
    when 'carta_aprobacion_prestamo' then p_scopes && array['parties', 'vehicle', 'financing', 'dates']
    when 'carta_autorizacion_deposito' then p_scopes && array['parties', 'financing', 'dates']
    when 'autorizacion_venta_vehiculo_recibido' then p_scopes && array['parties', 'tradeIn', 'dates']
    when 'venta_firmada_vehiculo_recibido' then p_scopes && array['parties', 'tradeIn', 'dates']
    when 'conduce_vehiculo_recibido' then p_scopes && array['parties', 'tradeIn', 'dates']
    when 'pagare_notarial_monto_vehiculo_recibido' then p_scopes && array['parties', 'tradeIn', 'dates']
    else p_scopes && array['parties', 'vehicle', 'pricing', 'financing', 'tradeIn', 'dates']
  end;
$sql$;

create or replace function public.mark_sale_document_compliance_stale(
  p_dealer_id uuid,
  p_order_id uuid,
  p_scopes text[],
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if p_scopes is null or cardinality(p_scopes) = 0 then
    return;
  end if;

  update public.sale_document_compliance c
  set
    status = 'outdated',
    is_stale = true,
    stale_reason = coalesce(nullif(btrim(p_reason), ''), 'Datos relevantes modificados'),
    updated_at = now()
  where c.dealer_id = p_dealer_id
    and c.sale_order_id = p_order_id
    and c.status in ('generated', 'pending_signature', 'signed_pending_review', 'accepted')
    and public.document_code_matches_scopes(c.document_code, p_scopes);
end;
$function$;

create or replace function public.trg_sale_orders_invalidate_compliance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_scopes text[] := array[]::text[];
begin
  if new.customer_id is distinct from old.customer_id then
    v_scopes := array_append(v_scopes, 'parties');
  end if;
  if new.vehicle_id is distinct from old.vehicle_id then
    v_scopes := array_append(v_scopes, 'vehicle');
  end if;
  if new.sale_price is distinct from old.sale_price
     or new.down_payment is distinct from old.down_payment
     or new.total is distinct from old.total
     or new.sale_currency is distinct from old.sale_currency
     or new.sale_type is distinct from old.sale_type
     or (coalesce(new.operation_context, '{}'::jsonb)->>'has_discount')
        is distinct from (coalesce(old.operation_context, '{}'::jsonb)->>'has_discount') then
    v_scopes := array_append(v_scopes, 'pricing');
  end if;
  if new.financed_amount is distinct from old.financed_amount
     or new.dealer_financed_amount is distinct from old.dealer_financed_amount
     or new.interest_rate is distinct from old.interest_rate
     or new.term_months is distinct from old.term_months
     or new.dealer_interest_rate is distinct from old.dealer_interest_rate
     or new.dealer_term_months is distinct from old.dealer_term_months
     or new.financing_institution is distinct from old.financing_institution
     or new.financing_institution_id is distinct from old.financing_institution_id then
    v_scopes := array_append(v_scopes, 'financing');
    v_scopes := array_append(v_scopes, 'pricing');
  end if;
  if new.sale_date is distinct from old.sale_date
     or new.delivery_date is distinct from old.delivery_date then
    v_scopes := array_append(v_scopes, 'dates');
  end if;
  if (coalesce(new.operation_context, '{}'::jsonb)->>'warranty_days')
        is distinct from (coalesce(old.operation_context, '{}'::jsonb)->>'warranty_days')
     or (coalesce(new.operation_context, '{}'::jsonb)->>'warranty_months')
        is distinct from (coalesce(old.operation_context, '{}'::jsonb)->>'warranty_months')
     or (coalesce(new.operation_context, '{}'::jsonb)->>'warranty_mileage')
        is distinct from (coalesce(old.operation_context, '{}'::jsonb)->>'warranty_mileage')
     or (coalesce(new.operation_context, '{}'::jsonb)->>'warranty_coverage')
        is distinct from (coalesce(old.operation_context, '{}'::jsonb)->>'warranty_coverage') then
    v_scopes := array_append(v_scopes, 'warranty');
  end if;

  if cardinality(v_scopes) > 0 then
    perform public.mark_sale_document_compliance_stale(
      new.dealer_id,
      new.id,
      v_scopes,
      'Datos de la orden de venta modificados'
    );
  end if;
  return new;
end;
$function$;

drop trigger if exists sale_orders_invalidate_compliance on public.sale_orders;
create trigger sale_orders_invalidate_compliance
after update on public.sale_orders
for each row execute function public.trg_sale_orders_invalidate_compliance();

create or replace function public.trg_sale_trade_ins_invalidate_compliance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_dealer_id uuid := coalesce(new.dealer_id, old.dealer_id);
  v_order_id uuid := coalesce(new.sale_order_id, old.sale_order_id);
begin
  perform public.mark_sale_document_compliance_stale(
    v_dealer_id,
    v_order_id,
    array['tradeIn'],
    'Datos del vehículo recibido modificados'
  );
  return coalesce(new, old);
end;
$function$;

drop trigger if exists sale_trade_ins_invalidate_compliance on public.sale_trade_ins;
create trigger sale_trade_ins_invalidate_compliance
after insert or update or delete on public.sale_trade_ins
for each row execute function public.trg_sale_trade_ins_invalidate_compliance();

create or replace function public.trg_sale_order_fees_invalidate_compliance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_dealer_id uuid := coalesce(new.dealer_id, old.dealer_id);
  v_order_id uuid := coalesce(new.sale_order_id, old.sale_order_id);
begin
  perform public.mark_sale_document_compliance_stale(
    v_dealer_id,
    v_order_id,
    array['pricing'],
    'Cargos de la orden modificados'
  );
  return coalesce(new, old);
end;
$function$;

drop trigger if exists sale_order_fees_invalidate_compliance on public.sale_order_fees;
create trigger sale_order_fees_invalidate_compliance
after insert or update or delete on public.sale_order_fees
for each row execute function public.trg_sale_order_fees_invalidate_compliance();

create or replace function public.trg_customers_invalidate_compliance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order record;
begin
  if new.full_name is not distinct from old.full_name
     and new.cedula_enc is not distinct from old.cedula_enc
     and new.rnc_enc is not distinct from old.rnc_enc
     and new.nationality is not distinct from old.nationality
     and new.civil_status is not distinct from old.civil_status
     and new.address is not distinct from old.address then
    return new;
  end if;

  for v_order in
    select o.id
    from public.sale_orders o
    where o.dealer_id = new.dealer_id
      and o.customer_id = new.id
      and o.status not in ('delivered', 'cancelled')
  loop
    perform public.mark_sale_document_compliance_stale(
      new.dealer_id,
      v_order.id,
      array['parties'],
      'Datos del cliente modificados'
    );
  end loop;

  for v_order in
    select t.sale_order_id as id
    from public.sale_trade_ins t
    join public.sale_orders o on o.id = t.sale_order_id and o.dealer_id = t.dealer_id
    where t.dealer_id = new.dealer_id
      and t.owner_id = new.id
      and o.status not in ('delivered', 'cancelled')
  loop
    perform public.mark_sale_document_compliance_stale(
      new.dealer_id,
      v_order.id,
      array['tradeIn'],
      'Datos del propietario del vehículo recibido modificados'
    );
  end loop;

  return new;
end;
$function$;

drop trigger if exists customers_invalidate_compliance on public.customers;
create trigger customers_invalidate_compliance
after update on public.customers
for each row execute function public.trg_customers_invalidate_compliance();

create or replace function public.trg_vehicles_invalidate_compliance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order record;
begin
  if new.make is not distinct from old.make
     and new.model is not distinct from old.model
     and new.year is not distinct from old.year
     and new.vehicle_type is not distinct from old.vehicle_type
     and new.color is not distinct from old.color
     and new.vin is not distinct from old.vin
     and new.plate is not distinct from old.plate
     and new.mileage is not distinct from old.mileage
     and new.source is not distinct from old.source then
    return new;
  end if;

  for v_order in
    select o.id
    from public.sale_orders o
    where o.dealer_id = new.dealer_id
      and o.vehicle_id = new.id
      and o.status not in ('delivered', 'cancelled')
  loop
    perform public.mark_sale_document_compliance_stale(
      new.dealer_id,
      v_order.id,
      array['vehicle'],
      'Datos del vehículo modificados'
    );
  end loop;

  for v_order in
    select t.sale_order_id as id
    from public.sale_trade_ins t
    join public.sale_orders o on o.id = t.sale_order_id and o.dealer_id = t.dealer_id
    where t.dealer_id = new.dealer_id
      and t.vehicle_id = new.id
      and o.status not in ('delivered', 'cancelled')
  loop
    perform public.mark_sale_document_compliance_stale(
      new.dealer_id,
      v_order.id,
      array['tradeIn'],
      'Datos del vehículo recibido modificados'
    );
  end loop;

  return new;
end;
$function$;

drop trigger if exists vehicles_invalidate_compliance on public.vehicles;
create trigger vehicles_invalidate_compliance
after update on public.vehicles
for each row execute function public.trg_vehicles_invalidate_compliance();

create or replace function public.trg_dealers_invalidate_compliance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_scopes text[] := array[]::text[];
  v_order record;
begin
  if new.legal_name is distinct from old.legal_name
     or new.legal_representative is distinct from old.legal_representative
     or new.rnc is distinct from old.rnc
     or new.address is distinct from old.address then
    v_scopes := array_append(v_scopes, 'parties');
  end if;
  if new.default_warranty_days is distinct from old.default_warranty_days
     or new.default_warranty_months is distinct from old.default_warranty_months
     or new.default_warranty_mileage is distinct from old.default_warranty_mileage
     or new.default_warranty_coverage is distinct from old.default_warranty_coverage then
    v_scopes := array_append(v_scopes, 'warranty');
  end if;

  if cardinality(v_scopes) > 0 then
    for v_order in
      select o.id
      from public.sale_orders o
      where o.dealer_id = new.id
        and o.status not in ('delivered', 'cancelled')
    loop
      perform public.mark_sale_document_compliance_stale(
        new.id,
        v_order.id,
        v_scopes,
        'Datos del concesionario o garantía predeterminada modificados'
      );
    end loop;
  end if;
  return new;
end;
$function$;

drop trigger if exists dealers_invalidate_compliance on public.dealers;
create trigger dealers_invalidate_compliance
after update on public.dealers
for each row execute function public.trg_dealers_invalidate_compliance();

create or replace function public.trg_financial_entities_invalidate_compliance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order record;
begin
  if new.name is not distinct from old.name
     and new.rnc is not distinct from old.rnc then
    return new;
  end if;

  for v_order in
    select o.id
    from public.sale_orders o
    where o.dealer_id = new.dealer_id
      and o.financing_institution_id = new.id
      and o.status not in ('delivered', 'cancelled')
  loop
    perform public.mark_sale_document_compliance_stale(
      new.dealer_id,
      v_order.id,
      array['financing'],
      'Datos de la entidad financiera modificados'
    );
  end loop;
  return new;
end;
$function$;

drop trigger if exists financial_entities_invalidate_compliance on public.dealer_financial_entities;
create trigger financial_entities_invalidate_compliance
after update on public.dealer_financial_entities
for each row execute function public.trg_financial_entities_invalidate_compliance();

-- 7. RPCs atómicos e idempotentes para generación, carga y revisión
create or replace function public.record_generated_document_compliance(
  p_dealer_id uuid,
  p_sale_order_id uuid,
  p_document_code text,
  p_artifact_id uuid,
  p_requires_signature boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.sale_document_compliance%rowtype;
  v_next_status text;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only server flow may record document compliance' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.sale_document_artifacts a
    where a.id = p_artifact_id
      and a.dealer_id = p_dealer_id
      and a.sale_order_id = p_sale_order_id
      and a.document_code = p_document_code
  ) then
    raise exception 'El artefacto no corresponde a la orden o código documental.' using errcode = '23503';
  end if;

  select * into v_existing
  from public.sale_document_compliance c
  where c.dealer_id = p_dealer_id
    and c.sale_order_id = p_sale_order_id
    and c.document_code = p_document_code
  for update;

  -- Idempotencia: reintentar con el mismo artifact_id conserva estado y revisión previos
  if found and v_existing.latest_artifact_id = p_artifact_id then
    return;
  end if;

  v_next_status := case when p_requires_signature then 'pending_signature' else 'generated' end;

  if found then
    update public.sale_document_compliance
    set
      status = v_next_status,
      latest_artifact_id = p_artifact_id,
      signed_document_id = null,
      review_status = 'pending_review',
      reviewed_by = null,
      reviewed_at = null,
      review_notes = null,
      is_stale = false,
      stale_reason = null,
      updated_at = now()
    where id = v_existing.id;
  else
    insert into public.sale_document_compliance (
      dealer_id,
      sale_order_id,
      document_code,
      status,
      latest_artifact_id,
      is_stale,
      stale_reason,
      updated_at
    ) values (
      p_dealer_id,
      p_sale_order_id,
      p_document_code,
      v_next_status,
      p_artifact_id,
      false,
      null,
      now()
    );
  end if;
end;
$function$;

create or replace function public.register_sale_document_upload(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_sale_order_id uuid,
  p_sale_document_code text,
  p_name text,
  p_category text,
  p_file_path text,
  p_mime text,
  p_size bigint,
  p_artifact_id uuid,
  p_is_signed_copy boolean,
  p_is_external_evidence boolean,
  p_evidence_entity_type text,
  p_evidence_entity_id uuid,
  p_requires_artifact_link boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_doc_id uuid;
  v_compliance public.sale_document_compliance%rowtype;
  v_latest_artifact_id uuid;
  v_is_stale boolean := false;
  v_stale_reason text := null;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only server flow may register document uploads' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.sale_orders o
    where o.id = p_sale_order_id and o.dealer_id = p_dealer_id
  ) then
    raise exception 'Orden no encontrada.' using errcode = '22023';
  end if;

  if p_requires_artifact_link and p_artifact_id is null then
    raise exception 'Debes seleccionar la emisión generada que corresponde a esta copia firmada.' using errcode = '22023';
  end if;

  if p_artifact_id is not null then
    if not exists (
      select 1 from public.sale_document_artifacts a
      where a.id = p_artifact_id
        and a.dealer_id = p_dealer_id
        and a.sale_order_id = p_sale_order_id
        and a.document_code = p_sale_document_code
    ) then
      raise exception 'La emisión seleccionada no pertenece a este dealer, orden o documento.' using errcode = '23503';
    end if;

    select a.id into v_latest_artifact_id
    from public.sale_document_artifacts a
    where a.dealer_id = p_dealer_id
      and a.sale_order_id = p_sale_order_id
      and a.document_code = p_sale_document_code
    order by a.version_no desc
    limit 1;

    if v_latest_artifact_id is distinct from p_artifact_id then
      raise exception 'Solo puedes vincular la copia firmada a la emisión más reciente.' using errcode = '23514';
    end if;
  end if;

  select * into v_compliance
  from public.sale_document_compliance c
  where c.dealer_id = p_dealer_id
    and c.sale_order_id = p_sale_order_id
    and c.document_code = p_sale_document_code
  for update;

  if found and v_compliance.is_stale then
    v_is_stale := true;
    v_stale_reason := v_compliance.stale_reason;
  end if;

  update public.documents
  set review_status = 'superseded'
  where dealer_id = p_dealer_id
    and sale_order_id = p_sale_order_id
    and sale_document_code = p_sale_document_code
    and review_status in ('pending_review', 'rejected');

  insert into public.documents (
    dealer_id,
    sale_order_id,
    sale_document_code,
    name,
    category,
    file_path,
    mime,
    size,
    uploaded_by,
    artifact_id,
    review_status,
    is_signed_copy,
    is_external_evidence,
    evidence_entity_type,
    evidence_entity_id
  ) values (
    p_dealer_id,
    p_sale_order_id,
    p_sale_document_code,
    p_name,
    p_category,
    p_file_path,
    p_mime,
    p_size,
    p_actor_id,
    p_artifact_id,
    'pending_review',
    p_is_signed_copy,
    p_is_external_evidence,
    p_evidence_entity_type,
    p_evidence_entity_id
  )
  returning id into v_doc_id;

  insert into public.sale_document_compliance (
    dealer_id,
    sale_order_id,
    document_code,
    status,
    latest_artifact_id,
    signed_document_id,
    review_status,
    reviewed_by,
    reviewed_at,
    review_notes,
    is_stale,
    stale_reason,
    updated_at
  ) values (
    p_dealer_id,
    p_sale_order_id,
    p_sale_document_code,
    case when v_is_stale then 'outdated' else 'signed_pending_review' end,
    coalesce(p_artifact_id, v_compliance.latest_artifact_id),
    v_doc_id,
    'pending_review',
    null,
    null,
    null,
    v_is_stale,
    v_stale_reason,
    now()
  )
  on conflict (dealer_id, sale_order_id, document_code) do update
  set
    status = case when v_is_stale then 'outdated' else 'signed_pending_review' end,
    latest_artifact_id = coalesce(excluded.latest_artifact_id, sale_document_compliance.latest_artifact_id),
    signed_document_id = excluded.signed_document_id,
    review_status = 'pending_review',
    reviewed_by = null,
    reviewed_at = null,
    review_notes = null,
    is_stale = v_is_stale,
    stale_reason = v_stale_reason,
    updated_at = now();

  return v_doc_id;
end;
$function$;

create or replace function public.review_sale_document(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_sale_order_id uuid,
  p_document_id uuid,
  p_expected_document_code text,
  p_decision text,
  p_review_notes text,
  p_requires_artifact_link boolean
)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_doc public.documents%rowtype;
  v_compliance public.sale_document_compliance%rowtype;
  v_latest_artifact_id uuid;
  v_now timestamptz := now();
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only server flow may review sale documents' using errcode = '42501';
  end if;

  if p_decision not in ('accepted', 'rejected') then
    raise exception 'Decisión de revisión inválida.' using errcode = '22023';
  end if;

  if p_decision = 'rejected' and char_length(btrim(coalesce(p_review_notes, ''))) < 3 then
    raise exception 'Indica el motivo del rechazo (mínimo 3 caracteres).' using errcode = '22023';
  end if;

  select * into v_doc
  from public.documents d
  where d.id = p_document_id
    and d.dealer_id = p_dealer_id
    and d.sale_order_id = p_sale_order_id
  for update;

  if not found then
    raise exception 'Documento no encontrado.' using errcode = '22023';
  end if;

  if v_doc.sale_document_code is null or btrim(v_doc.sale_document_code) = '' then
    raise exception 'El adjunto no tiene un código documental válido.' using errcode = '23514';
  end if;

  if p_expected_document_code is not null and btrim(p_expected_document_code) <> ''
     and v_doc.sale_document_code <> p_expected_document_code then
    raise exception 'El código documental enviado no coincide con el adjunto.' using errcode = '23514';
  end if;

  if v_doc.review_status <> 'pending_review' then
    raise exception 'Este documento ya fue revisado o sustituido y no admite nueva revisión.' using errcode = '23514';
  end if;

  if p_decision = 'accepted' and p_requires_artifact_link then
    if v_doc.artifact_id is null then
      raise exception 'La copia firmada debe estar vinculada a una emisión generada válida.' using errcode = '23514';
    end if;

    if not exists (
      select 1 from public.sale_document_artifacts a
      where a.id = v_doc.artifact_id
        and a.dealer_id = p_dealer_id
        and a.sale_order_id = p_sale_order_id
        and a.document_code = v_doc.sale_document_code
    ) then
      raise exception 'La emisión vinculada no corresponde al dealer, orden o documento.' using errcode = '23503';
    end if;

    select a.id into v_latest_artifact_id
    from public.sale_document_artifacts a
    where a.dealer_id = p_dealer_id
      and a.sale_order_id = p_sale_order_id
      and a.document_code = v_doc.sale_document_code
    order by a.version_no desc
    limit 1;

    if v_latest_artifact_id is distinct from v_doc.artifact_id then
      raise exception 'La copia firmada corresponde a una emisión anterior; regenera y firma la versión vigente.' using errcode = '23514';
    end if;
  end if;

  select * into v_compliance
  from public.sale_document_compliance c
  where c.dealer_id = p_dealer_id
    and c.sale_order_id = p_sale_order_id
    and c.document_code = v_doc.sale_document_code
  for update;

  if p_decision = 'accepted' and found and v_compliance.is_stale then
    raise exception 'El documento está desactualizado respecto a los datos actuales; regenera antes de aceptar.' using errcode = '23514';
  end if;

  update public.documents
  set
    review_status = p_decision,
    reviewed_by = p_actor_id,
    reviewed_at = v_now,
    review_notes = nullif(btrim(coalesce(p_review_notes, '')), '')
  where id = v_doc.id and dealer_id = p_dealer_id;

  insert into public.sale_document_compliance (
    dealer_id,
    sale_order_id,
    document_code,
    status,
    latest_artifact_id,
    signed_document_id,
    review_status,
    reviewed_by,
    reviewed_at,
    review_notes,
    is_stale,
    stale_reason,
    updated_at
  ) values (
    p_dealer_id,
    p_sale_order_id,
    v_doc.sale_document_code,
    p_decision,
    v_doc.artifact_id,
    v_doc.id,
    p_decision,
    p_actor_id,
    v_now,
    nullif(btrim(coalesce(p_review_notes, '')), ''),
    coalesce(v_compliance.is_stale, false),
    v_compliance.stale_reason,
    v_now
  )
  on conflict (dealer_id, sale_order_id, document_code) do update
  set
    status = case when sale_document_compliance.is_stale then 'outdated' else p_decision end,
    latest_artifact_id = coalesce(v_doc.artifact_id, sale_document_compliance.latest_artifact_id),
    signed_document_id = excluded.signed_document_id,
    review_status = p_decision,
    reviewed_by = p_actor_id,
    reviewed_at = v_now,
    review_notes = excluded.review_notes,
    updated_at = v_now;

  return v_doc.sale_document_code;
end;
$function$;

-- Permisos explícitos de ejecución para las nuevas funciones
revoke all on function public.resolve_sale_operation_context(uuid, uuid) from public, anon, authenticated;
grant execute on function public.resolve_sale_operation_context(uuid, uuid) to service_role;

revoke all on function public.document_rule_applies(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.document_rule_applies(text, jsonb, jsonb) to service_role;

revoke all on function public.document_code_matches_scopes(text, text[]) from public, anon, authenticated;
grant execute on function public.document_code_matches_scopes(text, text[]) to service_role;

revoke all on function public.mark_sale_document_compliance_stale(uuid, uuid, text[], text) from public, anon, authenticated;
grant execute on function public.mark_sale_document_compliance_stale(uuid, uuid, text[], text) to service_role;

revoke all on function public.trg_sale_orders_invalidate_compliance() from public, anon, authenticated;
revoke all on function public.trg_sale_trade_ins_invalidate_compliance() from public, anon, authenticated;
revoke all on function public.trg_sale_order_fees_invalidate_compliance() from public, anon, authenticated;
revoke all on function public.trg_customers_invalidate_compliance() from public, anon, authenticated;
revoke all on function public.trg_vehicles_invalidate_compliance() from public, anon, authenticated;
revoke all on function public.trg_dealers_invalidate_compliance() from public, anon, authenticated;
revoke all on function public.trg_financial_entities_invalidate_compliance() from public, anon, authenticated;

revoke all on function public.record_generated_document_compliance(uuid, uuid, text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.record_generated_document_compliance(uuid, uuid, text, uuid, boolean) to service_role;

revoke all on function public.register_sale_document_upload(uuid, uuid, uuid, text, text, text, text, text, bigint, uuid, boolean, boolean, text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.register_sale_document_upload(uuid, uuid, uuid, text, text, text, text, text, bigint, uuid, boolean, boolean, text, uuid, boolean) to service_role;

revoke all on function public.review_sale_document(uuid, uuid, uuid, uuid, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.review_sale_document(uuid, uuid, uuid, uuid, text, text, text, boolean) to service_role;
