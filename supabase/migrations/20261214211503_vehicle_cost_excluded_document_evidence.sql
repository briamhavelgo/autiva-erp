create or replace function public.validate_vehicle_cost_component(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_component_id uuid,
  p_vehicle_id uuid,
  p_payment_channel text default 'accounts_payable',
  p_cash_box_id uuid default null,
  p_bank_account_id uuid default null,
  p_supplier_tax_document_id uuid default null,
  p_already_posted boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_document public.supplier_tax_documents%rowtype;
  v_component public.vehicle_cost_components%rowtype;
  v_link_error text;
  v_result jsonb;
  v_updated_component integer;
begin
  if auth.role() <> 'service_role' then
    return public._validate_vehicle_cost_component_task1(
      p_dealer_id, p_actor_id, p_component_id, p_vehicle_id, p_payment_channel,
      p_cash_box_id, p_bank_account_id, p_supplier_tax_document_id, p_already_posted
    );
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );

  if p_supplier_tax_document_id is not null then
    select * into v_document
    from public.supplier_tax_documents d
    where d.id = p_supplier_tax_document_id and d.dealer_id = p_dealer_id
    for update;
  end if;

  perform c.id
  from public.vehicle_cost_components c
  where c.dealer_id = p_dealer_id
    and (c.id = p_component_id or (
      p_supplier_tax_document_id is not null
      and c.supplier_tax_document_id = p_supplier_tax_document_id
    ))
  order by c.id
  for update;

  select * into v_component
  from public.vehicle_cost_components c
  where c.dealer_id = p_dealer_id
    and c.id = p_component_id
    and c.vehicle_id = p_vehicle_id;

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

  if p_supplier_tax_document_id is null and exists (
    select 1
    from public.accounting_event_outbox o
    where o.dealer_id = p_dealer_id
      and o.source_type in ('vehicle_cost_component', 'vehicle_cost_cogs_adjustment')
      and o.source_id = p_component_id
      and o.status = 'superseded'
  ) then
    raise exception 'El evento de costo fue superseded; vincula una factura 606 elegible para continuar.'
      using errcode = '23514';
  end if;

  if p_supplier_tax_document_id is not null then
    v_link_error := private.vehicle_cost_supplier_document_link_guard(
      p_dealer_id, p_component_id, p_supplier_tax_document_id
    );
    if v_link_error is not null then
      raise exception '%', v_link_error using errcode = '23514';
    end if;

    update public.accounting_event_outbox o
    set status = 'superseded', updated_at = now()
    where o.dealer_id = p_dealer_id
      and o.source_type in ('vehicle_cost_component', 'vehicle_cost_cogs_adjustment')
      and o.source_id = p_component_id
      and o.status in ('pending', 'failed')
      and o.processed_entry_id is null;
  elsif v_component.validation_status = 'validated'
        and v_component.accounting_status = 'failed' then
    raise exception 'Solo se puede corregir un costo failed mediante una factura 606 elegible.'
      using errcode = '23514';
  end if;

  if v_component.validation_status = 'validated' then
    if v_component.accounting_status <> 'failed'
       or p_supplier_tax_document_id is null
       or v_component.journal_entry_id is not null then
      return public._validate_vehicle_cost_component_task1(
        p_dealer_id, p_actor_id, p_component_id, p_vehicle_id, p_payment_channel,
        p_cash_box_id, p_bank_account_id, p_supplier_tax_document_id, p_already_posted
      );
    end if;

    insert into private.vehicle_cost_component_remediation_capabilities (
      backend_pid, transaction_id, dealer_id, component_id, operation
    ) values (
      pg_catalog.pg_backend_pid(), pg_catalog.txid_current(), p_dealer_id,
      p_component_id, 'remediate_failed_supplier_document'
    );
    update public.vehicle_cost_components
    set validation_status = 'pending',
        accounting_status = 'pending',
        journal_entry_id = null,
        supplier_tax_document_id = null
    where dealer_id = p_dealer_id and id = p_component_id
      and validation_status = 'validated' and accounting_status = 'failed'
      and journal_entry_id is null;
    get diagnostics v_updated_component = row_count;
    delete from private.vehicle_cost_component_remediation_capabilities c
    where c.backend_pid = pg_catalog.pg_backend_pid()
      and c.transaction_id = pg_catalog.txid_current()
      and c.dealer_id = p_dealer_id
      and c.component_id = p_component_id
      and c.operation = 'remediate_failed_supplier_document';
    if v_updated_component <> 1 then
      raise exception 'El componente failed cambió durante la remediación.'
        using errcode = '40001';
    end if;
  end if;

  v_result := public._validate_vehicle_cost_component_task1(
    p_dealer_id, p_actor_id, p_component_id, p_vehicle_id, p_payment_channel,
    p_cash_box_id, p_bank_account_id, p_supplier_tax_document_id, p_already_posted
  );

  if p_supplier_tax_document_id is not null
     and v_result->>'accounting_status' = 'excluded' then
    insert into private.vehicle_cost_supplier_document_allocations (
      dealer_id, component_id, document_id, amount, currency, base_amount
    )
    select c.dealer_id, c.id, p_supplier_tax_document_id,
           c.amount, c.currency, c.base_amount
    from public.vehicle_cost_components c
    where c.dealer_id = p_dealer_id
      and c.id = p_component_id
      and c.supplier_tax_document_id = p_supplier_tax_document_id
    on conflict do nothing;

    if not exists (
      select 1
      from private.vehicle_cost_supplier_document_allocations a
      join public.vehicle_cost_components c
        on c.dealer_id = a.dealer_id and c.id = a.component_id
      where a.dealer_id = p_dealer_id
        and a.component_id = p_component_id
        and a.document_id = p_supplier_tax_document_id
        and a.amount = c.amount
        and a.currency = c.currency
        and a.base_amount = c.base_amount
        and c.supplier_tax_document_id = p_supplier_tax_document_id
    ) then
      raise exception 'La evidencia privada de asignación existente no concuerda con el componente.'
        using errcode = '23514';
    end if;
  end if;

  return v_result;
end;
$function$;
