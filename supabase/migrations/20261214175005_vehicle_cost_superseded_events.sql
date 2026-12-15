-- Keep terminal history non-processable, without treating it as pending or failed.
alter table public.accounting_event_outbox
  drop constraint accounting_event_outbox_status_check;
alter table public.accounting_event_outbox
  add constraint accounting_event_outbox_status_check
  check (status in ('pending', 'processed', 'failed', 'superseded'));
create or replace function public.process_accounting_event(p_outbox_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event public.accounting_event_outbox%rowtype;
  v_locked_event public.accounting_event_outbox%rowtype;
  v_dealer_id uuid;
  v_entry uuid;
  v_source_active boolean;
begin
  select e.dealer_id into v_dealer_id
  from public.accounting_event_outbox e
  where e.id = p_outbox_id;
  if not found then
    raise exception 'Evento contable no encontrado.' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );

  select * into v_event
  from public.accounting_event_outbox e
  where e.id = p_outbox_id;
  if not found then
    raise exception 'Evento contable no encontrado.' using errcode = '22023';
  end if;
  if v_event.dealer_id is distinct from v_dealer_id then
    raise exception 'El evento cambió de dealer durante la contabilización; reintenta la operación'
      using errcode = '40001';
  end if;

  v_source_active := null;
  if v_event.source_type in ('invoice_revenue', 'invoice_cost') then
    select i.status <> 'cancelled' into v_source_active
    from public.invoices i
    where i.id = v_event.source_id and i.dealer_id = v_event.dealer_id
    for share;
    if not found then v_source_active := false; end if;
  elsif v_event.source_type = 'payment_collection' then
    select p.record_status = 'active' into v_source_active
    from public.payments p
    where p.id = v_event.source_id and p.dealer_id = v_event.dealer_id
    for share;
    if not found then v_source_active := false; end if;
  elsif v_event.source_type = 'payment_supplier'
    and v_event.event_type = 'supplier_payment_withholding' then
    select p.record_status = 'active' and p.method <> 'advance' and p.payable_id is not null
      into v_source_active
    from public.payments p
    where p.id = v_event.source_id and p.dealer_id = v_event.dealer_id
    for share;
    if not found then v_source_active := false; end if;
  elsif v_event.source_type = 'supplier_tax_document' then
    select d.record_status = 'active' into v_source_active
    from public.supplier_tax_documents d
    where d.id = v_event.source_id and d.dealer_id = v_event.dealer_id
    for share;
    if not found then v_source_active := false; end if;
  elsif v_event.source_type = 'consignment_settlement_payment' then
    select p.status = 'active' into v_source_active
    from public.consignment_settlement_payments p
    where p.id = v_event.source_id and p.dealer_id = v_event.dealer_id
    for share;
    if not found then v_source_active := false; end if;
  elsif v_event.source_type = 'commission_paid' then
    select exists (
      select 1 from public.commissions c
      where c.dealer_id = v_event.dealer_id
        and c.status = 'paid'
        and (c.payment_source_id = v_event.source_id or (c.payment_source_id is null and c.id = v_event.source_id))
    ) into v_source_active;
  end if;

  select * into v_locked_event
  from public.accounting_event_outbox e
  where e.id = p_outbox_id
  for update;
  if not found then
    raise exception 'Evento contable no encontrado.' using errcode = '22023';
  end if;
  if v_locked_event.dealer_id is distinct from v_event.dealer_id
    or v_locked_event.event_type is distinct from v_event.event_type
    or v_locked_event.source_type is distinct from v_event.source_type
    or v_locked_event.source_id is distinct from v_event.source_id
  then
    raise exception 'El origen del evento cambió durante la contabilización; reintenta la operación'
      using errcode = '40001';
  end if;
  v_event := v_locked_event;

  if v_event.status in ('superseded', 'processed') then
    return v_event.processed_entry_id;
  end if;

  begin
    if v_event.event_type <> 'source_reversal' and v_source_active is false then
      raise exception 'No se contabiliza un origen anulado o inexistente.' using errcode = '23514';
    end if;

    if v_event.event_type = 'source_reversal' then
      v_entry := public.reverse_accounting_source(
        v_event.dealer_id, v_event.source_type, v_event.source_id, v_event.entry_date,
        coalesce(v_event.description, 'Anulación: ' || coalesce(v_event.source_type, ''))
      );
    else
      v_entry := public.post_accounting_event(
        v_event.dealer_id, null, v_event.event_type, v_event.source_type,
        v_event.source_id, v_event.entry_date, v_event.description, v_event.amounts,
        v_event.currency, v_event.exchange_rate, v_event.metadata,
        v_event.sale_order_id, v_event.invoice_id, v_event.vehicle_id, v_event.customer_id
      );
    end if;
    update public.accounting_event_outbox
    set status = 'processed', attempts = attempts + 1, last_error = null,
        processed_entry_id = v_entry, updated_at = now()
    where id = p_outbox_id;
    return v_entry;
  exception when others then
    update public.accounting_event_outbox
    set status = 'failed', attempts = attempts + 1, last_error = sqlerrm, updated_at = now()
    where id = p_outbox_id;
    return null;
  end;
