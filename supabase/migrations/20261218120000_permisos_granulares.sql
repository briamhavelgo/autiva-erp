-- Permisos granulares por usuario (módulo × función).
-- El rol sigue siendo el punto de partida: `role_permission_defaults` reproduce lo que cada rol puede hacer hoy.
-- Encima, `profile_permission_overrides` guarda los ajustes de un usuario concreto (conceder o quitar una función).
-- Permiso efectivo = ajuste del usuario o, si no hay, valor por defecto del rol. Reglas:
--   · owner siempre lo tiene todo y no admite ajustes.
--   · sin el permiso `<módulo>.view` no hay ninguna función de ese módulo, aunque esté concedida.
-- El catálogo vive en apps/erp/src/lib/permission-catalog.ts; tests/permission-defaults-sql.test.ts vigila que esta
-- semilla y ese archivo no se desincronicen. Las políticas RLS de cada módulo pasan a `has_permission` por fases.

create table public.permission_catalog (
  permission text primary key check (permission ~ '^[a-z_]+\.[a-z0-9_]+$'),
  module text not null check (module ~ '^[a-z_]+$')
);

create table public.role_permission_defaults (
  role public.user_role not null,
  permission text not null references public.permission_catalog (permission) on delete cascade,
  primary key (role, permission)
);

create table public.profile_permission_overrides (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  permission text not null references public.permission_catalog (permission) on delete cascade,
  granted boolean not null,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (profile_id, permission)
);
create index profile_permission_overrides_dealer_idx on public.profile_permission_overrides (dealer_id);

comment on table public.profile_permission_overrides is
  'Ajustes de permisos por usuario sobre el valor por defecto de su rol. Solo se escribe con admin_set_user_permissions.';

-- Se conservan al cambiar el rol del usuario: una restricción no debe desaparecer sola con un ascenso.
-- Quien cambie un rol debe revisar sus ajustes.

alter table public.permission_catalog enable row level security;
alter table public.role_permission_defaults enable row level security;
alter table public.profile_permission_overrides enable row level security;

revoke all on table public.permission_catalog from public, anon, authenticated;
revoke all on table public.role_permission_defaults from public, anon, authenticated;
revoke all on table public.profile_permission_overrides from public, anon, authenticated;
grant select on table public.permission_catalog to authenticated;
grant select on table public.role_permission_defaults to authenticated;
grant select on table public.profile_permission_overrides to authenticated;

create policy permission_catalog_select on public.permission_catalog
  for select to authenticated using (true);
create policy role_permission_defaults_select on public.role_permission_defaults
  for select to authenticated using (true);

