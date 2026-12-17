-- Órdenes de reparación y conduces de taller trabajando juntos.
--
-- * `repair_orders.vehicle_status_before`: estado del vehículo antes de abrir la orden. Hasta ahora abrir
--   una orden dejaba el vehículo en «En taller» y nada lo devolvía a su estado: al cerrar la orden se
--   restaura con este valor.
-- * `transfer_vehicle_between_workshops`: pasa un vehículo de un taller a otro. Cierra el conduce abierto
--   (regreso) y abre uno nuevo hacia el taller destino en una sola transacción, para no dejar al vehículo
--   sin conduce abierto si algo falla a la mitad.

alter table public.repair_orders
  add column if not exists vehicle_status_before text
    check (vehicle_status_before is null or vehicle_status_before in
      ('in_transit', 'in_stock', 'available', 'reserved', 'sold', 'in_repair', 'consigned', 'in_auction', 'returned', 'lost'));

-- ----------------------------- traslado entre talleres -----------------------
-- SECURITY INVOKER: las reglas y triggers de `vehicle_exits` siguen aplicando. Solo la ejecuta el servidor
-- (service_role) después de comprobar el permiso del usuario; `p_dealer_id` acota todo al dealer.
create or replace function public.transfer_vehicle_between_workshops(
  p_dealer_id uuid,
  p_exit_id uuid,
  p_workshop_id uuid,
  p_returned_at timestamptz default now(),
  p_received_by text default null,
  p_notes text default null
)
returns table (new_exit_id uuid, new_conduce_no text)
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_old public.vehicle_exits%rowtype;
  v_target public.workshops%rowtype;
  v_new_id uuid;
  v_new_no text;
begin
  select * into v_old
  from public.vehicle_exits
  where id = p_exit_id and dealer_id = p_dealer_id
  for update;

  if not found or v_old.reason not in ('workshop', 'paint') or v_old.sale_order_id is not null then
    raise exception 'El conduce no existe o no es de un taller';
  end if;
  if v_old.returned_at is not null or v_old.voided_at is not null then
    raise exception 'El conduce ya fue devuelto o está anulado';
  end if;

  select * into v_target
  from public.workshops
  where id = p_workshop_id and dealer_id = p_dealer_id;
  if not found then
    raise exception 'Taller no encontrado';
  end if;
  if not v_target.is_active then
    raise exception 'El taller no está activo';
  end if;
  if v_old.workshop_id is not distinct from v_target.id then
    raise exception 'El vehículo ya está en ese taller';
  end if;

  update public.vehicle_exits
  set returned_at = p_returned_at,
      return_received_by = coalesce(nullif(btrim(p_received_by), ''), v_target.name),
      return_notes = 'Traslado a ' || v_target.name
  where id = v_old.id;

  insert into public.vehicle_exits (
    dealer_id, vehicle_id, reason, workshop_id, out_at,
    from_location, to_location, handed_over_by, odometer_out, notes
  ) values (
    v_old.dealer_id, v_old.vehicle_id, v_old.reason, v_target.id, p_returned_at,
    v_old.to_location, v_target.name, v_old.received_by, v_old.odometer_in,
    nullif(btrim(p_notes), '')
  )
  returning id, vehicle_exits.conduce_no into v_new_id, v_new_no;

  return query select v_new_id, v_new_no;
end;
$$;

revoke all on function public.transfer_vehicle_between_workshops(uuid, uuid, uuid, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.transfer_vehicle_between_workshops(uuid, uuid, uuid, timestamptz, text, text) to service_role;
