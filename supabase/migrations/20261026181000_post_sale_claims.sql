create table public.post_sale_claims (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete restrict,
  vehicle_id uuid references public.vehicles(id) on delete set null,
  sale_order_id uuid references public.sale_orders(id) on delete set null,
  claim_date date not null default current_date,
  category text not null check (category in ('warranty', 'service', 'documentation', 'other')),
  status text not null default 'open' check (status in ('open', 'in_review', 'approved', 'rejected', 'closed')),
  description text not null check (length(btrim(description)) > 0),
  resolution text,
  closed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index post_sale_claims_dealer_status_idx
  on public.post_sale_claims (dealer_id, status, claim_date desc);
create index post_sale_claims_customer_idx
  on public.post_sale_claims (customer_id, claim_date desc);
create index post_sale_claims_vehicle_idx
  on public.post_sale_claims (vehicle_id);

create trigger set_post_sale_claims_updated_at
  before update on public.post_sale_claims
  for each row execute function public.set_updated_at();

alter table public.post_sale_claims enable row level security;

create policy "post_sale_claims_select" on public.post_sale_claims
  for select to authenticated
  using (dealer_id = public.current_dealer_id() or public.is_superadmin());

create policy "post_sale_claims_insert" on public.post_sale_claims
  for insert to authenticated
  with check (
    (dealer_id = public.current_dealer_id() or public.is_superadmin())
    and public.has_role(array['owner', 'admin', 'manager', 'service'])
  );

create policy "post_sale_claims_update" on public.post_sale_claims
  for update to authenticated
  using (
    (dealer_id = public.current_dealer_id() or public.is_superadmin())
    and public.has_role(array['owner', 'admin', 'manager', 'service'])
  )
  with check (
    (dealer_id = public.current_dealer_id() or public.is_superadmin())
    and public.has_role(array['owner', 'admin', 'manager', 'service'])
  );

revoke all on public.post_sale_claims from public, anon;
grant select, insert, update on public.post_sale_claims to authenticated;
grant all on public.post_sale_claims to service_role;

comment on table public.post_sale_claims is
  'Reclamaciones post-venta por cliente/vehículo. Sin DELETE: se cierran, no se borran.';
