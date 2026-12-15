-- Acquire the dealer posting lock before taking row locks used by accounting callers.

create or replace function public.post_manual_transaction(
  p_transaction_id uuid,
  p_counterparty_account_id uuid,
  p_exchange_rate numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_transaction public.transactions%rowtype;
  v_dealer_id uuid;
  v_account_id uuid;
  v_entry_id uuid;
  v_rate numeric;
  v_role text;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may post manual transactions' using errcode = '42501';
  end if;

  select t.dealer_id into v_dealer_id
  from public.transactions t
  where t.id = p_transaction_id;
  if not found then
    raise exception 'El movimiento no existe' using errcode = 'P0002';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );

  select * into v_transaction
  from public.transactions t
  where t.id = p_transaction_id
  for update;
  if not found then
    raise exception 'El movimiento no existe' using errcode = 'P0002';
  end if;
  if v_transaction.dealer_id is distinct from v_dealer_id then
    raise exception 'El movimiento cambió de dealer durante la contabilización; reintenta la operación'
      using errcode = '40001';
  end if;

  select e.id into v_entry_id
  from public.journal_entries e
  where e.dealer_id = v_transaction.dealer_id
    and e.source_type = 'manual_transaction'
    and e.source_id = v_transaction.id
    and e.reversal_of is null;
  if v_entry_id is not null then
    return v_entry_id;
  end if;

  if p_counterparty_account_id is not null then
    update public.transactions
    set counterparty_account_id = p_counterparty_account_id
    where id = v_transaction.id and dealer_id = v_transaction.dealer_id
    returning * into v_transaction;
  end if;
  if v_transaction.record_status <> 'active' then
    raise exception 'No se puede contabilizar un movimiento anulado' using errcode = '23514';
  end if;
  if v_transaction.origin_type not in ('legacy', 'manual', 'audit_adjustment') then
    raise exception 'Solo se contabilizan movimientos manuales o ajustes de arqueo' using errcode = '23514';
  end if;
  if v_transaction.counterparty_account_id is null then
    raise exception 'Configure una cuenta de contrapartida para contabilizar el movimiento' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.accounting_periods p
    where p.dealer_id = v_transaction.dealer_id and p.status = 'open'
      and p.starts_on <= v_transaction.date and p.ends_on >= v_transaction.date
  ) then
    raise exception 'No hay un período contable abierto para la fecha del movimiento' using errcode = '23514';
  end if;

  if v_transaction.bank_account_id is not null then
    select b.accounting_account_id into v_account_id
    from public.bank_accounts b
    where b.id = v_transaction.bank_account_id and b.dealer_id = v_transaction.dealer_id;
    v_role := 'bank';
  else
    select c.accounting_account_id into v_account_id
    from public.cash_boxes c
    where c.id = v_transaction.cash_box_id and c.dealer_id = v_transaction.dealer_id;
    v_role := 'cash';
  end if;
  if v_account_id is null then
    select r.account_id into v_account_id
    from public.accounting_posting_rules r
    where r.dealer_id = v_transaction.dealer_id
      and r.event_type = 'transfer' and r.role = v_role;
  end if;
  if v_account_id is null then
    raise exception 'Configure la cuenta contable del banco/caja o una regla contable genérica' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.accounting_accounts a
    where a.dealer_id = v_transaction.dealer_id and a.id = v_account_id
      and a.is_active and a.is_postable
  ) or not exists (
    select 1 from public.accounting_accounts a
    where a.dealer_id = v_transaction.dealer_id
      and a.id = v_transaction.counterparty_account_id and a.is_active and a.is_postable
  ) then
    raise exception 'El movimiento usa una cuenta contable inactiva o no imputable' using errcode = '23514';
  end if;
  if p_exchange_rate is not null and p_exchange_rate <= 0 then
    raise exception 'Indica una tasa USD positiva para la fecha del movimiento' using errcode = '23514';
  end if;
  if v_transaction.currency = 'USD' then
    v_rate := coalesce(p_exchange_rate, v_transaction.exchange_rate);
    if v_rate is null or v_rate <= 0 then
      raise exception 'Indica una tasa USD positiva para la fecha del movimiento antes de contabilizarlo' using errcode = '23514';
    end if;
    if v_transaction.exchange_rate is distinct from v_rate then
      update public.transactions
      set exchange_rate = v_rate
      where id = v_transaction.id and dealer_id = v_transaction.dealer_id
      returning exchange_rate into v_rate;
      if not found or v_rate is null or v_rate <= 0 then
        raise exception 'Indica una tasa USD positiva para la fecha del movimiento antes de contabilizarlo' using errcode = '23514';
      end if;
      v_transaction.exchange_rate := v_rate;
    end if;
  else
    if p_exchange_rate is not null then
      raise exception 'La tasa USD solo aplica a movimientos en dólares' using errcode = '23514';
    end if;
    v_rate := 1;
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, source_type, source_id, created_by
  ) values (
    v_transaction.dealer_id, v_transaction.date,
    coalesce(nullif(v_transaction.note, ''), 'Movimiento manual'),
    'manual_transaction', v_transaction.id, v_transaction.created_by
  ) returning id into v_entry_id;

  insert into public.journal_lines (
    dealer_id, entry_id, account_id, debit, credit, currency,
    base_debit, base_credit, exchange_rate, memo
  ) values
  (
    v_transaction.dealer_id, v_entry_id, v_account_id,
    case when v_transaction.type = 'income' then v_transaction.amount else 0 end,
    case when v_transaction.type = 'expense' then v_transaction.amount else 0 end,
    v_transaction.currency,
    case when v_transaction.type = 'income' then round(v_transaction.amount * v_rate, 2) else 0 end,
    case when v_transaction.type = 'expense' then round(v_transaction.amount * v_rate, 2) else 0 end,
    case when v_transaction.currency = 'USD' then v_rate else null end, v_transaction.note
  ),
  (
    v_transaction.dealer_id, v_entry_id, v_transaction.counterparty_account_id,
    case when v_transaction.type = 'expense' then v_transaction.amount else 0 end,
    case when v_transaction.type = 'income' then v_transaction.amount else 0 end,
    v_transaction.currency,
    case when v_transaction.type = 'expense' then round(v_transaction.amount * v_rate, 2) else 0 end,
    case when v_transaction.type = 'income' then round(v_transaction.amount * v_rate, 2) else 0 end,
    case when v_transaction.currency = 'USD' then v_rate else null end, v_transaction.note
  );
  perform public.post_journal_entry(v_entry_id);
  return v_entry_id;
