-- Cuentas por cobrar: un recibo con varias formas de pago.
--
-- Hasta ahora un cobro era una sola forma de pago aplicada a una cuota. Un cliente que paga una cuota con parte en
-- efectivo, parte en transferencia y parte en cheque obligaba a registrar tres cobros sueltos, sin relación entre sí,
-- y a anularlos uno por uno.
--
-- Ahora:
--   1. `payments.receipt_id` agrupa las líneas de un mismo recibo, junto con la modalidad de cuota
--      (`receipt_installment_mode`: `explicit` o `auto`) y la posición de línea (`receipt_line_index`).
--   2. `record_receivable_receipt` registra todas las líneas del recibo en una sola transacción, sobre una misma
--      cuota. Cada línea es un cobro de `record_receivable_payment` (su movimiento de banco o de caja, su asiento y
--      su idempotencia no cambian); si una falla no se guarda ninguna. El ITBIS retenido va en la primera línea.
--   3. `void_receivable_receipt` anula todas las líneas juntas. Un cobro que pertenece a un recibo ya no se puede
--      anular suelto con `void_receivable_payment`: dejaría el recibo a medias.
--
-- Protocolo común de locks (orden total sin lock global):
--   T1a: advisory lock por recibo (`dealer_id || ':receivable-receipt:' || receipt_id`)
--   T1b: advisory lock por pago (`'receivable-payment:' || payment_id`), ordenado por `payment_id`
--   T2:  `public.receivables` FOR UPDATE ordenado por `id`
--   T3:  `public.amortizations` FOR UPDATE ordenado por `id`
--   T4:  `public.payments` FOR UPDATE ordenado por `id`
--   T5a: `public.bank_accounts` FOR UPDATE ordenado por `id`
--   T5b: `public.cash_boxes` FOR UPDATE ordenado por `id`
--   T6:  `public.transactions` FOR UPDATE ordenado por `id`
--   T7:  contabilidad (`journal_entries` / `dealer_id || ':posting'` vía triggers y helpers contables)
--
-- Los cobros anteriores no tienen recibo y se siguen anulando como hasta ahora.

-- ---------------------------------------------------------------------------
-- 1. Recibo al que pertenece cada línea de cobro y modalidad durable
-- ---------------------------------------------------------------------------
alter table public.payments
  add column if not exists receipt_id uuid,
  add column if not exists receipt_installment_mode text,
  add column if not exists receipt_line_index smallint;

do $$
begin
  alter table public.payments
    add constraint payments_receipt_installment_mode_check
    check (receipt_installment_mode is null or (receipt_id is not null and receipt_installment_mode in ('explicit', 'auto')));
exception when duplicate_object then null;
end $$;

do $$
begin
  alter table public.payments
    add constraint payments_receipt_line_index_check
    check (receipt_line_index is null or (receipt_id is not null and receipt_line_index between 1 and 10));
exception when duplicate_object then null;
end $$;

create index if not exists payments_receipt_idx
  on public.payments (dealer_id, receipt_id)
  where receipt_id is not null;

-- ---------------------------------------------------------------------------
-- 2. Cobro individual de CxC: adquiere T1b y respeta T1b -> T2 -> T3 -> T5a -> T5b -> T7
--    (parte de 20261204110000_receivable_installment_paid_at.sql)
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
  if not found or v_receivable.status <> 'active' then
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

  return p_payment_id;
end;
$$;

