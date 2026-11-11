alter table public.consignments
  add column agreed_amount numeric(14, 2),
  add column agreed_currency public.currency not null default 'DOP',
  add column commission_amount numeric(14, 2);

alter table public.consignments
  add constraint consignments_agreed_amount_check check (agreed_amount is null or agreed_amount >= 0),
  add constraint consignments_commission_amount_check check (commission_amount is null or commission_amount >= 0);

create table public.vehicle_cost_components (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  vehicle_id uuid not null,
  concept text not null,
  amount numeric(14, 2) not null,
  currency public.currency not null default 'DOP',
  base_amount numeric(14, 2) not null,
  exchange_rate numeric(18, 6),
  capitalization text not null default 'capitalize',
  validation_status text not null default 'pending',
  policy_version text not null default 'c05-draft-v1',
  document_ref text,
  source_type text,
  source_id uuid,
  notes text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  validated_at timestamptz,
  validated_by uuid references public.profiles (id) on delete set null,
  constraint vehicle_cost_components_vehicle_fkey foreign key (dealer_id, vehicle_id)
    references public.vehicles (dealer_id, id) on delete cascade,
  constraint vehicle_cost_components_concept_check check (concept in ('purchase', 'freight', 'insurance', 'customs', 'non_recoverable_tax', 'transport', 'repair', 'other')),
  constraint vehicle_cost_components_capitalization_check check (capitalization in ('capitalize', 'expense', 'exclude')),
  constraint vehicle_cost_components_status_check check (validation_status in ('pending', 'validated')),
  constraint vehicle_cost_components_amount_check check (amount >= 0 and amount < 'Infinity'::numeric),
  constraint vehicle_cost_components_base_amount_check check (base_amount >= 0 and base_amount < 'Infinity'::numeric),
  constraint vehicle_cost_components_rate_check check (exchange_rate is null or exchange_rate > 0)
);

create index vehicle_cost_components_vehicle_idx
  on public.vehicle_cost_components (dealer_id, vehicle_id, capitalization, validation_status);

create table public.sale_profitability (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  sale_order_id uuid not null,
  invoice_id uuid not null unique references public.invoices (id) on delete restrict,
  vehicle_id uuid,
  sale_kind text not null,
  sale_price numeric(14, 2) not null,
  sale_currency public.currency not null,
  exchange_rate numeric(18, 6),
  revenue_amount numeric(14, 2),
  cost_amount numeric(14, 2),
  margin_amount numeric(14, 2),
  owner_amount numeric(14, 2),
  commission_amount numeric(14, 2),
  cost_status text not null,
  cost_policy_version text not null default 'c05-draft-v1',
  recognized_at date not null,
  created_at timestamptz not null default now(),
  unique (dealer_id, sale_order_id),
  constraint sale_profitability_order_fkey foreign key (dealer_id, sale_order_id)
    references public.sale_orders (dealer_id, id) on delete restrict,
  constraint sale_profitability_vehicle_fkey foreign key (dealer_id, vehicle_id)
    references public.vehicles (dealer_id, id) on delete set null,
  constraint sale_profitability_kind_check check (sale_kind in ('own', 'consignment')),
  constraint sale_profitability_status_check check (cost_status in ('validated', 'pending'))
);

create index sale_profitability_dealer_date_idx
  on public.sale_profitability (dealer_id, recognized_at, cost_status);

create table public.sale_profitability_adjustments (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  profitability_id uuid not null references public.sale_profitability (id) on delete restrict,
  amount numeric(14, 2) not null,
  reason text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint sale_profitability_adjustments_amount_check check (
    amount <> 0
    and amount <> 'NaN'::numeric
    and amount > '-Infinity'::numeric
    and amount < 'Infinity'::numeric
  )
);

create index sale_profitability_adjustments_profitability_idx
  on public.sale_profitability_adjustments (dealer_id, profitability_id);

create or replace function public.guard_validated_cost_component()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if old.validation_status = 'validated' then
    raise exception 'Un componente de costo validado es inmutable; agrega un ajuste.' using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

create trigger vehicle_cost_components_validated_immutable
before update or delete on public.vehicle_cost_components
for each row execute function public.guard_validated_cost_component();

create or replace function public.snapshot_sale_profitability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.sale_orders%rowtype;
  v_consignment public.consignments%rowtype;
  v_has_consignment boolean;
  v_rate numeric;
  v_revenue numeric;
  v_cost numeric;
  v_margin numeric;
  v_owner numeric;
  v_commission numeric;
  v_status text;
  v_pending integer;
  v_validated_purchase integer;
