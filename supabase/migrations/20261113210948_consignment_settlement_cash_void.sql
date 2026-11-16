alter table public.consignment_settlement_payments
  add column reversal_transaction_id uuid references public.transactions (id) on delete restrict,
  add constraint consignment_settlement_payments_reversal_distinct
    check (reversal_transaction_id is null or reversal_transaction_id <> transaction_id);

create or replace function public.enforce_consignment_settlement_payment_immutability()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if tg_op = 'DELETE' then
    raise exception 'Los pagos al propietario no se eliminan; se anulan' using errcode = '42501';
  end if;
  if new.id is distinct from old.id
    or new.dealer_id is distinct from old.dealer_id
    or new.settlement_id is distinct from old.settlement_id
    or new.amount is distinct from old.amount
    or new.currency is distinct from old.currency
    or new.payment_date is distinct from old.payment_date
    or new.method is distinct from old.method
    or new.cash_box_id is distinct from old.cash_box_id
    or new.bank_account_id is distinct from old.bank_account_id
    or new.transaction_id is distinct from old.transaction_id
    or new.note is distinct from old.note
    or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at
  then
    raise exception 'Los datos del pago no se pueden modificar' using errcode = '42501';
  end if;
  if new.reversal_transaction_id is distinct from old.reversal_transaction_id
    and not (
      old.status = 'active'
      and new.status = 'void'
      and old.reversal_transaction_id is null
      and new.reversal_transaction_id is not null
    )
  then
    raise exception 'La reversa del movimiento solo se registra al anular el pago' using errcode = '42501';
  end if;
  if old.status = 'void' or (new.status is distinct from old.status and new.status <> 'void') then
    raise exception 'Transición de estado de pago inválida' using errcode = '42501';
  end if;
  return new;
end;
$function$;

create or replace function public.void_transaction(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_transaction_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_transaction public.transactions%rowtype;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may void transactions' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'Indica un motivo de anulacion de al menos cinco caracteres' using errcode = '22023';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_transaction
  from public.transactions t
  where t.id = p_transaction_id and t.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'El movimiento no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_transaction.record_status <> 'active' then
    raise exception 'El movimiento ya esta anulado' using errcode = '23514';
  end if;
  if exists (
    select 1
    from public.consignment_settlement_payments p
    where p.transaction_id = p_transaction_id and p.dealer_id = p_dealer_id
      and p.reversal_transaction_id is not null
  ) then
    raise exception 'El movimiento ya tiene una reversa compensatoria' using errcode = '23514';
  end if;

  update public.transactions
  set record_status = 'voided',
      void_reason = btrim(p_reason),
      voided_at = now(),
      voided_by = p_actor_id
  where id = p_transaction_id and dealer_id = p_dealer_id;
end;
$function$;

revoke all on function public.void_transaction(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_transaction(uuid, uuid, uuid, text) to service_role;

drop function public.void_consignment_settlement_payment(uuid, uuid, uuid, text);

create function public.void_consignment_settlement_payment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payment_id uuid,
  p_reason text,
  p_reversal_cash_box_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payment public.consignment_settlement_payments%rowtype;
  v_transaction public.transactions%rowtype;
  v_original_cash_box public.cash_boxes%rowtype;
  v_reversal_cash_box public.cash_boxes%rowtype;
  v_reversal_transaction_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el flujo del servidor puede anular pagos al propietario' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 then
    raise exception 'Indica un motivo de anulación de al menos cinco caracteres' using errcode = '22023';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_payment
  from public.consignment_settlement_payments p
  where p.id = p_payment_id and p.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'El pago no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_payment.status <> 'active' then
    raise exception 'El pago ya está anulado' using errcode = '23514';
  end if;

  -- Serializa con los pagos nuevos de la misma liquidación.
  perform 1
  from public.consignment_settlements s
  where s.id = v_payment.settlement_id and s.dealer_id = p_dealer_id
  for update;

  select * into v_transaction
  from public.transactions t
  where t.id = v_payment.transaction_id and t.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'El movimiento del pago no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_transaction.record_status <> 'active' then
    raise exception 'El movimiento del pago ya está anulado' using errcode = '23514';
  end if;
  if v_transaction.type <> 'expense' or v_transaction.amount <> v_payment.amount then
    raise exception 'El movimiento no coincide con el pago al propietario' using errcode = '23514';
  end if;

  if v_payment.method = 'cash' then
    if v_transaction.cash_box_id is distinct from v_payment.cash_box_id then
      raise exception 'El movimiento no coincide con la caja del pago' using errcode = '23514';
    end if;

    select * into v_original_cash_box
    from public.cash_boxes c
    where c.id = v_payment.cash_box_id and c.dealer_id = p_dealer_id
    for update;
    if not found then
      raise exception 'La caja original no existe para este concesionario' using errcode = 'P0002';
    end if;

    if v_original_cash_box.open_at is null or v_original_cash_box.closed_at is not null then
      if p_reversal_cash_box_id is null then
        raise exception 'Selecciona una caja abierta de la misma moneda para registrar la reversa' using errcode = '23514';
      end if;

      select * into v_reversal_cash_box
      from public.cash_boxes c
      where c.id = p_reversal_cash_box_id and c.dealer_id = p_dealer_id
      for update;
      if not found then
        raise exception 'La caja de reversa no pertenece a este concesionario' using errcode = 'P0002';
      end if;
      if not v_reversal_cash_box.is_active
        or v_reversal_cash_box.open_at is null
        or v_reversal_cash_box.closed_at is not null
      then
        raise exception 'La caja de reversa no está abierta' using errcode = '23514';
      end if;
      if v_reversal_cash_box.currency <> v_payment.currency then
        raise exception 'La caja de reversa debe usar la misma moneda del pago' using errcode = '23514';
      end if;

      insert into public.transactions (
        dealer_id, cash_box_id, type, amount, currency,
        counterparty, category, note, date, created_by
      ) values (
        p_dealer_id, p_reversal_cash_box_id, 'income', v_payment.amount, v_payment.currency,
        v_transaction.counterparty, 'Consignaciones',
        'Reversa del pago al propietario ' || p_payment_id::text || ': ' || btrim(p_reason),
        (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date, p_actor_id
      ) returning id into v_reversal_transaction_id;
    else
      if p_reversal_cash_box_id is not null then
        raise exception 'La caja original sigue abierta; no se necesita otra caja para la reversa' using errcode = '22023';
      end if;
      perform public.void_transaction(p_dealer_id, p_actor_id, v_payment.transaction_id, p_reason);
    end if;
  else
    if p_reversal_cash_box_id is not null then
      raise exception 'Solo los pagos en efectivo admiten una caja de reversa' using errcode = '22023';
    end if;
    perform public.void_transaction(p_dealer_id, p_actor_id, v_payment.transaction_id, p_reason);
  end if;

  update public.consignment_settlement_payments
  set status = 'void',
      reversal_transaction_id = v_reversal_transaction_id,
      voided_at = now(),
      voided_by = p_actor_id,
      void_reason = btrim(p_reason)
  where id = p_payment_id and dealer_id = p_dealer_id;

  update public.consignment_settlements
  set status = 'open'
  where id = v_payment.settlement_id and dealer_id = p_dealer_id and status = 'paid';
end;
$function$;

revoke all on function public.void_consignment_settlement_payment(uuid, uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.void_consignment_settlement_payment(uuid, uuid, uuid, text, uuid) to service_role;
