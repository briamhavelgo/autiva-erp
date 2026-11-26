-- Pago al propietario y cierre de la liquidación (tarjeta #12).
--
-- Sobre la liquidación de #11: el saldo del propietario se paga en uno o más pagos
-- (parciales o total), cada uno desde una caja abierta o una cuenta bancaria, con el
-- responsable que lo registró. Cada pago genera su movimiento de salida en caja/banco.
-- Cuando lo pagado iguala el saldo, la liquidación queda `paid` (cierre con saldo cero).
-- Un pago se anula con motivo: reversa su movimiento y reabre la liquidación.
--
-- Fuera de alcance (pendiente de #4/#5 y del contador): asiento contable del pago.

create table public.consignment_settlement_payments (
  id uuid primary key,
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  settlement_id uuid not null references public.consignment_settlements (id) on delete restrict,
  amount numeric(14, 2) not null check (amount > 0),
  currency public.currency not null,
  payment_date date not null,
  method text not null check (method in ('cash', 'transfer', 'check')),
  cash_box_id uuid references public.cash_boxes (id) on delete restrict,
  bank_account_id uuid references public.bank_accounts (id) on delete restrict,
  transaction_id uuid not null references public.transactions (id) on delete restrict,
  note text check (note is null or char_length(note) <= 500),
  status text not null default 'active' check (status in ('active', 'void')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references public.profiles (id) on delete set null,
  void_reason text,
  constraint consignment_settlement_payments_source_check check (
    (method = 'cash' and cash_box_id is not null and bank_account_id is null)
    or (method <> 'cash' and bank_account_id is not null and cash_box_id is null)
  ),
  constraint consignment_settlement_payments_void_check check (
    (status = 'void') = (voided_at is not null and nullif(btrim(void_reason), '') is not null)
  )
);

create index consignment_settlement_payments_settlement_idx
  on public.consignment_settlement_payments (settlement_id, created_at);
create index consignment_settlement_payments_dealer_idx
  on public.consignment_settlement_payments (dealer_id, payment_date desc);

alter table public.consignment_settlement_payments enable row level security;
revoke all on table public.consignment_settlement_payments from public, anon, authenticated, service_role;
grant select on table public.consignment_settlement_payments to authenticated, service_role;

create policy consignment_settlement_payments_read
  on public.consignment_settlement_payments for select to authenticated
  using (
    (
      dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'finance', 'viewer']))
    )
    or (select public.is_superadmin())
  );

-- Un pago solo cambia de activo a anulado; nada más se edita ni se elimina.
create function public.enforce_consignment_settlement_payment_immutability()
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
  if old.status = 'void' or (new.status is distinct from old.status and new.status <> 'void') then
    raise exception 'Transición de estado de pago inválida' using errcode = '42501';
  end if;
  return new;
end;
$function$;

revoke all on function public.enforce_consignment_settlement_payment_immutability() from public, anon, authenticated, service_role;

create trigger consignment_settlement_payments_enforce_immutability
  before update or delete on public.consignment_settlement_payments
  for each row execute function public.enforce_consignment_settlement_payment_immutability();

-- La liquidación puede reabrirse (paid -> open) cuando se anula un pago.
create or replace function public.enforce_consignment_settlement_immutability()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if tg_op = 'DELETE' then
    raise exception 'Las liquidaciones de consignación no se eliminan' using errcode = '42501';
  end if;

  if new.id is distinct from old.id
    or new.dealer_id is distinct from old.dealer_id
    or new.consignment_id is distinct from old.consignment_id
    or new.vehicle_id is distinct from old.vehicle_id
    or new.sale_order_id is distinct from old.sale_order_id
    or new.currency is distinct from old.currency
    or new.sale_amount is distinct from old.sale_amount
    or new.commission_rate is distinct from old.commission_rate
    or new.commission_amount is distinct from old.commission_amount
    or new.owner_amount is distinct from old.owner_amount
    or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at
  then
    raise exception 'Los importes y las referencias de la liquidación no se pueden modificar'
      using errcode = '42501';
  end if;

  if new.status is distinct from old.status then
    if not (
      (old.status = 'open' and new.status in ('paid', 'void'))
      or (old.status = 'paid' and new.status = 'open')
    ) then
      raise exception 'Transición de estado de liquidación inválida' using errcode = '42501';
    end if;
  elsif new.voided_at is distinct from old.voided_at or new.void_reason is distinct from old.void_reason then
    raise exception 'La anulación solo se registra al cambiar el estado' using errcode = '42501';
  end if;

  return new;
