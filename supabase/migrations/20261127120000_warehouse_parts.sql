-- Mini sprint · Almacén (#49): inventario y salidas de piezas por chasis.
--  * Existencias y movimientos de piezas individuales o agrupadas, por almacén.
--  * Toda pieza individual requiere chasis (VIN). Un grupo sin vehículo asignado puede salir sin chasis.
--  * Si la pieza o el grupo ya está asignado a un vehículo, la salida exige digitar el VIN de destino y un motivo
--    cuando ese VIN difiere del asignado.
--  * Cada movimiento guarda VIN original, VIN de destino, motivo, usuario y fecha.
--  * Todo se valida antes de descontar: una salida rechazada no cambia la existencia ni deja movimiento.
-- Las existencias solo cambian por los RPC de abajo; las tablas de piezas y movimientos son de solo lectura.

-- VIN o chasis normalizado: mayúsculas y sin espacios. Vacío equivale a "sin VIN".
create function public.normalize_part_vin(p_vin text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(upper(regexp_replace(coalesce(p_vin, ''), '\s+', '', 'g')), '');
$$;
revoke all on function public.normalize_part_vin(text) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Almacenes
-- ---------------------------------------------------------------------------------------------
create table public.warehouses (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  location text check (location is null or char_length(location) <= 200),
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint warehouses_dealer_id_id_unique unique (dealer_id, id)
);
create unique index warehouses_name_idx on public.warehouses (dealer_id, lower(btrim(name)));
create index warehouses_created_by_idx on public.warehouses (created_by) where created_by is not null;

create trigger warehouses_updated
  before update on public.warehouses
  for each row execute function public.set_updated_at();

alter table public.warehouses enable row level security;
revoke all on table public.warehouses from public, anon, authenticated, service_role;
grant select on table public.warehouses to authenticated;
grant insert (dealer_id, name, location, is_active) on public.warehouses to authenticated;
grant update (name, location, is_active) on public.warehouses to authenticated;
grant all on table public.warehouses to service_role;

create policy warehouses_select
  on public.warehouses for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'service', 'mechanic']))
  );
create policy warehouses_insert
  on public.warehouses for insert to authenticated
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager']))
    and created_by = (select auth.uid())
  );
create policy warehouses_update
  on public.warehouses for update to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager']))
  )
  with check (dealer_id = (select public.current_dealer_id()));

-- ---------------------------------------------------------------------------------------------
-- Piezas
-- ---------------------------------------------------------------------------------------------
create table public.warehouse_parts (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  warehouse_id uuid not null,
  -- individual: una sola pieza, siempre ligada a un chasis. group: varias unidades, con o sin vehículo asignado.
  kind text not null check (kind in ('individual', 'group')),
  name text not null check (char_length(btrim(name)) between 2 and 160),
  part_number text check (part_number is null or char_length(btrim(part_number)) between 1 and 80),
  -- Chasis (VIN) del vehículo al que pertenece la pieza o el grupo.
  assigned_vin text check (assigned_vin is null or assigned_vin ~ '^[A-Z0-9-]{5,32}$'),
  -- Unidad del inventario con ese VIN, cuando existe.
  assigned_vehicle_id uuid,
  quantity_on_hand integer not null default 0 check (quantity_on_hand >= 0),
  notes text check (notes is null or char_length(notes) <= 1000),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint warehouse_parts_dealer_id_id_unique unique (dealer_id, id),
  constraint warehouse_parts_individual_vin_check check (kind <> 'individual' or assigned_vin is not null),
  constraint warehouse_parts_individual_quantity_check check (kind <> 'individual' or quantity_on_hand <= 1),
  constraint warehouse_parts_warehouse_fkey
    foreign key (dealer_id, warehouse_id) references public.warehouses (dealer_id, id) on delete restrict,
  constraint warehouse_parts_same_dealer_vehicle_fkey
    foreign key (dealer_id, assigned_vehicle_id) references public.vehicles (dealer_id, id)
    on delete set null (assigned_vehicle_id)
);
create index warehouse_parts_warehouse_idx on public.warehouse_parts (dealer_id, warehouse_id);
create index warehouse_parts_vin_idx on public.warehouse_parts (dealer_id, assigned_vin) where assigned_vin is not null;
create index warehouse_parts_vehicle_idx on public.warehouse_parts (dealer_id, assigned_vehicle_id) where assigned_vehicle_id is not null;
create index warehouse_parts_created_by_idx on public.warehouse_parts (created_by) where created_by is not null;

