-- =====================================================================
-- 01_init.sql — El Tanque SaaS (Autiva) MVP Transaccional
-- Esquema principal. Todas las tablas transaccionales llevan dealer_id.
-- =====================================================================

create extension if not exists "pgcrypto";

-- ----------------------------- enums ---------------------------------
create type public.dealer_status as enum ('trial', 'active', 'suspended');
create type public.user_role as enum ('owner', 'admin', 'manager', 'sales', 'finance', 'service', 'mechanic', 'viewer');
create type public.currency as enum ('DOP', 'USD');
create type public.vehicle_status as enum ('in_transit', 'in_stock', 'available', 'reserved', 'sold', 'in_repair', 'consigned', 'in_auction', 'lost');
create type public.lead_stage as enum ('new', 'contacted', 'qualified', 'proposal', 'negotiation', 'won', 'lost');
create type public.order_status as enum ('draft', 'confirmed', 'invoiced', 'delivered', 'cancelled');
create type public.ncf_type as enum ('B01', 'B02', 'B14', 'B15');
create type public.purchase_status as enum ('draft', 'placed', 'received', 'cancelled');
create type public.auction_status as enum ('pending', 'bid', 'won', 'lost');
create type public.consignment_status as enum ('in', 'sold', 'returned');
create type public.repair_status as enum ('received', 'in_progress', 'ready', 'delivered', 'cancelled');
create type public.receivable_status as enum ('active', 'paid', 'defaulted', 'cancelled');
create type public.payable_status as enum ('open', 'paid', 'cancelled');

-- ----------------------------- helpers -------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.current_dealer_id()
returns uuid language plpgsql stable security definer set search_path = public as $$
begin
  return (select dealer_id from public.profiles where id = auth.uid());
end;
$$;

create or replace function public.is_superadmin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'superadmin')::boolean, false);
$$;

-- ----------------------------- dealers --------------------------------
create table public.dealers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  legal_name text,
  rnc text,
  address text,
  phone text,
  plan text not null default 'starter',
  status dealer_status not null default 'trial',
  limits jsonb not null default '{}',
  settings jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- ----------------------------- branches -------------------------------
create table public.branches (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  name text not null,
  address text,
  phone text,
  is_main boolean not null default false,
  created_at timestamptz not null default now()
);
create index branches_dealer_idx on public.branches (dealer_id);

-- ----------------------------- profiles -------------------------------
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  dealer_id uuid references public.dealers on delete cascade,
  branch_id uuid references public.branches on delete set null,
  full_name text not null default '',
  role user_role not null default 'viewer',
  phone text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index profiles_dealer_idx on public.profiles (dealer_id);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------- vehicles -------------------------------
create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  branch_id uuid references public.branches on delete set null,
  stock_no text not null,
  vin text not null,
  make text not null,
  model text not null,
  year integer,
  color text,
  mileage integer not null default 0,
  engine text,
  transmission text,
  status vehicle_status not null default 'available',
  source text not null default 'purchase',
  lot_number text,
  purchase_price numeric(14,2),
  purchase_currency currency not null default 'USD',
  list_price numeric(14,2),
  list_currency currency not null default 'DOP',
  acquired_at date,
  location text,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (dealer_id, vin),
  unique (dealer_id, stock_no)
);
create index vehicles_dealer_status_idx on public.vehicles (dealer_id, status);
create index vehicles_make_idx on public.vehicles (make, model, year);

create trigger vehicles_updated before update on public.vehicles
  for each row execute function public.set_updated_at();

-- ----------------------------- vehicle_costs --------------------------
create table public.vehicle_costs (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  vehicle_id uuid not null references public.vehicles on delete cascade,
  type text not null default 'other',
  amount numeric(14,2) not null default 0,
  currency currency not null default 'DOP',
  date date not null default current_date,
  note text,
  created_at timestamptz not null default now()
);
create index vehicle_costs_vehicle_idx on public.vehicle_costs (vehicle_id);

-- ----------------------------- vehicle_exits (conduces) ---------------
create table public.vehicle_exits (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  vehicle_id uuid not null references public.vehicles on delete cascade,
  reason text not null default 'test_drive',
  customer_name text,
  customer_phone text,
  driver_name text,
  out_at timestamptz not null default now(),
  returned_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);
