-- Mini sprint · auditoría del 29 nov: dos huecos de consistencia entre reservas, consignaciones y referidos.
--  1. Una unidad consignada con una reserva vigente se podía devolver al propietario: la reserva quedaba activa sobre
--     un vehículo que ya no está en el concesionario.
--  2. Un referido seguía "Con reserva" después de que su reserva se cancelara o venciera, y el reporte lo contaba
--     como conversión.

-- ---------------------------------------------------------------------------------------------
-- 1. La consignación no se devuelve mientras la unidad tenga una reserva vigente
-- ---------------------------------------------------------------------------------------------
create function public.prevent_consignment_return_with_reservation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reservation record;
begin
  if new.status::text <> 'returned' or new.status is not distinct from old.status then
    return new;
  end if;

  -- Mismo bloqueo que al reservar y al vender: una reserva y una devolución simultáneas se resuelven en orden.
  perform 1 from public.vehicles v where v.id = new.vehicle_id and v.dealer_id = new.dealer_id for update;
  perform public.expire_due_vehicle_reservations(new.dealer_id, new.vehicle_id);

  select r.expires_on, a.name into v_reservation
  from public.vehicle_reservations r
  join public.allied_dealers a on a.id = r.allied_dealer_id and a.dealer_id = r.dealer_id
  where r.dealer_id = new.dealer_id and r.vehicle_id = new.vehicle_id and r.status = 'active';
  if found then
    raise exception 'La unidad está reservada para % hasta el %; cancela la reserva antes de devolver el vehículo.',
      v_reservation.name, pg_catalog.to_char(v_reservation.expires_on, 'DD/MM/YYYY')
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.prevent_consignment_return_with_reservation() from public, anon, authenticated, service_role;

create trigger consignments_prevent_return_with_reservation
  before update of status on public.consignments
  for each row execute function public.prevent_consignment_return_with_reservation();

-- ---------------------------------------------------------------------------------------------
-- 2. El referido sigue a su reserva
-- ---------------------------------------------------------------------------------------------
-- Una reserva cancelada o vencida deja de contar para el referido, igual que una venta cancelada: se quita el vínculo
-- y `enforce_referral` lo devuelve a seguimiento (o lo deja "Con venta" si conserva una venta).
create function public.release_referral_from_closed_reservation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.referrals f set reservation_id = null
  where f.dealer_id = new.dealer_id and f.reservation_id = new.id;
  return null;
end;
$$;
revoke all on function public.release_referral_from_closed_reservation() from public, anon, authenticated, service_role;

create trigger vehicle_reservations_release_referral
  after update of status on public.vehicle_reservations
  for each row
  when (new.status in ('cancelled', 'expired') and old.status is distinct from new.status)
  execute function public.release_referral_from_closed_reservation();

-- Tampoco se vincula una reserva que ya está cancelada o vencida. El resto de la función no cambia.
create or replace function public.enforce_referral()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date;
  v_name text;
  v_order_status text;
  v_reservation_status text;
begin
  if new.referral_date is null then
    new.referral_date := v_today;
  end if;
  if new.referral_date > v_today then
    raise exception 'La fecha del referido no puede estar en el futuro' using errcode = '23514';
  end if;

  -- El nombre de quien refiere sale del cliente o dealer vinculado.
  if new.referrer_kind = 'customer' and new.referrer_customer_id is not null then
    select c.full_name into v_name from public.customers c
    where c.id = new.referrer_customer_id and c.dealer_id = new.dealer_id;
    new.referrer_name := coalesce(nullif(btrim(coalesce(v_name, '')), ''), new.referrer_name);
  elsif new.referrer_kind = 'allied_dealer' and new.referrer_allied_dealer_id is not null then
    select a.name into v_name from public.allied_dealers a
    where a.id = new.referrer_allied_dealer_id and a.dealer_id = new.dealer_id;
    new.referrer_name := coalesce(nullif(btrim(coalesce(v_name, '')), ''), new.referrer_name);
  end if;

  if new.responsible_id is not null
    and (tg_op = 'INSERT' or old.responsible_id is distinct from new.responsible_id)
    and not exists (
      select 1 from public.profiles p
      where p.id = new.responsible_id and p.dealer_id = new.dealer_id and p.is_active
        and p.role::text in ('owner', 'admin', 'manager', 'sales')
    ) then
    raise exception 'El responsable debe ser un usuario activo de ventas o gerencia de este concesionario'
      using errcode = '42501';
  end if;

  if new.sale_order_id is not null
    and (tg_op = 'INSERT' or old.sale_order_id is distinct from new.sale_order_id) then
    select o.status::text into v_order_status from public.sale_orders o
    where o.id = new.sale_order_id and o.dealer_id = new.dealer_id;
    if v_order_status = 'cancelled' then
      raise exception 'No se puede vincular una venta cancelada' using errcode = '23514';
    end if;
  end if;

  if new.reservation_id is not null
    and (tg_op = 'INSERT' or old.reservation_id is distinct from new.reservation_id) then
    select r.status into v_reservation_status from public.vehicle_reservations r
    where r.id = new.reservation_id and r.dealer_id = new.dealer_id;
    if v_reservation_status in ('cancelled', 'expired') then
      raise exception 'No se puede vincular una reserva cancelada o vencida' using errcode = '23514';
    end if;
  end if;

  -- El estado sigue a la operación vinculada.
  if new.sale_order_id is not null or new.reservation_id is not null then
    if new.status = 'discarded' and (tg_op = 'INSERT' or old.status is distinct from 'discarded') then
      raise exception 'Quita la reserva o la venta vinculada antes de descartar el referido' using errcode = '23514';
    end if;
    new.status := case when new.sale_order_id is not null then 'sold' else 'reserved' end;
    new.status_reason := null;
  elsif new.status in ('reserved', 'sold') then
    if tg_op = 'UPDATE' and (old.sale_order_id is not null or old.reservation_id is not null) then
      -- Se quitó el vínculo: vuelve a seguimiento.
      new.status := 'contacted';
    else
      raise exception 'El estado % se asigna al vincular la reserva o la venta',
        case when new.status = 'sold' then 'Con venta' else 'Con reserva' end
        using errcode = '23514';
    end if;
  end if;

  if new.status <> 'discarded' then
    new.status_reason := null;
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_referral() from public, anon, authenticated, service_role;

-- Referidos que ya apuntaban a una reserva cancelada o vencida.
update public.referrals f set reservation_id = null
where f.reservation_id is not null
  and exists (
    select 1 from public.vehicle_reservations r
    where r.id = f.reservation_id and r.dealer_id = f.dealer_id and r.status in ('cancelled', 'expired')
  );
