-- Número de stock automático para vehículos.
--
-- Formato: STK-AAAA-NNNN, con un contador por concesionario y año. El contador
-- vive en una tabla propia para que dos altas simultáneas nunca reciban el mismo
-- número; los saltos (por altas canceladas) son aceptables. Si el número ya lo
-- usa un vehículo (por ejemplo, uno escrito a mano antes de este cambio), se
-- salta al siguiente.

create table if not exists public.vehicle_stock_counters (
  dealer_id uuid not null references public.dealers(id) on delete cascade,
  year integer not null,
  last_value integer not null default 0,
  primary key (dealer_id, year)
);

-- Solo se toca desde las funciones de abajo (security definer).
alter table public.vehicle_stock_counters enable row level security;

create or replace function public.generate_vehicle_stock_no(p_dealer uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  yr integer := extract(year from (now() at time zone 'America/Santo_Domingo'))::integer;
  n integer;
  code text;
begin
  loop
    insert into public.vehicle_stock_counters as c (dealer_id, year, last_value)
    values (p_dealer, yr, 1)
    on conflict (dealer_id, year) do update set last_value = c.last_value + 1
    returning c.last_value into n;

    code := 'STK-' || yr::text || '-' || lpad(n::text, 4, '0');
    exit when not exists (
      select 1 from public.vehicles where dealer_id = p_dealer and stock_no = code
    );
  end loop;
  return code;
end;
$$;

-- Interna: la usa el trigger (también con service role). No se expone.
revoke all on function public.generate_vehicle_stock_no(uuid) from public, anon, authenticated;

-- Pública: la app pide el número antes de subir las fotos del vehículo.
create or replace function public.next_vehicle_stock_no(p_dealer uuid)
returns text language plpgsql security definer set search_path = public as $$
begin
  if not public.is_superadmin() and p_dealer is distinct from public.current_dealer_id() then
    raise exception 'forbidden';
  end if;
  return public.generate_vehicle_stock_no(p_dealer);
end;
$$;

revoke all on function public.next_vehicle_stock_no(uuid) from public, anon;
grant execute on function public.next_vehicle_stock_no(uuid) to authenticated;

-- Cualquier alta sin número (importación, traspasos, otras apps) lo recibe sola.
create or replace function public.vehicles_assign_stock_no()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.stock_no is null or btrim(new.stock_no) = '' then
    new.stock_no := public.generate_vehicle_stock_no(new.dealer_id);
  end if;
  return new;
end;
$$;

drop trigger if exists vehicles_assign_stock_no on public.vehicles;
create trigger vehicles_assign_stock_no
  before insert on public.vehicles
  for each row execute function public.vehicles_assign_stock_no();

-- Los triggers no se invocan vía API: sin este revoke, PUBLIC (heredado por
-- anon/authenticated) queda con EXECUTE por defecto y falla function_privileges.
revoke all on function public.vehicles_assign_stock_no() from public, anon, authenticated;
