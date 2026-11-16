-- Tarjeta #35: acuerdos comerciales vinculados a una venta (beneficio, revisión, regalo u otro compromiso).
-- Un acuerdo es una promesa registrada al vender; no significa que se haya cumplido (el cumplimiento llega con #36).

create table public.sale_agreements (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  sale_order_id uuid not null,
  -- Se copian de la orden al registrar el acuerdo; no se aceptan del cliente.
  customer_id uuid references public.customers (id) on delete set null,
  vehicle_id uuid references public.vehicles (id) on delete set null,
  agreement_type text not null check (agreement_type in ('benefit', 'review', 'gift', 'other')),
  description text not null check (char_length(btrim(description)) between 1 and 2000),
  conditions text check (conditions is null or char_length(btrim(conditions)) between 1 and 2000),
  assigned_to uuid references public.profiles (id) on delete set null,
  committed_date date not null,
  status text not null default 'pending' check (status in ('pending', 'fulfilled', 'cancelled')),
  -- Evita duplicar el acuerdo si el formulario se reenvía.
  idempotency_key uuid not null,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sale_agreements_same_dealer_order_fkey
    foreign key (dealer_id, sale_order_id) references public.sale_orders (dealer_id, id) on delete restrict,
  constraint sale_agreements_idempotency_unique unique (dealer_id, idempotency_key)
);

create index sale_agreements_order_idx on public.sale_agreements (dealer_id, sale_order_id);
create index sale_agreements_customer_idx on public.sale_agreements (dealer_id, customer_id) where customer_id is not null;
create index sale_agreements_pending_date_idx on public.sale_agreements (dealer_id, committed_date) where status = 'pending';
create index sale_agreements_assigned_idx on public.sale_agreements (assigned_to) where assigned_to is not null;

alter table public.sale_agreements enable row level security;
revoke all on table public.sale_agreements from public, anon, authenticated, service_role;
grant select on table public.sale_agreements to authenticated;
grant insert (dealer_id, sale_order_id, agreement_type, description, conditions, assigned_to, committed_date, idempotency_key)
  on public.sale_agreements to authenticated;
grant update (agreement_type, description, conditions, assigned_to, committed_date) on public.sale_agreements to authenticated;
grant all on table public.sale_agreements to service_role;

create policy sale_agreements_read_crm
  on public.sale_agreements for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
  );

create policy sale_agreements_insert_crm
  on public.sale_agreements for insert to authenticated
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
    and created_by = (select auth.uid())
    and assigned_to is not null
  );

create policy sale_agreements_update_crm
  on public.sale_agreements for update to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
  )
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
  );

-- El CRM exige el plan pro vigente, igual que el resto de sus tablas.
create policy crm_pro_plan_access on public.sale_agreements as restrictive for all to authenticated
  using ((select public.has_crm_access()))
  with check ((select public.has_crm_access()));

create function public.enforce_sale_agreement_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
begin
  if tg_op = 'INSERT' then
    select o.customer_id, o.vehicle_id, o.status::text as status
    into v_order
    from public.sale_orders o
    where o.id = new.sale_order_id and o.dealer_id = new.dealer_id;

    if not found then
      raise exception 'La venta no existe para este concesionario' using errcode = '23503';
    end if;
    if v_order.status = 'cancelled' then
      raise exception 'No se pueden registrar acuerdos sobre una venta cancelada' using errcode = '23514';
    end if;
    if new.status <> 'pending' then
      raise exception 'Los acuerdos nuevos deben iniciar pendientes' using errcode = '42501';
    end if;

    new.customer_id := v_order.customer_id;
    new.vehicle_id := v_order.vehicle_id;
  else
    if new.id is distinct from old.id
      or new.dealer_id is distinct from old.dealer_id
      or new.sale_order_id is distinct from old.sale_order_id
      or new.customer_id is distinct from old.customer_id
      or new.vehicle_id is distinct from old.vehicle_id
      or new.idempotency_key is distinct from old.idempotency_key
      or new.created_by is distinct from old.created_by
      or new.created_at is distinct from old.created_at then
      raise exception 'Los campos de identidad del acuerdo no se pueden modificar' using errcode = '42501';
    end if;

    -- Los cambios de estado (cumplido, cancelado) llegan con la tarjeta #36.
    if new.status is distinct from old.status then
      raise exception 'El estado del acuerdo aún no se puede cambiar' using errcode = '42501';
    end if;
    if old.status <> 'pending' and (
      new.agreement_type is distinct from old.agreement_type
      or new.description is distinct from old.description
      or new.conditions is distinct from old.conditions
      or new.assigned_to is distinct from old.assigned_to
      or new.committed_date is distinct from old.committed_date
    ) then
      raise exception 'Un acuerdo cumplido o cancelado no se puede editar' using errcode = '42501';
    end if;

    new.updated_by := auth.uid();
    new.updated_at := pg_catalog.clock_timestamp();
  end if;

  if new.assigned_to is not null
    and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
    and not exists (
      select 1 from public.profiles p
      where p.id = new.assigned_to
        and p.dealer_id = new.dealer_id
        and p.is_active
        and p.role in ('owner', 'admin', 'manager', 'sales')
    ) then
    raise exception 'El responsable debe ser un usuario activo del equipo comercial del mismo concesionario'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_sale_agreement_integrity() from public, anon, authenticated, service_role;

create trigger sale_agreements_enforce_integrity
  before insert or update on public.sale_agreements
  for each row execute function public.enforce_sale_agreement_integrity();