create trigger warehouse_parts_updated
  before update on public.warehouse_parts
  for each row execute function public.set_updated_at();

-- Los usuarios solo corrigen la descripción; existencia, tipo, almacén y chasis pasan por los RPC.
alter table public.warehouse_parts enable row level security;
revoke all on table public.warehouse_parts from public, anon, authenticated, service_role;
grant select on table public.warehouse_parts to authenticated;
grant update (name, part_number, notes) on public.warehouse_parts to authenticated;
grant all on table public.warehouse_parts to service_role;

create policy warehouse_parts_select
  on public.warehouse_parts for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'service', 'mechanic']))
  );
create policy warehouse_parts_update
  on public.warehouse_parts for update to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'service']))
  )
  with check (dealer_id = (select public.current_dealer_id()));

-- ---------------------------------------------------------------------------------------------
-- Movimientos (historial inmutable)
-- ---------------------------------------------------------------------------------------------
create table public.warehouse_part_movements (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  part_id uuid not null,
  warehouse_id uuid not null,
  movement_type text not null check (movement_type in ('entry', 'exit', 'reassignment')),
  quantity integer not null check (quantity >= 0),
  balance_after integer not null check (balance_after >= 0),
  -- VIN asignado a la pieza al momento del movimiento.
  original_vin text,
  -- VIN digitado como destino de la salida, o nuevo VIN asignado en una reasignación.
  destination_vin text,
  destination_vehicle_id uuid,
  vin_differs boolean not null default false,
  reason text check (reason is null or char_length(reason) <= 500),
  notes text check (notes is null or char_length(notes) <= 500),
  performed_by uuid references public.profiles (id) on delete set null default auth.uid(),
  performed_at timestamptz not null default now(),
  constraint warehouse_part_movements_type_quantity_check check (
    (movement_type = 'reassignment' and quantity = 0) or (movement_type <> 'reassignment' and quantity > 0)
  ),
  constraint warehouse_part_movements_differs_reason_check check (
    not vin_differs or (reason is not null and char_length(btrim(reason)) >= 5)
  ),
  constraint warehouse_part_movements_part_fkey
    foreign key (dealer_id, part_id) references public.warehouse_parts (dealer_id, id) on delete restrict,
  constraint warehouse_part_movements_warehouse_fkey
    foreign key (dealer_id, warehouse_id) references public.warehouses (dealer_id, id) on delete restrict,
  constraint warehouse_part_movements_same_dealer_vehicle_fkey
    foreign key (dealer_id, destination_vehicle_id) references public.vehicles (dealer_id, id)
    on delete set null (destination_vehicle_id)
);
create index warehouse_part_movements_part_idx on public.warehouse_part_movements (dealer_id, part_id, performed_at desc);
create index warehouse_part_movements_warehouse_idx on public.warehouse_part_movements (dealer_id, warehouse_id, performed_at desc);
create index warehouse_part_movements_vehicle_idx
  on public.warehouse_part_movements (dealer_id, destination_vehicle_id) where destination_vehicle_id is not null;
create index warehouse_part_movements_performed_by_idx
  on public.warehouse_part_movements (performed_by) where performed_by is not null;

alter table public.warehouse_part_movements enable row level security;
revoke all on table public.warehouse_part_movements from public, anon, authenticated, service_role;
grant select on table public.warehouse_part_movements to authenticated;
-- El rol de servicio solo se usa del lado del servidor (reinicio de datos demo); los usuarios no modifican el historial.
grant all on table public.warehouse_part_movements to service_role;

