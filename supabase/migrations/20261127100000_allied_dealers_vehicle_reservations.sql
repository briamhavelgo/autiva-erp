-- Mini sprint · Ventas (#50): reservas de vehículos para otros dealers (dealers aliados).
--  * Se registra unidad, dealer aliado, responsable, fecha, vencimiento y estado.
--  * Una reserva activa impide reservar la unidad otra vez o venderla a otro destinatario.
--  * Al vencer o cancelar, la unidad se libera si sigue sin vender.
--  * El comprobante del depósito que el cliente hizo al dealer aliado es un adjunto opcional: no registra un cobro
--    propio ni cambia el estado de la reserva.
-- Las reglas viven en la base (RPC y triggers) para que valgan sea cual sea la vía de entrada.

-- ---------------------------------------------------------------------------------------------
-- Dealers aliados
-- ---------------------------------------------------------------------------------------------
create table public.allied_dealers (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 160),
  contact_name text check (contact_name is null or char_length(btrim(contact_name)) between 1 and 160),
  phone text check (phone is null or char_length(btrim(phone)) between 1 and 40),
  email text check (email is null or char_length(btrim(email)) between 3 and 160),
  -- Cliente con el que se le factura al dealer aliado; sin este vínculo no se le puede vender una unidad reservada.
  customer_id uuid,
  notes text check (notes is null or char_length(notes) <= 1000),
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint allied_dealers_dealer_id_id_unique unique (dealer_id, id),
  constraint allied_dealers_same_dealer_customer_fkey
    foreign key (dealer_id, customer_id) references public.customers (dealer_id, id) on delete set null (customer_id)
);
create unique index allied_dealers_name_idx on public.allied_dealers (dealer_id, lower(btrim(name)));
create index allied_dealers_customer_idx on public.allied_dealers (dealer_id, customer_id) where customer_id is not null;
create index allied_dealers_created_by_idx on public.allied_dealers (created_by) where created_by is not null;

create trigger allied_dealers_updated
  before update on public.allied_dealers
  for each row execute function public.set_updated_at();

alter table public.allied_dealers enable row level security;
revoke all on table public.allied_dealers from public, anon, authenticated, service_role;
grant select on table public.allied_dealers to authenticated;
grant insert (dealer_id, name, contact_name, phone, email, customer_id, notes, is_active)
  on public.allied_dealers to authenticated;
grant update (name, contact_name, phone, email, customer_id, notes, is_active)
  on public.allied_dealers to authenticated;
grant all on table public.allied_dealers to service_role;

create policy allied_dealers_select
  on public.allied_dealers for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'sales']))
  );
create policy allied_dealers_insert
  on public.allied_dealers for insert to authenticated
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
    and created_by = (select auth.uid())
  );
create policy allied_dealers_update
  on public.allied_dealers for update to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
  )
  with check (dealer_id = (select public.current_dealer_id()));

-- ---------------------------------------------------------------------------------------------
-- Reservas
-- ---------------------------------------------------------------------------------------------
create table public.vehicle_reservations (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  vehicle_id uuid not null,
  allied_dealer_id uuid not null,
  responsible_id uuid references public.profiles (id) on delete set null,
  reserved_on date not null,
  -- La reserva vale hasta este día inclusive.
  expires_on date not null,
  status text not null default 'active' check (status in ('active', 'expired', 'cancelled', 'sold')),
  notes text check (notes is null or char_length(notes) <= 1000),
  -- Motivo de la cancelación o del cierre automático.
  status_reason text check (status_reason is null or char_length(status_reason) <= 500),
  closed_at timestamptz,
  closed_by uuid references public.profiles (id) on delete set null,
  -- Venta al dealer reservado: abierta mientras la reserva está activa, facturada cuando queda vendida.
  sale_order_id uuid,
  -- Estado que tenía la unidad al reservarla, para devolverla a él al liberarla.
  previous_vehicle_status text not null,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vehicle_reservations_dealer_id_id_unique unique (dealer_id, id),
  constraint vehicle_reservations_dates_check check (expires_on >= reserved_on),
  constraint vehicle_reservations_same_dealer_vehicle_fkey
    foreign key (dealer_id, vehicle_id) references public.vehicles (dealer_id, id) on delete restrict,
  constraint vehicle_reservations_allied_dealer_fkey
    foreign key (dealer_id, allied_dealer_id) references public.allied_dealers (dealer_id, id) on delete restrict,
  constraint vehicle_reservations_same_dealer_order_fkey
    foreign key (dealer_id, sale_order_id) references public.sale_orders (dealer_id, id) on delete set null (sale_order_id)
);
-- Una sola reserva activa por unidad.
create unique index vehicle_reservations_one_active_idx
  on public.vehicle_reservations (dealer_id, vehicle_id) where status = 'active';
