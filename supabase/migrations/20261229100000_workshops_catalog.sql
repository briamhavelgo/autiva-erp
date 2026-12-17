-- Catálogo de talleres y su vínculo con el conduce de salida.
--
-- Hasta ahora el destino de un conduce de taller o pintura era texto libre y el módulo Taller solo
-- tenía órdenes de reparación: no existía «un taller». Cada empresa define los suyos (propios o
-- externos); nada del catálogo es específico de un concesionario.
--
-- * `workshops`: catálogo por dealer. Se desactiva, no se borra, para conservar el historial.
-- * `vehicle_exits.workshop_id`: taller al que va el vehículo. Solo con motivo taller o pintura;
--   el destino de texto libre se sigue guardando (el app lo rellena con el nombre del taller).

-- ----------------------------- catálogo -------------------------------
create unique index if not exists branches_dealer_id_id_idx on public.branches (dealer_id, id);

create table if not exists public.workshops (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  name text not null
    check (btrim(name) = name and char_length(name) between 1 and 120),
  kind text not null default 'external'
    check (kind in ('own', 'external')),
  contact_name text
    check (contact_name is null or char_length(btrim(contact_name)) between 1 and 120),
  phone text
    check (phone is null or char_length(btrim(phone)) between 1 and 40),
  email text
    check (email is null or char_length(btrim(email)) between 1 and 120),
  address text
    check (address is null or char_length(btrim(address)) between 1 and 200),
  specialty text
    check (specialty is null or char_length(btrim(specialty)) between 1 and 120),
  branch_id uuid,
  notes text
    check (notes is null or char_length(btrim(notes)) between 1 and 1000),
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint workshops_dealer_id_id_unique unique (dealer_id, id),
  -- La sucursal debe ser del mismo dealer; si se borra la sucursal, el taller queda sin ella.
  constraint workshops_same_dealer_branch_fkey
    foreign key (dealer_id, branch_id) references public.branches (dealer_id, id)
    on delete set null (branch_id)
);

create unique index if not exists workshops_dealer_name_unique
  on public.workshops (dealer_id, lower(btrim(name)));

create index if not exists workshops_dealer_active_idx
  on public.workshops (dealer_id, is_active, kind, name);

alter table public.workshops enable row level security;

drop policy if exists workshops_select on public.workshops;
create policy workshops_select on public.workshops
  for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    or (select public.is_superadmin())
  );

drop policy if exists workshops_insert on public.workshops;
create policy workshops_insert on public.workshops
  for insert to authenticated
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'service']))
  );

drop policy if exists workshops_update on public.workshops;
create policy workshops_update on public.workshops
  for update to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'service']))
  )
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'service']))
  );

-- Sin DELETE: un taller con historial no se borra, se desactiva.
grant select, insert, update on public.workshops to authenticated;
grant all on public.workshops to service_role;

-- ----------------------------- reglas del taller -----------------------
create or replace function public.workshops_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    if new.dealer_id <> old.dealer_id then
      raise exception 'El concesionario del taller no se puede cambiar';
    end if;
    -- Un taller con vehículos adentro no se desactiva: primero se registra su regreso.
    if old.is_active and not new.is_active and exists (
      select 1 from public.vehicle_exits
      where workshop_id = old.id and returned_at is null and voided_at is null
    ) then
      raise exception 'El taller tiene vehículos adentro. Registra su regreso antes de desactivarlo.';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.workshops_guard() from public, anon, authenticated;

drop trigger if exists workshops_guard on public.workshops;
create trigger workshops_guard
  before insert or update on public.workshops
  for each row execute function public.workshops_guard();

-- ----------------------------- vínculo con el conduce -------------------
alter table public.vehicle_exits
  add column if not exists workshop_id uuid;

alter table public.vehicle_exits
  add constraint vehicle_exits_same_dealer_workshop_fkey
    foreign key (dealer_id, workshop_id) references public.workshops (dealer_id, id)
    on delete restrict,
  -- El taller solo aplica a un movimiento de taller o de pintura.
  add constraint vehicle_exits_workshop_reason
    check (workshop_id is null or reason in ('workshop', 'paint'));

create index if not exists vehicle_exits_workshop_open_idx
  on public.vehicle_exits (dealer_id, workshop_id)
  where workshop_id is not null and returned_at is null and voided_at is null;

-- Una salida nueva solo puede ir a un taller activo; el taller de un conduce no se cambia después.
create or replace function public.vehicle_exits_guard_workshop()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.workshop_id is not null and not exists (
      select 1 from public.workshops where id = new.workshop_id and dealer_id = new.dealer_id and is_active
    ) then
      raise exception 'El taller no está activo';
    end if;
  elsif new.workshop_id is distinct from old.workshop_id then
    raise exception 'El taller del conduce no se puede cambiar';
  end if;
  return new;
end;
$$;
revoke all on function public.vehicle_exits_guard_workshop() from public, anon, authenticated;

drop trigger if exists vehicle_exits_guard_workshop on public.vehicle_exits;
create trigger vehicle_exits_guard_workshop
  before insert or update on public.vehicle_exits
  for each row execute function public.vehicle_exits_guard_workshop();
