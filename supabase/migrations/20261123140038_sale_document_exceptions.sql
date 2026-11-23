-- Excepciones limitadas a requisitos de la política activa para una venta.
create table public.sale_document_exceptions (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  sale_order_id uuid not null,
  modality text not null check (modality in ('financing', 'bank', 'bank_cash', 'bank_additional')),
  policy_id uuid not null,
  stage text not null check (stage in ('before_confirm', 'before_invoice', 'before_delivery')),
  document_code text not null check (document_code = btrim(document_code) and length(document_code) between 1 and 100),
  reason text not null check (length(btrim(reason)) between 3 and 1000),
  actor_profile_id uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint sale_document_exceptions_order_fkey
    foreign key (dealer_id, sale_order_id) references public.sale_orders (dealer_id, id) on delete cascade,
  constraint sale_document_exceptions_policy_fkey
    foreign key (dealer_id, policy_id) references public.sale_document_policies (dealer_id, id) on delete restrict,
  unique (dealer_id, sale_order_id, policy_id, stage, document_code)
);

alter table public.sale_document_exceptions enable row level security;
revoke all on public.sale_document_exceptions from public, anon, authenticated, service_role;
grant select on public.sale_document_exceptions to service_role;

-- Preserve the authoritative validator; the wrapper below only removes a miss
-- that is exclusively caused by a requirement from the exact active policy.
alter function public.validate_sale_order_documents(uuid, uuid, text)
  rename to validate_sale_order_documents_without_exceptions;
revoke all on function public.validate_sale_order_documents_without_exceptions(uuid, uuid, text)
  from public, anon, authenticated, service_role;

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
  v_result jsonb;
  v_ctx jsonb;
  v_payment_mode text;
  v_modalities text[];
  v_missing text[];
  v_waived text[] := array[]::text[];
  v_code text;
begin
  v_result := public.validate_sale_order_documents_without_exceptions(p_order_id, p_dealer_id, p_stage);
  if coalesce((v_result->>'allowed')::boolean, false)
    or p_stage not in ('before_confirm', 'before_invoice', 'before_delivery')
    or coalesce(v_result->>'message', '') like 'No existe una política documental activa%'
  then
    return v_result;
  end if;

  select coalesce(array_agg(code), array[]::text[])
    into v_missing
  from jsonb_array_elements_text(coalesce(v_result->'missing_codes', '[]'::jsonb)) as missing(code);
  if cardinality(v_missing) = 0 then return v_result; end if;

  v_ctx := public.resolve_sale_operation_context(p_order_id, p_dealer_id);
  v_payment_mode := coalesce(v_ctx->>'payment_mode', 'bank');
  v_modalities := array[case
    when v_payment_mode = 'cash' then 'bank_cash'
    when v_payment_mode = 'internal_financing' then 'financing'
    else 'bank'
  end];
  if coalesce((v_ctx->>'has_internal_additional')::boolean, false) then
    v_modalities := array_append(v_modalities, 'bank_additional');
  end if;

  foreach v_code in array v_missing loop
    if exists (
      select 1
      from public.sale_document_exceptions e
      join public.sale_document_policies p
        on p.id = e.policy_id and p.dealer_id = e.dealer_id and p.status = 'active'
      join public.sale_document_policy_requirements r
        on r.dealer_id = e.dealer_id and r.policy_id = e.policy_id
       and r.stage = e.stage and r.document_code = e.document_code
      where e.dealer_id = p_dealer_id
        and e.sale_order_id = p_order_id
        and e.stage = p_stage
        and e.document_code = v_code
        and p.modality = e.modality
        and p.modality = any(v_modalities)
        and e.document_code not in (
          'autorizacion_incautar_vehiculo',
          'autorizacion_venta_entrega_voluntaria',
          'contrato_venta_blanco',
          'evidencia_aprobacion_bancaria',
          'evidencia_comprobante_deposito',
          'evidencia_placa_provisional',
          'evidencia_autorizacion_pago_dgii'
        )
        and not exists (
          select 1
          from public.sale_document_policies other_policy
          join public.sale_document_policy_requirements other_requirement
            on other_requirement.dealer_id = other_policy.dealer_id
           and other_requirement.policy_id = other_policy.id
          where other_policy.dealer_id = p_dealer_id
            and other_policy.status = 'active'
            and other_policy.modality = any(v_modalities)
            and other_requirement.stage = p_stage
            and other_requirement.document_code = v_code
            and not exists (
              select 1 from public.sale_document_exceptions other_exception
              where other_exception.dealer_id = p_dealer_id
                and other_exception.sale_order_id = p_order_id
                and other_exception.policy_id = other_policy.id
                and other_exception.stage = p_stage
                and other_exception.document_code = v_code
            )
        )
        and not exists (
          select 1
          from public.document_templates dt
          where dt.status = 'active'
            and ((dt.scope = 'dealer' and dt.dealer_id = p_dealer_id) or (dt.scope = 'global' and dt.dealer_id is null))
            and dt.code = v_code
            and coalesce(dt.rules->>'stage', '') = p_stage
            and coalesce((dt.rules->>'disabled')::boolean, false) = false
            and public.document_rule_applies(dt.process_code, dt.rules, v_ctx)
        )
    ) then
      v_waived := array_append(v_waived, v_code);
    end if;
  end loop;

  v_missing := array(select code from unnest(v_missing) as missing(code) where not (code = any(v_waived)));
  if cardinality(v_waived) > 0 then
    v_result := jsonb_set(v_result, '{missing_codes}', to_jsonb(v_missing), true);
    if cardinality(v_missing) = 0 then
      v_result := jsonb_set(v_result, '{allowed}', 'true'::jsonb, true);
      v_result := jsonb_set(v_result, '{message}', 'null'::jsonb, true);
    else
      v_result := jsonb_set(
        v_result,
        '{message}',
        to_jsonb(format('Faltan documentos obligatorios para avanzar la etapa (%s): %s.', p_stage, array_to_string(v_missing, ', '))),
        true
      );
    end if;
  end if;
  return v_result;
