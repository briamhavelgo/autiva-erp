-- Conduce de salida: una sola salida abierta por vehículo y vehículo del mismo concesionario.
--
-- Se hace con un trigger (y no con un índice único parcial) para no fallar si ya existen
-- salidas abiertas duplicadas en datos históricos: solo valida las altas nuevas. Bloquea la
-- fila del vehículo para que dos altas simultáneas no abran dos salidas.

create or replace function public.vehicle_exits_guard_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_dealer uuid;
begin
  select dealer_id into v_dealer from public.vehicles where id = new.vehicle_id for update;
  if v_dealer is null or v_dealer <> new.dealer_id then
    raise exception 'El vehículo no pertenece a este concesionario';
  end if;
  if new.returned_at is null and exists (
    select 1 from public.vehicle_exits
    where vehicle_id = new.vehicle_id and returned_at is null
  ) then
    raise exception 'El vehículo ya tiene una salida abierta. Márcala como devuelta antes de registrar otra.';
  end if;
  return new;
end;
$$;

drop trigger if exists vehicle_exits_guard_insert on public.vehicle_exits;
create trigger vehicle_exits_guard_insert
  before insert on public.vehicle_exits
  for each row execute function public.vehicle_exits_guard_insert();

-- Los triggers no deben ser ejecutables directamente por usuarios (prueba function_privileges).
revoke all on function public.vehicle_exits_guard_insert() from public, anon, authenticated;
