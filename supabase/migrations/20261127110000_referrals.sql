-- Mini sprint · Ventas (#51): registro y seguimiento de referidos.
--  * Se registra quién refiere (cliente, dealer aliado u otra persona) y a quién (persona o dealer), con fecha,
--    responsable y estado.
--  * El referido se puede relacionar con una reserva o una venta; el estado "Con reserva" / "Con venta" lo fija la
--    base a partir de ese vínculo, así el reporte nunca cuenta una conversión que no existe.
--  * Una reserva o una venta pertenece a un solo referido: no se duplican conversiones.

create table public.referrals (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  referral_date date not null,
  -- Quién refiere.
  referrer_kind text not null check (referrer_kind in ('customer', 'allied_dealer', 'other')),
  referrer_customer_id uuid,
  referrer_allied_dealer_id uuid,
  -- Nombre mostrado: copia del cliente o dealer vinculado, o el nombre escrito cuando es otra persona.
  referrer_name text not null check (char_length(btrim(referrer_name)) between 2 and 160),
  referrer_phone text check (referrer_phone is null or char_length(btrim(referrer_phone)) between 1 and 40),
  -- A quién refiere.
  referred_kind text not null check (referred_kind in ('person', 'dealer')),
  referred_name text not null check (char_length(btrim(referred_name)) between 2 and 160),
  referred_phone text check (referred_phone is null or char_length(btrim(referred_phone)) between 1 and 40),
  referred_customer_id uuid,
  referred_allied_dealer_id uuid,
  responsible_id uuid references public.profiles (id) on delete set null,
  status text not null default 'new' check (status in ('new', 'contacted', 'reserved', 'sold', 'discarded')),
  -- Motivo del descarte.
  status_reason text check (status_reason is null or char_length(status_reason) <= 500),
  notes text check (notes is null or char_length(notes) <= 1000),
  -- Operación que generó el referido.
  reservation_id uuid,
  sale_order_id uuid,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint referrals_dealer_id_id_unique unique (dealer_id, id),
  constraint referrals_referrer_link_check check (
    (referrer_kind = 'customer' and referrer_customer_id is not null and referrer_allied_dealer_id is null)
    or (referrer_kind = 'allied_dealer' and referrer_allied_dealer_id is not null and referrer_customer_id is null)
    or (referrer_kind = 'other' and referrer_customer_id is null and referrer_allied_dealer_id is null)
  ),
  constraint referrals_referred_link_check check (referred_kind = 'dealer' or referred_allied_dealer_id is null),
  constraint referrals_not_self_customer_check check (
    referrer_customer_id is null or referred_customer_id is null or referrer_customer_id <> referred_customer_id
  ),
  constraint referrals_not_self_dealer_check check (
    referrer_allied_dealer_id is null or referred_allied_dealer_id is null
    or referrer_allied_dealer_id <> referred_allied_dealer_id
  ),
  constraint referrals_discard_reason_check check (
    status <> 'discarded' or (status_reason is not null and char_length(btrim(status_reason)) >= 3)
  ),
  constraint referrals_referrer_customer_fkey
    foreign key (dealer_id, referrer_customer_id) references public.customers (dealer_id, id) on delete restrict,
  constraint referrals_referrer_allied_dealer_fkey
    foreign key (dealer_id, referrer_allied_dealer_id) references public.allied_dealers (dealer_id, id) on delete restrict,
  constraint referrals_referred_customer_fkey
    foreign key (dealer_id, referred_customer_id) references public.customers (dealer_id, id)
    on delete set null (referred_customer_id),
  constraint referrals_referred_allied_dealer_fkey
    foreign key (dealer_id, referred_allied_dealer_id) references public.allied_dealers (dealer_id, id)
    on delete set null (referred_allied_dealer_id),
  constraint referrals_reservation_fkey
    foreign key (dealer_id, reservation_id) references public.vehicle_reservations (dealer_id, id)
    on delete set null (reservation_id),
  constraint referrals_same_dealer_order_fkey
    foreign key (dealer_id, sale_order_id) references public.sale_orders (dealer_id, id)
    on delete set null (sale_order_id)
);
-- Una reserva o una venta cuenta para un solo referido.
create unique index referrals_one_per_reservation_idx
  on public.referrals (dealer_id, reservation_id) where reservation_id is not null;
create unique index referrals_one_per_order_idx
  on public.referrals (dealer_id, sale_order_id) where sale_order_id is not null;
create index referrals_status_idx on public.referrals (dealer_id, status, referral_date desc);
create index referrals_date_idx on public.referrals (dealer_id, referral_date desc);
create index referrals_referrer_customer_idx
  on public.referrals (dealer_id, referrer_customer_id) where referrer_customer_id is not null;
create index referrals_referrer_allied_dealer_idx
  on public.referrals (dealer_id, referrer_allied_dealer_id) where referrer_allied_dealer_id is not null;
create index referrals_referred_customer_idx
  on public.referrals (dealer_id, referred_customer_id) where referred_customer_id is not null;
create index referrals_referred_allied_dealer_idx
  on public.referrals (dealer_id, referred_allied_dealer_id) where referred_allied_dealer_id is not null;
create index referrals_responsible_idx on public.referrals (responsible_id) where responsible_id is not null;
create index referrals_created_by_idx on public.referrals (created_by) where created_by is not null;

create trigger referrals_updated
  before update on public.referrals
  for each row execute function public.set_updated_at();

alter table public.referrals enable row level security;
revoke all on table public.referrals from public, anon, authenticated, service_role;
grant select on table public.referrals to authenticated;
grant insert (
  dealer_id, referral_date, referrer_kind, referrer_customer_id, referrer_allied_dealer_id, referrer_name,
  referrer_phone, referred_kind, referred_name, referred_phone, referred_customer_id, referred_allied_dealer_id,
  responsible_id, status, status_reason, notes, reservation_id, sale_order_id
) on public.referrals to authenticated;
grant update (
  referral_date, referrer_kind, referrer_customer_id, referrer_allied_dealer_id, referrer_name,
  referrer_phone, referred_kind, referred_name, referred_phone, referred_customer_id, referred_allied_dealer_id,
  responsible_id, status, status_reason, notes, reservation_id, sale_order_id
) on public.referrals to authenticated;
grant all on table public.referrals to service_role;

create policy referrals_select
  on public.referrals for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'sales']))
  );