-- ----------------------------- seed: catálogo y valores por defecto -------------------------
insert into public.permission_catalog (permission, module) values
  ('inventory.view', 'inventory'),
  ('inventory.create', 'inventory'),
  ('inventory.edit', 'inventory'),
  ('inventory.delete', 'inventory'),
  ('inventory.import', 'inventory'),
  ('inventory.price', 'inventory'),
  ('inventory.costs', 'inventory'),
  ('inventory.photos', 'inventory'),
  ('inventory.status', 'inventory'),
  ('inventory.tracking', 'inventory'),
  ('inventory.exits', 'inventory'),
  ('inventory.void_exit', 'inventory'),
  ('sales.view', 'sales'),
  ('sales.create', 'sales'),
  ('sales.confirm', 'sales'),
  ('sales.cancel', 'sales'),
  ('sales.edit_context', 'sales'),
  ('sales.documents', 'sales'),
  ('sales.review_documents', 'sales'),
  ('sales.document_exceptions', 'sales'),
  ('sales.delivery', 'sales'),
  ('sales.trade_in', 'sales'),
  ('sales.invoice', 'sales'),
  ('sales.referrals', 'sales'),
  ('sales.reservations', 'sales'),
  ('sales.allied_dealers', 'sales'),
  ('sales.financing_entities', 'sales'),
  ('sales.document_policies', 'sales'),
  ('customers.view', 'customers'),
  ('customers.create', 'customers'),
  ('customers.edit', 'customers'),
  ('customers.delete', 'customers'),
  ('customers.import', 'customers'),
  ('customers.verify_documents', 'customers'),
  ('customers.kyc', 'customers'),
  ('purchases.view', 'purchases'),
  ('purchases.create_order', 'purchases'),
  ('purchases.edit_order', 'purchases'),
  ('purchases.supports', 'purchases'),
  ('purchases.auctions', 'purchases'),
  ('purchases.consignments', 'purchases'),
  ('purchases.suppliers', 'purchases'),
  ('claims.view', 'claims'),
  ('claims.create', 'claims'),
  ('claims.status', 'claims'),
  ('claims.followup', 'claims'),
  ('workshop.view', 'workshop'),
  ('workshop.create_order', 'workshop'),
  ('workshop.items', 'workshop'),
  ('workshop.assign_mechanic', 'workshop'),
  ('workshop.status', 'workshop'),
  ('workshop.manage_workshops', 'workshop'),
  ('warehouse.view', 'warehouse'),
  ('warehouse.manage_warehouses', 'warehouse'),
  ('warehouse.create', 'warehouse'),
  ('warehouse.edit', 'warehouse'),
  ('warehouse.entry', 'warehouse'),
  ('warehouse.exit', 'warehouse'),
  ('warehouse.assign_vin', 'warehouse'),
  ('warehouse.reassign_vin', 'warehouse'),
  ('finance.view', 'finance'),
  ('finance.receipts', 'finance'),
  ('finance.void_receipts', 'finance'),
  ('finance.payables', 'finance'),
  ('finance.supplier_payments', 'finance'),
  ('finance.payment_requests', 'finance'),
  ('finance.validate_payment_requests', 'finance'),
  ('finance.execute_payment_requests', 'finance'),
  ('finance.approve_payments', 'finance'),
  ('finance.configure_payment_policy', 'finance'),
  ('finance.suppliers', 'finance'),
  ('finance.cash_boxes', 'finance'),
  ('finance.petty_cash', 'finance'),
  ('finance.bank_accounts', 'finance'),
  ('finance.bank_reconciliation', 'finance'),
  ('finance.transactions', 'finance'),
  ('finance.commissions', 'finance'),
  ('finance.consignment_settlements', 'finance'),
  ('finance.profitability', 'finance'),
  ('accounting.view', 'accounting'),
  ('accounting.journal', 'accounting'),
  ('accounting.post', 'accounting'),
  ('accounting.periods', 'accounting'),
  ('accounting.year_close', 'accounting'),
  ('accounting.catalog', 'accounting'),
  ('accounting.opening', 'accounting'),
  ('accounting.posting_rules', 'accounting'),
  ('accounting.event_recovery', 'accounting'),
  ('accounting.profile', 'accounting'),
  ('ncf.view', 'ncf'),
  ('ncf.cancel_invoice', 'ncf'),
  ('ncf.ecf_adjustments', 'ncf'),
  ('ncf.supplier_tax_documents', 'ncf'),
  ('ncf.sales_report', 'ncf'),
  ('ncf.foreign_payments', 'ncf'),
  ('ncf.it1_opening', 'ncf'),
  ('ncf.dgii_reports', 'ncf'),
  ('ncf.series', 'ncf'),
  ('compliance.view', 'compliance'),
  ('compliance.cash_reports', 'compliance'),
  ('compliance.training', 'compliance'),
  ('compliance.ros', 'compliance'),
  ('branches.view', 'branches'),
  ('branches.edit', 'branches'),
  ('branches.sops', 'branches'),
  ('branches.documents', 'branches'),
  ('users.view', 'users'),
  ('users.manage', 'users'),
  ('users.manage_permissions', 'users'),
  ('audit.view', 'audit'),
  ('settings.view', 'settings'),
  ('settings.issuer', 'settings'),
  ('settings.ecf', 'settings'),
  ('settings.financial_entities', 'settings'),
  ('settings.fee_policies', 'settings'),
  ('settings.alerts', 'settings'),
  ('settings.document_templates', 'settings'),
  ('settings.compliance', 'settings');

