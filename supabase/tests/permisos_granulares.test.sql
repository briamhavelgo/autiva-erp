create extension if not exists pgtap with schema extensions;

begin;
select plan(49);

-- Dealer A (activo), B (activo, aislamiento) y C (suspendido).
insert into public.dealers (id, name, slug, status) values
  ('eeeeeeee-eeee-4eee-8eee-000000000001', 'Permisos A', 'permisos-a', 'active'),
  ('eeeeeeee-eeee-4eee-8eee-000000000002', 'Permisos B', 'permisos-b', 'active'),
  ('eeeeeeee-eeee-4eee-8eee-000000000003', 'Permisos C', 'permisos-c', 'suspended');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, '', now(),
  '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now()
from (values
  ('eeeeeeee-eeee-4eee-8eee-000000000010'::uuid, 'perm-owner-a@example.test'),
  ('eeeeeeee-eeee-4eee-8eee-000000000011'::uuid, 'perm-admin-a@example.test'),
  ('eeeeeeee-eeee-4eee-8eee-000000000012'::uuid, 'perm-admin2-a@example.test'),
  ('eeeeeeee-eeee-4eee-8eee-000000000013'::uuid, 'perm-ana-a@example.test'),
  ('eeeeeeee-eeee-4eee-8eee-000000000014'::uuid, 'perm-viewer-a@example.test'),
  ('eeeeeeee-eeee-4eee-8eee-000000000015'::uuid, 'perm-inactive-a@example.test'),
  ('eeeeeeee-eeee-4eee-8eee-000000000016'::uuid, 'perm-admin3-a@example.test'),
  ('eeeeeeee-eeee-4eee-8eee-000000000020'::uuid, 'perm-owner-b@example.test'),
  ('eeeeeeee-eeee-4eee-8eee-000000000021'::uuid, 'perm-admin-b@example.test'),
  ('eeeeeeee-eeee-4eee-8eee-000000000030'::uuid, 'perm-sales-c@example.test')
) as u(id, email);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles p set dealer_id = v.dealer_id::uuid, role = v.role::public.user_role, is_active = v.active
from (values
  ('eeeeeeee-eeee-4eee-8eee-000000000010'::uuid, 'eeeeeeee-eeee-4eee-8eee-000000000001', 'owner', true),
  ('eeeeeeee-eeee-4eee-8eee-000000000011'::uuid, 'eeeeeeee-eeee-4eee-8eee-000000000001', 'admin', true),
  ('eeeeeeee-eeee-4eee-8eee-000000000012'::uuid, 'eeeeeeee-eeee-4eee-8eee-000000000001', 'admin', true),
  ('eeeeeeee-eeee-4eee-8eee-000000000013'::uuid, 'eeeeeeee-eeee-4eee-8eee-000000000001', 'sales', true),
  ('eeeeeeee-eeee-4eee-8eee-000000000014'::uuid, 'eeeeeeee-eeee-4eee-8eee-000000000001', 'viewer', true),
  ('eeeeeeee-eeee-4eee-8eee-000000000015'::uuid, 'eeeeeeee-eeee-4eee-8eee-000000000001', 'sales', false),
  ('eeeeeeee-eeee-4eee-8eee-000000000016'::uuid, 'eeeeeeee-eeee-4eee-8eee-000000000001', 'admin', true),
  ('eeeeeeee-eeee-4eee-8eee-000000000020'::uuid, 'eeeeeeee-eeee-4eee-8eee-000000000002', 'owner', true),
  ('eeeeeeee-eeee-4eee-8eee-000000000021'::uuid, 'eeeeeeee-eeee-4eee-8eee-000000000002', 'admin', true),
  ('eeeeeeee-eeee-4eee-8eee-000000000030'::uuid, 'eeeeeeee-eeee-4eee-8eee-000000000003', 'sales', true)
) as v(id, dealer_id, role, active)
where p.id = v.id;
select set_config('autiva.bypass_profile_trigger', 'false', true);

-- ---------------------------------------------------------------- estructura y privilegios
select is(
  (select count(*)::int from public.role_permission_defaults where role = 'owner'),
  (select count(*)::int from public.permission_catalog),
  'owner tiene por defecto todo el catálogo'
);
select ok(
  not has_function_privilege('anon', 'public.has_permission(text)', 'execute'),
  'anon no ejecuta has_permission'
);
select ok(
  has_function_privilege('authenticated', 'public.has_permission(text)', 'execute'),
  'authenticated ejecuta has_permission'
);
select ok(
  not has_function_privilege('anon', 'public.admin_set_user_permissions(uuid, text[], text[], text[])', 'execute'),
  'anon no ejecuta admin_set_user_permissions'
);
select ok(
  not has_function_privilege('authenticated', 'public.permission_is_granted(uuid, public.user_role, text)', 'execute'),
  'el helper interno no es ejecutable por authenticated'
);
select ok(
  not has_table_privilege('authenticated', 'public.profile_permission_overrides', 'insert')
  and not has_table_privilege('authenticated', 'public.profile_permission_overrides', 'update')
  and not has_table_privilege('authenticated', 'public.profile_permission_overrides', 'delete'),
  'los ajustes no se escriben directamente'
);

