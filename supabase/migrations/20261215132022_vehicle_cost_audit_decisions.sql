create function public.decide_vehicle_cost_component(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_component_id uuid,
  p_vehicle_id uuid,
  p_payment_channel text,
  p_cash_box_id uuid,
  p_bank_account_id uuid,
  p_supplier_tax_document_id uuid,
  p_already_posted boolean,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_before public.vehicle_cost_components%rowtype;
  v_after public.vehicle_cost_components%rowtype;
  v_result jsonb;
  v_decision text;
  v_reason text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Solo el servidor puede registrar decisiones de costos de vehículos.'
      using errcode = '42501';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );

  if p_supplier_tax_document_id is not null then
    perform d.id
    from public.supplier_tax_documents d
    where d.dealer_id = p_dealer_id
      and d.id = p_supplier_tax_document_id
    for update;
  end if;

  perform c.id
  from public.vehicle_cost_components c
  where c.dealer_id = p_dealer_id
    and (
      c.id = p_component_id
      or (
        p_supplier_tax_document_id is not null
        and c.supplier_tax_document_id = p_supplier_tax_document_id
      )
    )
  order by c.id
  for update;

  perform o.id
  from public.accounting_event_outbox o
  where o.dealer_id = p_dealer_id
    and (
      (p_supplier_tax_document_id is not null
        and o.event_type = 'purchase_credit'
        and o.source_type = 'supplier_tax_document'
        and o.source_id = p_supplier_tax_document_id)
      or (o.source_type in ('vehicle_cost_component', 'vehicle_cost_cogs_adjustment')
        and o.source_id = p_component_id)
    )
  order by o.id
  for update;

  select c.* into v_before
  from public.vehicle_cost_components c
  where c.dealer_id = p_dealer_id
    and c.id = p_component_id
    and c.vehicle_id = p_vehicle_id;

  v_reason := pg_catalog.regexp_replace(
    coalesce(p_reason, ''),
    '^[[:space:]]+|[[:space:]]+$',
    '',
    'g'
  );

  if (
       v_before.id is not null
       and (v_before.capitalization = 'exclude' or coalesce(v_before.base_amount, 0) <= 0)
     )
     or (p_already_posted and p_supplier_tax_document_id is null) then
    if v_reason = '' then
      raise exception 'El motivo de la decisión es obligatorio.'
        using errcode = '23514';
    end if;
  end if;

  v_result := public.validate_vehicle_cost_component(
    p_dealer_id,
    p_actor_id,
    p_component_id,
    p_vehicle_id,
    p_payment_channel,
    p_cash_box_id,
    p_bank_account_id,
    p_supplier_tax_document_id,
    p_already_posted
  );

  select c.* into v_after
  from public.vehicle_cost_components c
  where c.dealer_id = p_dealer_id
    and c.id = p_component_id
    and c.vehicle_id = p_vehicle_id;

  v_decision := case
    when v_after.accounting_status = 'excluded' then 'exclude'
    when p_already_posted or p_supplier_tax_document_id is not null then 'already_posted'
    else 'validate'
  end;

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    p_dealer_id,
    p_actor_id,
    'update',
    'vehicle_cost_component',
    p_component_id::text,
    pg_catalog.jsonb_build_object(
      'decision', v_decision,
      'reason', v_reason,
      'vehicle_id', p_vehicle_id,
      'supplier_tax_document_id', coalesce(p_supplier_tax_document_id, v_after.supplier_tax_document_id),
      'validation_status_before', v_before.validation_status,
      'validation_status_after', v_after.validation_status,
      'accounting_status_before', v_before.accounting_status,
      'accounting_status_after', v_after.accounting_status
    )
  );

  return v_result;
end;
$function$;

revoke all on function public.decide_vehicle_cost_component(
  uuid, uuid, uuid, uuid, text, uuid, uuid, uuid, boolean, text
) from public, anon, authenticated;
grant execute on function public.decide_vehicle_cost_component(
  uuid, uuid, uuid, uuid, text, uuid, uuid, uuid, boolean, text
) to service_role;

revoke all on function public.validate_vehicle_cost_component(
  uuid, uuid, uuid, uuid, text, uuid, uuid, uuid, boolean
) from public, anon, authenticated, service_role;