end;
$function$;
revoke all on function public.process_accounting_event(uuid) from public, anon, authenticated;
grant execute on function public.process_accounting_event(uuid) to service_role;
create or replace function public.retry_accounting_event(p_outbox_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_dealer_id uuid;
begin
  select e.dealer_id into v_dealer_id
  from public.accounting_event_outbox e
  where e.id = p_outbox_id;
  if not found then
    return;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );

  update public.accounting_event_outbox
  set status = 'pending', last_error = null, updated_at = now()
  where id = p_outbox_id and dealer_id = v_dealer_id
    and status in ('failed', 'pending');
end;
$function$;
revoke all on function public.retry_accounting_event(uuid) from public, anon, authenticated;
grant execute on function public.retry_accounting_event(uuid) to service_role;

-- Recovery keeps the effective PR280 behavior: :posting lock and status='failed' filter only.

create table private.vehicle_cost_component_remediation_capabilities (
  backend_pid integer not null,
  transaction_id bigint not null,
  dealer_id uuid not null,
  component_id uuid not null,
  operation text not null check (operation = 'remediate_failed_supplier_document'),
  primary key (backend_pid, transaction_id, dealer_id, component_id, operation)
);
-- #16 must add its own operation/consumer; this capability authorizes only failed-cost remediation.
revoke all on table private.vehicle_cost_component_remediation_capabilities
  from public, anon, authenticated, service_role;

create or replace function public.guard_validated_cost_component()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_capability boolean;
begin
  if old.validation_status = 'validated' then
    if tg_op = 'DELETE' then
      raise exception 'Un componente de costo validado es inmutable; agrega un ajuste.' using errcode = '23514';
    end if;
    delete from private.vehicle_cost_component_remediation_capabilities c
    where c.backend_pid = pg_catalog.pg_backend_pid()
      and c.transaction_id = pg_catalog.txid_current()
      and c.dealer_id = old.dealer_id
      and c.component_id = old.id
      and c.operation = 'remediate_failed_supplier_document'
    returning true into v_capability;
    if not coalesce(v_capability, false) then
      raise exception 'Un componente de costo validado es inmutable; agrega un ajuste.' using errcode = '23514';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;
revoke all on function public.guard_validated_cost_component()
  from public, anon, authenticated, service_role;

alter function public.validate_vehicle_cost_component(
  uuid, uuid, uuid, uuid, text, uuid, uuid, uuid, boolean
) rename to _validate_vehicle_cost_component_task1;
revoke all on function public._validate_vehicle_cost_component_task1(
  uuid, uuid, uuid, uuid, text, uuid, uuid, uuid, boolean
) from public, anon, authenticated, service_role;

create function public.validate_vehicle_cost_component(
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
  v_expected_cost_event text;
  v_result jsonb;
  v_fenced_cost integer;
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

  v_expected_cost_event := case
    when v_component.capitalization = 'capitalize' then 'vehicle_cost_capitalized'
    when v_component.capitalization = 'expense' then 'vehicle_cost_expensed'
    else null
  end;
  if p_supplier_tax_document_id is not null then
    if v_component.supplier_tax_document_id is not null
       and v_component.supplier_tax_document_id is distinct from p_supplier_tax_document_id then
      raise exception 'El vínculo existente debe resolverse antes de cambiar o quitar la factura 606.'
        using errcode = '23514';
    end if;
    if v_component.journal_entry_id is not null
       or v_component.accounting_status not in ('pending', 'failed')
       or exists (
         select 1
         from public.journal_entries e
         where e.dealer_id = p_dealer_id
           and e.source_id = p_component_id
           and e.source_type in ('vehicle_cost_component', 'vehicle_cost_cogs_adjustment')
       )
       or exists (
         select 1
         from public.accounting_event_outbox o
         where o.dealer_id = p_dealer_id
           and o.source_type = 'vehicle_cost_component'
           and o.source_id = p_component_id
           and (o.event_type is distinct from v_expected_cost_event
             or o.status not in ('pending', 'failed', 'superseded')
             or o.processed_entry_id is not null)
       )
       or exists (
         select 1
         from public.accounting_event_outbox o
         where o.dealer_id = p_dealer_id
           and o.source_type = 'vehicle_cost_cogs_adjustment'
           and o.source_id = p_component_id
           and (o.event_type <> 'cost_of_sale'
             or o.status not in ('pending', 'failed', 'superseded')
             or o.processed_entry_id is not null)
       ) then
      raise exception 'El costo o ajuste COGS tiene asiento o estado propio no elegible para vincularse.'
        using errcode = '23514';
    end if;

    if v_component.accounting_status = 'failed'
       and v_expected_cost_event is not null
       and not exists (
         select 1
         from public.accounting_event_outbox o
         where o.dealer_id = p_dealer_id
           and o.event_type = v_expected_cost_event
           and o.source_type = 'vehicle_cost_component'
           and o.source_id = p_component_id
           and o.status in ('pending', 'failed', 'superseded')
           and o.processed_entry_id is null
       ) then
      raise exception 'El costo failed no conserva un outbox propio verificable.'
        using errcode = '23514';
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
  return v_result;
end;
$function$;

revoke all on function public.validate_vehicle_cost_component(
  uuid, uuid, uuid, uuid, text, uuid, uuid, uuid, boolean
) from public, anon, authenticated;
grant execute on function public.validate_vehicle_cost_component(
  uuid, uuid, uuid, uuid, text, uuid, uuid, uuid, boolean
) to service_role;