-- ---------------------------------------------------------------- valores por defecto (Ana, ventas)
set local role authenticated;
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000013', true);

select ok(public.has_permission('inventory.create'), 'ventas crea vehículos por defecto (igual que hoy)');
select ok(not public.has_permission('finance.view'), 'ventas no ve finanzas por defecto');
select ok(not public.has_permission('inventado.algo'), 'una clave desconocida nunca se concede');
select ok('inventory.view' = any (public.my_permissions()), 'my_permissions incluye lo concedido');
select ok(not ('finance.view' = any (public.my_permissions())), 'my_permissions omite lo no concedido');

-- ---------------------------------------------------------------- el owner ajusta a Ana
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000010', true);

select is(
  cardinality(public.my_permissions()),
  (select count(*)::int from public.permission_catalog),
  'owner recibe todos los permisos'
);
select lives_ok(
  $$select public.admin_set_user_permissions('eeeeeeee-eeee-4eee-8eee-000000000013', '{}', array['inventory.create'], '{}')$$,
  'owner quita «crear vehículo» a Ana'
);

select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000013', true);
select ok(not public.has_permission('inventory.create'), 'Ana ya no crea vehículos');
select ok(public.has_permission('inventory.view'), 'Ana sigue viendo el inventario');
select ok(public.has_permission('inventory.edit'), 'Ana sigue editando vehículos');

-- Una función sin el view del módulo no se concede.
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000010', true);
select lives_ok(
  $$select public.admin_set_user_permissions('eeeeeeee-eeee-4eee-8eee-000000000013', array['finance.petty_cash'], '{}', '{}')$$,
  'owner concede caja chica sin el view de finanzas'
);
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000013', true);
select ok(not public.has_permission('finance.petty_cash'), 'sin finance.view no hay caja chica');

select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000010', true);
select lives_ok(
  $$select public.admin_set_user_permissions('eeeeeeee-eeee-4eee-8eee-000000000013', array['finance.view'], '{}', '{}')$$,
  'owner concede el view de finanzas'
);
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000013', true);
select ok(public.has_permission('finance.petty_cash'), 'con finance.view ya hay caja chica');
select ok(not public.has_permission('finance.receipts'), 'solo lo concedido: sin cobros');
select ok(not public.has_permission('accounting.view'), 'Finanzas no abre Contabilidad');

-- Quitar el view de un módulo quita todas sus funciones.
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000010', true);
select lives_ok(
  $$select public.admin_set_user_permissions('eeeeeeee-eeee-4eee-8eee-000000000013', '{}', array['sales.view'], '{}')$$,
  'owner quita el view de ventas'
);
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000013', true);
select ok(not public.has_permission('sales.create'), 'sin sales.view no hay funciones de ventas');

-- Restablecer vuelve al valor del rol.
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000010', true);
select lives_ok(
  $$select public.admin_set_user_permissions('eeeeeeee-eeee-4eee-8eee-000000000013', '{}', '{}', array['sales.view', 'inventory.create'])$$,
  'owner restablece dos permisos al valor de su rol'
);
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000013', true);
select ok(
  public.has_permission('sales.create') and public.has_permission('inventory.create'),
  'tras restablecer, Ana vuelve a lo que da su rol'
);
reset role;
select is(
  (select count(*)::int from public.profile_permission_overrides where profile_id = 'eeeeeeee-eeee-4eee-8eee-000000000013'),
  2,
  'restablecer borra el ajuste; quedan solo finance.petty_cash y finance.view'
);

-- ---------------------------------------------------------------- reglas de quien ajusta
set local role authenticated;
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000011', true);

select throws_ok(
  $$select public.admin_set_user_permissions('eeeeeeee-eeee-4eee-8eee-000000000011', '{}', array['inventory.view'], '{}')$$,
  'P0001', 'No puedes cambiar tus propios permisos', 'nadie cambia sus propios permisos'
);
select throws_ok(
  $$select public.admin_set_user_permissions('eeeeeeee-eeee-4eee-8eee-000000000010', '{}', array['inventory.view'], '{}')$$,
  'P0001', 'Los permisos del owner no se pueden modificar', 'el owner no se puede restringir'
);
select throws_ok(
  $$select public.admin_set_user_permissions('eeeeeeee-eeee-4eee-8eee-000000000012', '{}', array['inventory.view'], '{}')$$,
  'P0001', 'Solo el owner puede modificar los permisos de un administrador', 'un admin no modifica a otro admin'
);
select throws_ok(
  $$select public.admin_set_user_permissions('eeeeeeee-eeee-4eee-8eee-000000000013', array['inventario.crear'], '{}', '{}')$$,
  'P0001', 'Permiso desconocido: inventario.crear', 'rechaza claves que no están en el catálogo'
);
select throws_ok(
  $$select public.admin_set_user_permissions('eeeeeeee-eeee-4eee-8eee-000000000013', array['inventory.view'], array['inventory.view'], '{}')$$,
  'P0001', 'Un permiso no puede aparecer en más de una lista', 'un permiso no puede estar en dos listas'
);
select lives_ok(
  $$select public.admin_set_user_permissions('eeeeeeee-eeee-4eee-8eee-000000000014', array['inventory.tracking'], '{}', '{}')$$,
  'un admin concede GPS a un usuario de solo lectura'
);