end;
$function$;

create or replace function public.post_manual_transaction(
  p_transaction_id uuid,
  p_counterparty_account_id uuid
)
returns uuid
language sql
security definer
set search_path = ''
as $function$
  select public.post_manual_transaction(
    p_transaction_id, p_counterparty_account_id, null::numeric
  );
$function$;

revoke all on function public.post_manual_transaction(uuid, uuid, numeric) from public, anon, authenticated;
grant execute on function public.post_manual_transaction(uuid, uuid, numeric) to service_role;
revoke all on function public.post_manual_transaction(uuid, uuid) from public, anon, authenticated;
grant execute on function public.post_manual_transaction(uuid, uuid) to service_role;

-- Payment request execution takes request and bank rows before invoking manual posting.
create or replace function public.execute_payment_request(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_request_id uuid,
  p_method text,
  p_payment_date date default current_date,
  p_bank_account_id uuid default null,
  p_reference text default null,
  p_exchange_rate numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_req public.payment_requests%rowtype;
  v_bank public.bank_accounts%rowtype;
  v_concept public.transaction_concepts%rowtype;
  v_dealer_id uuid;
  v_bank_id uuid;
  v_ref text := nullif(btrim(coalesce(p_reference, '')), '');
  v_date date := coalesce(p_payment_date, current_date);
  v_rate numeric(14, 6);
  v_payment_id uuid;
  v_advance_id uuid;
  v_tx_id uuid;
  v_post_account_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may execute payment requests' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  if p_method not in ('transfer', 'check') then
    raise exception 'Método de ejecución inválido; usa transferencia o cheque' using errcode = '22023';
  end if;
  if p_method = 'check' and v_ref is null then
    raise exception 'Indica el número de cheque en la referencia' using errcode = '22023';
  end if;

  select r.dealer_id into v_dealer_id
  from public.payment_requests r
  where r.id = p_request_id;
  if not found or v_dealer_id is distinct from p_dealer_id then
    raise exception 'La solicitud de pago no existe' using errcode = 'P0002';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );

  select * into v_req
  from public.payment_requests r
  where r.id = p_request_id and r.dealer_id = v_dealer_id
  for update;
  if not found then
    raise exception 'La solicitud de pago no existe' using errcode = 'P0002';
  end if;
  if v_req.dealer_id is distinct from v_dealer_id
    or v_req.dealer_id is distinct from p_dealer_id
  then
    raise exception 'La solicitud cambió de dealer durante la ejecución; reintenta la operación'
      using errcode = '40001';
  end if;
  if v_req.status <> 'approved' then
    raise exception 'La solicitud debe estar aprobada antes de ejecutarse' using errcode = '23514';
  end if;
  if v_req.decided_by is null or v_req.decided_by = v_req.requested_by then
    raise exception 'La aprobación de la solicitud no cumple con la segregación de funciones' using errcode = '42501';
  end if;

  v_bank_id := coalesce(p_bank_account_id, v_req.bank_account_id);
  select * into v_bank
  from public.bank_accounts b
  where b.id = v_bank_id and b.dealer_id = v_dealer_id
  for update;
  if not found or not v_bank.is_active then
    raise exception 'La cuenta bancaria no existe o está inactiva' using errcode = '23514';
  end if;
  if v_bank.dealer_id is distinct from v_dealer_id then
    raise exception 'La cuenta bancaria cambió de dealer durante la ejecución; reintenta la operación'
      using errcode = '40001';
  end if;
  if v_bank.currency <> v_req.currency then
    raise exception 'La moneda de la cuenta bancaria no coincide con la solicitud' using errcode = '23514';
  end if;

  v_rate := coalesce(p_exchange_rate, v_req.exchange_rate);
  if v_req.currency = 'USD' and (v_rate is null or v_rate <= 0) then
    raise exception 'Indica una tasa de cambio válida para ejecutar el pago en USD' using errcode = '22023';
  end if;

  perform set_config('autiva.payment_request_execution', 'true', true);

  if v_req.request_type = 'payable' then
    v_payment_id := gen_random_uuid();
    perform public.record_supplier_payable_payment(
      p_dealer_id,
      p_actor_id,
      v_payment_id,
      v_req.payable_id,
      v_req.amount,
      v_date,
      p_method,
      v_req.description,
      v_req.supplier_tax_document_id,
      case when v_req.supplier_tax_document_id is not null then 2::smallint else null end,
      case when v_req.supplier_tax_document_id is not null or v_req.currency = 'USD' then coalesce(v_rate, 1) else null end,
      v_req.itbis_retained,
      v_req.isr_retention_type,
      v_req.isr_retained,
      null,
      v_bank.id,
      v_ref
    );
    select pm.transaction_id into v_tx_id from public.payments pm where pm.id = v_payment_id;
  elsif v_req.request_type = 'advance' then
    v_advance_id := gen_random_uuid();
    perform public.record_supplier_advance(
      p_dealer_id,
      p_actor_id,
      v_advance_id,
      v_req.supplier_id,
      v_req.amount,
      v_date,
      p_method,
      v_req.description,
      case when v_req.currency = 'USD' then v_rate else null end,
      null,
      v_bank.id,
      v_ref
    );
    select sa.transaction_id into v_tx_id from public.supplier_advances sa where sa.id = v_advance_id;
  else
    insert into public.transactions (
      dealer_id, bank_account_id, type, document_kind, amount, currency, date,
      counterparty, concept_id, counterparty_account_id,
      document_number, reference, exchange_rate, origin_type, note, created_by
    ) values (
      p_dealer_id, v_bank.id, 'expense', p_method, v_req.amount, v_req.currency, v_date,
      v_req.beneficiary_name, v_req.concept_id,
      case when v_req.concept_id is null then v_req.counterparty_account_id else null end,
      case when p_method = 'check' then v_ref else null end,
      v_ref,
      case when v_req.currency = 'USD' then v_rate else null end,
      'manual',
      v_req.description,
      p_actor_id
    )
    returning id into v_tx_id;

    if v_req.concept_id is not null then
      select * into v_concept from public.transaction_concepts c where c.id = v_req.concept_id;
      v_post_account_id := v_concept.account_id;
    else
      v_post_account_id := v_req.counterparty_account_id;
    end if;

    if v_post_account_id is not null then
      perform public.post_manual_transaction(v_tx_id, v_post_account_id);
    end if;
  end if;

  update public.payment_requests
  set status = 'paid',
      bank_account_id = v_bank.id,
      payment_method = p_method,
      payment_reference = v_ref,
      payment_date = v_date,
      paid_by = p_actor_id,
      paid_at = now(),
      payment_id = v_payment_id,
      transaction_id = v_tx_id,
      supplier_advance_id = v_advance_id
  where id = v_req.id and dealer_id = v_dealer_id;

  perform set_config('autiva.payment_request_execution', '', true);

  return jsonb_build_object(
    'request_id', v_req.id,
    'payment_id', v_payment_id,
    'transaction_id', v_tx_id,
    'supplier_advance_id', v_advance_id
  );