create index vehicle_exits_vehicle_idx on public.vehicle_exits (vehicle_id);

-- ----------------------------- suppliers ------------------------------
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  name text not null,
  rnc text,
  phone text,
  email text,
  address text,
  is_auction boolean not null default false,
  created_at timestamptz not null default now()
);
create index suppliers_dealer_idx on public.suppliers (dealer_id);

-- ----------------------------- purchases ------------------------------
create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  po_no text not null,
  supplier_id uuid references public.suppliers on delete set null,
  status purchase_status not null default 'draft',
  total numeric(14,2) not null default 0,
  currency currency not null default 'USD',
  placed_at timestamptz,
  received_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  unique (dealer_id, po_no)
);
create index purchase_orders_dealer_idx on public.purchase_orders (dealer_id);

create table public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  purchase_order_id uuid not null references public.purchase_orders on delete cascade,
  vehicle_id uuid references public.vehicles on delete set null,
  description text,
  amount numeric(14,2) not null default 0,
  currency currency not null default 'USD'
);
create index purchase_order_items_po_idx on public.purchase_order_items (purchase_order_id);

-- ----------------------------- auctions -------------------------------
create table public.auctions (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  venue text not null default 'Copart',
  external_id text,
  vehicle_id uuid references public.vehicles on delete set null,
  lot_number text,
  status auction_status not null default 'pending',
  bid_amount numeric(14,2),
  currency currency not null default 'USD',
  auction_date date,
  won_amount numeric(14,2),
  notes text,
  created_at timestamptz not null default now()
);
create index auctions_dealer_idx on public.auctions (dealer_id);

-- ----------------------------- consignments ---------------------------
create table public.consignments (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  vehicle_id uuid not null references public.vehicles on delete cascade,
  owner_name text not null,
  owner_phone text,
  status consignment_status not null default 'in',
  commission_rate numeric(5,2) not null default 10,
  sell_by date,
  notes text,
  created_at timestamptz not null default now(),
  unique (dealer_id, vehicle_id)
);
create index consignments_dealer_idx on public.consignments (dealer_id);

-- ----------------------------- leads (M11) ----------------------------
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  branch_id uuid references public.branches on delete set null,
  name text not null,
  phone text,
  email text,
  source text not null default 'walkin',
  stage lead_stage not null default 'new',
  interest_make text,
  interest_model text,
  budget numeric(14,2),
  budget_currency currency not null default 'DOP',
  amount numeric(14,2),
  amount_currency currency not null default 'DOP',
  assigned_to uuid references public.profiles on delete set null,
  won_at timestamptz,
  lost_reason text,
  sale_order_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index leads_dealer_stage_idx on public.leads (dealer_id, stage);

create trigger leads_updated before update on public.leads
  for each row execute function public.set_updated_at();

-- ----------------------------- customers ------------------------------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  branch_id uuid references public.branches on delete set null,
  full_name text not null,
  is_company boolean not null default false,
  cedula_enc text,
  cedula_hash text,
  cedula_verified boolean not null default false,
  rnc_enc text,
  rnc_hash text,
  email text,
  phone text,
  address text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index customers_dealer_idx on public.customers (dealer_id);
create index customers_cedula_hash_idx on public.customers (dealer_id, cedula_hash);

create trigger customers_updated before update on public.customers
  for each row execute function public.set_updated_at();

-- ----------------------------- sale_orders ----------------------------
create table public.sale_orders (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  branch_id uuid references public.branches on delete set null,
  order_no text not null,
  lead_id uuid references public.leads on delete set null,
  customer_id uuid references public.customers on delete set null,
  vehicle_id uuid references public.vehicles on delete set null,
  status order_status not null default 'draft',
  sale_price numeric(14,2) not null default 0,
  sale_currency currency not null default 'DOP',
  down_payment numeric(14,2) not null default 0,
  financed_amount numeric(14,2) not null default 0,
  term_months integer not null default 0,
  interest_rate numeric(5,2) not null default 0,
  salesperson_id uuid references public.profiles on delete set null,
  sale_date date,
  delivery_date date,
  contract_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (dealer_id, order_no)
);
create index sale_orders_dealer_status_idx on public.sale_orders (dealer_id, status);

