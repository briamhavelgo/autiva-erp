-- Registro de entrega del vehículo (respuestas del negocio, 2026-11-18, sección D).
-- Al entregar quedan anotados: fecha y hora, kilometraje, quién recibe, estado del vehículo, accesorios y llaves,
-- documentos entregados y compromisos pendientes. La entrega la autoriza el gerente de ventas, que el negocio equipara
-- al administrador: ventas prepara el registro y owner/admin lo autoriza, y solo entonces la venta pasa a "entregada".

create table public.sale_deliveries (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  sale_order_id uuid not null,
  delivered_at timestamptz not null,
  odometer_km integer not null check (odometer_km between 0 and 10000000),
  received_by text not null check (char_length(btrim(received_by)) between 1 and 200),
  vehicle_condition text not null check (char_length(btrim(vehicle_condition)) between 1 and 2000),
  accessories text check (accessories is null or char_length(btrim(accessories)) between 1 and 2000),
  keys_count smallint not null check (keys_count between 0 and 20),
  documents_delivered text not null check (char_length(btrim(documents_delivered)) between 1 and 2000),
  pending_commitments text check (pending_commitments is null or char_length(btrim(pending_commitments)) between 1 and 2000),
  authorized_by uuid references public.profiles (id) on delete set null,
  authorized_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sale_deliveries_same_dealer_order_fkey
    foreign key (dealer_id, sale_order_id) references public.sale_orders (dealer_id, id) on delete restrict,
  constraint sale_deliveries_one_per_order unique (dealer_id, sale_order_id),
  constraint sale_deliveries_authorization_pair check ((authorized_at is null) = (authorized_by is null))
);

create index sale_deliveries_authorized_idx on public.sale_deliveries (dealer_id, authorized_at desc) where authorized_at is not null;

alter table public.sale_deliveries enable row level security;
revoke all on table public.sale_deliveries from public, anon, authenticated, service_role;
grant select on table public.sale_deliveries to authenticated;
-- La autorización (authorized_by/at) solo la escribe authorize_sale_delivery().
grant insert (dealer_id, sale_order_id, delivered_at, odometer_km, received_by, vehicle_condition, accessories, keys_count, documents_delivered, pending_commitments)
  on public.sale_deliveries to authenticated;
grant update (delivered_at, odometer_km, received_by, vehicle_condition, accessories, keys_count, documents_delivered, pending_commitments)
  on public.sale_deliveries to authenticated;
grant all on table public.sale_deliveries to service_role;

create policy sale_deliveries_select
  on public.sale_deliveries for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'sales']))
  );
create policy sale_deliveries_insert
  on public.sale_deliveries for insert to authenticated
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
  );
create policy sale_deliveries_update
  on public.sale_deliveries for update to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
  )
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
  );

create function public.enforce_sale_delivery()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  if tg_op = 'INSERT' then
    select o.status::text into v_status
    from public.sale_orders o
    where o.id = new.sale_order_id and o.dealer_id = new.dealer_id
    for update;
    if not found then
      raise exception 'La venta no existe para este concesionario' using errcode = '23503';
    end if;
    if v_status <> 'invoiced' then
      raise exception 'La entrega se registra sobre una venta facturada' using errcode = '23514';
    end if;
    new.authorized_by := null;
    new.authorized_at := null;
  else
    if new.id is distinct from old.id
      or new.dealer_id is distinct from old.dealer_id
      or new.sale_order_id is distinct from old.sale_order_id
      or new.created_by is distinct from old.created_by
      or new.created_at is distinct from old.created_at then
      raise exception 'Los campos de identidad de la entrega no se pueden modificar' using errcode = '42501';
    end if;
    -- Una entrega autorizada es un registro cerrado: no se reescribe.
    if old.authorized_at is not null then
      raise exception 'La entrega ya fue autorizada y no se puede modificar' using errcode = '42501';
    end if;
    new.updated_by := auth.uid();
    new.updated_at := pg_catalog.clock_timestamp();
  end if;

  if new.delivered_at > pg_catalog.clock_timestamp() + interval '1 hour' then
    raise exception 'La fecha y hora de entrega no pueden ser futuras' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_sale_delivery() from public, anon, authenticated, service_role;

create trigger sale_deliveries_enforce
  before insert or update on public.sale_deliveries
  for each row execute function public.enforce_sale_delivery();

-- Quien autoriza es el gerente de ventas, tratado como administrador (respuesta D2). Autorizar y marcar la venta como entregada es una sola operación.
create function public.authorize_sale_delivery(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dealer uuid := public.current_dealer_id();
  v_delivery public.sale_deliveries;
  v_status text;
begin
  if auth.uid() is null or v_dealer is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_role(array['owner', 'admin']) then
    raise exception 'Solo el dueño o el administrador pueden autorizar la entrega' using errcode = '42501';
  end if;

  select o.status::text into v_status
  from public.sale_orders o
  where o.id = p_order_id and o.dealer_id = v_dealer
  for update;
  if not found then
    raise exception 'La venta no existe para este concesionario' using errcode = '23503';
  end if;

  select * into v_delivery
  from public.sale_deliveries d
  where d.sale_order_id = p_order_id and d.dealer_id = v_dealer
  for update;
  if not found then
    raise exception 'Registra primero los datos de la entrega' using errcode = '23514';
  end if;
  if v_delivery.authorized_at is not null or v_status = 'delivered' then
    raise exception 'La entrega ya fue autorizada' using errcode = '23514';
  end if;
  if v_status <> 'invoiced' then
    raise exception 'La entrega se autoriza sobre una venta facturada' using errcode = '23514';
  end if;

  update public.sale_deliveries
  set authorized_by = auth.uid(), authorized_at = pg_catalog.clock_timestamp()
  where id = v_delivery.id;

  update public.sale_orders
  set status = 'delivered',
      delivery_date = (v_delivery.delivered_at at time zone 'America/Santo_Domingo')::date
  where id = p_order_id and dealer_id = v_dealer;
end;
$$;
revoke all on function public.authorize_sale_delivery(uuid) from public, anon, authenticated, service_role;
grant execute on function public.authorize_sale_delivery(uuid) to authenticated;

-- Una sesión de usuario no marca una venta como entregada sin una entrega autorizada; las tareas del sistema
-- (service_role, migraciones, semillas) no pasan por aquí.
create function public.guard_sale_order_delivery()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status::text = 'delivered' and old.status::text is distinct from 'delivered'
    and auth.uid() is not null and coalesce(auth.role(), '') <> 'service_role'
    and not exists (
      select 1 from public.sale_deliveries d
      where d.sale_order_id = new.id and d.dealer_id = new.dealer_id and d.authorized_at is not null
    ) then
    raise exception 'La entrega debe registrarse y ser autorizada por el administrador antes de marcar la venta como entregada'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_sale_order_delivery() from public, anon, authenticated, service_role;

create trigger sale_orders_guard_delivery
  before update of status on public.sale_orders
  for each row execute function public.guard_sale_order_delivery();
