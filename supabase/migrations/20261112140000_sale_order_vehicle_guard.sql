-- Defecto D1 de la QA de la tarjeta #10: un usuario con rol de ventas podía insertar órdenes
-- directo en sale_orders (política RLS de escritura) sin pasar por create_sale_order_with_initial_payment,
-- saltándose las reglas de disponibilidad y de orden abierta, y luego facturar una unidad ya vendida.
-- La regla pasa a la tabla para que valga sea cual sea la vía de entrada.

create or replace function public.guard_sale_order_vehicle()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  if tg_op = 'INSERT' and new.status::text not in ('draft', 'confirmed') then
    raise exception 'Las órdenes nuevas deben iniciar en borrador o confirmada' using errcode = '23514';
  end if;

  if new.vehicle_id is null then
    return new;
  end if;

  if new.status::text in ('draft', 'confirmed')
     and (tg_op = 'INSERT' or old.status is distinct from new.status or old.vehicle_id is distinct from new.vehicle_id) then
    -- Bloquea el vehículo para serializar intentos simultáneos sobre la misma unidad.
    select v.status::text into v_status
    from public.vehicles v
    where v.id = new.vehicle_id and v.dealer_id = new.dealer_id
    for update;

    -- Un vehículo que no es del dealer lo rechaza la llave foránea compuesta, con su propio error.
    if not found then
      return new;
    end if;

    if v_status not in ('available', 'in_stock', 'reserved', 'consigned') then
      raise exception 'El vehículo no está disponible para venta' using errcode = '23514';
    end if;

    if exists (
      select 1 from public.sale_orders o
      where o.dealer_id = new.dealer_id
        and o.vehicle_id = new.vehicle_id
        and o.id <> new.id
        and o.status::text in ('draft', 'confirmed')
    ) then
      raise exception 'El vehículo ya tiene una orden de venta abierta' using errcode = '23514';
    end if;
  elsif tg_op = 'UPDATE' and new.status::text = 'invoiced' and old.status is distinct from new.status then
    select v.status::text into v_status
    from public.vehicles v
    where v.id = new.vehicle_id and v.dealer_id = new.dealer_id
    for update;

    if v_status = 'sold' then
      raise exception 'El vehículo ya fue vendido; no se puede facturar otra orden sobre la misma unidad' using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.guard_sale_order_vehicle() from public, anon, authenticated;

drop trigger if exists sale_orders_guard_vehicle on public.sale_orders;
create trigger sale_orders_guard_vehicle
before insert or update of status, vehicle_id on public.sale_orders
for each row execute function public.guard_sale_order_vehicle();
