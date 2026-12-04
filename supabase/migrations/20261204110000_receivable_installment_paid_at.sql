-- La fecha de pago de la cuota (`amortizations.paid_at`) guardaba el momento en que se registró
-- el cobro (now()), no la fecha del cobro. Esa fecha define el período del ITBIS retenido que el
-- IT-1 acredita, así que un cobro del 30 de noviembre registrado el 1 de diciembre contaba en
-- diciembre. Ahora se guarda la fecha del cobro (mediodía de República Dominicana, para que
-- ningún huso horario la mueva de día). Solo cambia esa línea de `record_receivable_payment`.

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
  p_cash_box_id uuid default null,
  p_bank_account_id uuid default null,
  p_reference text default null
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
  v_bank public.bank_accounts%rowtype;
  v_transaction_id uuid;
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
  if p_cash_box_id is not null and p_bank_account_id is not null then
    raise exception 'A receipt goes either to a cash box or to a bank account, not both' using errcode = '22023';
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
      or v_existing_payment.bank_account_id is distinct from p_bank_account_id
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

  if p_bank_account_id is not null then
    select * into v_bank
    from public.bank_accounts b
    where b.id = p_bank_account_id and b.dealer_id = p_dealer_id
    for update;
    if not found then
      raise exception 'The bank account does not belong to this dealer' using errcode = 'P0002';
    end if;
    if not v_bank.is_active then
      raise exception 'The bank account is not active' using errcode = '23514';
    end if;
    if v_bank.currency <> v_receivable.currency then
      raise exception 'The bank account currency does not match the receivable' using errcode = '23514';
    end if;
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

  insert into public.payments (
    id, dealer_id, receivable_id, amortization_id, amount, itbis_retained, currency, method, date, note,
    bank_account_id, cash_box_id, reference, created_by
  ) values (
    p_payment_id, p_dealer_id, p_receivable_id, v_amortization.id, p_amount, p_itbis_retained, v_receivable.currency,
    p_method, p_payment_date, p_note,
    p_bank_account_id, p_cash_box_id, nullif(btrim(coalesce(p_reference, '')), ''), p_actor_id
  );

  -- El dinero entra a la cuenta bancaria o a la caja: movimiento de ingreso enlazado al cobro. Es un movimiento
  -- automático (categoría «Cobros»): no genera asiento propio, el asiento lo genera el cobro.
  if p_cash_box_id is not null or p_bank_account_id is not null then
    insert into public.transactions (
      dealer_id, cash_box_id, bank_account_id, type, amount, currency, counterparty, category, note, date,
      reference, created_by
    ) values (
      p_dealer_id, p_cash_box_id, p_bank_account_id, 'income', p_amount, v_receivable.currency,
      'Cobro CxC', 'Cobros', p_note, p_payment_date,
      nullif(btrim(coalesce(p_reference, '')), ''), p_actor_id
    ) returning id into v_transaction_id;
    update public.payments set transaction_id = v_transaction_id where id = p_payment_id;
  end if;

  v_settled := v_amortization.paid_amount + v_applied >= v_amortization.amount - 0.005;
  update public.amortizations
  set paid_amount = v_amortization.paid_amount + v_applied,
      itbis_retained = v_amortization.itbis_retained + p_itbis_retained,
      status = case when v_settled then 'paid' else 'pending' end,
      paid_at = case when v_settled then ((p_payment_date + time '12:00') at time zone 'America/Santo_Domingo') else null end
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

revoke all on function public.record_receivable_payment(uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.record_receivable_payment(uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text, uuid, uuid, text) to service_role;
