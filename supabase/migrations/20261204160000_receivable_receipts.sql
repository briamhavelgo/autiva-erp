-- Cuentas por cobrar: un recibo con varias formas de pago.
--
-- Hasta ahora un cobro era una sola forma de pago aplicada a una cuota. Un cliente que paga una cuota con parte en
-- efectivo, parte en transferencia y parte en cheque obligaba a registrar tres cobros sueltos, sin relación entre sí,
-- y a anularlos uno por uno.
--
-- Ahora:
--   1. `payments.receipt_id` agrupa las líneas de un mismo recibo.
--   2. `record_receivable_receipt` registra todas las líneas del recibo en una sola transacción, sobre una misma
--      cuota. Cada línea es un cobro de `record_receivable_payment` (su movimiento de banco o de caja, su asiento y
--      su idempotencia no cambian); si una falla no se guarda ninguna. El ITBIS retenido va en la primera línea.
--   3. `void_receivable_receipt` anula todas las líneas juntas. Un cobro que pertenece a un recibo ya no se puede
--      anular suelto con `void_receivable_payment`: dejaría el recibo a medias.
--
-- Los cobros anteriores no tienen recibo y se siguen anulando como hasta ahora.

-- ---------------------------------------------------------------------------
-- 1. Recibo al que pertenece cada línea de cobro
-- ---------------------------------------------------------------------------
alter table public.payments
  add column if not exists receipt_id uuid;

create index if not exists payments_receipt_idx
  on public.payments (dealer_id, receipt_id)
  where receipt_id is not null;

-- ---------------------------------------------------------------------------
-- 2. Registrar un recibo con varias líneas
--    p_lines: [{ payment_id, method, amount, cash_box_id?, bank_account_id?, reference? }]
-- ---------------------------------------------------------------------------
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
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_receivable public.receivables%rowtype;
  v_amortization public.amortizations%rowtype;
  v_row record;
  v_ids uuid[] := '{}';
  v_total numeric := 0;
  v_payment_id uuid;
  v_amount numeric;
  v_method text;
  v_cash_box_id uuid;
  v_bank_account_id uuid;
  v_existing integer;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server receipt flow may record customer payments' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_receipt_id is null or p_receivable_id is null
    or p_payment_date is null or p_itbis_retained is null or p_itbis_retained < 0
    or p_lines is null or jsonb_typeof(p_lines) <> 'array'
  then
    raise exception 'Invalid customer receipt details' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) < 1 or jsonb_array_length(p_lines) > 10 then
    raise exception 'A receipt needs between one and ten payment lines' using errcode = '22023';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  -- Cada línea: forma de pago válida, monto con dos decimales y el destino que le corresponde.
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
    v_total := v_total + v_amount;
  end loop;

  -- Reintento del mismo recibo: devuelve el existente si es idéntico, y rechaza uno distinto o anulado.
  select count(*) into v_existing
  from public.payments p
  where p.dealer_id = p_dealer_id and p.receipt_id = p_receipt_id;
  if v_existing > 0 then
    if v_existing <> jsonb_array_length(p_lines)
      or exists (
        select 1 from public.payments p
        where p.dealer_id = p_dealer_id and p.receipt_id = p_receipt_id
          and (p.record_status <> 'active' or not (p.id = any (v_ids)) or p.receivable_id is distinct from p_receivable_id)
      )
    then
      raise exception 'Receipt idempotency key is already associated with different or voided data' using errcode = '23505';
    end if;
    return p_receipt_id;
  end if;
  if exists (select 1 from public.payments p where p.id = any (v_ids)) then
    raise exception 'A payment of this receipt was already recorded outside of it' using errcode = '23505';
  end if;

  -- Registrar y anular cobros se serializan sobre la cuenta por cobrar.
  select * into v_receivable
  from public.receivables r
  where r.id = p_receivable_id and r.dealer_id = p_dealer_id
  for update;
  if not found or v_receivable.status <> 'active' then
    raise exception 'Receivable is not active for this dealer' using errcode = 'P0002';
  end if;

  -- La cuota es una sola para todo el recibo: la elegida o la más antigua pendiente.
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
    set receipt_id = p_receipt_id
    where id = v_payment_id and dealer_id = p_dealer_id;
  end loop;

  return p_receipt_id;
end;
$$;

revoke all on function public.record_receivable_receipt(uuid, uuid, uuid, uuid, uuid, date, text, numeric, jsonb) from public, anon, authenticated;
grant execute on function public.record_receivable_receipt(uuid, uuid, uuid, uuid, uuid, date, text, numeric, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Un cobro de un recibo solo se anula con el recibo completo
--    (copia de `void_receivable_payment` de 20261203130000; solo agrega la comprobación del recibo)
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

  -- Registrar y anular cobros se serializan sobre la cuenta por cobrar antes de recalcular sus saldos.
  select * into v_receivable from public.receivables r
  where r.id = v_payment.receivable_id and r.dealer_id = p_dealer_id
  for update;
  if not found or v_receivable.status = 'cancelled' then
    raise exception 'Receivable is not available for this dealer' using errcode = 'P0002';
  end if;

  select * into v_amortization from public.amortizations a
  where a.id = v_payment.amortization_id and a.receivable_id = v_payment.receivable_id and a.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'The installment of this receipt is not available' using errcode = 'P0002';
  end if;
  if v_amortization.status = 'adjusted' then
    raise exception 'The installment was adjusted and its receipts cannot be voided' using errcode = '23514';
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
-- 4. Anular un recibo: todas sus líneas activas, juntas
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

  select p.receivable_id into v_receivable_id
  from public.payments p
  where p.dealer_id = p_dealer_id and p.receipt_id = p_receipt_id and p.record_status = 'active'
  limit 1;
  if v_receivable_id is null then
    raise exception 'Receipt is not active for this dealer' using errcode = 'P0002';
  end if;

  -- Mismo orden de bloqueo que registrar: primero la cuenta por cobrar.
  perform 1 from public.receivables r where r.id = v_receivable_id and r.dealer_id = p_dealer_id for update;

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