create policy referrals_insert
  on public.referrals for insert to authenticated
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
    and created_by = (select auth.uid())
  );
create policy referrals_update
  on public.referrals for update to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
  )
  with check (dealer_id = (select public.current_dealer_id()));

-- ---------------------------------------------------------------------------------------------
-- Reglas del referido
-- ---------------------------------------------------------------------------------------------
create function public.enforce_referral()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date;
  v_name text;
  v_order_status text;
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

create trigger referrals_enforce
  before insert or update on public.referrals
  for each row execute function public.enforce_referral();

-- ---------------------------------------------------------------------------------------------
-- El referido sigue a la operación
-- ---------------------------------------------------------------------------------------------
-- La reserva del referido terminó en venta: el referido queda vinculado a esa venta.
create function public.sync_referral_with_reservation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'sold' and new.sale_order_id is not null then
    update public.referrals f set sale_order_id = new.sale_order_id
    where f.dealer_id = new.dealer_id and f.reservation_id = new.id and f.sale_order_id is null
      and not exists (
        select 1 from public.referrals other
        where other.dealer_id = new.dealer_id and other.sale_order_id = new.sale_order_id
      );
  end if;
  return null;
end;
$$;
revoke all on function public.sync_referral_with_reservation() from public, anon, authenticated, service_role;

create trigger vehicle_reservations_sync_referral
  after update of status on public.vehicle_reservations
  for each row
  when (new.status = 'sold' and old.status is distinct from new.status)
  execute function public.sync_referral_with_reservation();

-- La venta se canceló o anuló: deja de contar para el referido, que vuelve a "Con reserva" o a seguimiento.
create function public.sync_referral_with_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.referrals f set sale_order_id = null
  where f.dealer_id = new.dealer_id and f.sale_order_id = new.id;
  return null;
end;
$$;
revoke all on function public.sync_referral_with_order() from public, anon, authenticated, service_role;

create trigger sale_orders_sync_referral
  after update of status on public.sale_orders
  for each row
  when (new.status::text = 'cancelled' and old.status is distinct from new.status)
  execute function public.sync_referral_with_order();
