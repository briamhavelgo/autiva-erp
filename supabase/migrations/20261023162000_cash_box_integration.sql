-- =====================================================================
-- Caja y tesoreria · Fase 3
-- Transferencias atomicas entre bancos y cajas y movimientos
-- automaticos al cobrar/pagar en efectivo.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Transferencia interna (dos movimientos en una sola transaccion)
-- ---------------------------------------------------------------------
create or replace function public.transfer_funds(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_from_bank_id uuid,
  p_from_cash_id uuid,
  p_to_bank_id uuid,
  p_to_cash_id uuid,
  p_amount numeric,
  p_date date,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from_currency public.currency;
  v_to_currency public.currency;
  v_from_name text;
  v_to_name text;
  v_active boolean;
  v_open_at timestamptz;
  v_closed_at timestamptz;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may transfer funds' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 or p_date is null then
    raise exception 'Monto o fecha de transferencia invalidos' using errcode = '22023';
  end if;
  if num_nonnulls(p_from_bank_id, p_from_cash_id) <> 1
    or num_nonnulls(p_to_bank_id, p_to_cash_id) <> 1
  then
    raise exception 'La transferencia necesita un origen y un destino' using errcode = '22023';
  end if;
  if p_from_bank_id is not null and p_from_bank_id = p_to_bank_id then
    raise exception 'El origen y el destino no pueden ser la misma cuenta' using errcode = '23514';
  end if;
  if p_from_cash_id is not null and p_from_cash_id = p_to_cash_id then
    raise exception 'El origen y el destino no pueden ser la misma caja' using errcode = '23514';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  if p_from_bank_id is not null then
    select b.currency, b.is_active, b.name into v_from_currency, v_active, v_from_name
    from public.bank_accounts b
    where b.id = p_from_bank_id and b.dealer_id = p_dealer_id
    for update;
    if not found then
      raise exception 'La cuenta de origen no existe para este concesionario' using errcode = 'P0002';
    end if;
    if not v_active then
      raise exception 'La cuenta de origen esta inactiva' using errcode = '23514';
    end if;
  else
    select c.currency, c.is_active, c.open_at, c.closed_at, c.name
    into v_from_currency, v_active, v_open_at, v_closed_at, v_from_name
    from public.cash_boxes c
    where c.id = p_from_cash_id and c.dealer_id = p_dealer_id
    for update;
    if not found then
      raise exception 'La caja de origen no existe para este concesionario' using errcode = 'P0002';
    end if;
    if not v_active then
      raise exception 'La caja de origen esta inactiva' using errcode = '23514';
    end if;
    if v_open_at is null or v_closed_at is not null then
      raise exception 'La caja de origen esta cerrada' using errcode = '23514';
    end if;
  end if;

  if p_to_bank_id is not null then
    select b.currency, b.is_active, b.name into v_to_currency, v_active, v_to_name
    from public.bank_accounts b
    where b.id = p_to_bank_id and b.dealer_id = p_dealer_id
    for update;
    if not found then
      raise exception 'La cuenta de destino no existe para este concesionario' using errcode = 'P0002';
    end if;
    if not v_active then
      raise exception 'La cuenta de destino esta inactiva' using errcode = '23514';
    end if;
  else
    select c.currency, c.is_active, c.open_at, c.closed_at, c.name
    into v_to_currency, v_active, v_open_at, v_closed_at, v_to_name
    from public.cash_boxes c
    where c.id = p_to_cash_id and c.dealer_id = p_dealer_id
    for update;
    if not found then
      raise exception 'La caja de destino no existe para este concesionario' using errcode = 'P0002';
    end if;
    if not v_active then
      raise exception 'La caja de destino esta inactiva' using errcode = '23514';
    end if;
    if v_open_at is null or v_closed_at is not null then
      raise exception 'La caja de destino esta cerrada' using errcode = '23514';
    end if;
  end if;

  if v_from_currency <> v_to_currency then
    raise exception 'El origen y el destino deben usar la misma moneda' using errcode = '23514';
  end if;

  insert into public.transactions (
    dealer_id, bank_account_id, cash_box_id, type, amount, currency,
    counterparty, category, note, date, created_by
  ) values (
    p_dealer_id, p_from_bank_id, p_from_cash_id, 'expense', p_amount, v_from_currency,
    v_to_name, 'Transferencia', nullif(btrim(p_note), ''), p_date, p_actor_id
  );

  insert into public.transactions (
    dealer_id, bank_account_id, cash_box_id, type, amount, currency,
    counterparty, category, note, date, created_by
  ) values (
    p_dealer_id, p_to_bank_id, p_to_cash_id, 'income', p_amount, v_to_currency,
    v_from_name, 'Transferencia', nullif(btrim(p_note), ''), p_date, p_actor_id
  );
end;
$$;

revoke all on function public.transfer_funds(uuid, uuid, uuid, uuid, uuid, uuid, numeric, date, text) from public, anon, authenticated;
grant execute on function public.transfer_funds(uuid, uuid, uuid, uuid, uuid, uuid, numeric, date, text) to service_role;

-- ---------------------------------------------------------------------
-- Cobros de CxC: si es efectivo, entra a la caja seleccionada.
-- ---------------------------------------------------------------------
drop function if exists public.record_receivable_payment(uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text);

create or replace function public.record_receivable_payment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payment_id uuid,
  p_receivable_id uuid,
  p_amortization_id uuid,
  p_amount numeric,
  p_itbis_retained numeric,
  p_method text,
  p_payment_date date,
  p_note text,
  p_cash_box_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_receivable public.receivables%rowtype;
  v_amortization public.amortizations%rowtype;
  v_existing_payment public.payments%rowtype;
  v_cash_box public.cash_boxes%rowtype;
  v_applied numeric(14, 2);
  v_pending integer;
  v_settled boolean;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server receipt flow may record customer payments' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_payment_id is null or p_receivable_id is null
    or p_amount is null or p_amount <= 0
    or p_itbis_retained is null or p_itbis_retained < 0
    or p_payment_date is null
    or p_method is null or p_method not in ('cash', 'transfer', 'card', 'check', 'other')
  then
    raise exception 'Invalid customer receipt details' using errcode = '22023';
  end if;
  if p_cash_box_id is not null and p_method <> 'cash' then
    raise exception 'Only cash receipts can be assigned to a cash box' using errcode = '23514';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_existing_payment
  from public.payments p
  where p.id = p_payment_id;
  if found then
    if v_existing_payment.dealer_id is distinct from p_dealer_id
      or v_existing_payment.receivable_id is distinct from p_receivable_id
      or v_existing_payment.amount is distinct from p_amount
      or v_existing_payment.itbis_retained is distinct from p_itbis_retained
      or v_existing_payment.date is distinct from p_payment_date
      or v_existing_payment.method is distinct from p_method
      or v_existing_payment.note is distinct from p_note
      or v_existing_payment.record_status <> 'active'
    then
      raise exception 'Payment idempotency key is already associated with different or voided data' using errcode = '23505';
    end if;
    return p_payment_id;
  end if;

  select * into v_receivable
  from public.receivables r
  where r.id = p_receivable_id and r.dealer_id = p_dealer_id
  for update;
  if not found or v_receivable.status <> 'active' then
    raise exception 'Receivable is not active for this dealer' using errcode = 'P0002';
  end if;

  if p_amortization_id is not null then
    select * into v_amortization
    from public.amortizations a
    where a.id = p_amortization_id and a.receivable_id = p_receivable_id and a.dealer_id = p_dealer_id
    for update;
  else
    select * into v_amortization
    from public.amortizations a
    where a.receivable_id = p_receivable_id and a.dealer_id = p_dealer_id and a.status <> 'paid'
    order by a.due_date, a.created_at
    limit 1
    for update;
  end if;
  if not found or v_amortization.status = 'paid' then
    raise exception 'There is no pending installment for this receivable' using errcode = 'P0002';
  end if;

  v_applied := p_amount + p_itbis_retained;
  if v_amortization.paid_amount + v_applied > v_amortization.amount + 0.005 then
    raise exception 'Receipt exceeds the pending installment balance' using errcode = '23514';
  end if;

  if p_cash_box_id is not null then
    select * into v_cash_box
    from public.cash_boxes c
    where c.id = p_cash_box_id and c.dealer_id = p_dealer_id
    for update;
    if not found then
      raise exception 'The cash box does not belong to this dealer' using errcode = 'P0002';
    end if;
    if not v_cash_box.is_active or v_cash_box.open_at is null or v_cash_box.closed_at is not null then
      raise exception 'The cash box is not open' using errcode = '23514';
    end if;
    if v_cash_box.currency <> v_receivable.currency then
      raise exception 'The cash box currency does not match the receivable' using errcode = '23514';
    end if;
  end if;

  insert into public.payments (id, dealer_id, receivable_id, amount, itbis_retained, currency, method, date, note, created_by)
  values (p_payment_id, p_dealer_id, p_receivable_id, p_amount, p_itbis_retained, v_receivable.currency, p_method, p_payment_date, p_note, p_actor_id);

  if p_cash_box_id is not null then
    insert into public.transactions (
      dealer_id, cash_box_id, type, amount, currency, counterparty, category, note, date, created_by
    ) values (
      p_dealer_id, p_cash_box_id, 'income', p_amount, v_receivable.currency,
      'Cobro CxC', 'Cobros', p_note, p_payment_date, p_actor_id
    );
  end if;

  v_settled := v_amortization.paid_amount + v_applied >= v_amortization.amount - 0.005;
  update public.amortizations
  set paid_amount = v_amortization.paid_amount + v_applied,
      itbis_retained = v_amortization.itbis_retained + p_itbis_retained,
      status = case when v_settled then 'paid' else 'pending' end,
      paid_at = case when v_settled then now() else null end
  where id = v_amortization.id and dealer_id = p_dealer_id;

  select count(*) into v_pending
  from public.amortizations a
  where a.receivable_id = p_receivable_id and a.dealer_id = p_dealer_id and a.status <> 'paid';

  if v_pending = 0 then
    update public.receivables
    set status = 'paid', next_due_date = null
    where id = p_receivable_id and dealer_id = p_dealer_id;
  else
    update public.receivables
    set next_due_date = (
      select min(a.due_date)
      from public.amortizations a
      where a.receivable_id = p_receivable_id and a.dealer_id = p_dealer_id and a.status <> 'paid'
    )
    where id = p_receivable_id and dealer_id = p_dealer_id;
  end if;

  return p_payment_id;
end;
$$;

revoke all on function public.record_receivable_payment(uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text, uuid) from public, anon, authenticated;
grant execute on function public.record_receivable_payment(uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text, uuid) to service_role;

-- ---------------------------------------------------------------------
-- Pagos a proveedores: si es efectivo, sale de la caja seleccionada.
-- ---------------------------------------------------------------------
drop function if exists public.record_supplier_payable_payment(uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint, numeric, numeric, smallint, numeric);

create or replace function public.record_supplier_payable_payment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payment_id uuid,
  p_payable_id uuid,
  p_amount numeric,
  p_payment_date date,
  p_method text,
  p_note text,
  p_document_id uuid,
  p_payment_form smallint,
  p_exchange_rate numeric,
  p_itbis_retained numeric,
  p_isr_retention_type smallint,
  p_isr_retained numeric,
  p_cash_box_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payable public.payables%rowtype;
  v_document public.supplier_tax_documents%rowtype;
  v_existing_payment public.payments%rowtype;
  v_existing_event public.supplier_tax_document_payments%rowtype;
  v_cash_box public.cash_boxes%rowtype;
  v_existing_found boolean;
  v_event_found boolean;
  v_settled numeric(14, 2);
  v_retained numeric(14, 2) := 0;
  v_supplier_name text;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server payment flow may record supplier payments' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_payment_id is null or p_payable_id is null
    or p_amount is null or p_amount <= 0 or p_payment_date is null or p_method is null
    or p_method not in ('cash', 'transfer', 'card', 'credit', 'barter', 'credit_note', 'mixed')
    or p_itbis_retained is null or p_itbis_retained < 0 or p_isr_retained is null or p_isr_retained < 0
    or (p_isr_retained > 0 and p_isr_retention_type is null)
  then
    raise exception 'Invalid supplier payment details' using errcode = '22023';
  end if;
  if p_cash_box_id is not null and p_method <> 'cash' then
    raise exception 'Only cash payments can be assigned to a cash box' using errcode = '23514';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_existing_payment
  from public.payments p
  where p.id = p_payment_id;
  v_existing_found := found;
  if v_existing_found then
    select * into v_existing_event
    from public.supplier_tax_document_payments e
    where e.payment_id = p_payment_id;
    v_event_found := found;
    if v_existing_payment.dealer_id is distinct from p_dealer_id
      or v_existing_payment.payable_id is distinct from p_payable_id
      or v_existing_payment.amount is distinct from p_amount
      or v_existing_payment.date is distinct from p_payment_date
      or v_existing_payment.method is distinct from p_method
      or v_existing_payment.note is distinct from p_note
      or v_existing_payment.record_status <> 'active'
      or (p_document_id is null and v_event_found)
      or (p_document_id is not null and not v_event_found)
      or (v_event_found and (
        v_existing_event.dealer_id is distinct from p_dealer_id
        or v_existing_event.document_id is distinct from p_document_id
        or v_existing_event.paid_at is distinct from p_payment_date
        or v_existing_event.amount_paid is distinct from p_amount
        or v_existing_event.payment_form is distinct from p_payment_form
        or v_existing_event.exchange_rate is distinct from p_exchange_rate
        or v_existing_event.itbis_retained is distinct from p_itbis_retained
        or v_existing_event.isr_retention_type is distinct from p_isr_retention_type
        or v_existing_event.isr_retained is distinct from p_isr_retained
        or v_existing_event.record_status <> 'active'
      ))
    then
      raise exception 'Payment idempotency key is already associated with different or voided data' using errcode = '23505';
    end if;
    return p_payment_id;
  end if;

  select * into v_payable
  from public.payables p
  where p.id = p_payable_id and p.dealer_id = p_dealer_id
  for update;
  if not found or v_payable.status <> 'open' then
    raise exception 'Payable is not open for this dealer' using errcode = 'P0002';
  end if;

  if p_document_id is not null then
    if p_payment_form is null or p_payment_form not between 1 and 7
      or p_exchange_rate is null or p_exchange_rate <= 0
    then
      raise exception 'Fiscal payment details are incomplete' using errcode = '22023';
    end if;
    select * into v_document
    from public.supplier_tax_documents d
    where d.id = p_document_id and d.dealer_id = p_dealer_id
    for share;
    if not found or v_document.record_status <> 'active' then
      raise exception 'Supplier fiscal document is not active for this dealer' using errcode = 'P0002';
    end if;
    if v_document.supplier_id is null or v_payable.supplier_id is distinct from v_document.supplier_id then
      raise exception 'Supplier invoice does not match this payable' using errcode = '23514';
    end if;
    if v_document.currency <> v_payable.currency then
      raise exception 'Supplier invoice currency does not match this payable' using errcode = '23514';
    end if;
    if p_payment_date < v_document.issue_date then
      raise exception 'Payment date cannot precede the supplier invoice' using errcode = '23514';
    end if;
    if v_payable.currency = 'DOP' and p_exchange_rate <> 1 then
      raise exception 'DOP payments must use exchange rate 1' using errcode = '23514';
    end if;
    v_retained := p_itbis_retained + p_isr_retained;
  elsif p_itbis_retained <> 0 or p_isr_retained <> 0 or p_isr_retention_type is not null then
    raise exception 'Withholdings require a linked supplier fiscal document' using errcode = '23514';
  end if;

  select coalesce(sum(p.amount + coalesce(e.itbis_retained, 0) + coalesce(e.isr_retained, 0)), 0)
  into v_settled
  from public.payments p
  left join public.supplier_tax_document_payments e
    on e.payment_id = p.id and e.dealer_id = p.dealer_id and e.record_status = 'active'
  where p.dealer_id = p_dealer_id and p.payable_id = p_payable_id and p.record_status = 'active';
  if v_settled + p_amount + v_retained > v_payable.amount + 0.005 then
    raise exception 'Payment exceeds the remaining payable balance' using errcode = '23514';
  end if;

  if p_cash_box_id is not null then
    select * into v_cash_box
    from public.cash_boxes c
    where c.id = p_cash_box_id and c.dealer_id = p_dealer_id
    for update;
    if not found then
      raise exception 'The cash box does not belong to this dealer' using errcode = 'P0002';
    end if;
    if not v_cash_box.is_active or v_cash_box.open_at is null or v_cash_box.closed_at is not null then
      raise exception 'The cash box is not open' using errcode = '23514';
    end if;
    if v_cash_box.currency <> v_payable.currency then
      raise exception 'The cash box currency does not match the payable' using errcode = '23514';
    end if;
    if v_payable.supplier_id is not null then
      select s.name into v_supplier_name from public.suppliers s where s.id = v_payable.supplier_id;
    end if;
  end if;

  insert into public.payments (id, dealer_id, payable_id, amount, currency, method, date, note, created_by)
  values (p_payment_id, p_dealer_id, p_payable_id, p_amount, v_payable.currency, p_method, p_payment_date, p_note, p_actor_id);

  if p_cash_box_id is not null then
    insert into public.transactions (
      dealer_id, cash_box_id, type, amount, currency, counterparty, category, note, date, created_by
    ) values (
      p_dealer_id, p_cash_box_id, 'expense', p_amount, v_payable.currency,
      coalesce(v_supplier_name, 'Proveedor'), 'Pagos', p_note, p_payment_date, p_actor_id
    );
  end if;

  if p_document_id is not null then
    insert into public.supplier_tax_document_payments (
      dealer_id, document_id, payment_id, paid_at, amount_paid, payment_form,
      exchange_rate, itbis_retained, isr_retention_type, isr_retained, created_by
    ) values (
      p_dealer_id, p_document_id, p_payment_id, p_payment_date, p_amount, p_payment_form,
      p_exchange_rate, p_itbis_retained, p_isr_retention_type, p_isr_retained, p_actor_id
    );
  end if;

  update public.payables
  set status = case when v_settled + p_amount + v_retained >= v_payable.amount - 0.005 then 'paid'::public.payable_status else 'open'::public.payable_status end,
      paid_at = case when v_settled + p_amount + v_retained >= v_payable.amount - 0.005 then p_payment_date::timestamptz else null end
  where id = p_payable_id and dealer_id = p_dealer_id;
  return p_payment_id;
end;
$$;

revoke all on function public.record_supplier_payable_payment(uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint, numeric, numeric, smallint, numeric, uuid) from public, anon, authenticated;
grant execute on function public.record_supplier_payable_payment(uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint, numeric, numeric, smallint, numeric, uuid) to service_role;