revoke all on function public.record_receivable_payment(uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.record_receivable_payment(uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text, uuid, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Registrar un recibo con varias líneas
--    p_lines: [{ payment_id, method, amount, cash_box_id?, bank_account_id?, reference? }]
-- ---------------------------------------------------------------------------
drop function if exists public.record_receivable_receipt(uuid, uuid, uuid, uuid, uuid, date, text, numeric, jsonb);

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
  if not found or v_receivable.status <> 'active' then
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

-- ---------------------------------------------------------------------------
-- 4. Anular un movimiento interno con orden común T5a -> T5b -> T6 -> T7
--    (copia exacta de `void_transaction_internal` de 20261202150000; solo ordena locks previos)
-- ---------------------------------------------------------------------------
create or replace function public.void_transaction_internal(
  p_dealer_id uuid, p_actor_id uuid, p_transaction_id uuid, p_reason text, p_allow_automatic boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_transaction public.transactions%rowtype;
  v_tx_bank_id uuid;
  v_tx_cash_id uuid;
  v_entry_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may void transactions' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'Indica un motivo de anulacion de al menos cinco caracteres' using errcode = '22023';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select t.bank_account_id, t.cash_box_id
  into v_tx_bank_id, v_tx_cash_id
  from public.transactions t
  where t.id = p_transaction_id and t.dealer_id = p_dealer_id;

  -- T5a / T5b antes de T6 para no invertir el orden contra triggers de saldo.
  if v_tx_bank_id is not null then
    perform 1 from public.bank_accounts b where b.id = v_tx_bank_id and b.dealer_id = p_dealer_id for update;
  end if;
  if v_tx_cash_id is not null then
    perform 1 from public.cash_boxes c where c.id = v_tx_cash_id and c.dealer_id = p_dealer_id for update;
  end if;

  -- T6
  select * into v_transaction from public.transactions t
  where t.id = p_transaction_id and t.dealer_id = p_dealer_id for update;
  if not found then
    raise exception 'El movimiento no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_transaction.record_status <> 'active' then
    raise exception 'El movimiento ya esta anulado' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.consignment_settlement_payments p
    where p.transaction_id = p_transaction_id and p.dealer_id = p_dealer_id
      and p.reversal_transaction_id is not null
  ) then
    raise exception 'El movimiento ya tiene una reversa compensatoria' using errcode = '23514';
  end if;
  if v_transaction.origin_type in ('automatic', 'transfer_leg') and not p_allow_automatic then
    raise exception 'Este movimiento automático se anula desde su operación de origen' using errcode = '23514';
  end if;
  select e.id into v_entry_id from public.journal_entries e
  where e.dealer_id = p_dealer_id and e.source_type = 'manual_transaction'
    and e.source_id = p_transaction_id and e.reversal_of is null and e.status = 'posted';
  if v_entry_id is not null then
    if exists (select 1 from public.journal_entries where reversal_of = v_entry_id) then
      raise exception 'El asiento ya fue reversado' using errcode = '23514';
    end if;
    perform public.reverse_journal_entry(v_entry_id, current_date, btrim(p_reason));
  end if;
  update public.transactions
  set record_status = 'voided', void_reason = btrim(p_reason),
      voided_at = now(), voided_by = p_actor_id
  where id = p_transaction_id and dealer_id = p_dealer_id;
end;
$function$;

revoke all on function public.void_transaction_internal(uuid, uuid, uuid, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.void_transaction_internal(uuid, uuid, uuid, text, boolean) to service_role;

-- ---------------------------------------------------------------------------
-- 5. Un cobro de un recibo solo se anula con el recibo completo
--    Orden común: T1b -> T2 -> T3 -> T4 -> T5a -> T5b -> T6 -> T7
-- ---------------------------------------------------------------------------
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
end;
$$;

revoke all on function public.void_receivable_payment(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_receivable_payment(uuid, uuid, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 6. Anular un recibo: todas sus líneas activas, juntas
--    Orden común: T1a -> T1b -> T2 -> T3 -> T4 -> T5a -> T5b -> T6 -> T7
-- ---------------------------------------------------------------------------
create or replace function public.void_receivable_receipt(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_receipt_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_receivable_id uuid;
  v_payment_id uuid;
  v_voided integer := 0;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server receipt flow may void customer payments' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_receipt_id is null then
    raise exception 'Invalid customer receipt details' using errcode = '22023';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'A void reason of at least five characters is required' using errcode = '22023';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  -- T1a
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':receivable-receipt:' || p_receipt_id::text, 0)
  );

  select p.receivable_id into v_receivable_id
  from public.payments p
  where p.dealer_id = p_dealer_id and p.receipt_id = p_receipt_id and p.record_status = 'active'
  limit 1;
  if v_receivable_id is null then
    raise exception 'Receipt is not active for this dealer' using errcode = 'P0002';
  end if;

  -- T1b: locks por payment_id en orden ascendente.
  for v_payment_id in
    select p.id from public.payments p
    where p.dealer_id = p_dealer_id and p.receipt_id = p_receipt_id and p.record_status = 'active'
    order by p.id
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('receivable-payment:' || v_payment_id::text, 0)
    );
  end loop;

  -- T2: cuenta por cobrar
  perform 1 from public.receivables r where r.id = v_receivable_id and r.dealer_id = p_dealer_id for update;

  -- T3: cuotas implicadas
  perform 1
  from public.amortizations a
  where a.dealer_id = p_dealer_id
    and a.id in (
      select distinct p.amortization_id
      from public.payments p
      where p.dealer_id = p_dealer_id and p.receipt_id = p_receipt_id
        and p.record_status = 'active' and p.amortization_id is not null
    )
  order by a.id
  for update;

  -- T4: líneas de pago del recibo
  perform 1
  from public.payments p
  where p.dealer_id = p_dealer_id and p.receipt_id = p_receipt_id and p.record_status = 'active'
  order by p.id
  for update;

  -- T5a: bancos implicados
  perform 1
  from public.bank_accounts b
  where b.dealer_id = p_dealer_id
    and b.id in (
      select p.bank_account_id
      from public.payments p
      where p.dealer_id = p_dealer_id and p.receipt_id = p_receipt_id
        and p.record_status = 'active' and p.bank_account_id is not null
      union
      select t.bank_account_id
      from public.payments p
      join public.transactions t on t.id = p.transaction_id and t.dealer_id = p.dealer_id
      where p.dealer_id = p_dealer_id and p.receipt_id = p_receipt_id
        and p.record_status = 'active' and t.bank_account_id is not null
    )
  order by b.id
  for update;

  -- T5b: cajas implicadas
  perform 1
  from public.cash_boxes c
  where c.dealer_id = p_dealer_id
    and c.id in (
      select p.cash_box_id
      from public.payments p
      where p.dealer_id = p_dealer_id and p.receipt_id = p_receipt_id
        and p.record_status = 'active' and p.cash_box_id is not null
      union
      select t.cash_box_id
      from public.payments p
      join public.transactions t on t.id = p.transaction_id and t.dealer_id = p.dealer_id
      where p.dealer_id = p_dealer_id and p.receipt_id = p_receipt_id
        and p.record_status = 'active' and t.cash_box_id is not null
    )
  order by c.id
  for update;

  -- T6: movimientos enlazados
  perform 1
  from public.transactions t
  where t.dealer_id = p_dealer_id
    and t.id in (
      select p.transaction_id
      from public.payments p
      where p.dealer_id = p_dealer_id and p.receipt_id = p_receipt_id
        and p.record_status = 'active' and p.transaction_id is not null
    )
  order by t.id
  for update;

  -- Autoriza a `void_receivable_payment` a anular las líneas de este recibo (solo dentro de esta transacción).
  perform set_config('autiva.voiding_receipt', p_receipt_id::text, true);
  for v_payment_id in
    select p.id from public.payments p
    where p.dealer_id = p_dealer_id and p.receipt_id = p_receipt_id and p.record_status = 'active'
    order by p.created_at, p.id
  loop
    perform public.void_receivable_payment(p_dealer_id, p_actor_id, v_payment_id, p_reason);
    v_voided := v_voided + 1;
  end loop;
  perform set_config('autiva.voiding_receipt', '', true);

  if v_voided = 0 then
    raise exception 'Receipt is not active for this dealer' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.void_receivable_receipt(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_receivable_receipt(uuid, uuid, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 7. Transferencias y su anulación: orden común T5a -> T5b -> T6 -> T7
--    (copias exactas de 20261202150000; solo pre-bloquean en orden T5a -> T5b -> T6)
-- ---------------------------------------------------------------------------
create or replace function public.transfer_funds(
  p_dealer_id uuid, p_actor_id uuid, p_from_bank_id uuid, p_from_cash_id uuid,
  p_to_bank_id uuid, p_to_cash_id uuid, p_amount numeric, p_date date, p_note text,
  p_exchange_rate numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_from_currency public.currency;
  v_to_currency public.currency;
  v_from_name text;
  v_to_name text;
  v_from_account uuid;
  v_to_account uuid;
  v_active boolean;
  v_open_at timestamptz;
  v_closed_at timestamptz;
  v_group_id uuid := gen_random_uuid();
  v_entry_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may transfer funds' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 or p_date is null then
    raise exception 'Monto o fecha de transferencia invalidos' using errcode = '22023';
  end if;
  if num_nonnulls(p_from_bank_id, p_from_cash_id) <> 1 or num_nonnulls(p_to_bank_id, p_to_cash_id) <> 1 then
    raise exception 'La transferencia necesita un origen y un destino' using errcode = '22023';
  end if;
  if p_from_bank_id = p_to_bank_id and p_from_bank_id is not null
    or p_from_cash_id = p_to_cash_id and p_from_cash_id is not null then
    raise exception 'El origen y el destino no pueden ser iguales' using errcode = '23514';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  -- T5a -> T5b: siempre bancos en orden por id antes de cajas en orden por id.
  perform 1
  from public.bank_accounts b
  where b.dealer_id = p_dealer_id
    and b.id in (p_from_bank_id, p_to_bank_id)
  order by b.id
  for update;

  perform 1
  from public.cash_boxes c
  where c.dealer_id = p_dealer_id
    and c.id in (p_from_cash_id, p_to_cash_id)
  order by c.id
  for update;

  if p_from_bank_id is not null then
    select currency, is_active, name, accounting_account_id into v_from_currency, v_active, v_from_name, v_from_account
    from public.bank_accounts where id = p_from_bank_id and dealer_id = p_dealer_id for update;
  else
    select currency, is_active, name, accounting_account_id, open_at, closed_at
    into v_from_currency, v_active, v_from_name, v_from_account, v_open_at, v_closed_at
    from public.cash_boxes where id = p_from_cash_id and dealer_id = p_dealer_id for update;
  end if;
  if not found then raise exception 'La cuenta de origen no existe' using errcode = 'P0002'; end if;
  if not v_active or p_from_cash_id is not null and (v_open_at is null or v_closed_at is not null) then
    raise exception 'La cuenta o caja de origen no está disponible' using errcode = '23514';
  end if;
  if p_to_bank_id is not null then
    select currency, is_active, name, accounting_account_id into v_to_currency, v_active, v_to_name, v_to_account
    from public.bank_accounts where id = p_to_bank_id and dealer_id = p_dealer_id for update;
  else
    select currency, is_active, name, accounting_account_id, open_at, closed_at
    into v_to_currency, v_active, v_to_name, v_to_account, v_open_at, v_closed_at
    from public.cash_boxes where id = p_to_cash_id and dealer_id = p_dealer_id for update;
  end if;
  if not found then raise exception 'La cuenta de destino no existe' using errcode = 'P0002'; end if;
  if not v_active or p_to_cash_id is not null and (v_open_at is null or v_closed_at is not null) then
    raise exception 'La cuenta o caja de destino no está disponible' using errcode = '23514';
  end if;
  if v_from_currency <> v_to_currency then
    raise exception 'El origen y el destino deben usar la misma moneda' using errcode = '23514';
  end if;
  if v_from_currency = 'USD' and (p_exchange_rate is null or p_exchange_rate <= 0) then
    raise exception 'Indica una tasa de cambio positiva para transferencias en USD' using errcode = '23514';
  end if;
  insert into public.transactions (
    dealer_id, bank_account_id, cash_box_id, type, amount, currency, counterparty,
    category, note, date, created_by, origin_type, transfer_group_id
  ) values
    (p_dealer_id, p_from_bank_id, p_from_cash_id, 'expense', p_amount, v_from_currency,
     v_to_name, 'Transferencia', nullif(btrim(p_note), ''), p_date, p_actor_id, 'transfer_leg', v_group_id),
    (p_dealer_id, p_to_bank_id, p_to_cash_id, 'income', p_amount, v_to_currency,
     v_from_name, 'Transferencia', nullif(btrim(p_note), ''), p_date, p_actor_id, 'transfer_leg', v_group_id);

  if v_from_account is null then
    select account_id into v_from_account from public.accounting_posting_rules
    where dealer_id = p_dealer_id and event_type = 'transfer'
      and role = case when p_from_bank_id is not null then 'bank' else 'cash' end;
  end if;
  if v_to_account is null then
    select account_id into v_to_account from public.accounting_posting_rules
    where dealer_id = p_dealer_id and event_type = 'transfer'
      and role = case when p_to_bank_id is not null then 'bank' else 'cash' end;
  end if;
  if v_from_account is not null and v_to_account is not null then
    insert into public.journal_entries (dealer_id, entry_date, description, source_type, source_id, created_by)
    values (p_dealer_id, p_date, coalesce(nullif(btrim(p_note), ''), 'Transferencia interna'),
      'transaction_transfer', v_group_id, p_actor_id) returning id into v_entry_id;
    insert into public.journal_lines (
      dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, exchange_rate, memo
    ) values
      (p_dealer_id, v_entry_id, v_to_account, p_amount, 0, v_from_currency,
       round(p_amount * coalesce(p_exchange_rate, 1), 2), 0, case when v_from_currency = 'USD' then p_exchange_rate end, p_note),
      (p_dealer_id, v_entry_id, v_from_account, 0, p_amount, v_from_currency,
       0, round(p_amount * coalesce(p_exchange_rate, 1), 2), case when v_from_currency = 'USD' then p_exchange_rate end, p_note);
    perform public.post_journal_entry(v_entry_id);
  end if;
end;
$function$;

revoke all on function public.transfer_funds(uuid, uuid, uuid, uuid, uuid, uuid, numeric, date, text, numeric) from public, anon, authenticated;
grant execute on function public.transfer_funds(uuid, uuid, uuid, uuid, uuid, uuid, numeric, date, text, numeric) to service_role;

create or replace function public.void_transfer(p_dealer_id uuid, p_actor_id uuid, p_group_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_bank_ids uuid[];
  v_cash_ids uuid[];
  v_count integer;
  v_entry_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may void transfers' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'Indica un motivo de anulacion de al menos cinco caracteres' using errcode = '22023';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select
    array_agg(distinct t.bank_account_id) filter (where t.bank_account_id is not null),
    array_agg(distinct t.cash_box_id) filter (where t.cash_box_id is not null)
  into v_bank_ids, v_cash_ids
  from public.transactions t
  where t.dealer_id = p_dealer_id and t.transfer_group_id = p_group_id;

  -- T5a -> T5b -> T6
  if coalesce(cardinality(v_bank_ids), 0) > 0 then
    perform 1 from public.bank_accounts b
    where b.dealer_id = p_dealer_id and b.id = any (v_bank_ids)
    order by b.id
    for update;
  end if;
  if coalesce(cardinality(v_cash_ids), 0) > 0 then
    perform 1 from public.cash_boxes c
    where c.dealer_id = p_dealer_id and c.id = any (v_cash_ids)
    order by c.id
    for update;
  end if;

  perform 1 from public.transactions where dealer_id = p_dealer_id and transfer_group_id = p_group_id order by id for update;
  select count(*) into v_count from public.transactions
  where dealer_id = p_dealer_id and transfer_group_id = p_group_id and origin_type = 'transfer_leg';
  if v_count <> 2 then raise exception 'La transferencia está incompleta o no existe' using errcode = '23514'; end if;
  if exists (select 1 from public.transactions where dealer_id = p_dealer_id and transfer_group_id = p_group_id and record_status <> 'active') then
    if (select count(*) from public.transactions where dealer_id = p_dealer_id and transfer_group_id = p_group_id and record_status = 'voided') = 2
      and not exists (
        select 1 from public.journal_entries e
        where e.dealer_id = p_dealer_id and e.source_type = 'transaction_transfer'
          and e.source_id = p_group_id and e.reversal_of is null and e.status = 'posted'
          and not exists (select 1 from public.journal_entries r where r.reversal_of = e.id)
      ) then
      return;
    end if;
    raise exception 'La transferencia ya fue anulada parcialmente' using errcode = '23514';
  end if;
  select id into v_entry_id from public.journal_entries
  where dealer_id = p_dealer_id and source_type = 'transaction_transfer' and source_id = p_group_id
    and reversal_of is null and status = 'posted';
  if v_entry_id is not null then
    perform public.reverse_journal_entry(v_entry_id, current_date, btrim(p_reason));
  end if;
  update public.transactions set record_status = 'voided',
    void_reason = btrim(p_reason), voided_at = now(), voided_by = p_actor_id
  where dealer_id = p_dealer_id and transfer_group_id = p_group_id and record_status = 'active';
end;
$function$;

revoke all on function public.void_transfer(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_transfer(uuid, uuid, uuid, text) to service_role;