-- Sin escalada: un admin no concede lo que no tiene.
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000010', true);
select lives_ok(
  $$select public.admin_set_user_permissions('eeeeeeee-eeee-4eee-8eee-000000000016', '{}', array['accounting.journal'], '{}')$$,
  'owner quita el diario contable a otro admin'
);
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000016', true);
select throws_ok(
  $$select public.admin_set_user_permissions('eeeeeeee-eeee-4eee-8eee-000000000013', array['accounting.journal'], '{}', '{}')$$,
  '42501', null, 'un admin no concede un permiso que no tiene'
);

-- Quien no tiene users.manage_permissions no puede gestionar.
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000010', true);
select lives_ok(
  $$select public.admin_set_user_permissions('eeeeeeee-eeee-4eee-8eee-000000000012', '{}', array['users.manage_permissions'], '{}')$$,
  'owner quita la gestión de permisos a un admin'
);
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000012', true);
select throws_ok(
  $$select public.admin_set_user_permissions('eeeeeeee-eeee-4eee-8eee-000000000013', '{}', array['inventory.view'], '{}')$$,
  '42501', null, 'sin users.manage_permissions no se gestiona nada'
);
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000014', true);
select throws_ok(
  $$select public.admin_set_user_permissions('eeeeeeee-eeee-4eee-8eee-000000000013', '{}', array['inventory.view'], '{}')$$,
  '42501', null, 'un usuario de solo lectura no gestiona permisos'
);

-- Aislamiento entre dealers.
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000021', true);
select throws_ok(
  $$select public.admin_set_user_permissions('eeeeeeee-eeee-4eee-8eee-000000000013', '{}', array['inventory.view'], '{}')$$,
  'P0001', 'Usuario no encontrado', 'un admin de otro dealer no encuentra al usuario'
);

-- ---------------------------------------------------------------- lectura (RLS)
select is(
  (select count(*)::int from public.profile_permission_overrides),
  0,
  'un admin de otro dealer no ve ajustes ajenos'
);
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000013', true);
select is(
  (select count(*)::int from public.profile_permission_overrides where profile_id <> 'eeeeeeee-eeee-4eee-8eee-000000000013'),
  0,
  'Ana no ve los ajustes de otros'
);
select is(
  (select count(*)::int from public.profile_permission_overrides where profile_id = 'eeeeeeee-eeee-4eee-8eee-000000000013'),
  2,
  'Ana ve los suyos'
);
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000011', true);
select ok(
  (select count(*)::int from public.profile_permission_overrides where profile_id = 'eeeeeeee-eeee-4eee-8eee-000000000013') = 2,
  'quien gestiona permisos ve los de su dealer'
);
select throws_ok(
  $$insert into public.profile_permission_overrides (profile_id, dealer_id, permission, granted)
    values ('eeeeeeee-eeee-4eee-8eee-000000000013', 'eeeeeeee-eeee-4eee-8eee-000000000001', 'sales.cancel', false)$$,
  '42501', null, 'no se puede escribir directamente en los ajustes'
);

-- ---------------------------------------------------------------- usuario inactivo y dealer suspendido
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000015', true);
select ok(not public.has_permission('inventory.view'), 'un usuario inactivo no tiene permisos');
select is(public.my_permissions(), array[]::text[], 'un usuario inactivo no recibe lista de permisos');
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000030', true);
select ok(not public.has_permission('inventory.view'), 'un dealer suspendido no tiene permisos');

-- ---------------------------------------------------------------- auditoría
reset role;
select ok(
  exists (
    select 1 from public.audit_logs
    where action = 'permissions_change'
      and entity = 'users'
      and entity_id = 'eeeeeeee-eeee-4eee-8eee-000000000013'
      and actor_id = 'eeeeeeee-eeee-4eee-8eee-000000000010'
      and meta -> 'revokes' @> '"inventory.create"'::jsonb
  ),
  'cada cambio de permisos queda en audit_logs'
);
select is(
  (select count(*)::int from public.profile_permission_overrides where profile_id = 'eeeeeeee-eeee-4eee-8eee-000000000010'),
  0,
  'el owner nunca acumula ajustes'
);

select * from finish();
rollback;