create index vehicle_reservations_vehicle_idx on public.vehicle_reservations (dealer_id, vehicle_id);
create index vehicle_reservations_allied_dealer_idx on public.vehicle_reservations (dealer_id, allied_dealer_id);
create index vehicle_reservations_status_idx on public.vehicle_reservations (dealer_id, status, expires_on);
create index vehicle_reservations_order_idx on public.vehicle_reservations (dealer_id, sale_order_id) where sale_order_id is not null;
create index vehicle_reservations_responsible_idx on public.vehicle_reservations (responsible_id) where responsible_id is not null;
create index vehicle_reservations_closed_by_idx on public.vehicle_reservations (closed_by) where closed_by is not null;
create index vehicle_reservations_created_by_idx on public.vehicle_reservations (created_by) where created_by is not null;

create trigger vehicle_reservations_updated
  before update on public.vehicle_reservations
  for each row execute function public.set_updated_at();

-- Solo lectura para los usuarios: crear, extender, cancelar y vencer pasan por los RPC de abajo.
alter table public.vehicle_reservations enable row level security;
revoke all on table public.vehicle_reservations from public, anon, authenticated, service_role;
grant select on table public.vehicle_reservations to authenticated;
grant all on table public.vehicle_reservations to service_role;

create policy vehicle_reservations_select
  on public.vehicle_reservations for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'sales']))
  );