end;
$function$;

-- Revertir la venta se bloquea si el propietario ya recibió algún pago activo.
create or replace function public.void_consignment_settlement_on_revert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if old.status::text = 'sold' and new.status::text <> 'sold' then
    if exists (
      select 1
      from public.consignment_settlement_payments p
      join public.consignment_settlements s on s.id = p.settlement_id
      where s.consignment_id = new.id and s.status <> 'void' and p.status = 'active'
    ) then
      raise exception 'La liquidación ya tiene pagos al propietario; anúlalos antes de revertir la venta'
        using errcode = '23514';
    end if;
    update public.consignment_settlements
    set status = 'void', voided_at = now(), void_reason = 'Venta revertida'
    where consignment_id = new.id and status = 'open';
  end if;
  return new;
end;
$function$;

-- Registra un pago al propietario (parcial o total). Idempotente por p_payment_id.
create function public.pay_consignment_settlement(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payment_id uuid,
  p_settlement_id uuid,
  p_amount numeric,
  p_payment_date date,
  p_method text,
  p_cash_box_id uuid,
  p_bank_account_id uuid,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing public.consignment_settlement_payments%rowtype;
  v_settlement public.consignment_settlements%rowtype;
  v_cash_box public.cash_boxes%rowtype;
  v_bank public.bank_accounts%rowtype;
  v_owner text;
  v_paid numeric(14, 2);
  v_transaction_id uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el flujo del servidor puede registrar pagos al propietario' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_payment_id is null or p_settlement_id is null
    or p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2)
    or p_payment_date is null or p_method is null or p_method not in ('cash', 'transfer', 'check')
    or (v_note is not null and char_length(v_note) > 500)
  then
    raise exception 'Datos de pago inválidos' using errcode = '22023';
  end if;
  if p_payment_date > (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date then
    raise exception 'La fecha del pago no puede ser futura' using errcode = '23514';
  end if;
  if p_method = 'cash' and (p_cash_box_id is null or p_bank_account_id is not null) then
    raise exception 'Selecciona la caja de la que sale el efectivo' using errcode = '22023';
  end if;
  if p_method <> 'cash' and (p_bank_account_id is null or p_cash_box_id is not null) then
    raise exception 'Selecciona la cuenta bancaria de la que sale el pago' using errcode = '22023';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  -- Reintento con la misma clave: devuelve lo ya registrado si los datos coinciden.
  select * into v_existing from public.consignment_settlement_payments p where p.id = p_payment_id;
  if found then
    if v_existing.dealer_id is distinct from p_dealer_id
      or v_existing.settlement_id is distinct from p_settlement_id
      or v_existing.amount is distinct from p_amount
      or v_existing.payment_date is distinct from p_payment_date
      or v_existing.method is distinct from p_method
      or v_existing.status <> 'active'
    then
      raise exception 'La clave del pago ya está asociada a otros datos o a un pago anulado' using errcode = '23505';
    end if;
    return p_payment_id;
  end if;

  select * into v_settlement
  from public.consignment_settlements s
  where s.id = p_settlement_id and s.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'La liquidación no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_settlement.status <> 'open' then
    raise exception 'La liquidación no está abierta para pagos' using errcode = '23514';
  end if;

  select coalesce(sum(p.amount), 0) into v_paid
  from public.consignment_settlement_payments p
  where p.settlement_id = p_settlement_id and p.status = 'active';
  if v_paid + p_amount > v_settlement.owner_amount then
    raise exception 'El pago excede el saldo pendiente con el propietario' using errcode = '23514';
  end if;

  if p_method = 'cash' then
    select * into v_cash_box
    from public.cash_boxes c
    where c.id = p_cash_box_id and c.dealer_id = p_dealer_id
    for update;
    if not found then
      raise exception 'La caja no pertenece a este concesionario' using errcode = 'P0002';
    end if;
    if not v_cash_box.is_active or v_cash_box.open_at is null or v_cash_box.closed_at is not null then
      raise exception 'La caja seleccionada no está abierta' using errcode = '23514';
    end if;
    if v_cash_box.currency <> v_settlement.currency then
      raise exception 'La moneda de la caja no coincide con la liquidación' using errcode = '23514';
    end if;
  else
    select * into v_bank
    from public.bank_accounts b
    where b.id = p_bank_account_id and b.dealer_id = p_dealer_id
    for update;
    if not found then
      raise exception 'La cuenta bancaria no pertenece a este concesionario' using errcode = 'P0002';
    end if;
    if not v_bank.is_active then
      raise exception 'La cuenta bancaria no está activa' using errcode = '23514';
    end if;
    if v_bank.currency <> v_settlement.currency then
      raise exception 'La moneda de la cuenta no coincide con la liquidación' using errcode = '23514';
    end if;
  end if;

  select c.owner_name into v_owner
  from public.consignments c
  where c.id = v_settlement.consignment_id;

  insert into public.transactions (
    dealer_id, cash_box_id, bank_account_id, type, amount, currency,
    counterparty, category, note, date, created_by
  ) values (
    p_dealer_id, p_cash_box_id, p_bank_account_id, 'expense', p_amount, v_settlement.currency,
    coalesce(v_owner, 'Propietario'), 'Consignaciones',
    coalesce(v_note, 'Pago de liquidación de consignación'), p_payment_date, p_actor_id
  ) returning id into v_transaction_id;

  insert into public.consignment_settlement_payments (
    id, dealer_id, settlement_id, amount, currency, payment_date, method,
    cash_box_id, bank_account_id, transaction_id, note, created_by
  ) values (
    p_payment_id, p_dealer_id, p_settlement_id, p_amount, v_settlement.currency, p_payment_date, p_method,
    p_cash_box_id, p_bank_account_id, v_transaction_id, v_note, p_actor_id
  );

  if v_paid + p_amount = v_settlement.owner_amount then
    update public.consignment_settlements set status = 'paid' where id = p_settlement_id;
  end if;

  return p_payment_id;
end;
$function$;

revoke all on function public.pay_consignment_settlement(uuid, uuid, uuid, uuid, numeric, date, text, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.pay_consignment_settlement(uuid, uuid, uuid, uuid, numeric, date, text, uuid, uuid, text) to service_role;

-- Anula un pago: reversa su movimiento de caja/banco y reabre la liquidación si estaba cerrada.
create function public.void_consignment_settlement_payment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payment_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payment public.consignment_settlement_payments%rowtype;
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
  perform 1 from public.consignment_settlements s where s.id = v_payment.settlement_id for update;

  perform public.void_transaction(p_dealer_id, p_actor_id, v_payment.transaction_id, p_reason);

  update public.consignment_settlement_payments
  set status = 'void', voided_at = now(), voided_by = p_actor_id, void_reason = btrim(p_reason)
  where id = p_payment_id;

  update public.consignment_settlements
  set status = 'open'
  where id = v_payment.settlement_id and status = 'paid';
end;
$function$;

revoke all on function public.void_consignment_settlement_payment(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_consignment_settlement_payment(uuid, uuid, uuid, text) to service_role;

-- Anula una liquidación que no tiene pagos activos (p. ej. se calculó con datos erróneos).
create function public.void_consignment_settlement(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_settlement_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_settlement public.consignment_settlements%rowtype;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el flujo del servidor puede anular liquidaciones' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 then
    raise exception 'Indica un motivo de anulación de al menos cinco caracteres' using errcode = '22023';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_settlement
  from public.consignment_settlements s
  where s.id = p_settlement_id and s.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'La liquidación no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_settlement.status <> 'open' then
    raise exception 'Solo se anula una liquidación abierta' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.consignment_settlement_payments p
    where p.settlement_id = p_settlement_id and p.status = 'active'
  ) then
    raise exception 'La liquidación tiene pagos activos; anúlalos primero' using errcode = '23514';
  end if;

  update public.consignment_settlements
  set status = 'void', voided_at = now(), void_reason = btrim(p_reason)
  where id = p_settlement_id;
end;
$function$;

revoke all on function public.void_consignment_settlement(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_consignment_settlement(uuid, uuid, uuid, text) to service_role;
