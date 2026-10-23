-- -----------------------------------------------------------------------------
-- Catálogos de venta (instituciones financieras y bancos) y financiamiento
-- directo del dealer en la orden. La factura no cambia: el financiamiento es
-- una fuente de pago y se reparte en dos CxC (banco + dealer).
-- -----------------------------------------------------------------------------

create table public.dealer_financial_entities (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  kind text not null check (kind in ('financing', 'bank')),
  name text not null check (length(btrim(name)) between 2 and 80),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create unique index dealer_financial_entities_name_idx
  on public.dealer_financial_entities (dealer_id, kind, lower(btrim(name)));
create index dealer_financial_entities_kind_idx
  on public.dealer_financial_entities (dealer_id, kind, is_active, name);

comment on table public.dealer_financial_entities is
  'Catálogos por dealer: instituciones financieras que otorgan crédito y bancos para el origen/destino del pago.';

alter table public.dealer_financial_entities enable row level security;

revoke all on public.dealer_financial_entities from anon, authenticated;
grant select, insert, update, delete on public.dealer_financial_entities to authenticated;
grant all on public.dealer_financial_entities to service_role;

create policy dealer_financial_entities_select on public.dealer_financial_entities
  for select to authenticated
  using ((dealer_id = public.current_dealer_id()) or public.is_superadmin());

create policy dealer_financial_entities_insert on public.dealer_financial_entities
  for insert to authenticated
  with check (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin']))
    or public.is_superadmin()
  );

create policy dealer_financial_entities_update on public.dealer_financial_entities
  for update to authenticated
  using (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin']))
    or public.is_superadmin()
  )
  with check (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin']))
    or public.is_superadmin()
  );

create policy dealer_financial_entities_delete on public.dealer_financial_entities
  for delete to authenticated
  using (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin']))
    or public.is_superadmin()
  );

alter table public.sale_orders
  add column if not exists financing_institution_id uuid
    references public.dealer_financial_entities on delete set null,
  add column if not exists origin_bank_id uuid
    references public.dealer_financial_entities on delete set null,
  add column if not exists dealer_financed_amount numeric(14,2) not null default 0,
  add column if not exists dealer_term_months integer not null default 0,
  add column if not exists dealer_interest_rate numeric(5,2) not null default 0;

alter table public.sale_orders
  add constraint sale_orders_dealer_financed_amount_check check (dealer_financed_amount >= 0),
  add constraint sale_orders_dealer_term_months_check check (dealer_term_months >= 0),
  add constraint sale_orders_dealer_interest_rate_check check (dealer_interest_rate >= 0);

comment on column public.sale_orders.dealer_financed_amount is
  'Porción del monto financiado que asume el dealer (CxC directa); el resto es la porción bancaria.';
comment on column public.sale_orders.financing_institution_id is
  'Institución financiera del catálogo; financing_institution conserva el nombre (snapshot o texto libre).';
comment on column public.sale_orders.origin_bank_id is
  'Banco de origen/destino del pago del catálogo; bank_origin_destination conserva el nombre.';
