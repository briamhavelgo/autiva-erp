-- Cuentas por cobrar: proceso que marca las cuotas vencidas.
--
-- Hasta ahora ningún proceso asignaba el estado «vencida»: las cuotas se quedaban en `pending` para siempre y la
-- cuenta por cobrar en `active`, así que el filtro «Vencida» no devolvía nada. Ahora:
--   * `refresh_receivable_overdue` pone en `overdue` toda cuota pendiente cuyo vencimiento ya pasó (la fecha se mide en
--     hora de República Dominicana: una cuota vence al terminar su día) y devuelve a `pending` la que dejó de estarlo.
--   * La cuenta por cobrar pasa a `defaulted` («Vencida») mientras tenga alguna cuota vencida, y vuelve a `active`
--     cuando ya no tiene ninguna.
--   * Registrar y anular cobros vuelve a calcular ese estado de la cuenta, y una cuenta vencida sigue admitiendo cobros.
-- El proceso diario (cron del ERP) la ejecuta por dealer; los cobros la ejecutan solo sobre su cuenta.

-- ---------------------------------------------------------------------------
-- 1. Marcar y limpiar vencimientos
-- ---------------------------------------------------------------------------
create or replace function public.refresh_receivable_overdue(
  p_dealer_id uuid default null,
  p_receivable_id uuid default null,
  p_as_of date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_as_of date := coalesce(p_as_of, (now() at time zone 'America/Santo_Domingo')::date);
  v_marked integer := 0;
  v_cleared integer := 0;
  v_defaulted integer := 0;
  v_restored integer := 0;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server may refresh overdue receivables' using errcode = '42501';
  end if;

  -- Orden común de locks (T2 -> T3): primero cuentas por cobrar y luego sus cuotas en orden ascendente.
  perform 1
  from public.receivables r
  where r.status in ('active', 'defaulted')
    and (p_dealer_id is null or r.dealer_id = p_dealer_id)
    and (p_receivable_id is null or r.id = p_receivable_id)
  order by r.id
  for update;

  perform 1
  from public.amortizations a
  join public.receivables r on r.id = a.receivable_id and r.dealer_id = a.dealer_id
  where r.status in ('active', 'defaulted')
    and a.status in ('pending', 'overdue')
    and (p_dealer_id is null or a.dealer_id = p_dealer_id)
    and (p_receivable_id is null or a.receivable_id = p_receivable_id)
  order by a.id
  for update of a;

  with changed as (
    update public.amortizations a
    set status = 'overdue'
    from public.receivables r
    where r.id = a.receivable_id and r.dealer_id = a.dealer_id
      and r.status in ('active', 'defaulted')
      and a.status = 'pending'
      and a.due_date < v_as_of
      and a.paid_amount < a.amount - 0.005
      and (p_dealer_id is null or a.dealer_id = p_dealer_id)
      and (p_receivable_id is null or a.receivable_id = p_receivable_id)
    returning a.id
  )
  select count(*) into v_marked from changed;

  with changed as (
    update public.amortizations a
    set status = 'pending'
    from public.receivables r
    where r.id = a.receivable_id and r.dealer_id = a.dealer_id
      and r.status in ('active', 'defaulted')
      and a.status = 'overdue'
      and not (a.due_date < v_as_of and a.paid_amount < a.amount - 0.005)
      and (p_dealer_id is null or a.dealer_id = p_dealer_id)
      and (p_receivable_id is null or a.receivable_id = p_receivable_id)
    returning a.id
  )
  select count(*) into v_cleared from changed;

  with changed as (
    update public.receivables r
    set status = 'defaulted'
    where r.status = 'active'
      and exists (
        select 1 from public.amortizations a
        where a.receivable_id = r.id and a.dealer_id = r.dealer_id and a.status = 'overdue'
      )
      and (p_dealer_id is null or r.dealer_id = p_dealer_id)
      and (p_receivable_id is null or r.id = p_receivable_id)
    returning r.id
  )
  select count(*) into v_defaulted from changed;

  with changed as (
    update public.receivables r
    set status = 'active'
    where r.status = 'defaulted'
      and not exists (
        select 1 from public.amortizations a
        where a.receivable_id = r.id and a.dealer_id = r.dealer_id and a.status = 'overdue'
      )
      and (p_dealer_id is null or r.dealer_id = p_dealer_id)
      and (p_receivable_id is null or r.id = p_receivable_id)
    returning r.id
  )
  select count(*) into v_restored from changed;

  return jsonb_build_object(
    'as_of', v_as_of,
    'installments_marked', v_marked,
    'installments_cleared', v_cleared,
    'receivables_defaulted', v_defaulted,
    'receivables_restored', v_restored
  );
end;
$$;

revoke all on function public.refresh_receivable_overdue(uuid, uuid, date) from public, anon, authenticated;
grant execute on function public.refresh_receivable_overdue(uuid, uuid, date) to service_role;

-- ---------------------------------------------------------------------------
-- 2. Cobrar y anular cobros: una cuenta vencida sigue admitiendo cobros y su estado se recalcula
--    (copias exactas de 20261204160000_receivable_receipts.sql; solo cambia el estado permitido y el recálculo)
-- ---------------------------------------------------------------------------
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

  -- T1b: serializa por payment_id antes de comprobar idempotencia o propiedad.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('receivable-payment:' || p_payment_id::text, 0)
  );

  select * into v_existing_payment
  from public.payments p
  where p.id = p_payment_id;
  if found then
    if v_existing_payment.receipt_id is not null
      or v_existing_payment.dealer_id is distinct from p_dealer_id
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

  -- T2: cuenta por cobrar
  select * into v_receivable
  from public.receivables r
  where r.id = p_receivable_id and r.dealer_id = p_dealer_id
  for update;
  if not found or v_receivable.status not in ('active', 'defaulted') then
    raise exception 'Receivable is not active for this dealer' using errcode = 'P0002';
  end if;

  -- T3: cuota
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

  -- T5a: cuenta bancaria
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

  -- T5b: caja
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

  -- Recalcula el estado de vencimiento de la cuenta con el cobro ya aplicado.
  perform public.refresh_receivable_overdue(p_dealer_id, p_receivable_id);

  return p_payment_id;
