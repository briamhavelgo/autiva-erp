-- =====================================================================
-- Security hardening (OWASP review 2026-10-28)
--
-- * revoke direct INSERT/DELETE on profiles: the privilege trigger only
--   covers UPDATE, so a user could delete and reinsert their own profile
--   with another role/dealer.
-- * make current_dealer_id()/has_role() fail closed for inactive users and
--   suspended dealers.
-- * replace the generic "any non-viewer" write policies with the ERP module
--   role matrix (apps/erp/src/lib/permissions.ts), evaluated in the database.
-- * audit_logs stays append-only.
-- =====================================================================

-- 1. Profiles are created by the auth trigger and by superadmin RPCs only.
drop policy if exists profiles_insert on public.profiles;
drop policy if exists profiles_delete on public.profiles;
revoke insert, delete on public.profiles from authenticated, anon;

-- 2. Session helpers fail closed. A suspended dealer keeps read access to its
-- own dealer row (for the /suspended screen) but loses tenant data access.
create or replace function public.current_dealer_id()
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_dealer_id uuid;
begin
  select p.dealer_id
    into v_dealer_id
  from public.profiles p
  join public.dealers d on d.id = p.dealer_id
  where p.id = auth.uid()
    and p.is_active
    and d.status <> 'suspended';
  return v_dealer_id;
end;
$$;

create or replace function public.has_role(p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    join public.dealers d on d.id = p.dealer_id
    where p.id = auth.uid()
      and p.role::text = any(p_roles)
      and p.is_active
      and d.status <> 'suspended'
  );
$$;

drop policy if exists dealers_select on public.dealers;
create policy dealers_select on public.dealers
  for select to authenticated
  using (
    public.is_superadmin()
    or id = (select p.dealer_id from public.profiles p where p.id = auth.uid())
  );

-- 3. Module write matrix. Keep tenant SELECT as-is: every active member of a
-- dealer can read tenant data, while the app gates the visible modules.
do $$
declare
  v record;
begin
  for v in
    select *
    from (values
      ('vehicles', array['owner', 'admin', 'manager', 'sales']),
      ('vehicle_costs', array['owner', 'admin', 'manager', 'sales']),
      ('vehicle_exits', array['owner', 'admin', 'manager', 'sales']),
      ('suppliers', array['owner', 'admin', 'manager', 'sales']),
      ('purchase_orders', array['owner', 'admin', 'manager', 'sales']),
      ('purchase_order_items', array['owner', 'admin', 'manager', 'sales']),
      ('auctions', array['owner', 'admin', 'manager', 'sales']),
      ('consignments', array['owner', 'admin', 'manager', 'sales']),
      ('leads', array['owner', 'admin', 'manager', 'sales']),
      ('customers', array['owner', 'admin', 'manager', 'sales', 'finance']),
      ('sale_orders', array['owner', 'admin', 'manager', 'sales']),
      ('sale_contracts', array['owner', 'admin', 'manager', 'sales']),
      ('repair_orders', array['owner', 'admin', 'manager', 'service', 'mechanic']),
      ('repair_order_mechanics', array['owner', 'admin', 'manager', 'service', 'mechanic']),
      ('repair_order_items', array['owner', 'admin', 'manager', 'service', 'mechanic']),
      ('bank_accounts', array['owner', 'admin', 'manager', 'finance']),
      ('cash_boxes', array['owner', 'admin', 'manager', 'finance']),
      ('cost_centers', array['owner', 'admin', 'manager', 'finance']),
      ('transactions', array['owner', 'admin', 'manager', 'finance']),
      ('branches', array['owner', 'admin', 'manager']),
      ('sops', array['owner', 'admin', 'manager']),
      ('documents', array['owner', 'admin', 'manager'])
    ) as t(table_name, roles)
  loop
    execute format('drop policy if exists tenant_insert on public.%I', v.table_name);
    execute format('drop policy if exists tenant_update on public.%I', v.table_name);
    execute format('drop policy if exists tenant_delete on public.%I', v.table_name);

    execute format(
      'create policy tenant_insert on public.%I for insert to authenticated with check ((dealer_id = public.current_dealer_id() and public.has_role(%L::text[])) or public.is_superadmin())',
      v.table_name, v.roles
    );
    execute format(
      'create policy tenant_update on public.%I for update to authenticated using ((dealer_id = public.current_dealer_id() and public.has_role(%L::text[])) or public.is_superadmin()) with check ((dealer_id = public.current_dealer_id() and public.has_role(%L::text[])) or public.is_superadmin())',
      v.table_name, v.roles, v.roles
    );
    execute format(
      'create policy tenant_delete on public.%I for delete to authenticated using ((dealer_id = public.current_dealer_id() and public.has_role(%L::text[])) or public.is_superadmin())',
      v.table_name, v.roles
    );
  end loop;
end $$;

-- Vehicle tracking follows inventory writes.
drop policy if exists vehicle_tracking_events_insert on public.vehicle_tracking_events;
drop policy if exists vehicle_tracking_events_update on public.vehicle_tracking_events;
drop policy if exists vehicle_tracking_events_delete on public.vehicle_tracking_events;

create policy vehicle_tracking_events_insert on public.vehicle_tracking_events
  for insert to authenticated
  with check (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'sales']))
    or public.is_superadmin()
  );
create policy vehicle_tracking_events_update on public.vehicle_tracking_events
  for update to authenticated
  using (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'sales']))
    or public.is_superadmin()
  )
  with check (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'sales']))
    or public.is_superadmin()
  );
create policy vehicle_tracking_events_delete on public.vehicle_tracking_events
  for delete to authenticated
  using (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'sales']))
    or public.is_superadmin()
  );

-- 4. Audit trail is append-only even if a future migration re-grants writes.
drop policy if exists tenant_update on public.audit_logs;
drop policy if exists tenant_delete on public.audit_logs;
revoke update, delete on public.audit_logs from authenticated, anon;

comment on function public.current_dealer_id() is
  'Active dealer for the current user; NULL when the profile or dealer is inactive/suspended.';
comment on function public.has_role(text[]) is
  'Role check for active profiles in non-suspended dealers.';