-- BEGIN role_permission_defaults seed (generado desde apps/erp/src/lib/permission-catalog.ts)
insert into public.role_permission_defaults (role, permission)
select r.role::public.user_role, p.permission
from (values
  ('owner', array[
    'accounting.catalog',
    'accounting.event_recovery',
    'accounting.journal',
    'accounting.opening',
    'accounting.periods',
    'accounting.post',
    'accounting.posting_rules',
    'accounting.profile',
    'accounting.view',
    'accounting.year_close',
    'audit.view',
    'branches.documents',
    'branches.edit',
    'branches.sops',
    'branches.view',
    'claims.create',
    'claims.followup',
    'claims.status',
    'claims.view',
    'compliance.cash_reports',
    'compliance.ros',
    'compliance.training',
    'compliance.view',
    'customers.create',
    'customers.delete',
    'customers.edit',
    'customers.import',
    'customers.kyc',
    'customers.verify_documents',
    'customers.view',
    'finance.approve_payments',
    'finance.bank_accounts',
    'finance.bank_reconciliation',
    'finance.cash_boxes',
    'finance.commissions',
    'finance.configure_payment_policy',
    'finance.consignment_settlements',
    'finance.execute_payment_requests',
    'finance.payables',
    'finance.payment_requests',
    'finance.petty_cash',
    'finance.profitability',
    'finance.receipts',
    'finance.supplier_payments',
    'finance.suppliers',
    'finance.transactions',
    'finance.validate_payment_requests',
    'finance.view',
    'finance.void_receipts',
    'inventory.costs',
    'inventory.create',
    'inventory.delete',
    'inventory.edit',
    'inventory.exits',
    'inventory.import',
    'inventory.photos',
    'inventory.price',
    'inventory.status',
    'inventory.tracking',
    'inventory.view',
    'inventory.void_exit',
    'ncf.cancel_invoice',
    'ncf.dgii_reports',
    'ncf.ecf_adjustments',
    'ncf.foreign_payments',
    'ncf.it1_opening',
    'ncf.sales_report',
    'ncf.series',
    'ncf.supplier_tax_documents',
    'ncf.view',
    'purchases.auctions',
    'purchases.consignments',
    'purchases.create_order',
    'purchases.edit_order',
    'purchases.suppliers',
    'purchases.supports',
    'purchases.view',
    'sales.allied_dealers',
    'sales.cancel',
    'sales.confirm',
    'sales.create',
    'sales.delivery',
    'sales.document_exceptions',
    'sales.document_policies',
    'sales.documents',
    'sales.edit_context',
    'sales.financing_entities',
    'sales.invoice',
    'sales.referrals',
    'sales.reservations',
    'sales.review_documents',
    'sales.trade_in',
    'sales.view',
    'settings.alerts',
    'settings.compliance',
    'settings.document_templates',
    'settings.ecf',
    'settings.fee_policies',
    'settings.financial_entities',
    'settings.issuer',
    'settings.view',
    'users.manage',
    'users.manage_permissions',
    'users.view',
    'warehouse.assign_vin',
    'warehouse.create',
    'warehouse.edit',
    'warehouse.entry',
    'warehouse.exit',
    'warehouse.manage_warehouses',
    'warehouse.reassign_vin',
    'warehouse.view',
    'workshop.assign_mechanic',
    'workshop.create_order',
    'workshop.items',
    'workshop.manage_workshops',
    'workshop.status',
    'workshop.view'
  ]),
  ('admin', array[
    'accounting.catalog',
    'accounting.event_recovery',
    'accounting.journal',
    'accounting.opening',
    'accounting.periods',
    'accounting.post',
    'accounting.posting_rules',
    'accounting.profile',
    'accounting.view',
    'accounting.year_close',
    'audit.view',
    'branches.documents',
    'branches.edit',
    'branches.sops',
    'branches.view',
    'claims.create',
    'claims.followup',
    'claims.status',
    'claims.view',
    'compliance.cash_reports',
    'compliance.ros',
    'compliance.training',
    'compliance.view',
    'customers.create',
    'customers.delete',
    'customers.edit',
    'customers.import',
    'customers.kyc',
    'customers.verify_documents',
    'customers.view',
    'finance.approve_payments',
    'finance.bank_accounts',
    'finance.bank_reconciliation',
    'finance.cash_boxes',
    'finance.commissions',
    'finance.configure_payment_policy',
    'finance.consignment_settlements',
    'finance.execute_payment_requests',
    'finance.payables',
    'finance.payment_requests',
    'finance.petty_cash',
    'finance.profitability',
    'finance.receipts',
    'finance.supplier_payments',
    'finance.suppliers',
    'finance.transactions',
    'finance.validate_payment_requests',
    'finance.view',
    'finance.void_receipts',
    'inventory.costs',
    'inventory.create',
    'inventory.delete',
    'inventory.edit',
    'inventory.exits',
    'inventory.import',
    'inventory.photos',
    'inventory.price',
    'inventory.status',
    'inventory.tracking',
    'inventory.view',
    'inventory.void_exit',
    'ncf.cancel_invoice',
    'ncf.dgii_reports',
    'ncf.ecf_adjustments',
    'ncf.foreign_payments',
    'ncf.it1_opening',
    'ncf.sales_report',
    'ncf.series',
    'ncf.supplier_tax_documents',
    'ncf.view',
    'purchases.auctions',
    'purchases.consignments',
    'purchases.create_order',
    'purchases.edit_order',
    'purchases.suppliers',
    'purchases.supports',
    'purchases.view',
    'sales.allied_dealers',
    'sales.cancel',
    'sales.confirm',
    'sales.create',
    'sales.delivery',
    'sales.document_exceptions',
    'sales.document_policies',
    'sales.documents',
    'sales.edit_context',
    'sales.financing_entities',
    'sales.invoice',
    'sales.referrals',
    'sales.reservations',
    'sales.review_documents',
    'sales.trade_in',
    'sales.view',
    'settings.alerts',
    'settings.compliance',
    'settings.document_templates',
    'settings.ecf',
    'settings.fee_policies',
    'settings.financial_entities',
    'settings.issuer',
    'settings.view',
    'users.manage',
    'users.manage_permissions',
    'users.view',
    'warehouse.assign_vin',
    'warehouse.create',
    'warehouse.edit',
    'warehouse.entry',
    'warehouse.exit',
    'warehouse.manage_warehouses',
    'warehouse.reassign_vin',
    'warehouse.view',
    'workshop.assign_mechanic',
    'workshop.create_order',
    'workshop.items',
    'workshop.manage_workshops',
    'workshop.status',
    'workshop.view'
  ]),
  ('manager', array[
    'accounting.catalog',
    'accounting.event_recovery',
    'accounting.journal',
    'accounting.opening',
    'accounting.periods',
    'accounting.post',
    'accounting.posting_rules',
    'accounting.profile',
    'accounting.view',
    'accounting.year_close',
    'audit.view',
    'branches.documents',
    'branches.edit',
    'branches.sops',
    'branches.view',
    'claims.create',
    'claims.followup',
    'claims.status',
    'claims.view',
    'compliance.cash_reports',
    'compliance.ros',
    'compliance.training',
    'compliance.view',
    'customers.create',
    'customers.delete',
    'customers.edit',
    'customers.import',
    'customers.kyc',
    'customers.verify_documents',
    'customers.view',
    'finance.approve_payments',
    'finance.bank_accounts',
    'finance.bank_reconciliation',
    'finance.cash_boxes',
    'finance.commissions',
    'finance.consignment_settlements',
    'finance.execute_payment_requests',
    'finance.payables',
    'finance.payment_requests',
    'finance.petty_cash',
    'finance.profitability',
    'finance.receipts',
    'finance.supplier_payments',
    'finance.suppliers',
    'finance.transactions',
    'finance.validate_payment_requests',
    'finance.view',
    'finance.void_receipts',
    'inventory.costs',
    'inventory.create',
    'inventory.delete',
    'inventory.edit',
    'inventory.exits',
    'inventory.import',
    'inventory.photos',
    'inventory.price',
    'inventory.status',
    'inventory.tracking',
    'inventory.view',
    'inventory.void_exit',
    'ncf.cancel_invoice',
    'ncf.dgii_reports',
    'ncf.ecf_adjustments',
    'ncf.foreign_payments',
    'ncf.it1_opening',
    'ncf.sales_report',
    'ncf.supplier_tax_documents',
    'ncf.view',
    'purchases.auctions',
    'purchases.consignments',
    'purchases.create_order',
    'purchases.edit_order',
    'purchases.suppliers',
    'purchases.supports',
    'purchases.view',
    'sales.allied_dealers',
    'sales.cancel',
    'sales.confirm',
    'sales.create',
    'sales.delivery',
    'sales.document_exceptions',
    'sales.document_policies',
    'sales.documents',
    'sales.edit_context',
    'sales.financing_entities',
    'sales.invoice',
    'sales.referrals',
    'sales.reservations',
    'sales.review_documents',
    'sales.trade_in',
    'sales.view',
    'users.view',
    'warehouse.assign_vin',
    'warehouse.create',
    'warehouse.edit',
    'warehouse.entry',
    'warehouse.exit',
    'warehouse.manage_warehouses',
    'warehouse.reassign_vin',
    'warehouse.view',
    'workshop.assign_mechanic',
    'workshop.create_order',
    'workshop.items',
    'workshop.manage_workshops',
    'workshop.status',
    'workshop.view'
  ]),
  ('sales', array[
    'claims.view',
    'customers.create',
    'customers.delete',
    'customers.edit',
    'customers.import',
    'customers.kyc',
    'customers.verify_documents',
    'customers.view',
    'inventory.costs',
    'inventory.create',
    'inventory.delete',
    'inventory.edit',
    'inventory.exits',
    'inventory.import',
    'inventory.photos',
    'inventory.price',
    'inventory.status',
    'inventory.tracking',
    'inventory.view',
    'purchases.auctions',
    'purchases.consignments',
    'purchases.create_order',
    'purchases.edit_order',
    'purchases.suppliers',
    'purchases.supports',
    'purchases.view',
    'sales.allied_dealers',
    'sales.cancel',
    'sales.confirm',
    'sales.create',
    'sales.delivery',
    'sales.document_policies',
    'sales.documents',
    'sales.edit_context',
    'sales.financing_entities',
    'sales.invoice',
    'sales.referrals',
    'sales.reservations',
    'sales.review_documents',
    'sales.trade_in',
    'sales.view'
  ]),
  ('finance', array[
    'accounting.catalog',
    'accounting.event_recovery',
    'accounting.journal',
    'accounting.opening',
    'accounting.periods',
    'accounting.post',
    'accounting.posting_rules',
    'accounting.profile',
    'accounting.view',
    'accounting.year_close',
    'compliance.cash_reports',
    'compliance.ros',
    'compliance.training',
    'compliance.view',
    'customers.create',
    'customers.delete',
    'customers.edit',
    'customers.import',
    'customers.kyc',
    'customers.verify_documents',
    'customers.view',
    'finance.bank_accounts',
    'finance.bank_reconciliation',
    'finance.cash_boxes',
    'finance.commissions',
    'finance.consignment_settlements',
    'finance.execute_payment_requests',
    'finance.payables',
    'finance.payment_requests',
    'finance.petty_cash',
    'finance.profitability',
    'finance.receipts',
    'finance.supplier_payments',
    'finance.suppliers',
    'finance.transactions',
    'finance.validate_payment_requests',
    'finance.view',
    'finance.void_receipts',
    'ncf.cancel_invoice',
    'ncf.dgii_reports',
    'ncf.ecf_adjustments',
    'ncf.foreign_payments',
    'ncf.it1_opening',
    'ncf.sales_report',
    'ncf.supplier_tax_documents',
    'ncf.view'
  ]),
  ('service', array[
    'claims.create',
    'claims.followup',
    'claims.status',
    'claims.view',
    'customers.view',
    'inventory.view',
    'warehouse.assign_vin',
    'warehouse.create',
    'warehouse.edit',
    'warehouse.entry',
    'warehouse.exit',
    'warehouse.view',
    'workshop.assign_mechanic',
    'workshop.create_order',
    'workshop.items',
    'workshop.manage_workshops',
    'workshop.status',
    'workshop.view'
  ]),
  ('mechanic', array[
    'inventory.view',
    'warehouse.view',
    'workshop.assign_mechanic',
    'workshop.create_order',
    'workshop.items',
    'workshop.status',
    'workshop.view'
  ]),
  ('viewer', array[
    'accounting.view',
    'audit.view',
    'branches.view',
    'claims.view',
    'customers.view',
    'finance.view',
    'inventory.view',
    'ncf.view',
    'purchases.view',
    'sales.view',
    'users.view',
    'warehouse.view',
    'workshop.view'
  ])
) as r(role, permissions)
cross join lateral unnest(r.permissions) as p(permission);
-- END role_permission_defaults seed