end;
$function$;

revoke all on function public.execute_payment_request(uuid, uuid, uuid, text, date, uuid, text, numeric)
  from public, anon, authenticated, service_role;
grant execute on function public.execute_payment_request(uuid, uuid, uuid, text, date, uuid, text, numeric)
  to service_role;

-- Read the tenant without locking, acquire its posting lock, then lock and revalidate the outbox row.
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

  if v_event.status = 'processed' and v_event.processed_entry_id is not null then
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

-- Resolve and validate the invoice tenant before locking its row through the existing implementation.
create or replace function public.cancel_invoice_transaction(
  p_dealer_id uuid,
  p_invoice_id uuid,
  p_actor uuid,
  p_cancellation_type smallint,
  p_notes text
)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_invoice_dealer_id uuid;
begin
  if p_cancellation_type is null or p_cancellation_type not between 1 and 10 then
    raise exception 'Tipo de anulación inválido' using errcode = 'check_violation';
  end if;

  select i.dealer_id into v_invoice_dealer_id
  from public.invoices i
  where i.id = p_invoice_id;
  if not found or v_invoice_dealer_id is distinct from p_dealer_id then
    raise exception 'Factura no encontrada' using errcode = 'no_data_found';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_invoice_dealer_id::text || ':posting', 0)
  );

  return public.cancel_invoice_transaction_unlocked(
    p_dealer_id, p_invoice_id, p_actor, p_cancellation_type, p_notes
  );
