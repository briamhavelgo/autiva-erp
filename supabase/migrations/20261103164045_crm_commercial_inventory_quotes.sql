-- CRM inventory intentionally exposes only retail-facing vehicle data.
create view public.crm_available_vehicles
with (security_invoker = true)
as
select
  id,
  dealer_id,
  stock_no,
  vin,
  make,
  model,
  year,
  color,
  mileage,
  engine,
  transmission,
  list_price,
  list_currency,
  location,
  description,
  photos
from public.vehicles
where status = 'available'
  and (select public.has_role(array['owner', 'admin', 'manager', 'sales']));

revoke all on public.crm_available_vehicles from public, anon, authenticated;
grant select on public.crm_available_vehicles to authenticated;

create table public.lead_vehicle_quotes (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  lead_id uuid not null references public.leads (id) on delete restrict,
  vehicle_id uuid not null references public.vehicles (id) on delete restrict,
  vehicle_snapshot jsonb not null,
  price numeric(14, 2) not null check (price > 0),
  currency public.currency not null,
  conditions text check (conditions is null or char_length(conditions) <= 2000),
  valid_until date not null,
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'rejected')),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index lead_vehicle_quotes_dealer_created_idx
  on public.lead_vehicle_quotes (dealer_id, created_at desc);
create index lead_vehicle_quotes_lead_created_idx
  on public.lead_vehicle_quotes (dealer_id, lead_id, created_at desc);

alter table public.lead_vehicle_quotes enable row level security;
revoke all on public.lead_vehicle_quotes from public, anon, authenticated, service_role;
grant select on public.lead_vehicle_quotes to authenticated;
grant insert (dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, conditions, valid_until)
  on public.lead_vehicle_quotes to authenticated;
grant update (status) on public.lead_vehicle_quotes to authenticated;
grant all on public.lead_vehicle_quotes to service_role;

create policy lead_vehicle_quotes_read_crm
  on public.lead_vehicle_quotes for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
  );

create policy lead_vehicle_quotes_insert_crm
  on public.lead_vehicle_quotes for insert to authenticated
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
    and created_by = (select auth.uid())
    and status = 'draft'
    and exists (
      select 1 from public.leads l
      where l.id = lead_vehicle_quotes.lead_id
        and l.dealer_id = lead_vehicle_quotes.dealer_id
        and l.archived_at is null
    )
    and exists (
      select 1 from public.vehicles v
      where v.id = lead_vehicle_quotes.vehicle_id
        and v.dealer_id = lead_vehicle_quotes.dealer_id
        and v.status = 'available'
    )
  );

create policy lead_vehicle_quotes_update_crm
  on public.lead_vehicle_quotes for update to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
    and status in ('draft', 'sent')
  )
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
  );

create function public.enforce_lead_vehicle_quote()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v record;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.created_by is distinct from auth.uid() then
      raise exception 'New quotes must be created as drafts by the current user'
        using errcode = '42501';
    end if;

    select
      id, dealer_id, status, list_price, list_currency, stock_no, vin, make, model,
      year, color, mileage, engine, transmission, location, description, photos
    into v
    from public.vehicles
    where id = new.vehicle_id
      and dealer_id = new.dealer_id
      and status = 'available';
    if not found or v.list_price is null or v.list_price <= 0 then
      raise exception 'Quotes require an available vehicle with a positive list price'
        using errcode = '23514';
    end if;

    if not exists (
      select 1 from public.leads l
      where l.id = new.lead_id
        and l.dealer_id = new.dealer_id
        and l.archived_at is null
    ) then
      raise exception 'Quotes require an active lead in the same dealer'
        using errcode = '23514';
    end if;

    if new.price is distinct from v.list_price or new.currency is distinct from v.list_currency
      or new.vehicle_snapshot is distinct from pg_catalog.jsonb_build_object(
        'stock_no', v.stock_no,
        'vin', v.vin,
        'make', v.make,
        'model', v.model,
        'year', v.year,
        'color', v.color,
        'mileage', v.mileage,
        'engine', v.engine,
        'transmission', v.transmission,
        'location', v.location,
        'description', v.description,
        'photos', pg_catalog.to_jsonb(v.photos)
      ) then
      raise exception 'Quote vehicle and price snapshot must match current commercial inventory'
        using errcode = '23514';
    end if;

    if new.valid_until < (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date then
      raise exception 'Quote validity date cannot be in the past'
        using errcode = '23514';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id
    or new.dealer_id is distinct from old.dealer_id
    or new.lead_id is distinct from old.lead_id
    or new.vehicle_id is distinct from old.vehicle_id
    or new.vehicle_snapshot is distinct from old.vehicle_snapshot
    or new.price is distinct from old.price
    or new.currency is distinct from old.currency
    or new.conditions is distinct from old.conditions
    or new.valid_until is distinct from old.valid_until
    or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at then
    raise exception 'Quote snapshot fields are immutable'
      using errcode = '42501';
  end if;

  if new.status is not distinct from old.status
    or not (
      (old.status = 'draft' and new.status = 'sent')
      or (old.status = 'sent' and new.status in ('accepted', 'rejected'))
    ) then
    raise exception 'Invalid quote status transition'
      using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.leads l
    where l.id = old.lead_id
      and l.dealer_id = old.dealer_id
      and l.archived_at is null
  ) then
    raise exception 'Quotes for archived or missing leads cannot change status'
      using errcode = '23514';
  end if;

  if new.status = 'sent'
    and old.valid_until < (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date then
    raise exception 'Expired quotes cannot be sent'
      using errcode = '23514';
  end if;

  if new.status = 'accepted' then
    if old.valid_until < (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date then
      raise exception 'Expired quotes cannot be accepted'
        using errcode = '23514';
    end if;
    if not exists (
      select 1 from public.vehicles candidate
      where candidate.id = old.vehicle_id
        and candidate.dealer_id = old.dealer_id
        and candidate.status = 'available'
    ) then
      raise exception 'Quotes for unavailable vehicles cannot be accepted'
        using errcode = '23514';
    end if;
  end if;

  new.updated_at := pg_catalog.clock_timestamp();
  return new;
end;
$$;

revoke all on function public.enforce_lead_vehicle_quote() from public, anon, authenticated, service_role;

create trigger lead_vehicle_quotes_enforce_snapshot
  before insert or update on public.lead_vehicle_quotes
  for each row execute function public.enforce_lead_vehicle_quote();