-- ----------------------------- funciones internas -------------------------------------------
-- Valor del permiso antes de aplicar la regla del `view`: ajuste del usuario o valor por defecto de su rol.
create or replace function public.permission_raw(p_profile_id uuid, p_role public.user_role, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select o.granted
       from public.profile_permission_overrides o
      where o.profile_id = p_profile_id and o.permission = p_permission),
    exists (
      select 1
        from public.role_permission_defaults d
       where d.role = p_role and d.permission = p_permission
    )
  );
$$;

-- Permiso efectivo de un usuario. Una clave que no está en el catálogo nunca se concede.
create or replace function public.permission_is_granted(p_profile_id uuid, p_role public.user_role, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when c.permission is null then false
    when p_role = 'owner' then true
    when not public.permission_raw(p_profile_id, p_role, c.permission) then false
    when c.permission = c.module || '.view' then true
    else public.permission_raw(p_profile_id, p_role, c.module || '.view')
  end
  from (select 1) as one
  left join public.permission_catalog c on c.permission = p_permission;
$$;

revoke all on function public.permission_raw(uuid, public.user_role, text) from public, anon, authenticated;
revoke all on function public.permission_is_granted(uuid, public.user_role, text) from public, anon, authenticated;

-- ----------------------------- funciones públicas -------------------------------------------
-- ¿El usuario de la sesión tiene este permiso? Para políticas RLS y RPC. Usuario inactivo o dealer suspendido: no.
create or replace function public.has_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select public.permission_is_granted(p.id, p.role, p_permission)
      from public.profiles p
      join public.dealers d on d.id = p.dealer_id
     where p.id = auth.uid()
       and p.is_active
       and d.status <> 'suspended'
  ), false);