create policy warehouse_part_movements_select
  on public.warehouse_part_movements for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'service', 'mechanic']))
  );

-- ---------------------------------------------------------------------------------------------
-- Validaciones compartidas
-- ---------------------------------------------------------------------------------------------
-- Devuelve el VIN normalizado o falla si no tiene formato de chasis.
create function public.checked_part_vin(p_vin text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_vin text := public.normalize_part_vin(p_vin);
begin
  if v_vin is not null and v_vin !~ '^[A-Z0-9-]{5,32}$' then
    raise exception 'El VIN solo admite letras, números y guiones (5 a 32 caracteres)' using errcode = '23514';
  end if;
  return v_vin;
end;
$$;
revoke all on function public.checked_part_vin(text) from public, anon, authenticated, service_role;

create function public.part_vehicle_id(p_dealer_id uuid, p_vin text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select v.id from public.vehicles v
  where v.dealer_id = p_dealer_id and p_vin is not null and upper(regexp_replace(v.vin, '\s+', '', 'g')) = p_vin
  limit 1;
$$;
revoke all on function public.part_vehicle_id(uuid, text) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Alta de una pieza con su entrada inicial
-- ---------------------------------------------------------------------------------------------
create function public.register_warehouse_part(
  p_warehouse_id uuid,
  p_kind text,
  p_name text,
  p_part_number text,
  p_assigned_vin text,
  p_quantity integer,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dealer_id uuid := public.current_dealer_id();
  v_name text := btrim(coalesce(p_name, ''));
  v_part_number text := nullif(btrim(coalesce(p_part_number, '')), '');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_vin text;
  v_quantity integer := coalesce(p_quantity, 1);
  v_part_id uuid;
begin
  if auth.uid() is null or v_dealer_id is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_role(array['owner', 'admin', 'manager', 'service']) then
    raise exception 'No tienes permiso para registrar piezas en el almacén' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('individual', 'group') then
    raise exception 'Indica si es una pieza individual o un grupo' using errcode = '23514';
  end if;
  if char_length(v_name) not between 2 and 160 then
    raise exception 'Escribe la descripción de la pieza (2 a 160 caracteres)' using errcode = '23514';
  end if;
  if v_part_number is not null and char_length(v_part_number) > 80 then
    raise exception 'El código de la pieza no puede superar 80 caracteres' using errcode = '23514';
  end if;
  if v_notes is not null and char_length(v_notes) > 1000 then
    raise exception 'Las notas no pueden superar 1000 caracteres' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.warehouses w where w.id = p_warehouse_id and w.dealer_id = v_dealer_id and w.is_active
  ) then
    raise exception 'El almacén no existe o está inactivo' using errcode = '23503';
  end if;

  v_vin := public.checked_part_vin(p_assigned_vin);
  if p_kind = 'individual' then
    if v_vin is null then
      raise exception 'Toda pieza individual requiere el chasis (VIN) del vehículo' using errcode = '23514';
    end if;
    if v_quantity <> 1 then
      raise exception 'Una pieza individual se registra con una sola unidad' using errcode = '23514';
    end if;
  elsif v_quantity < 1 then
    raise exception 'La cantidad debe ser mayor que cero' using errcode = '23514';
  end if;

  insert into public.warehouse_parts (
    dealer_id, warehouse_id, kind, name, part_number, assigned_vin, assigned_vehicle_id, quantity_on_hand, notes, created_by
  ) values (
    v_dealer_id, p_warehouse_id, p_kind, v_name, v_part_number, v_vin, public.part_vehicle_id(v_dealer_id, v_vin),
    v_quantity, v_notes, auth.uid()
  )
  returning id into v_part_id;

  insert into public.warehouse_part_movements (
    dealer_id, part_id, warehouse_id, movement_type, quantity, balance_after, original_vin, performed_by
  ) values (
    v_dealer_id, v_part_id, p_warehouse_id, 'entry', v_quantity, v_quantity, v_vin, auth.uid()
  );
  return v_part_id;
end;
$$;
revoke all on function public.register_warehouse_part(uuid, text, text, text, text, integer, text)
  from public, anon, authenticated, service_role;
grant execute on function public.register_warehouse_part(uuid, text, text, text, text, integer, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Entrada de existencias
-- ---------------------------------------------------------------------------------------------
create function public.register_warehouse_part_entry(p_part_id uuid, p_quantity integer, p_notes text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dealer_id uuid := public.current_dealer_id();
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_part public.warehouse_parts%rowtype;
  v_balance integer;
  v_movement_id uuid;
begin
  if auth.uid() is null or v_dealer_id is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_role(array['owner', 'admin', 'manager', 'service']) then
    raise exception 'No tienes permiso para registrar entradas en el almacén' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception 'La cantidad debe ser mayor que cero' using errcode = '23514';
  end if;
  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'Las notas no pueden superar 500 caracteres' using errcode = '23514';
  end if;

  select * into v_part from public.warehouse_parts p where p.id = p_part_id and p.dealer_id = v_dealer_id for update;
  if not found then
    raise exception 'La pieza no existe' using errcode = 'P0002';
  end if;
  v_balance := v_part.quantity_on_hand + p_quantity;
  if v_part.kind = 'individual' and v_balance > 1 then
    raise exception 'Una pieza individual solo puede tener una unidad en existencia' using errcode = '23514';
  end if;

  update public.warehouse_parts set quantity_on_hand = v_balance where id = v_part.id;
  insert into public.warehouse_part_movements (
    dealer_id, part_id, warehouse_id, movement_type, quantity, balance_after, original_vin, notes, performed_by
  ) values (
    v_dealer_id, v_part.id, v_part.warehouse_id, 'entry', p_quantity, v_balance, v_part.assigned_vin, v_notes, auth.uid()
  )
  returning id into v_movement_id;
  return v_movement_id;
end;
$$;
revoke all on function public.register_warehouse_part_entry(uuid, integer, text) from public, anon, authenticated, service_role;
grant execute on function public.register_warehouse_part_entry(uuid, integer, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Salida: todo se valida antes de descontar
-- ---------------------------------------------------------------------------------------------
create function public.register_warehouse_part_exit(
  p_part_id uuid,
  p_quantity integer,
  p_destination_vin text,
  p_reason text default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dealer_id uuid := public.current_dealer_id();
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_part public.warehouse_parts%rowtype;
  v_destination text;
  v_differs boolean := false;
  v_balance integer;
  v_movement_id uuid;
begin
  if auth.uid() is null or v_dealer_id is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_role(array['owner', 'admin', 'manager', 'service']) then
    raise exception 'No tienes permiso para registrar salidas del almacén' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity < 1 then
    raise exception 'La cantidad debe ser mayor que cero' using errcode = '23514';
  end if;
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'El motivo no puede superar 500 caracteres' using errcode = '23514';
  end if;
  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'Las notas no pueden superar 500 caracteres' using errcode = '23514';
  end if;

  -- Bloquea la pieza: dos salidas simultáneas se resuelven en orden y la segunda ve la existencia ya descontada.
  select * into v_part from public.warehouse_parts p where p.id = p_part_id and p.dealer_id = v_dealer_id for update;
  if not found then
    raise exception 'La pieza no existe' using errcode = 'P0002';
  end if;
  if p_quantity > v_part.quantity_on_hand then
    raise exception 'No hay existencia suficiente: quedan % en el almacén', v_part.quantity_on_hand using errcode = '23514';
  end if;

  v_destination := public.checked_part_vin(p_destination_vin);
  if v_part.assigned_vin is not null then
    if v_destination is null then
      raise exception 'Digita el VIN del vehículo de destino: la pieza está asignada a un vehículo' using errcode = '23514';
    end if;
    v_differs := v_destination <> v_part.assigned_vin;
    if v_differs and (v_reason is null or char_length(v_reason) < 5) then
      raise exception 'Indica el motivo: el VIN de destino (%) no coincide con el asignado (%)', v_destination, v_part.assigned_vin
        using errcode = '23514';
    end if;
  end if;

  v_balance := v_part.quantity_on_hand - p_quantity;
  update public.warehouse_parts set quantity_on_hand = v_balance where id = v_part.id;
  insert into public.warehouse_part_movements (
    dealer_id, part_id, warehouse_id, movement_type, quantity, balance_after, original_vin, destination_vin,
    destination_vehicle_id, vin_differs, reason, notes, performed_by
  ) values (
    v_dealer_id, v_part.id, v_part.warehouse_id, 'exit', p_quantity, v_balance, v_part.assigned_vin, v_destination,
    public.part_vehicle_id(v_dealer_id, v_destination), v_differs, v_reason, v_notes, auth.uid()
  )
  returning id into v_movement_id;
  return v_movement_id;
end;
$$;
revoke all on function public.register_warehouse_part_exit(uuid, integer, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.register_warehouse_part_exit(uuid, integer, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Asignar o cambiar el chasis de una pieza
-- ---------------------------------------------------------------------------------------------
-- La primera asignación de un grupo la hace quien opera el almacén. Cambiar o quitar un chasis ya asignado exige
-- gerencia y motivo, y queda en el historial con el VIN anterior y el nuevo.
create function public.reassign_warehouse_part_vin(p_part_id uuid, p_vin text, p_reason text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dealer_id uuid := public.current_dealer_id();
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_part public.warehouse_parts%rowtype;
  v_vin text;
  v_movement_id uuid;
begin
  if auth.uid() is null or v_dealer_id is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_role(array['owner', 'admin', 'manager', 'service']) then
    raise exception 'No tienes permiso para asignar chasis a las piezas' using errcode = '42501';
  end if;
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'El motivo no puede superar 500 caracteres' using errcode = '23514';
  end if;

  select * into v_part from public.warehouse_parts p where p.id = p_part_id and p.dealer_id = v_dealer_id for update;
  if not found then
    raise exception 'La pieza no existe' using errcode = 'P0002';
  end if;

  v_vin := public.checked_part_vin(p_vin);
  if v_vin is not distinct from v_part.assigned_vin then
    raise exception 'La pieza ya tiene ese chasis asignado' using errcode = '23514';
  end if;
  if v_part.kind = 'individual' and v_vin is null then
    raise exception 'Toda pieza individual requiere el chasis (VIN) del vehículo' using errcode = '23514';
  end if;
  if v_part.assigned_vin is not null then
    if not public.has_role(array['owner', 'admin', 'manager']) then
      raise exception 'Solo owner, admin o gerente puede cambiar un chasis ya asignado' using errcode = '42501';
    end if;
    if v_reason is null or char_length(v_reason) < 5 then
      raise exception 'Indica el motivo del cambio de chasis' using errcode = '23514';
    end if;
  end if;

  update public.warehouse_parts
  set assigned_vin = v_vin, assigned_vehicle_id = public.part_vehicle_id(v_dealer_id, v_vin)
  where id = v_part.id;
  insert into public.warehouse_part_movements (
    dealer_id, part_id, warehouse_id, movement_type, quantity, balance_after, original_vin, destination_vin,
    destination_vehicle_id, vin_differs, reason, performed_by
  ) values (
    v_dealer_id, v_part.id, v_part.warehouse_id, 'reassignment', 0, v_part.quantity_on_hand, v_part.assigned_vin, v_vin,
    public.part_vehicle_id(v_dealer_id, v_vin), v_part.assigned_vin is not null, v_reason, auth.uid()
  )
  returning id into v_movement_id;
  return v_movement_id;
end;
$$;
revoke all on function public.reassign_warehouse_part_vin(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.reassign_warehouse_part_vin(uuid, text, text) to authenticated;