create trigger sale_orders_updated before update on public.sale_orders
  for each row execute function public.set_updated_at();

-- ----------------------------- sale_contracts -------------------------
create table public.sale_contracts (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  sale_order_id uuid not null references public.sale_orders on delete cascade,
  contract_no text not null,
  template text not null,
  content_hash text,
  signed_at timestamptz,
  signer_name text,
  notes text,
  created_at timestamptz not null default now()
);
create index sale_contracts_order_idx on public.sale_contracts (sale_order_id);

-- ----------------------------- commissions ----------------------------
create table public.commissions (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  sale_order_id uuid not null references public.sale_orders on delete cascade,
  salesperson_id uuid references public.profiles on delete set null,
  rate numeric(5,2) not null default 0,
  amount numeric(14,2) not null default 0,
  currency currency not null default 'DOP',
  status text not null default 'pending',
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index commissions_dealer_idx on public.commissions (dealer_id);

-- ----------------------------- workshop -------------------------------
create table public.repair_orders (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  branch_id uuid references public.branches on delete set null,
  vehicle_id uuid not null references public.vehicles on delete cascade,
  ro_no text not null,
  status repair_status not null default 'received',
  diagnosis text,
  labor_cost numeric(14,2) not null default 0,
  parts_cost numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  currency currency not null default 'DOP',
  entered_at timestamptz not null default now(),
  promise_date date,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  unique (dealer_id, ro_no)
);
create index repair_orders_dealer_idx on public.repair_orders (dealer_id);

create table public.repair_order_mechanics (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  repair_order_id uuid not null references public.repair_orders on delete cascade,
  mechanic_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now()
);
create index repair_mech_ro_idx on public.repair_order_mechanics (repair_order_id);

create table public.repair_order_items (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  repair_order_id uuid not null references public.repair_orders on delete cascade,
  item_type text not null default 'labor',
  description text not null,
  qty numeric(10,2) not null default 1,
  unit_price numeric(14,2) not null default 0,
  amount numeric(14,2) not null default 0,
  currency currency not null default 'DOP'
);
create index repair_items_ro_idx on public.repair_order_items (repair_order_id);

-- ----------------------------- finance --------------------------------
create table public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  name text not null,
  account_type text not null default 'checking',
  currency currency not null default 'DOP',
  account_no text,
  balance numeric(14,2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index bank_accounts_dealer_idx on public.bank_accounts (dealer_id);

create table public.cash_boxes (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  branch_id uuid references public.branches on delete set null,
  name text not null,
  currency currency not null default 'DOP',
  balance numeric(14,2) not null default 0,
  open_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now()
);
create index cash_boxes_dealer_idx on public.cash_boxes (dealer_id);

create table public.cost_centers (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  name text not null,
  budget numeric(14,2),
  currency currency not null default 'DOP',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index cost_centers_dealer_idx on public.cost_centers (dealer_id);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  bank_account_id uuid references public.bank_accounts on delete set null,
  cash_box_id uuid references public.cash_boxes on delete set null,
  cost_center_id uuid references public.cost_centers on delete set null,
  type text not null default 'expense',
  amount numeric(14,2) not null default 0,
  currency currency not null default 'DOP',
  counterparty text,
  category text,
  note text,
  date date not null default current_date,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index transactions_dealer_idx on public.transactions (dealer_id, date);

-- ----------------------------- accounts -------------------------------
create table public.receivables (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  sale_order_id uuid references public.sale_orders on delete set null,
  customer_id uuid references public.customers on delete set null,
  description text,
  principal numeric(14,2) not null default 0,
  interest numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  currency currency not null default 'DOP',
  status receivable_status not null default 'active',
  start_date date not null default current_date,
  term_months integer not null default 0,
  next_due_date date,
  created_at timestamptz not null default now()
);
create index receivables_dealer_idx on public.receivables (dealer_id);

create table public.amortizations (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  receivable_id uuid not null references public.receivables on delete cascade,
  due_date date not null,
  amount numeric(14,2) not null default 0,
  currency currency not null default 'DOP',
  paid_amount numeric(14,2) not null default 0,
  status text not null default 'pending',
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index amortizations_recv_idx on public.amortizations (receivable_id);

create table public.payables (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  supplier_id uuid references public.suppliers on delete set null,
  description text,
  amount numeric(14,2) not null default 0,
  currency currency not null default 'DOP',
  status payable_status not null default 'open',
  due_date date,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index payables_dealer_idx on public.payables (dealer_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  receivable_id uuid references public.receivables on delete set null,
  payable_id uuid references public.payables on delete set null,
  amount numeric(14,2) not null default 0,
  currency currency not null default 'DOP',
  method text not null default 'cash',
  date date not null default current_date,
  note text,
  bank_account_id uuid references public.bank_accounts on delete set null,
  created_at timestamptz not null default now()
);
create index payments_dealer_idx on public.payments (dealer_id);

-- ----------------------------- NCF (M8) -------------------------------
create table public.ncf_sequences (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  branch_id uuid references public.branches on delete set null,
  ncf_type ncf_type not null,
  prefix text not null default '',
  current integer not null default 0,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  unique (dealer_id, ncf_type, branch_id)
);

create or replace function public.next_ncf(p_dealer uuid, p_type public.ncf_type, p_branch uuid default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  r public.ncf_sequences;
  code text;
begin
  if not public.is_superadmin() and p_dealer <> public.current_dealer_id() then
    raise exception 'forbidden';
  end if;
  select * into r from public.ncf_sequences
  where dealer_id = p_dealer and ncf_type = p_type and coalesce(branch_id, '00000000-0000-0000-0000-000000000000') = coalesce(p_branch, '00000000-0000-0000-0000-000000000000')
    and enabled
  for update;
  if r is null then raise exception 'no hay secuencia NCF habilitada para %', p_type; end if;
  r.current := r.current + 1;
  update public.ncf_sequences set current = r.current where id = r.id;
  code := coalesce(nullif(r.prefix, ''), p_type::text);
  return code || lpad(r.current::text, 8, '0');
end;
$$;

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  branch_id uuid references public.branches on delete set null,
  invoice_no text not null,
  order_id uuid references public.sale_orders on delete set null,
  ncf_type ncf_type not null,
  ncf text not null unique,
  sequence_id uuid references public.ncf_sequences,
  customer_id uuid references public.customers on delete set null,
  customer_name text not null,
  customer_id_hash text,
  subtotal numeric(14,2) not null default 0,
  itbis numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  currency currency not null default 'DOP',
  issue_date date not null default current_date,
  due_date date,
  status text not null default 'emitted',
  created_at timestamptz not null default now(),
  unique (dealer_id, invoice_no)
);
create index invoices_dealer_idx on public.invoices (dealer_id, issue_date);

create table public.invoice_lines (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  invoice_id uuid not null references public.invoices on delete cascade,
  description text not null,
  qty numeric(10,2) not null default 1,
  unit_price numeric(14,2) not null default 0,
  amount numeric(14,2) not null default 0,
  itbis numeric(14,2) not null default 0
);
create index invoice_lines_inv_idx on public.invoice_lines (invoice_id);

-- ----------------------------- multioficina / SOP ---------------------
create table public.sops (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  title text not null,
  body text,
  category text,
  updated_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sops_dealer_idx on public.sops (dealer_id);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  name text not null,
  category text,
  file_path text,
  mime text,
  size bigint,
  uploaded_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index documents_dealer_idx on public.documents (dealer_id);

-- ----------------------------- audit (M10) ----------------------------
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  actor_id uuid references public.profiles on delete set null,
  action text not null,
  entity text,
  entity_id text,
  meta jsonb,
  ip text,
  created_at timestamptz not null default now()
);
create index audit_logs_dealer_idx on public.audit_logs (dealer_id, created_at);

-- ----------------------------- landing / demo -------------------------
create table public.demo_requests (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null,
  phone text,
  company text,
  message text,
  status text not null default 'new',
  created_at timestamptz not null default now()
);

-- ----------------------------- grants --------------------------------
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant select, insert on public.demo_requests to anon;
grant execute on all functions in schema public to authenticated, anon;