$$;

-- Todos los permisos efectivos del usuario de la sesión; la app los carga una vez por solicitud.
create or replace function public.my_permissions()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    array_agg(c.permission order by c.permission)
      filter (where public.permission_is_granted(p.id, p.role, c.permission)),
    array[]::text[]
  )
  from public.profiles p
  join public.dealers d on d.id = p.dealer_id
  cross join public.permission_catalog c
  where p.id = auth.uid()
    and p.is_active
    and d.status <> 'suspended';
$$;

revoke all on function public.has_permission(text) from public, anon;
revoke all on function public.my_permissions() from public, anon;
grant execute on function public.has_permission(text) to authenticated;
grant execute on function public.my_permissions() to authenticated;

-- Lectura de ajustes: cada usuario ve los suyos; quien gestiona permisos ve los de su dealer.
create policy profile_permission_overrides_select on public.profile_permission_overrides
  for select to authenticated
  using (
    profile_id = (select auth.uid())
    or (
      dealer_id = (select public.current_dealer_id())
      and (select public.has_permission('users.manage_permissions'))
    )
  );

-- ----------------------------- escritura -----------------------------------------------------
-- Concede, quita o restablece (vuelve al valor del rol) permisos de un usuario del mismo dealer.
-- Reglas: quien llama debe tener `users.manage_permissions`; no puede tocarse a sí mismo ni al owner; solo el owner
-- modifica a un admin; un admin no concede un permiso que él no tiene. Cada cambio queda en audit_logs.
create or replace function public.admin_set_user_permissions(
  p_profile_id uuid,
  p_grants text[] default '{}',
  p_revokes text[] default '{}',
  p_resets text[] default '{}'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor public.profiles%rowtype;
  v_target public.profiles%rowtype;
  v_grants text[] := coalesce(p_grants, array[]::text[]);
  v_revokes text[] := coalesce(p_revokes, array[]::text[]);
  v_resets text[] := coalesce(p_resets, array[]::text[]);
  v_unknown text;
  v_key text;
begin
  if auth.uid() is null or not public.has_permission('users.manage_permissions') then
    raise exception 'No tienes permisos para gestionar permisos de usuarios' using errcode = '42501';
  end if;

  select * into v_actor from public.profiles where id = auth.uid();

  select * into v_target from public.profiles where id = p_profile_id for update;
  if v_target.id is null or v_target.dealer_id is distinct from v_actor.dealer_id then
    raise exception 'Usuario no encontrado';
  end if;
  if v_target.id = v_actor.id then
    raise exception 'No puedes cambiar tus propios permisos';
  end if;
  if v_target.role = 'owner' then
    raise exception 'Los permisos del owner no se pueden modificar';
  end if;
  if v_target.role = 'admin' and v_actor.role <> 'owner' then
    raise exception 'Solo el owner puede modificar los permisos de un administrador';
  end if;

  select k into v_unknown
    from unnest(v_grants || v_revokes || v_resets) as k
   where not exists (select 1 from public.permission_catalog c where c.permission = k)
   limit 1;
  if v_unknown is not null then
    raise exception 'Permiso desconocido: %', v_unknown;
  end if;

  if exists (select 1 from unnest(v_grants) g where g = any(v_revokes) or g = any(v_resets))
     or exists (select 1 from unnest(v_revokes) r where r = any(v_resets)) then
    raise exception 'Un permiso no puede aparecer en más de una lista';
  end if;

  if v_actor.role <> 'owner' then
    foreach v_key in array v_grants loop
      if not public.has_permission(v_key) then
        raise exception 'No puedes conceder un permiso que no tienes: %', v_key using errcode = '42501';
      end if;
    end loop;
  end if;

  insert into public.profile_permission_overrides (profile_id, dealer_id, permission, granted, updated_by, updated_at)
  select distinct p_profile_id, v_target.dealer_id, k, true, v_actor.id, now()
    from unnest(v_grants) as k
  on conflict (profile_id, permission) do update
    set granted = excluded.granted, updated_by = excluded.updated_by, updated_at = excluded.updated_at;

  insert into public.profile_permission_overrides (profile_id, dealer_id, permission, granted, updated_by, updated_at)
  select distinct p_profile_id, v_target.dealer_id, k, false, v_actor.id, now()
    from unnest(v_revokes) as k
  on conflict (profile_id, permission) do update
    set granted = excluded.granted, updated_by = excluded.updated_by, updated_at = excluded.updated_at;

  delete from public.profile_permission_overrides
   where profile_id = p_profile_id and permission = any(v_resets);

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    v_target.dealer_id,
    v_actor.id,
    'permissions_change',
    'users',
    p_profile_id::text,
    jsonb_build_object('grants', v_grants, 'revokes', v_revokes, 'resets', v_resets, 'role', v_target.role)
  );
end;
$$;

revoke all on function public.admin_set_user_permissions(uuid, text[], text[], text[]) from public, anon;
grant execute on function public.admin_set_user_permissions(uuid, text[], text[], text[]) to authenticated;