end;
$$;

revoke all on function public.record_receivable_payment(uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.record_receivable_payment(uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text, uuid, uuid, text) to service_role;

create or replace function public.record_receivable_receipt(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_receipt_id uuid,
  p_receivable_id uuid,
  p_amortization_id uuid,
  p_payment_date date,
  p_note text,
  p_itbis_retained numeric,
  p_lines jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_receivable public.receivables%rowtype;
  v_amortization public.amortizations%rowtype;
  v_row record;
  v_ids uuid[] := '{}';
  v_bank_ids uuid[] := '{}';
  v_cash_ids uuid[] := '{}';
  v_total numeric := 0;
  v_payment_id uuid;
  v_amount numeric;
  v_method text;
  v_cash_box_id uuid;
  v_bank_account_id uuid;
  v_existing integer;
  v_expected_mode text := case when p_amortization_id is not null then 'explicit' else 'auto' end;
  v_receivable_currency public.currency;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server receipt flow may record customer payments' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_receipt_id is null or p_receivable_id is null
    or p_payment_date is null or p_itbis_retained is null or p_itbis_retained < 0
    or p_itbis_retained <> round(p_itbis_retained, 2) or p_itbis_retained > 999999999999.99
    or p_lines is null or jsonb_typeof(p_lines) <> 'array'
  then
    raise exception 'Invalid customer receipt details' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) < 1 or jsonb_array_length(p_lines) > 10 then
    raise exception 'A receipt needs between one and ten payment lines' using errcode = '22023';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  -- Cada línea: forma de pago válida, monto con dos decimales, rango numeric(14,2) y el destino que le corresponde.
  for v_row in
    select e.value as line from jsonb_array_elements(p_lines) as e(value)
  loop
    if jsonb_typeof(v_row.line) <> 'object' then
      raise exception 'Invalid customer receipt details' using errcode = '22023';
    end if;
    begin
      v_payment_id := (v_row.line ->> 'payment_id')::uuid;
      v_amount := (v_row.line ->> 'amount')::numeric;
      v_cash_box_id := nullif(v_row.line ->> 'cash_box_id', '')::uuid;
      v_bank_account_id := nullif(v_row.line ->> 'bank_account_id', '')::uuid;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Invalid customer receipt details' using errcode = '22023';
    end;
    v_method := v_row.line ->> 'method';
    if v_payment_id is null or v_amount is null or v_amount <= 0 or v_amount <> round(v_amount, 2)
      or v_amount > 999999999999.99
      or v_method is null or v_method not in ('cash', 'transfer', 'card', 'check', 'other')
    then
      raise exception 'Invalid customer receipt details' using errcode = '22023';
    end if;
    if v_cash_box_id is not null and v_bank_account_id is not null then
      raise exception 'A receipt goes either to a cash box or to a bank account, not both' using errcode = '22023';
    end if;
    if (v_method = 'cash' and (v_cash_box_id is null or v_bank_account_id is not null))
      or (v_method in ('transfer', 'card', 'check') and (v_bank_account_id is null or v_cash_box_id is not null))
      or (v_method = 'other' and (v_bank_account_id is not null or v_cash_box_id is not null))
    then
      raise exception 'The payment method does not match its cash box or bank account' using errcode = '22023';
    end if;
    if v_payment_id = any (v_ids) then
      raise exception 'The receipt repeats a payment line' using errcode = '22023';
    end if;
    v_ids := v_ids || v_payment_id;
    if v_bank_account_id is not null and not (v_bank_account_id = any (v_bank_ids)) then
      v_bank_ids := v_bank_ids || v_bank_account_id;
    end if;
    if v_cash_box_id is not null and not (v_cash_box_id = any (v_cash_ids)) then
      v_cash_ids := v_cash_ids || v_cash_box_id;
    end if;
    v_total := v_total + v_amount;
  end loop;
  if v_total > 999999999999.99 then
    raise exception 'Invalid customer receipt details' using errcode = '22023';
  end if;

  -- T1a: clave de recibo por dealer.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':receivable-receipt:' || p_receipt_id::text, 0)
  );
  -- T1b: locks de todos los payment_id en orden ascendente.
  for v_payment_id in
    select payment_id from unnest(v_ids) as ids(payment_id) order by payment_id
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('receivable-payment:' || v_payment_id::text, 0)
    );
  end loop;

  -- Reintento del mismo recibo: devuelve el existente solo si la representación canónica es idéntica y su modalidad es verificable.
  select count(*) into v_existing
  from public.payments p
  where p.dealer_id = p_dealer_id and p.receipt_id = p_receipt_id;
  if v_existing > 0 then
    if exists (
      select 1 from public.payments p
      where p.dealer_id = p_dealer_id and p.receipt_id = p_receipt_id and p.record_status <> 'active'
    ) then
      raise exception 'Receipt idempotency key is already associated with different or voided data' using errcode = '23505';
    end if;
    if exists (
      select 1 from public.payments p
      where p.dealer_id = p_dealer_id and p.receipt_id = p_receipt_id
        and (p.receipt_installment_mode is null or p.receipt_line_index is null)
    ) then
      raise exception 'Receipt installment selection mode cannot be verified; consult current receipt state' using errcode = '23505';
    end if;

    select r.currency into v_receivable_currency
    from public.receivables r
    where r.id = p_receivable_id and r.dealer_id = p_dealer_id;

    if v_existing <> jsonb_array_length(p_lines)
      or (
        select count(distinct p.amortization_id)
        from public.payments p
        where p.dealer_id = p_dealer_id and p.receipt_id = p_receipt_id
      ) <> 1
      or exists (
        select 1 from public.payments p
        where p.dealer_id = p_dealer_id and p.receipt_id = p_receipt_id
          and (
            p.record_status <> 'active'
            or not (p.id = any (v_ids))
            or p.receivable_id is distinct from p_receivable_id
            or p.created_by is distinct from p_actor_id
            or p.receipt_installment_mode is distinct from v_expected_mode
            or p.amortization_id is null
            or (p_amortization_id is not null and p.amortization_id is distinct from p_amortization_id)
            or p.currency is distinct from v_receivable_currency
          )
      )
      or exists (
        select 1
        from jsonb_array_elements(p_lines) with ordinality as line(value, idx)
        left join public.payments p
          on p.id = (line.value ->> 'payment_id')::uuid
          and p.dealer_id = p_dealer_id
          and p.receipt_id = p_receipt_id
        where p.id is null
          or p.receipt_line_index is distinct from line.idx::smallint
          or p.amount is distinct from (line.value ->> 'amount')::numeric
          or p.itbis_retained is distinct from case when line.idx = 1 then p_itbis_retained else 0 end
          or p.method is distinct from line.value ->> 'method'
          or p.date is distinct from p_payment_date
          or p.note is distinct from p_note
          or p.cash_box_id is distinct from nullif(line.value ->> 'cash_box_id', '')::uuid
          or p.bank_account_id is distinct from nullif(line.value ->> 'bank_account_id', '')::uuid
          or p.reference is distinct from nullif(btrim(coalesce(line.value ->> 'reference', '')), '')
      )
    then
      raise exception 'Receipt idempotency key is already associated with different or voided data' using errcode = '23505';
    end if;
    return jsonb_build_object('receipt_id', p_receipt_id, 'created', false);
  end if;
  -- Propiedad estricta de payment_id: ningún pago existente (legacy, otro recibo u otro dealer) puede adoptarse.
  if exists (select 1 from public.payments p where p.id = any (v_ids)) then
    raise exception 'A payment of this receipt was already recorded outside of it' using errcode = '23505';
  end if;

  -- T2: cuenta por cobrar
  select * into v_receivable
  from public.receivables r
  where r.id = p_receivable_id and r.dealer_id = p_dealer_id
  for update;
  if not found or v_receivable.status not in ('active', 'defaulted') then
    raise exception 'Receivable is not active for this dealer' using errcode = 'P0002';
  end if;

  -- T3: cuota única para todo el recibo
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
  if v_amortization.paid_amount + v_total + p_itbis_retained > v_amortization.amount + 0.005 then
    raise exception 'Receipt exceeds the pending installment balance' using errcode = '23514';
  end if;
  if v_total + p_itbis_retained > 999999999999.99 then
    raise exception 'Invalid customer receipt details' using errcode = '22023';
  end if;

  -- T5a -> T5b: pre-bloquea todas las cuentas bancarias y luego todas las cajas del recibo en orden ascendente por id.
  if cardinality(v_bank_ids) > 0 then
    perform 1
    from public.bank_accounts b
    where b.dealer_id = p_dealer_id and b.id = any (v_bank_ids)
    order by b.id
    for update;
  end if;
  if cardinality(v_cash_ids) > 0 then
    perform 1
    from public.cash_boxes c
    where c.dealer_id = p_dealer_id and c.id = any (v_cash_ids)
    order by c.id
    for update;
  end if;

  for v_row in
    select e.value as line, e.ordinality as idx
    from jsonb_array_elements(p_lines) with ordinality as e(value, ordinality)
    order by e.ordinality
  loop
    v_payment_id := (v_row.line ->> 'payment_id')::uuid;
    perform public.record_receivable_payment(
      p_dealer_id, p_actor_id, v_payment_id, p_receivable_id, v_amortization.id,
      (v_row.line ->> 'amount')::numeric,
      case when v_row.idx = 1 then p_itbis_retained else 0 end,
      v_row.line ->> 'method', p_payment_date, p_note,
      nullif(v_row.line ->> 'cash_box_id', '')::uuid,
      nullif(v_row.line ->> 'bank_account_id', '')::uuid,
      nullif(btrim(coalesce(v_row.line ->> 'reference', '')), '')
    );
    update public.payments
    set receipt_id = p_receipt_id,
        receipt_installment_mode = v_expected_mode,
        receipt_line_index = v_row.idx::smallint
    where id = v_payment_id and dealer_id = p_dealer_id;
  end loop;

  return jsonb_build_object('receipt_id', p_receipt_id, 'created', true);
