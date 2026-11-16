-- Liquidación al propietario de una unidad consignada (tarjeta #11).
--
-- Al venderse una unidad consignada se calcula, a partir de la orden de venta:
--   comisión del dealer = precio de venta × comisión % de la consignación
--   saldo del propietario = precio de venta − comisión
-- La liquidación queda guardada y vinculada a la consignación, el vehículo y la orden.
-- Es un cálculo congelado: la comisión % y el precio de ese momento no cambian después.
--
-- Fuera de alcance (pendiente de reglas aprobadas por negocio y contador, #4/#5):
--   * deducciones o gastos atribuibles al propietario;
--   * conversión de moneda entre el precio pactado y el de la venta (se liquida en la
--     moneda de la orden);
--   * pago al propietario y cierre (tarjeta #12) y su tratamiento contable.

create table public.consignment_settlements (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  consignment_id uuid not null references public.consignments (id) on delete restrict,
  vehicle_id uuid not null references public.vehicles (id) on delete restrict,
  sale_order_id uuid not null references public.sale_orders (id) on delete restrict,
  currency public.currency not null,
  sale_amount numeric(14, 2) not null check (sale_amount > 0),
  commission_rate numeric(5, 2) not null check (commission_rate >= 0 and commission_rate <= 100),
  commission_amount numeric(14, 2) not null check (commission_amount >= 0),
  owner_amount numeric(14, 2) not null check (owner_amount >= 0),
  status text not null default 'open' check (status in ('open', 'paid', 'void')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  void_reason text,
  constraint consignment_settlements_balance_check check (commission_amount + owner_amount = sale_amount),
  constraint consignment_settlements_void_check check (
    (status = 'void') = (voided_at is not null)
  )
);

-- Una sola liquidación vigente por orden y por consignación; las anuladas no cuentan.
create unique index consignment_settlements_order_active_idx
  on public.consignment_settlements (sale_order_id) where status <> 'void';
create unique index consignment_settlements_consignment_active_idx
  on public.consignment_settlements (consignment_id) where status <> 'void';
create index consignment_settlements_dealer_idx
  on public.consignment_settlements (dealer_id, created_at desc);
create index consignment_settlements_vehicle_idx on public.consignment_settlements (vehicle_id);

alter table public.consignment_settlements enable row level security;
revoke all on table public.consignment_settlements from public, anon, authenticated, service_role;
grant select on table public.consignment_settlements to authenticated, service_role;

-- Solo lectura para quienes ven finanzas; toda escritura pasa por el RPC.
create policy consignment_settlements_read
  on public.consignment_settlements for select to authenticated
  using (
    (
      dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'finance', 'viewer']))
    )
    or (select public.is_superadmin())
  );

-- Los importes y las referencias no se editan: solo cambia el estado (abierta → anulada/pagada).
create function public.enforce_consignment_settlement_immutability()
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
    if old.status <> 'open' or new.status not in ('paid', 'void') then
      raise exception 'Transición de estado de liquidación inválida' using errcode = '42501';
    end if;
  elsif new.voided_at is distinct from old.voided_at or new.void_reason is distinct from old.void_reason then
    raise exception 'La anulación solo se registra al cambiar el estado' using errcode = '42501';
  end if;

  return new;
end;
$function$;

revoke all on function public.enforce_consignment_settlement_immutability() from public, anon, authenticated, service_role;

create trigger consignment_settlements_enforce_immutability
  before update or delete on public.consignment_settlements
  for each row execute function public.enforce_consignment_settlement_immutability();

-- Calcula y guarda la liquidación de la venta de una unidad consignada.
-- Es idempotente: repetir la llamada para la misma orden devuelve la liquidación existente.
create function public.create_consignment_settlement(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_sale_order_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.sale_orders%rowtype;
  v_consignment public.consignments%rowtype;
  v_existing uuid;
  v_commission numeric(14, 2);
  v_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el flujo del servidor puede calcular liquidaciones' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_sale_order_id is null then
    raise exception 'Datos de liquidación inválidos' using errcode = '22023';
  end if;
  if not exists (
    select 1
    from public.profiles p
    where p.id = p_actor_id
      and p.dealer_id = p_dealer_id
      and p.is_active
      and p.role::text in ('owner', 'admin', 'manager', 'finance')
  ) then
    raise exception 'El usuario no puede liquidar consignaciones de este concesionario' using errcode = '42501';
  end if;

  select * into v_order
  from public.sale_orders o
  where o.id = p_sale_order_id and o.dealer_id = p_dealer_id
  for share;
  if not found then
    raise exception 'La orden de venta no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_order.status::text not in ('confirmed', 'invoiced', 'delivered') then
    raise exception 'Solo se liquida una orden confirmada o facturada' using errcode = '23514';
  end if;

  select * into v_consignment
  from public.consignments c
  where c.dealer_id = p_dealer_id and c.vehicle_id = v_order.vehicle_id
  for update;
  if not found then
    raise exception 'La unidad de la orden no es una consignación' using errcode = '23514';
  end if;

  -- Reintento sobre la misma orden: se devuelve lo ya calculado.
  select s.id into v_existing
  from public.consignment_settlements s
  where s.sale_order_id = p_sale_order_id and s.status <> 'void';
  if found then
    return v_existing;
  end if;

  if v_consignment.status::text <> 'sold' then
    raise exception 'La consignación aún no figura como vendida; factura la orden antes de liquidar' using errcode = '23514';
  end if;
  if v_order.sale_price is null or v_order.sale_price <= 0 then
    raise exception 'La orden no tiene un precio de venta válido' using errcode = '23514';
  end if;
  if v_consignment.commission_rate < 0 or v_consignment.commission_rate > 100 then
    raise exception 'La comisión de la consignación no es válida' using errcode = '23514';
  end if;

  v_commission := round(v_order.sale_price * v_consignment.commission_rate / 100, 2);

  insert into public.consignment_settlements (
    dealer_id, consignment_id, vehicle_id, sale_order_id, currency,
    sale_amount, commission_rate, commission_amount, owner_amount, created_by
  ) values (
    p_dealer_id, v_consignment.id, v_consignment.vehicle_id, v_order.id, v_order.sale_currency,
    v_order.sale_price, v_consignment.commission_rate, v_commission,
    v_order.sale_price - v_commission, p_actor_id
  ) returning id into v_id;

  return v_id;
end;
$function$;

revoke all on function public.create_consignment_settlement(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.create_consignment_settlement(uuid, uuid, uuid) to service_role;

-- Si la venta se revierte (factura anulada → la consignación vuelve a `in`), la liquidación
-- abierta se anula. Una liquidación ya pagada bloquea la reversión.
create function public.void_consignment_settlement_on_revert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if old.status::text = 'sold' and new.status::text <> 'sold' then
    if exists (
      select 1 from public.consignment_settlements s
      where s.consignment_id = new.id and s.status = 'paid'
    ) then
      raise exception 'La liquidación ya fue pagada al propietario; no se puede revertir la venta'
        using errcode = '23514';
    end if;
    update public.consignment_settlements
    set status = 'void', voided_at = now(), void_reason = 'Venta revertida'
    where consignment_id = new.id and status = 'open';
  end if;
  return new;
end;
$function$;

revoke all on function public.void_consignment_settlement_on_revert() from public, anon, authenticated, service_role;

create trigger consignments_void_settlement_on_revert
  before update of status on public.consignments
  for each row execute function public.void_consignment_settlement_on_revert();