begin
  if new.order_id is null then
    return new;
  end if;

  select * into v_order
  from public.sale_orders
  where id = new.order_id and dealer_id = new.dealer_id;
  if not found then
    return new;
  end if;

  v_rate := case when v_order.sale_currency = 'USD' then v_order.exchange_rate else 1 end;

  select * into v_consignment
  from public.consignments
  where dealer_id = new.dealer_id and vehicle_id = v_order.vehicle_id;
  v_has_consignment := found;

  if v_has_consignment then
    v_cost := 0;
    if v_rate is null or v_rate <= 0 then
      v_revenue := null;
      v_owner := null;
      v_commission := null;
      v_status := 'pending';
      v_margin := null;
    else
      v_commission := coalesce(
        v_consignment.commission_amount,
        round(v_order.sale_price * v_consignment.commission_rate / 100, 2)
      );
      v_revenue := round(v_commission * v_rate, 2);
      v_owner := round((v_order.sale_price - v_commission) * v_rate, 2);
      v_status := case when v_commission > 0 then 'validated' else 'pending' end;
      v_margin := case when v_status = 'validated' then v_revenue else null end;
    end if;
  else
    v_owner := 0;
    v_commission := 0;
    v_revenue := case when v_rate is null or v_rate <= 0 then null else round(v_order.sale_price * v_rate, 2) end;

    select
      count(*) filter (where validation_status = 'pending'),
      count(*) filter (where validation_status = 'validated' and concept = 'purchase')
    into v_pending, v_validated_purchase
    from public.vehicle_cost_components
    where dealer_id = new.dealer_id
      and vehicle_id = v_order.vehicle_id
      and capitalization = 'capitalize';

    if v_pending > 0 or v_validated_purchase = 0 or v_revenue is null then
      v_cost := null;
      v_margin := null;
      v_status := 'pending';
    else
      select round(coalesce(sum(base_amount), 0), 2) into v_cost
      from public.vehicle_cost_components
      where dealer_id = new.dealer_id
        and vehicle_id = v_order.vehicle_id
        and capitalization = 'capitalize'
        and validation_status = 'validated';
      v_margin := round(v_revenue - v_cost, 2);
      v_status := 'validated';
    end if;
  end if;

  insert into public.sale_profitability (
    dealer_id, sale_order_id, invoice_id, vehicle_id, sale_kind,
    sale_price, sale_currency, exchange_rate, revenue_amount, cost_amount,
    margin_amount, owner_amount, commission_amount, cost_status,
    cost_policy_version, recognized_at
  ) values (
    new.dealer_id, new.order_id, new.id, v_order.vehicle_id,
    case when v_has_consignment then 'consignment' else 'own' end,
    v_order.sale_price, v_order.sale_currency, v_order.exchange_rate,
    v_revenue, v_cost, v_margin, v_owner, v_commission, v_status,
    'c05-draft-v1', new.issue_date
  ) on conflict (dealer_id, sale_order_id) do nothing;

  return new;
end;
$function$;

create trigger invoices_snapshot_sale_profitability
after insert on public.invoices
for each row execute function public.snapshot_sale_profitability();

alter table public.vehicle_cost_components enable row level security;
alter table public.sale_profitability enable row level security;
alter table public.sale_profitability_adjustments enable row level security;

revoke all on public.vehicle_cost_components, public.sale_profitability, public.sale_profitability_adjustments
  from public, anon, authenticated;
grant select on public.vehicle_cost_components, public.sale_profitability, public.sale_profitability_adjustments
  to authenticated;
grant all on public.vehicle_cost_components, public.sale_profitability, public.sale_profitability_adjustments
  to service_role;

create policy vehicle_cost_components_select on public.vehicle_cost_components
  for select to authenticated using (dealer_id = public.current_dealer_id() or public.is_superadmin());
create policy sale_profitability_select on public.sale_profitability
  for select to authenticated using (dealer_id = public.current_dealer_id() or public.is_superadmin());
create policy sale_profitability_adjustments_select on public.sale_profitability_adjustments
  for select to authenticated using (dealer_id = public.current_dealer_id() or public.is_superadmin());

revoke all on function public.guard_validated_cost_component() from public, anon, authenticated;
revoke all on function public.snapshot_sale_profitability() from public, anon, authenticated;