end;
$function$;
revoke all on function public.cancel_invoice_transaction(uuid, uuid, uuid, smallint, text)
  from public, anon, authenticated;
grant execute on function public.cancel_invoice_transaction(uuid, uuid, uuid, smallint, text)
  to service_role;

-- Keep recovery's SKIP LOCKED behavior, but lock known source rows before outbox rows.
create or replace function public.recover_failed_accounting_events(
  p_dealer_id uuid,
  p_limit integer default 25
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event_id uuid;
  v_locked_event_id uuid;
  v_source_type text;
  v_source_id uuid;
  v_event_type text;
  v_source_locked boolean;
  v_entry_id uuid;
  v_batch_limit integer := coalesce(p_limit, 25);
  v_failed_at_start integer;
  v_attempted integer := 0;
  v_recovered integer := 0;
  v_skipped_concurrent integer := 0;
  v_still_failed integer;
begin
  if p_dealer_id is null or not exists (
    select 1 from public.dealers where id = p_dealer_id
  ) then
    raise exception 'Concesionario no encontrado.' using errcode = '22023';
  end if;
  if v_batch_limit < 1 or v_batch_limit > 50 then
    raise exception 'El límite debe estar entre 1 y 50.' using errcode = '22023';
  end if;

  select count(*)::integer into v_failed_at_start
  from public.accounting_event_outbox
  where dealer_id = p_dealer_id and status = 'failed';

  if not pg_catalog.pg_try_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  ) then
    return jsonb_build_object(
      'failed_at_start', v_failed_at_start,
      'attempted', 0,
      'recovered', 0,
      'still_failed', v_failed_at_start,
      'not_attempted_limit', 0,
      'skipped_concurrent', v_failed_at_start,
      'batch_limit', v_batch_limit
    );
  end if;

  for v_event_id, v_source_type, v_source_id, v_event_type in
    select e.id, e.source_type, e.source_id, e.event_type
    from public.accounting_event_outbox e
    where e.dealer_id = p_dealer_id and e.status = 'failed'
    order by e.updated_at, e.created_at, e.id
  loop
    exit when v_attempted >= v_batch_limit;

    -- Match process_accounting_event's origin checks; skip a busy origin without holding its outbox row.
    if v_source_type in ('invoice_revenue', 'invoice_cost') then
      select true into v_source_locked
      from public.invoices i
      where i.id = v_source_id and i.dealer_id = p_dealer_id
      for share skip locked;
      if not found and exists (
        select 1 from public.invoices i
        where i.id = v_source_id and i.dealer_id = p_dealer_id
      ) then
        v_skipped_concurrent := v_skipped_concurrent + 1;
        continue;
      end if;
    elsif v_source_type = 'payment_collection'
      or (v_source_type = 'payment_supplier' and v_event_type = 'supplier_payment_withholding') then
      select true into v_source_locked
      from public.payments p
      where p.id = v_source_id and p.dealer_id = p_dealer_id
      for share skip locked;
      if not found and exists (
        select 1 from public.payments p
        where p.id = v_source_id and p.dealer_id = p_dealer_id
      ) then
        v_skipped_concurrent := v_skipped_concurrent + 1;
        continue;
      end if;
    elsif v_source_type = 'supplier_tax_document' then
      select true into v_source_locked
      from public.supplier_tax_documents d
      where d.id = v_source_id and d.dealer_id = p_dealer_id
      for share skip locked;
      if not found and exists (
        select 1 from public.supplier_tax_documents d
        where d.id = v_source_id and d.dealer_id = p_dealer_id
      ) then
        v_skipped_concurrent := v_skipped_concurrent + 1;
        continue;
      end if;
    elsif v_source_type = 'consignment_settlement_payment' then
      select true into v_source_locked
      from public.consignment_settlement_payments p
      where p.id = v_source_id and p.dealer_id = p_dealer_id
      for share skip locked;
      if not found and exists (
        select 1 from public.consignment_settlement_payments p
        where p.id = v_source_id and p.dealer_id = p_dealer_id
      ) then
        v_skipped_concurrent := v_skipped_concurrent + 1;
        continue;
      end if;
    end if;

    select e.id into v_locked_event_id
    from public.accounting_event_outbox e
    where e.id = v_event_id and e.dealer_id = p_dealer_id and e.status = 'failed'
    for update skip locked;
    if not found then
      v_skipped_concurrent := v_skipped_concurrent + 1;
      continue;
    end if;

    v_attempted := v_attempted + 1;
    v_entry_id := public.process_accounting_event(v_locked_event_id);
    if v_entry_id is not null then
      v_recovered := v_recovered + 1;
    end if;
  end loop;

  v_skipped_concurrent := greatest(
    v_skipped_concurrent,
    greatest(least(v_failed_at_start, v_batch_limit) - v_attempted, 0)
  );

  select count(*)::integer into v_still_failed
  from public.accounting_event_outbox
  where dealer_id = p_dealer_id and status = 'failed';

  return jsonb_build_object(
    'failed_at_start', v_failed_at_start,
    'attempted', v_attempted,
    'recovered', v_recovered,
    'still_failed', v_still_failed,
    'not_attempted_limit', greatest(v_failed_at_start - least(v_failed_at_start, v_batch_limit), 0),
    'skipped_concurrent', v_skipped_concurrent,
    'batch_limit', v_batch_limit
  );
