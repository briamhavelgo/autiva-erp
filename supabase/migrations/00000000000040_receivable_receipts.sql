-- =====================================================================
-- 40_receivable_receipts.sql — Cobros de cuentas por cobrar con historial.
-- Registra cada recibo como fila en payments y actualiza cuota/cuenta de
-- forma atómica; sin movimiento bancario (igual que los pagos a proveedores).
-- =====================================================================

alter table public.payments
  add column itbis_retained numeric(14, 2) not null default 0 check (itbis_retained >= 0);

comment on column public.payments.itbis_retained is 'ITBIS withheld by the customer on a receivable receipt; mirrors amortizations.itbis_retained for IT-1.';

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
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_dealer uuid;
  v_actor_role text;
  v_actor_active boolean;
  v_receivable public.receivables%rowtype;
  v_amortization public.amortizations%rowtype;
  v_existing_payment public.payments%rowtype;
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

  select p.dealer_id, p.role::text, p.is_active
  into v_actor_dealer, v_actor_role, v_actor_active
  from public.profiles p
  where p.id = p_actor_id;
  if v_actor_dealer is distinct from p_dealer_id or v_actor_active is distinct from true
    or v_actor_role not in ('owner', 'admin', 'manager', 'finance')
  then
    raise exception 'Actor cannot record a customer receipt for this dealer' using errcode = '42501';
  end if;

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

  insert into public.payments (id, dealer_id, receivable_id, amount, itbis_retained, currency, method, date, note, created_by)
  values (p_payment_id, p_dealer_id, p_receivable_id, p_amount, p_itbis_retained, v_receivable.currency, p_method, p_payment_date, p_note, p_actor_id);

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

revoke all on function public.record_receivable_payment(uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text) from public, anon, authenticated;
grant execute on function public.record_receivable_payment(uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text) to service_role;