end;
$$;

revoke all on function public.record_receivable_receipt(uuid, uuid, uuid, uuid, uuid, date, text, numeric, jsonb) from public, anon, authenticated;
grant execute on function public.record_receivable_receipt(uuid, uuid, uuid, uuid, uuid, date, text, numeric, jsonb) to service_role;

create or replace function public.void_receivable_payment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payment_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_receivable public.receivables%rowtype;
  v_amortization public.amortizations%rowtype;
  v_tx_bank_id uuid;
  v_tx_cash_id uuid;
  v_applied numeric(14, 2);
  v_new_paid numeric(14, 2);
  v_settled boolean;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server receipt flow may void customer payments' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_payment_id is null then
    raise exception 'Invalid customer receipt details' using errcode = '22023';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'A void reason of at least five characters is required' using errcode = '22023';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  -- T1b
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('receivable-payment:' || p_payment_id::text, 0)
  );

  -- Lectura previa sin lock para descubrir T2/T3 antes de bloquear T4.
  select * into v_payment from public.payments p
  where p.id = p_payment_id and p.dealer_id = p_dealer_id;
  if not found or v_payment.record_status <> 'active' or v_payment.receivable_id is null then
    raise exception 'Payment is not active for this dealer' using errcode = 'P0002';
  end if;

  -- T2: cuenta por cobrar
  select * into v_receivable from public.receivables r
  where r.id = v_payment.receivable_id and r.dealer_id = p_dealer_id
  for update;

  -- T3: cuota
  if v_payment.amortization_id is not null then
    select * into v_amortization from public.amortizations a
    where a.id = v_payment.amortization_id and a.receivable_id = v_payment.receivable_id and a.dealer_id = p_dealer_id
    for update;
  end if;

  -- T4: pago
  select * into v_payment from public.payments p
  where p.id = p_payment_id and p.dealer_id = p_dealer_id
  for update;
  if not found or v_payment.record_status <> 'active' or v_payment.receivable_id is null then
    raise exception 'Payment is not active for this dealer' using errcode = 'P0002';
  end if;
  -- Un cobro de un recibo se anula con el recibo completo (`void_receivable_receipt`), no suelto.
  if v_payment.receipt_id is not null
    and coalesce(current_setting('autiva.voiding_receipt', true), '') <> v_payment.receipt_id::text
  then
    raise exception 'This payment belongs to a receipt; void the whole receipt' using errcode = '23514';
  end if;
  if v_payment.amortization_id is null then
    raise exception 'This receipt does not record its installment and cannot be voided from the app' using errcode = '23514';
  end if;

  if v_receivable.id is null or v_receivable.status = 'cancelled' then
    raise exception 'Receivable is not available for this dealer' using errcode = 'P0002';
  end if;
  if v_amortization.id is null then
    raise exception 'The installment of this receipt is not available' using errcode = 'P0002';
  end if;
  if v_amortization.status = 'adjusted' then
    raise exception 'The installment was adjusted and its receipts cannot be voided' using errcode = '23514';
  end if;

  -- T5a -> T5b -> T6 cuando hay movimiento enlazado
  if v_payment.transaction_id is not null then
    select t.bank_account_id, t.cash_box_id
    into v_tx_bank_id, v_tx_cash_id
    from public.transactions t
    where t.id = v_payment.transaction_id and t.dealer_id = p_dealer_id;
    if v_tx_bank_id is not null then
      perform 1 from public.bank_accounts b where b.id = v_tx_bank_id and b.dealer_id = p_dealer_id for update;
    end if;
    if v_tx_cash_id is not null then
      perform 1 from public.cash_boxes c where c.id = v_tx_cash_id and c.dealer_id = p_dealer_id for update;
    end if;
    perform 1 from public.transactions t where t.id = v_payment.transaction_id and t.dealer_id = p_dealer_id for update;
  end if;

  update public.payments
  set record_status = 'voided', void_reason = btrim(p_reason), voided_at = now(), voided_by = p_actor_id
  where id = p_payment_id and dealer_id = p_dealer_id;

  -- El dinero sale de la caja o del banco: se anula el movimiento enlazado (el saldo se revierte por trigger).
  if v_payment.transaction_id is not null then
    perform public.void_transaction_internal(p_dealer_id, p_actor_id, v_payment.transaction_id, p_reason, true);
  end if;

  v_applied := v_payment.amount + coalesce(v_payment.itbis_retained, 0);
  v_new_paid := greatest(v_amortization.paid_amount - v_applied, 0);
  v_settled := v_new_paid >= v_amortization.amount - 0.005;
  update public.amortizations
  set paid_amount = v_new_paid,
      itbis_retained = greatest(v_amortization.itbis_retained - coalesce(v_payment.itbis_retained, 0), 0),
      status = case when v_settled then 'paid' else 'pending' end,
      paid_at = case when v_settled then v_amortization.paid_at else null end
  where id = v_amortization.id and dealer_id = p_dealer_id;

  update public.receivables
  set status = case when status = 'paid' then 'active' else status end,
      next_due_date = (
        select min(a.due_date)
        from public.amortizations a
        where a.receivable_id = v_payment.receivable_id and a.dealer_id = p_dealer_id and a.status <> 'paid'
      )
  where id = v_payment.receivable_id and dealer_id = p_dealer_id;

  -- Recalcula el estado de vencimiento de la cuenta con el cobro ya anulado.
  perform public.refresh_receivable_overdue(p_dealer_id, v_payment.receivable_id);
end;
$$;

revoke all on function public.void_receivable_payment(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_receivable_payment(uuid, uuid, uuid, text) to service_role;
