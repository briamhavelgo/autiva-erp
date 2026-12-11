-- Conduces de salida, Fase 2: número correlativo, control de kilometraje y combustible, y anulación.
--
-- Se amplía `vehicle_exits` en lugar de crear una tabla nueva: así no hay que migrar datos ni
-- mantener una vista de compatibilidad. Formato del número: CD-AAAA-NNNN (provisional hasta que el
-- negocio confirme si quiere numerar los conduces; el papel actual no lleva número).
--
-- Los números ya existentes se asignan por orden de salida dentro de cada concesionario y año.

-- ----------------------------- contador -------------------------------
create table if not exists public.vehicle_exit_counters (
  dealer_id uuid not null references public.dealers(id) on delete cascade,
  year integer not null,
  last_value integer not null default 0,
  primary key (dealer_id, year)
);
alter table public.vehicle_exit_counters enable row level security;
revoke all on table public.vehicle_exit_counters from public, anon, authenticated;

-- ----------------------------- columnas -------------------------------
alter table public.vehicle_exits
  add column if not exists conduce_no text,
  add column if not exists driver_license text,
  add column if not exists odometer_out integer
    check (odometer_out is null or odometer_out between 0 and 10000000),
  add column if not exists odometer_in integer
    check (odometer_in is null or odometer_in between 0 and 10000000),
  add column if not exists fuel_out text
    check (fuel_out is null or fuel_out in ('empty', 'quarter', 'half', 'three_quarters', 'full')),
  add column if not exists fuel_in text
    check (fuel_in is null or fuel_in in ('empty', 'quarter', 'half', 'three_quarters', 'full')),
  add column if not exists expected_return_at timestamptz,
  add column if not exists return_notes text,
  add column if not exists created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  add column if not exists voided_at timestamptz,
  add column if not exists voided_by uuid references public.profiles (id) on delete set null,
  add column if not exists void_reason text;

alter table public.vehicle_exits
  add constraint vehicle_exits_void_pair
    check ((voided_at is null) = (void_reason is null)),
  add constraint vehicle_exits_void_reason_len
    check (void_reason is null or char_length(btrim(void_reason)) >= 5);

-- ----------------------------- numeración de lo existente --------------
with numbered as (
  select
    id,
    extract(year from (out_at at time zone 'America/Santo_Domingo'))::int as yr,
    row_number() over (
      partition by dealer_id, extract(year from (out_at at time zone 'America/Santo_Domingo'))
      order by out_at, created_at, id
    ) as n
  from public.vehicle_exits
  where conduce_no is null
)
update public.vehicle_exits e
set conduce_no = 'CD-' || numbered.yr::text || '-' || lpad(numbered.n::text, 4, '0')
from numbered
where e.id = numbered.id;

insert into public.vehicle_exit_counters (dealer_id, year, last_value)
select dealer_id,
       extract(year from (out_at at time zone 'America/Santo_Domingo'))::int,
       count(*)::int
from public.vehicle_exits
group by 1, 2
on conflict (dealer_id, year) do update
  set last_value = greatest(public.vehicle_exit_counters.last_value, excluded.last_value);

alter table public.vehicle_exits alter column conduce_no set not null;
alter table public.vehicle_exits
  add constraint vehicle_exits_dealer_conduce_no_key unique (dealer_id, conduce_no);

-- ----------------------------- generador y trigger de alta -------------
create or replace function public.generate_vehicle_exit_no(p_dealer uuid, p_at timestamptz)
returns text language plpgsql security definer set search_path = public as $$
declare
  yr integer := extract(year from (p_at at time zone 'America/Santo_Domingo'))::integer;
  n integer;
  code text;
begin
  loop
    insert into public.vehicle_exit_counters as c (dealer_id, year, last_value)
    values (p_dealer, yr, 1)
    on conflict (dealer_id, year) do update set last_value = c.last_value + 1
    returning c.last_value into n;

    code := 'CD-' || yr::text || '-' || lpad(n::text, 4, '0');
    exit when not exists (
      select 1 from public.vehicle_exits where dealer_id = p_dealer and conduce_no = code
    );
  end loop;
  return code;
end;
$$;
revoke all on function public.generate_vehicle_exit_no(uuid, timestamptz) from public, anon, authenticated;

create or replace function public.vehicle_exits_assign_conduce_no()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.conduce_no is null or btrim(new.conduce_no) = '' then
    new.conduce_no := public.generate_vehicle_exit_no(new.dealer_id, coalesce(new.out_at, now()));
  end if;
  return new;
end;
$$;
revoke all on function public.vehicle_exits_assign_conduce_no() from public, anon, authenticated;

drop trigger if exists vehicle_exits_assign_conduce_no on public.vehicle_exits;
create trigger vehicle_exits_assign_conduce_no
  before insert on public.vehicle_exits
  for each row execute function public.vehicle_exits_assign_conduce_no();

-- ----------------------------- una abierta: ignorar las anuladas -------
create or replace function public.vehicle_exits_guard_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_dealer uuid;
begin
  select dealer_id into v_dealer from public.vehicles where id = new.vehicle_id for update;
  if v_dealer is null or v_dealer <> new.dealer_id then
    raise exception 'El vehículo no pertenece a este concesionario';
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

-- ----------------------------- cambios permitidos -----------------------
create or replace function public.vehicle_exits_guard_update()
returns trigger language plpgsql as $$
begin
  if new.dealer_id <> old.dealer_id
     or new.vehicle_id <> old.vehicle_id
     or new.conduce_no <> old.conduce_no
     or new.out_at <> old.out_at
     or new.created_by is distinct from old.created_by then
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

drop trigger if exists vehicle_exits_guard_update on public.vehicle_exits;
create trigger vehicle_exits_guard_update
  before update on public.vehicle_exits
  for each row execute function public.vehicle_exits_guard_update();
