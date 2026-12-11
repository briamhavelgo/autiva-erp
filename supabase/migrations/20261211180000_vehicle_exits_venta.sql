-- Conduces de salida · Fase 5: conduce de entrega enlazado a la venta.
-- Un conduce de entrega puede apuntar a la venta que lo origina (`sale_order_id`). Solo hay uno vigente
-- por venta (se puede anular y crear otro), y se cierra solo cuando el administrador autoriza la entrega.

alter table public.vehicle_exits
  add column if not exists sale_order_id uuid;

alter table public.vehicle_exits
  add constraint vehicle_exits_sale_order_fkey
    foreign key (dealer_id, sale_order_id) references public.sale_orders (dealer_id, id) on delete restrict,
  add constraint vehicle_exits_sale_only_delivery
    check (sale_order_id is null or reason = 'delivery');

-- Una venta no puede tener dos conduces de entrega vigentes (los anulados no cuentan).
create unique index if not exists vehicle_exits_one_delivery_per_sale
  on public.vehicle_exits (dealer_id, sale_order_id)
  where sale_order_id is not null and voided_at is null;

-- ----------------------------- el vehículo debe ser el de la venta ------
create or replace function public.vehicle_exits_guard_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_dealer uuid;
begin
  select dealer_id into v_dealer from public.vehicles where id = new.vehicle_id for update;
  if v_dealer is null or v_dealer <> new.dealer_id then
    raise exception 'El vehículo no pertenece a este concesionario';
  end if;
  if new.sale_order_id is not null and not exists (
    select 1 from public.sale_orders
    where id = new.sale_order_id and dealer_id = new.dealer_id and vehicle_id = new.vehicle_id
  ) then
    raise exception 'El vehículo del conduce no es el de la venta';
  end if;
  if new.returned_at is null and new.voided_at is null and exists (
    select 1 from public.vehicle_exits
    where vehicle_id = new.vehicle_id and returned_at is null and voided_at is null
  ) then
    raise exception 'El vehículo ya tiene una salida abierta. Márcala como devuelta antes de registrar otra.';
  end if;
  return new;
end;
$$;
revoke all on function public.vehicle_exits_guard_insert() from public, anon, authenticated;

-- ----------------------------- la venta enlazada no se cambia ------------
create or replace function public.vehicle_exits_guard_update()
returns trigger language plpgsql as $$
begin
  if new.dealer_id <> old.dealer_id
     or new.vehicle_id <> old.vehicle_id
     or new.conduce_no <> old.conduce_no
     or new.out_at <> old.out_at
     or new.created_by is distinct from old.created_by
     or new.sale_order_id is distinct from old.sale_order_id then
    raise exception 'El concesionario, el vehículo, el número y la fecha de salida del conduce no se pueden cambiar';
  end if;
  if old.voided_at is not null then
    raise exception 'El conduce está anulado y no se puede modificar';
  end if;
  if old.returned_at is not null and new.returned_at is distinct from old.returned_at then
    raise exception 'El conduce ya fue devuelto';
  end if;
  if new.odometer_in is not null and new.odometer_out is not null and new.odometer_in < new.odometer_out then
    raise exception 'El kilometraje de regreso no puede ser menor que el de salida';
  end if;
  return new;
end;
$$;
revoke all on function public.vehicle_exits_guard_update() from public, anon, authenticated;

-- ----------------------------- autorizar la entrega cierra el conduce ----
-- Igual que la versión anterior (20261118140000), más el cierre del conduce de entrega enlazado.
create or replace function public.authorize_sale_delivery(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dealer uuid := public.current_dealer_id();
  v_delivery public.sale_deliveries;
  v_status text;
  v_order_no text;
begin
  if auth.uid() is null or v_dealer is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_role(array['owner', 'admin']) then
    raise exception 'Solo el dueño o el administrador pueden autorizar la entrega' using errcode = '42501';
  end if;

  select o.status::text, o.order_no into v_status, v_order_no
  from public.sale_orders o
  where o.id = p_order_id and o.dealer_id = v_dealer
  for update;
  if not found then
    raise exception 'La venta no existe para este concesionario' using errcode = '23503';
  end if;

  select * into v_delivery
  from public.sale_deliveries d
  where d.sale_order_id = p_order_id and d.dealer_id = v_dealer
  for update;
  if not found then
    raise exception 'Registra primero los datos de la entrega' using errcode = '23514';
  end if;
  if v_delivery.authorized_at is not null or v_status = 'delivered' then
    raise exception 'La entrega ya fue autorizada' using errcode = '23514';
  end if;
  if v_status <> 'invoiced' then
    raise exception 'La entrega se autoriza sobre una venta facturada' using errcode = '23514';
  end if;

  update public.sale_deliveries
  set authorized_by = auth.uid(), authorized_at = pg_catalog.clock_timestamp()
  where id = v_delivery.id;

  update public.sale_orders
  set status = 'delivered',
      delivery_date = (v_delivery.delivered_at at time zone 'America/Santo_Domingo')::date
  where id = p_order_id and dealer_id = v_dealer;

  -- El conduce de entrega de esta venta queda cerrado con los datos reales de la entrega.
  update public.vehicle_exits e
  set returned_at = greatest(v_delivery.delivered_at, e.out_at),
      odometer_in = case
        when e.odometer_out is null or v_delivery.odometer_km >= e.odometer_out then v_delivery.odometer_km
        else null
      end,
      return_notes = 'Entregado al cliente (venta ' || v_order_no || ')'
  where e.dealer_id = v_dealer
    and e.sale_order_id = p_order_id
    and e.returned_at is null
    and e.voided_at is null;
end;
$$;
revoke all on function public.authorize_sale_delivery(uuid) from public, anon, authenticated, service_role;
grant execute on function public.authorize_sale_delivery(uuid) to authenticated;
