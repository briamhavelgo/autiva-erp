-- Editable per-dealer catalog of vehicle cost types (replaces hardcoded concept CHECK)

create table if not exists public.vehicle_cost_types (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers(id) on delete cascade,
  code text not null check (code ~ '^[a-z0-9_]{1,60}$'),
  name text not null check (btrim(name) = name and length(name) between 1 and 80),
  default_capitalization text not null default 'capitalize'
    check (default_capitalization in ('capitalize', 'expense', 'exclude')),
  is_active boolean not null default true,
  is_system boolean not null default false,
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vehicle_cost_types_dealer_code_unique unique (dealer_id, code)
);

create unique index if not exists vehicle_cost_types_dealer_name_unique
  on public.vehicle_cost_types (dealer_id, lower(btrim(name)));

create index if not exists vehicle_cost_types_dealer_active_idx
  on public.vehicle_cost_types (dealer_id, is_active, sort_order, name);

alter table public.vehicle_cost_types enable row level security;

drop policy if exists vehicle_cost_types_select on public.vehicle_cost_types;
create policy vehicle_cost_types_select on public.vehicle_cost_types
  for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    or (select public.is_superadmin())
  );

drop policy if exists vehicle_cost_types_insert on public.vehicle_cost_types;
create policy vehicle_cost_types_insert on public.vehicle_cost_types
  for insert to authenticated
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))
  );

drop policy if exists vehicle_cost_types_update on public.vehicle_cost_types;
create policy vehicle_cost_types_update on public.vehicle_cost_types
  for update to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))
  )
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))
  );

grant select, insert, update on public.vehicle_cost_types to authenticated;
grant all on public.vehicle_cost_types to service_role;

create or replace function public.seed_vehicle_cost_types_for_dealer(p_dealer_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.vehicle_cost_types (dealer_id, code, name, default_capitalization, is_active, is_system, sort_order)
  values
    (p_dealer_id, 'purchase', 'Compra', 'capitalize', true, true, 10),
    (p_dealer_id, 'freight', 'Flete', 'capitalize', true, false, 20),
    (p_dealer_id, 'insurance', 'Seguro', 'capitalize', true, false, 30),
    (p_dealer_id, 'customs', 'Aduana', 'capitalize', true, false, 40),
    (p_dealer_id, 'non_recoverable_tax', 'Impuesto no recuperable', 'capitalize', true, false, 50),
    (p_dealer_id, 'transport', 'Transporte', 'capitalize', true, false, 60),
    (p_dealer_id, 'repair', 'Reparación', 'capitalize', true, false, 70),
    (p_dealer_id, 'other', 'Otro', 'capitalize', true, false, 80)
  on conflict (dealer_id, code) do nothing;
end;
$$;

revoke all on function public.seed_vehicle_cost_types_for_dealer(uuid) from public, anon, authenticated;
grant execute on function public.seed_vehicle_cost_types_for_dealer(uuid) to service_role;

-- Seed existing dealers
do $$
declare
  v_dealer record;
begin
  for v_dealer in select id from public.dealers loop
    perform public.seed_vehicle_cost_types_for_dealer(v_dealer.id);
  end loop;
end;
$$;

-- Trigger for new dealers
create or replace function public.trg_seed_vehicle_cost_types_on_dealer()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  perform public.seed_vehicle_cost_types_for_dealer(new.id);
  return new;
end;
$$;

drop trigger if exists dealers_seed_vehicle_cost_types on public.dealers;
create trigger dealers_seed_vehicle_cost_types
  after insert on public.dealers
  for each row
  execute function public.trg_seed_vehicle_cost_types_on_dealer();

-- Guard system/immutable fields on vehicle_cost_types
create or replace function public.guard_vehicle_cost_types()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'DELETE' then
    if old.is_system or old.code = 'purchase' then
      raise exception 'No se puede eliminar el tipo de costo del sistema (%).', old.code;
    end if;
    return old;
  end if;

  if new.code is distinct from old.code then
    raise exception 'El código del tipo de costo no se puede modificar.';
  end if;

  if old.is_system or old.code = 'purchase' then
    if new.is_active is distinct from true then
      raise exception 'El tipo de costo "Compra" (purchase) no se puede desactivar.';
    end if;
    if btrim(new.name) is distinct from old.name then
      raise exception 'El tipo de costo "Compra" (purchase) no se puede renombrar.';
    end if;
    new.is_system := true;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists vehicle_cost_types_guard on public.vehicle_cost_types;
create trigger vehicle_cost_types_guard
  before update or delete on public.vehicle_cost_types
  for each row
  execute function public.guard_vehicle_cost_types();

-- Replace hardcoded concept check on vehicle_cost_components with FK + active-on-insert guard
alter table public.vehicle_cost_components
  drop constraint if exists vehicle_cost_components_concept_check;

alter table public.vehicle_cost_components
  drop constraint if exists vehicle_cost_components_concept_fkey;

alter table public.vehicle_cost_components
  add constraint vehicle_cost_components_concept_fkey
  foreign key (dealer_id, concept)
  references public.vehicle_cost_types (dealer_id, code)
  on delete restrict;

create or replace function public.guard_active_vehicle_cost_type()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_active boolean;
begin
  select is_active
    into v_active
    from public.vehicle_cost_types
   where dealer_id = new.dealer_id
     and code = new.concept;

  if v_active is distinct from true then
    raise exception 'El tipo de costo "%" está inactivo o no existe para este dealer.', new.concept;
  end if;

  return new;
end;
$$;

drop trigger if exists vehicle_cost_components_active_type_guard on public.vehicle_cost_components;
create trigger vehicle_cost_components_active_type_guard
  before insert on public.vehicle_cost_components
  for each row
  execute function public.guard_active_vehicle_cost_type();