-- ---------------------------------------------------------------------------------------------
-- Liberación y vencimiento
-- ---------------------------------------------------------------------------------------------
-- Devuelve la unidad a su estado anterior solo si sigue reservada, sin otra reserva activa y sin orden abierta.
create function public.release_reserved_vehicle(p_dealer_id uuid, p_vehicle_id uuid, p_previous_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.vehicles v
  set status = (case when p_previous_status = 'in_stock' then 'in_stock' else 'available' end)::public.vehicle_status
  where v.id = p_vehicle_id
    and v.dealer_id = p_dealer_id
    and v.status::text = 'reserved'
    and not exists (
      select 1 from public.vehicle_reservations r
      where r.dealer_id = p_dealer_id and r.vehicle_id = p_vehicle_id and r.status = 'active'
    )
    and not exists (
      select 1 from public.sale_orders o
      where o.dealer_id = p_dealer_id and o.vehicle_id = p_vehicle_id and o.status::text in ('draft', 'confirmed')
    );
end;
$$;
revoke all on function public.release_reserved_vehicle(uuid, uuid, text) from public, anon, authenticated, service_role;

-- Marca como vencidas las reservas cuyo plazo pasó y libera sus unidades. Una reserva con una venta abierta al dealer
-- reservado no vence: la venta está en curso.
create function public.expire_due_vehicle_reservations(p_dealer_id uuid, p_vehicle_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date;
  v_row record;
  v_count integer := 0;
begin
  for v_row in
    update public.vehicle_reservations r
    set status = 'expired',
        status_reason = 'Venció el plazo de la reserva',
        closed_at = pg_catalog.clock_timestamp()
    where r.status = 'active'
      and r.expires_on < v_today
      and (p_dealer_id is null or r.dealer_id = p_dealer_id)
      and (p_vehicle_id is null or r.vehicle_id = p_vehicle_id)
      and not exists (
        select 1 from public.sale_orders o
        where o.id = r.sale_order_id and o.dealer_id = r.dealer_id and o.status::text in ('draft', 'confirmed')
      )
    returning r.dealer_id, r.vehicle_id, r.previous_vehicle_status
  loop
    perform public.release_reserved_vehicle(v_row.dealer_id, v_row.vehicle_id, v_row.previous_vehicle_status);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.expire_due_vehicle_reservations(uuid, uuid) from public, anon, authenticated, service_role;

-- Vence las reservas del concesionario del usuario; con la llave de servicio (tarea diaria), las de todos.
create function public.expire_vehicle_reservations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dealer_id uuid;
begin
  if coalesce(auth.role(), '') = 'service_role' then
    return public.expire_due_vehicle_reservations(null, null);
  end if;
  v_dealer_id := public.current_dealer_id();
  if auth.uid() is null or v_dealer_id is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  return public.expire_due_vehicle_reservations(v_dealer_id, null);
end;
$$;
revoke all on function public.expire_vehicle_reservations() from public, anon, authenticated, service_role;
grant execute on function public.expire_vehicle_reservations() to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Crear, extender y cancelar
-- ---------------------------------------------------------------------------------------------
create function public.create_vehicle_reservation(
  p_vehicle_id uuid,
  p_allied_dealer_id uuid,
  p_responsible_id uuid,
  p_expires_on date,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dealer_id uuid := public.current_dealer_id();
  v_today date := (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_status text;
  v_active record;
  v_id uuid;
begin
  if auth.uid() is null or v_dealer_id is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_role(array['owner', 'admin', 'manager', 'sales']) then
    raise exception 'No tienes permiso para reservar vehículos' using errcode = '42501';
  end if;
  if p_expires_on is null or p_expires_on < v_today then
    raise exception 'La fecha de vencimiento no puede estar en el pasado' using errcode = '23514';
  end if;
  if v_notes is not null and char_length(v_notes) > 1000 then
    raise exception 'Las notas no pueden superar 1000 caracteres' using errcode = '23514';
  end if;

  -- Bloquea la unidad para serializar reservas y ventas simultáneas sobre ella.
  perform 1 from public.vehicles v where v.id = p_vehicle_id and v.dealer_id = v_dealer_id for update;
  if not found then
    raise exception 'El vehículo no existe para este concesionario' using errcode = '23503';
  end if;

  perform public.expire_due_vehicle_reservations(v_dealer_id, p_vehicle_id);
  select v.status::text into v_status from public.vehicles v where v.id = p_vehicle_id and v.dealer_id = v_dealer_id;

  select r.expires_on, a.name into v_active
  from public.vehicle_reservations r
  join public.allied_dealers a on a.id = r.allied_dealer_id and a.dealer_id = r.dealer_id
  where r.dealer_id = v_dealer_id and r.vehicle_id = p_vehicle_id and r.status = 'active';
  if found then
    raise exception 'La unidad ya está reservada para % hasta el %', v_active.name, pg_catalog.to_char(v_active.expires_on, 'DD/MM/YYYY')
      using errcode = '23514';
  end if;

  if exists (
    select 1 from public.sale_orders o
    where o.dealer_id = v_dealer_id and o.vehicle_id = p_vehicle_id and o.status::text in ('draft', 'confirmed')
  ) then
    raise exception 'La unidad tiene una orden de venta abierta' using errcode = '23514';
  end if;
  if v_status not in ('available', 'in_stock', 'consigned') then
    raise exception 'El vehículo no está disponible para reservar' using errcode = '23514';
  end if;

  if not exists (
    select 1 from public.allied_dealers a
    where a.id = p_allied_dealer_id and a.dealer_id = v_dealer_id and a.is_active
  ) then
    raise exception 'El dealer aliado no existe o está inactivo' using errcode = '23503';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_responsible_id and p.dealer_id = v_dealer_id and p.is_active
      and p.role::text in ('owner', 'admin', 'manager', 'sales')
  ) then
    raise exception 'El responsable debe ser un usuario activo de ventas o gerencia de este concesionario'
      using errcode = '42501';
  end if;

  insert into public.vehicle_reservations (
    dealer_id, vehicle_id, allied_dealer_id, responsible_id, reserved_on, expires_on, notes, previous_vehicle_status, created_by
  ) values (
    v_dealer_id, p_vehicle_id, p_allied_dealer_id, p_responsible_id, v_today, p_expires_on, v_notes, v_status, auth.uid()
  )
  returning id into v_id;

  -- Una unidad consignada conserva su estado; la reserva la protege igual.
  if v_status in ('available', 'in_stock') then
    update public.vehicles v set status = 'reserved'::public.vehicle_status
    where v.id = p_vehicle_id and v.dealer_id = v_dealer_id;
  end if;

  return v_id;
end;
$$;
revoke all on function public.create_vehicle_reservation(uuid, uuid, uuid, date, text) from public, anon, authenticated, service_role;
grant execute on function public.create_vehicle_reservation(uuid, uuid, uuid, date, text) to authenticated;

create function public.extend_vehicle_reservation(p_reservation_id uuid, p_expires_on date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dealer_id uuid := public.current_dealer_id();
  v_today date := (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date;
  v_status text;
begin
  if auth.uid() is null or v_dealer_id is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_role(array['owner', 'admin', 'manager', 'sales']) then
    raise exception 'No tienes permiso para modificar reservas' using errcode = '42501';
  end if;
  if p_expires_on is null or p_expires_on < v_today then
    raise exception 'La fecha de vencimiento no puede estar en el pasado' using errcode = '23514';
  end if;

  select r.status into v_status
  from public.vehicle_reservations r
  where r.id = p_reservation_id and r.dealer_id = v_dealer_id
  for update;
  if not found then
    raise exception 'La reserva no existe' using errcode = 'P0002';
  end if;
  if v_status <> 'active' then
    raise exception 'Solo se puede cambiar el vencimiento de una reserva activa' using errcode = '23514';
  end if;

  update public.vehicle_reservations r set expires_on = p_expires_on
  where r.id = p_reservation_id and r.dealer_id = v_dealer_id;
end;
$$;
revoke all on function public.extend_vehicle_reservation(uuid, date) from public, anon, authenticated, service_role;
grant execute on function public.extend_vehicle_reservation(uuid, date) to authenticated;

create function public.cancel_vehicle_reservation(p_reservation_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dealer_id uuid := public.current_dealer_id();
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_reservation record;
begin
  if auth.uid() is null or v_dealer_id is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_role(array['owner', 'admin', 'manager', 'sales']) then
    raise exception 'No tienes permiso para cancelar reservas' using errcode = '42501';
  end if;
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'Indica el motivo de la cancelación' using errcode = '23514';
  end if;
  if char_length(v_reason) > 500 then
    raise exception 'El motivo no puede superar 500 caracteres' using errcode = '23514';
  end if;

  select r.status, r.vehicle_id, r.previous_vehicle_status into v_reservation
  from public.vehicle_reservations r
  where r.id = p_reservation_id and r.dealer_id = v_dealer_id
  for update;
  if not found then
    raise exception 'La reserva no existe' using errcode = 'P0002';
  end if;
  if v_reservation.status <> 'active' then
    raise exception 'Solo se puede cancelar una reserva activa' using errcode = '23514';
  end if;

  update public.vehicle_reservations r
  set status = 'cancelled', status_reason = v_reason, closed_at = pg_catalog.clock_timestamp(), closed_by = auth.uid()
  where r.id = p_reservation_id and r.dealer_id = v_dealer_id;

  perform public.release_reserved_vehicle(v_dealer_id, v_reservation.vehicle_id, v_reservation.previous_vehicle_status);
end;
$$;
revoke all on function public.cancel_vehicle_reservation(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.cancel_vehicle_reservation(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- La unidad reservada no vuelve a "disponible" mientras su reserva siga vigente
-- ---------------------------------------------------------------------------------------------
create function public.preserve_reserved_vehicle_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status::text in ('available', 'in_stock') and new.status is distinct from old.status and exists (
    select 1 from public.vehicle_reservations r
    where r.dealer_id = new.dealer_id and r.vehicle_id = new.id and r.status = 'active'
      and r.expires_on >= (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date
  ) then
    new.status := 'reserved'::public.vehicle_status;
  end if;
  return new;
end;
$$;
revoke all on function public.preserve_reserved_vehicle_status() from public, anon, authenticated, service_role;

create trigger vehicles_preserve_reserved_status
  before update of status on public.vehicles
  for each row execute function public.preserve_reserved_vehicle_status();

-- ---------------------------------------------------------------------------------------------
-- Venta: una unidad reservada solo se le vende al dealer que la reservó
-- ---------------------------------------------------------------------------------------------
create function public.guard_sale_order_reservation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reservation record;
begin
  if new.vehicle_id is null or new.status::text not in ('draft', 'confirmed') then
    return new;
  end if;
  if tg_op = 'UPDATE'
    and old.status is not distinct from new.status
    and old.vehicle_id is not distinct from new.vehicle_id
    and old.customer_id is not distinct from new.customer_id then
    return new;
  end if;

  -- Mismo bloqueo que al reservar: una reserva y una venta simultáneas se resuelven en orden.
  perform 1 from public.vehicles v where v.id = new.vehicle_id and v.dealer_id = new.dealer_id for update;
  perform public.expire_due_vehicle_reservations(new.dealer_id, new.vehicle_id);

  select r.expires_on, a.name, a.customer_id into v_reservation
  from public.vehicle_reservations r
  join public.allied_dealers a on a.id = r.allied_dealer_id and a.dealer_id = r.dealer_id
  where r.dealer_id = new.dealer_id and r.vehicle_id = new.vehicle_id and r.status = 'active';
  if not found then
    return new;
  end if;

  if v_reservation.customer_id is null then
    raise exception 'La unidad está reservada para % hasta el %. Vincula ese dealer a un cliente para poder venderle la unidad.',
      v_reservation.name, pg_catalog.to_char(v_reservation.expires_on, 'DD/MM/YYYY')
      using errcode = '23514';
  end if;
  if new.customer_id is distinct from v_reservation.customer_id then
    raise exception 'La unidad está reservada para % hasta el %; solo se le puede vender a ese dealer.',
      v_reservation.name, pg_catalog.to_char(v_reservation.expires_on, 'DD/MM/YYYY')
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_sale_order_reservation() from public, anon, authenticated, service_role;

create trigger sale_orders_guard_reservation
  before insert or update of status, vehicle_id, customer_id on public.sale_orders
  for each row execute function public.guard_sale_order_reservation();

-- La reserva sigue a la venta: se vincula a la orden abierta, queda vendida al facturar y conserva su historial.
create function public.sync_vehicle_reservation_with_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.vehicle_id is distinct from new.vehicle_id then
    update public.vehicle_reservations r set sale_order_id = null
    where r.dealer_id = new.dealer_id and r.sale_order_id = new.id and r.status = 'active'
      and r.vehicle_id is distinct from new.vehicle_id;
  end if;

  if new.status::text in ('draft', 'confirmed') and new.vehicle_id is not null then
    update public.vehicle_reservations r set sale_order_id = new.id
    where r.dealer_id = new.dealer_id and r.vehicle_id = new.vehicle_id and r.status = 'active'
      and r.sale_order_id is distinct from new.id;
  elsif new.status::text in ('invoiced', 'delivered') then
    update public.vehicle_reservations r
    set status = 'sold', status_reason = null, closed_at = pg_catalog.clock_timestamp()
    where r.dealer_id = new.dealer_id and r.sale_order_id = new.id and r.status = 'active';
  elsif new.status::text = 'cancelled' then
    -- Venta abierta cancelada: la reserva sigue vigente hasta su vencimiento.
    update public.vehicle_reservations r set sale_order_id = null
    where r.dealer_id = new.dealer_id and r.sale_order_id = new.id and r.status = 'active';
    -- Venta facturada anulada: la reserva deja de contar como vendida, pero conserva el vínculo.
    if tg_op = 'UPDATE' and old.status::text in ('invoiced', 'delivered') then
      update public.vehicle_reservations r
      set status = 'cancelled', status_reason = 'La venta fue anulada', closed_at = pg_catalog.clock_timestamp()
      where r.dealer_id = new.dealer_id and r.sale_order_id = new.id and r.status = 'sold';
    end if;
  end if;
  return null;
end;
$$;
revoke all on function public.sync_vehicle_reservation_with_order() from public, anon, authenticated, service_role;

create trigger sale_orders_sync_reservation
  after insert or update of status, vehicle_id, customer_id on public.sale_orders
  for each row execute function public.sync_vehicle_reservation_with_order();

-- ---------------------------------------------------------------------------------------------
-- Comprobante del depósito al dealer aliado (adjunto opcional)
-- ---------------------------------------------------------------------------------------------
create table public.vehicle_reservation_attachments (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  reservation_id uuid not null,
  file_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 255),
  content_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  description text check (description is null or char_length(btrim(description)) between 1 and 300),
  uploaded_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint vehicle_reservation_attachments_reservation_fkey
    foreign key (dealer_id, reservation_id) references public.vehicle_reservations (dealer_id, id) on delete restrict
);
create index vehicle_reservation_attachments_reservation_idx
  on public.vehicle_reservation_attachments (dealer_id, reservation_id);
create index vehicle_reservation_attachments_uploaded_by_idx
  on public.vehicle_reservation_attachments (uploaded_by) where uploaded_by is not null;

alter table public.vehicle_reservation_attachments enable row level security;
revoke all on table public.vehicle_reservation_attachments from public, anon, authenticated, service_role;
grant select on table public.vehicle_reservation_attachments to authenticated;
grant insert (dealer_id, reservation_id, file_path, file_name, content_type, size_bytes, description)
  on public.vehicle_reservation_attachments to authenticated;
grant all on table public.vehicle_reservation_attachments to service_role;

create policy vehicle_reservation_attachments_select
  on public.vehicle_reservation_attachments for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'sales']))
  );
create policy vehicle_reservation_attachments_insert
  on public.vehicle_reservation_attachments for insert to authenticated
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
    and uploaded_by = (select auth.uid())
  );

create function public.enforce_vehicle_reservation_attachment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.vehicle_reservations r where r.id = new.reservation_id and r.dealer_id = new.dealer_id
  ) then
    raise exception 'La reserva no existe para este concesionario' using errcode = '23503';
  end if;
  if new.file_path not like new.dealer_id::text || '/' || new.reservation_id::text || '/%' then
    raise exception 'La ruta del archivo no corresponde a la reserva' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_vehicle_reservation_attachment() from public, anon, authenticated, service_role;

create trigger vehicle_reservation_attachments_enforce
  before insert on public.vehicle_reservation_attachments
  for each row execute function public.enforce_vehicle_reservation_attachment();

-- Bucket privado; carpeta <dealer_id>/<reservation_id>/archivo.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'reservation-deposits', 'reservation-deposits', false, 10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Tenant read reservation-deposits"
on storage.objects for select to authenticated
using (
  bucket_id = 'reservation-deposits'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'sales']))
);
create policy "Tenant insert reservation-deposits"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'reservation-deposits'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
);