end;
$function$;

create or replace function public.grant_sale_document_exception(
  p_dealer_id uuid,
  p_actor_profile_id uuid,
  p_sale_order_id uuid,
  p_stage text,
  p_document_code text,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_ctx jsonb;
  v_modality text;
  v_modalities text[];
  v_policy public.sale_document_policies%rowtype;
  v_exception_id uuid;
  v_validation jsonb;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only trusted server flow may grant sale document exceptions' using errcode = '42501';
  end if;
  if p_stage is null or p_stage not in ('before_confirm', 'before_invoice', 'before_delivery')
    or p_document_code is null or btrim(p_document_code) = ''
    or p_reason is null or length(btrim(p_reason)) not between 3 and 1000 then
    raise exception 'Etapa, requisito y motivo de excepción válidos son obligatorios.' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = p_actor_profile_id and p.dealer_id = p_dealer_id and p.is_active
      and p.role::text in ('owner', 'admin', 'manager')
  ) then
    raise exception 'Solo gerencia activa del mismo dealer puede conceder excepciones.' using errcode = '42501';
  end if;

  v_ctx := public.resolve_sale_operation_context(p_sale_order_id, p_dealer_id);
  if v_ctx = '{}'::jsonb then
    raise exception 'La orden no existe para este dealer.' using errcode = '42501';
  end if;
  v_modality := case coalesce(v_ctx->>'payment_mode', 'bank')
    when 'cash' then 'bank_cash'
    when 'internal_financing' then 'financing'
    else 'bank'
  end;
  v_modalities := array[v_modality];
  if coalesce((v_ctx->>'has_internal_additional')::boolean, false) then
    v_modalities := array_append(v_modalities, 'bank_additional');
  end if;

  if p_document_code in (
    'autorizacion_incautar_vehiculo',
    'autorizacion_venta_entrega_voluntaria',
    'contrato_venta_blanco',
    'evidencia_aprobacion_bancaria',
    'evidencia_comprobante_deposito',
    'evidencia_placa_provisional',
    'evidencia_autorizacion_pago_dgii'
  ) then
    raise exception 'Este control documental no admite excepciones de política.' using errcode = '23514';
  end if;

  select p.* into v_policy
  from public.sale_document_policies p
  join public.sale_document_policy_requirements r
    on r.dealer_id = p.dealer_id and r.policy_id = p.id
   and r.stage = p_stage and r.document_code = p_document_code
  where p.dealer_id = p_dealer_id
    and p.status = 'active'
    and p.modality = any(v_modalities)
  order by array_position(v_modalities, p.modality)
  limit 1;
  if not found then
    raise exception 'No existe un requisito de política activa aplicable a esta venta, etapa y modalidad.' using errcode = '23514';
  end if;

  if exists (
    select 1 from public.document_templates dt
    where dt.status = 'active'
      and ((dt.scope = 'dealer' and dt.dealer_id = p_dealer_id) or (dt.scope = 'global' and dt.dealer_id is null))
      and dt.code = p_document_code
      and coalesce(dt.rules->>'stage', '') = p_stage
      and coalesce((dt.rules->>'disabled')::boolean, false) = false
      and public.document_rule_applies(dt.process_code, dt.rules, v_ctx)
  ) then
    raise exception 'No se puede exceptuar un requisito también bloqueado por el catálogo vigente.' using errcode = '23514';
  end if;

  v_validation := public.validate_sale_order_documents_without_exceptions(p_sale_order_id, p_dealer_id, p_stage);
  if not (p_document_code = any(array(
    select jsonb_array_elements_text(coalesce(v_validation->'missing_codes', '[]'::jsonb))
  ))) then
    raise exception 'El requisito no está bloqueando actualmente esta etapa.' using errcode = '23514';
  end if;

  insert into public.sale_document_exceptions (
    dealer_id, sale_order_id, modality, policy_id, stage, document_code, reason, actor_profile_id
  )
  values (
    p_dealer_id, p_sale_order_id, v_policy.modality, v_policy.id, p_stage, p_document_code,
    btrim(p_reason), p_actor_profile_id
  )
  on conflict (dealer_id, sale_order_id, policy_id, stage, document_code) do nothing
  returning id into v_exception_id;

  if v_exception_id is null then
    select e.id into v_exception_id from public.sale_document_exceptions e
    where e.dealer_id = p_dealer_id and e.sale_order_id = p_sale_order_id
      and e.policy_id = v_policy.id and e.stage = p_stage and e.document_code = p_document_code;
  else
    insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
    values (
      p_dealer_id, p_actor_profile_id, 'custom', 'sale_document_exception', v_exception_id::text,
      jsonb_build_object(
        'sale_order_id', p_sale_order_id, 'modality', v_policy.modality,
        'policy_id', v_policy.id, 'stage', p_stage, 'document_code', p_document_code,
        'reason', btrim(p_reason), 'created_at', now()
      )
    );
  end if;
  return v_exception_id;
end;
$function$;

revoke all on function public.validate_sale_order_documents(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.validate_sale_order_documents(uuid, uuid, text) to service_role;
revoke all on function public.grant_sale_document_exception(uuid, uuid, uuid, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.grant_sale_document_exception(uuid, uuid, uuid, text, text, text) to service_role;