end;
$function$;
revoke all on function public.recover_failed_accounting_events(uuid, integer)
  from public, anon, authenticated;
grant execute on function public.recover_failed_accounting_events(uuid, integer)
  to service_role;

-- Null scope is discovered without row locks, then repaired dealer-by-dealer to avoid cross-tenant lock cycles.
create or replace function public.repair_invoice_cost_base(p_dealer_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_entry public.journal_entries%rowtype;
  v_dealer_id uuid;
  v_dealer_ids uuid[];
  v_reversal_id uuid;
  v_new_id uuid;
  v_date date := current_date;
  v_count integer := 0;
begin
  if p_dealer_id is null then
    select coalesce(array_agg(scope.dealer_id order by scope.dealer_id), '{}'::uuid[])
    into v_dealer_ids
    from (
      select distinct e.dealer_id
      from public.journal_entries e
      where e.source_type = 'invoice_cost'
        and e.reversal_of is null
        and e.status = 'posted'
        and exists (
          select 1 from public.journal_lines l
          where l.dealer_id = e.dealer_id and l.entry_id = e.id
            and (l.base_debit > l.debit or l.base_credit > l.credit)
        )
        and not exists (
          select 1 from public.journal_lines l
          where l.dealer_id = e.dealer_id and l.entry_id = e.id
            and (l.base_debit < l.debit or l.base_credit < l.credit)
        )
    ) scope;
    if cardinality(v_dealer_ids) = 0 then
      return 0;
    end if;

    -- Try the complete ordered set before taking source-row locks; abort to release a partial set.
    foreach v_dealer_id in array v_dealer_ids loop
      if not pg_catalog.pg_try_advisory_xact_lock(
        pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
      ) then
        raise exception 'Contención en el lock de posting; reintenta la reparación'
          using errcode = '40001';
      end if;
    end loop;
  else
    v_dealer_ids := array[p_dealer_id];
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
    );
  end if;

  foreach v_dealer_id in array v_dealer_ids loop
    for v_entry in
      select e.*
      from public.journal_entries e
      where e.source_type = 'invoice_cost'
        and e.reversal_of is null
        and e.status = 'posted'
        and e.dealer_id = v_dealer_id
        and exists (
          select 1 from public.journal_lines l
          where l.dealer_id = e.dealer_id and l.entry_id = e.id
            and (l.base_debit > l.debit or l.base_credit > l.credit)
        )
        and not exists (
          select 1 from public.journal_lines l
          where l.dealer_id = e.dealer_id and l.entry_id = e.id
            and (l.base_debit < l.debit or l.base_credit < l.credit)
        )
      order by e.dealer_id, e.entry_no
      for update of e
    loop
    if not public.has_active_accounting_profile(v_entry.dealer_id) then
      raise notice 'Asiento % omitido: el dealer no tiene perfil contable activo.', v_entry.entry_no;
      continue;
    end if;
    if not exists (
      select 1 from public.accounting_periods p
      where p.dealer_id = v_entry.dealer_id and p.status = 'open'
        and p.starts_on <= v_date and p.ends_on >= v_date
    ) then
      raise notice 'Asiento % omitido: no hay un período abierto para %.', v_entry.entry_no, v_date;
      continue;
    end if;

    insert into public.journal_entries (
      dealer_id, entry_date, description, reason, source_type, source_id,
      reversal_of, sale_order_id, invoice_id, vehicle_id, customer_id
    ) values (
      v_entry.dealer_id, v_date, 'Reverso: ' || v_entry.description,
      'Corrección: la base del costo de venta estaba multiplicada por la tasa',
      v_entry.source_type, v_entry.source_id, v_entry.id,
      v_entry.sale_order_id, v_entry.invoice_id, v_entry.vehicle_id, v_entry.customer_id
    ) returning id into v_reversal_id;

    insert into public.journal_lines (
      dealer_id, entry_id, account_id, debit, credit, currency,
      base_debit, base_credit, exchange_rate, memo
    )
    select
      dealer_id, v_reversal_id, account_id, credit, debit, currency,
      base_credit, base_debit, exchange_rate, memo
    from public.journal_lines
    where dealer_id = v_entry.dealer_id and entry_id = v_entry.id;

    update public.journal_entries
    set status = 'posted', posted_at = now()
    where id = v_reversal_id;

    update public.journal_entries
    set status = 'reversed'
    where id = v_entry.id;

    insert into public.journal_entries (
      dealer_id, entry_date, description, reason, source_type, source_id,
      sale_order_id, invoice_id, vehicle_id, customer_id
    ) values (
      v_entry.dealer_id, v_date, v_entry.description,
      'Corrección: la base del costo de venta estaba multiplicada por la tasa',
      v_entry.source_type, v_entry.source_id,
      v_entry.sale_order_id, v_entry.invoice_id, v_entry.vehicle_id, v_entry.customer_id
    ) returning id into v_new_id;

    insert into public.journal_lines (
      dealer_id, entry_id, account_id, debit, credit, currency,
      base_debit, base_credit, exchange_rate, memo
    )
    select
      dealer_id, v_new_id, account_id, debit, credit, 'DOP',
      debit, credit, null, memo
    from public.journal_lines
    where dealer_id = v_entry.dealer_id and entry_id = v_entry.id;

    update public.journal_entries
    set status = 'posted', posted_at = now()
    where id = v_new_id;

      v_count := v_count + 1;
    end loop;
  end loop;

  return v_count;
end;
$function$;

revoke all on function public.repair_invoice_cost_base(uuid) from public, anon, authenticated;
grant execute on function public.repair_invoice_cost_base(uuid) to service_role;
