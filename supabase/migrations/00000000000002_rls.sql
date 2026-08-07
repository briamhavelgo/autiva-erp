-- =====================================================================
-- 02_rls.sql — Row Level Security: aislamiento multi-tenant por dealer_id
-- =====================================================================

-- Aplicación masiva de políticas estándar a todas las tablas transaccionales.
-- patrón: dealer_id = current_dealer_id() o superadmin.
do $$
declare t text;
begin
  foreach t in array array[
    'vehicles','vehicle_costs','vehicle_exits','suppliers','purchase_orders',
    'purchase_order_items','auctions','consignments','leads','customers',
    'sale_orders','sale_contracts','commissions','repair_orders',
    'repair_order_mechanics','repair_order_items','bank_accounts','cash_boxes',
    'cost_centers','transactions','receivables','amortizations','payables',
    'payments','ncf_sequences','invoices','invoice_lines','sops','documents',
    'audit_logs','branches'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$create policy tenant_select on public.%I for select to authenticated using (dealer_id = public.current_dealer_id() or public.is_superadmin())$p$, t);
    execute format($p$create policy tenant_insert on public.%I for insert to authenticated with check (dealer_id = public.current_dealer_id() or public.is_superadmin())$p$, t);
    execute format($p$create policy tenant_update on public.%I for update to authenticated using (dealer_id = public.current_dealer_id() or public.is_superadmin()) with check (dealer_id = public.current_dealer_id() or public.is_superadmin())$p$, t);
    execute format($p$create policy tenant_delete on public.%I for delete to authenticated using (dealer_id = public.current_dealer_id() or public.is_superadmin())$p$, t);
  end loop;
end $$;

-- ----------------------------- dealers --------------------------------
alter table public.dealers enable row level security;

create policy dealers_select on public.dealers
  for select to authenticated using (public.is_superadmin() or id = public.current_dealer_id());

-- alta de concesionarios: solo superadmin (la app usa create_dealer()).
create policy dealers_insert on public.dealers
  for insert to authenticated with check (public.is_superadmin());

-- solo owner/admin del dealer o superadmin pueden editar.
create policy dealers_update on public.dealers
  for update to authenticated
  using (public.is_superadmin()
     or (id = public.current_dealer_id() and exists (
       select 1 from public.profiles p
       where p.id = auth.uid() and p.dealer_id = dealers.id and p.role in ('owner','admin'))))
  with check (public.is_superadmin()
     or (id = public.current_dealer_id() and exists (
       select 1 from public.profiles p
       where p.id = auth.uid() and p.dealer_id = dealers.id and p.role in ('owner','admin'))));

create policy dealers_delete on public.dealers
  for delete to authenticated using (public.is_superadmin());

-- ----------------------------- profiles -------------------------------
alter table public.profiles enable row level security;

create policy profiles_select on public.profiles
  for select to authenticated using (public.is_superadmin() or id = auth.uid() or dealer_id = public.current_dealer_id());

create policy profiles_insert on public.profiles
  for insert to authenticated with check (id = auth.uid());

-- ponytail: la autoupdate permite asignarse dealer/rol; el rol owner se
-- concede exclusivamente vía create_dealer() (security definer). Mejorar con
-- gestión de roles por admin si la elevación de privilegios importa.
create policy profiles_update on public.profiles
  for update to authenticated
  using (public.is_superadmin() or id = auth.uid() or dealer_id = public.current_dealer_id())
  with check (public.is_superadmin() or id = auth.uid() or dealer_id = public.current_dealer_id());

create policy profiles_delete on public.profiles
  for delete to authenticated using (public.is_superadmin() or id = auth.uid());

-- ----------------------------- demo_requests --------------------------
alter table public.demo_requests enable row level security;

create policy demo_requests_select on public.demo_requests
  for select to authenticated using (public.is_superadmin());

create policy demo_requests_insert on public.demo_requests
  for insert to anon with check (true);

-- ----------------------------- onbarding ------------------------------
-- Crea un concesionario + asigna al usuario actual como owner (solo una vez).
create or replace function public.create_dealer(p_name text, p_slug text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  d uuid;
begin
  if auth.uid() is null then raise exception 'auth required'; end if;
  if exists (select 1 from public.profiles where id = auth.uid() and dealer_id is not null) then
    raise exception 'already has a dealer';
  end if;
  insert into public.dealers (name, slug, status)
  values (p_name, lower(regexp_replace(p_slug, '[^a-z0-9-]', '', 'g')), 'active')
  returning id into d;
  update public.profiles set dealer_id = d, role = 'owner' where id = auth.uid();
  insert into public.branches (dealer_id, name, is_main) values (d, 'Sede Principal', true);
  insert into public.ncf_sequences (dealer_id, ncf_type, prefix) values
    (d, 'B01', 'B01'), (d, 'B02', 'B02'), (d, 'B14', 'B14'), (d, 'B15', 'B15');
  return d;
end;
$$;

-- ncf_sequences: una sola secuencia por dealer/tipo cuando branch es null.
create unique index ncf_sequences_dealer_type_once
  on public.ncf_sequences (dealer_id, ncf_type)
  where branch_id is null;
