-- Conduces de salida · traslado interno a taller, pintura u otra ubicación.
--
-- Se amplía `vehicle_exits` (sin tabla nueva): ubicación de salida y de destino, quién entrega, quién recibe y
-- condición del vehículo al salir; al regresar, la condición y quién lo recibió. Todo es texto libre y opcional;
-- lo único obligatorio es el destino cuando el motivo es taller, pintura o traslado interno (provisional hasta que el
-- negocio responda las preguntas 9 y 10). Un conduce nunca crea venta, movimiento bancario ni asiento.
--
-- La fecha y la hora de salida y de regreso pueden indicarse a mano para registrar un traslado ya ocurrido, pero no
-- pueden estar en el futuro ni el regreso antes de la salida.
--
-- RLS: la tabla ya tiene las políticas por `dealer_id` y rol; las columnas nuevas quedan cubiertas por ellas.

alter table public.vehicle_exits
  add column if not exists from_location text,
  add column if not exists to_location text,
  add column if not exists handed_over_by text,
  add column if not exists received_by text,
  add column if not exists condition_out text,
  add column if not exists return_condition text,
  add column if not exists return_received_by text;

alter table public.vehicle_exits
  add constraint vehicle_exits_from_location_len
    check (from_location is null or char_length(btrim(from_location)) between 1 and 200),
  add constraint vehicle_exits_to_location_len
    check (to_location is null or char_length(btrim(to_location)) between 1 and 200),
  add constraint vehicle_exits_handed_over_by_len
    check (handed_over_by is null or char_length(btrim(handed_over_by)) between 1 and 120),
  add constraint vehicle_exits_received_by_len
    check (received_by is null or char_length(btrim(received_by)) between 1 and 120),
  add constraint vehicle_exits_condition_out_len
    check (condition_out is null or char_length(btrim(condition_out)) between 1 and 1000),
  add constraint vehicle_exits_return_condition_len
    check (return_condition is null or char_length(btrim(return_condition)) between 1 and 1000),
  add constraint vehicle_exits_return_received_by_len
    check (return_received_by is null or char_length(btrim(return_received_by)) between 1 and 120),
  -- Los motivos de movimiento interno exigen destino. NOT VALID: no revisa filas antiguas, solo las nuevas.
  add constraint vehicle_exits_internal_needs_destination
    check (reason not in ('workshop', 'paint', 'internal_transfer') or to_location is not null) not valid;

-- ----------------------------- alta: fechas coherentes ---------------------
-- Igual que la versión anterior (20261211180000), más la validación de la fecha de salida y de regreso.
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
  if new.out_at > now() + interval '5 minutes' then
    raise exception 'La fecha de salida no puede estar en el futuro';
  end if;
  if new.returned_at is not null and new.returned_at < new.out_at then
    raise exception 'La fecha de regreso no puede ser anterior a la de salida';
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

-- ----------------------------- retorno: fecha coherente ---------------------
-- Igual que la versión anterior (20261211180000), más la validación de la fecha de regreso al devolver.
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
  if new.returned_at is not null and old.returned_at is null then
    if new.returned_at < new.out_at then
      raise exception 'La fecha de regreso no puede ser anterior a la de salida';
    end if;
    if new.returned_at > now() + interval '5 minutes' then
      raise exception 'La fecha de regreso no puede estar en el futuro';
    end if;
  end if;
  if new.odometer_in is not null and new.odometer_out is not null and new.odometer_in < new.odometer_out then
    raise exception 'El kilometraje de regreso no puede ser menor que el de salida';
  end if;
  return new;
end;
$$;
revoke all on function public.vehicle_exits_guard_update() from public, anon, authenticated;
