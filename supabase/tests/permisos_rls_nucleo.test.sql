create extension if not exists pgtap with schema extensions;

begin;
select plan(24);

insert into public.dealers (id, name, slug, status) values
  ('f1111111-1111-4111-8111-000000000001', 'RLS Permisos A', 'rls-permisos-a', 'active');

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
  ('f1111111-1111-4111-8111-000000000010'::uuid, 'rls-owner@example.test'),
  ('f1111111-1111-4111-8111-000000000013'::uuid, 'rls-ana-sales@example.test'),
  ('f1111111-1111-4111-8111-000000000014'::uuid, 'rls-fin@example.test'),
  ('f1111111-1111-4111-8111-000000000015'::uuid, 'rls-viewer@example.test')
) as u(id, email);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles p set dealer_id = 'f1111111-1111-4111-8111-000000000001', role = v.role::public.user_role, is_active = true
from (values
  ('f1111111-1111-4111-8111-000000000010'::uuid, 'owner'),
  ('f1111111-1111-4111-8111-000000000013'::uuid, 'sales'),
  ('f1111111-1111-4111-8111-000000000014'::uuid, 'finance'),
  ('f1111111-1111-4111-8111-000000000015'::uuid, 'viewer')
) as v(id, role)
where p.id = v.id;
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status)
values ('f1111111-1111-4111-8111-000000000101', 'f1111111-1111-4111-8111-000000000001', 'RLS-0001', 'RLSPERMISOSVIN001', 'Toyota', 'Corolla', 'available');
insert into public.customers (id, dealer_id, full_name)
values ('f1111111-1111-4111-8111-000000000201', 'f1111111-1111-4111-8111-000000000001', 'Cliente RLS');
insert into public.journal_entries (id, dealer_id, entry_date, description)
values ('f1111111-1111-4111-8111-000000000301', 'f1111111-1111-4111-8111-000000000001', '2026-03-01', 'Asiento RLS');

-- ------------------------------ valores por defecto: igual que antes --------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f1111111-1111-4111-8111-000000000013', true);

select is((select count(*)::int from public.vehicles), 1, 'ventas lee el inventario');
select is((select count(*)::int from public.customers), 1, 'ventas lee clientes');
select is((select count(*)::int from public.journal_entries), 0, 'ventas no lee el libro diario');
select ok(public.has_module_write('sales') and not public.has_module_write('accounting'), 'has_module_write por módulo');
select lives_ok(
  $$insert into public.vehicles (dealer_id, stock_no, vin, make, model, status)
    values ('f1111111-1111-4111-8111-000000000001', 'RLS-0002', 'RLSPERMISOSVIN002', 'Honda', 'Civic', 'available')$$,
  'ventas crea vehículos');

select set_config('request.jwt.claim.sub', 'f1111111-1111-4111-8111-000000000014', true);
select is((select count(*)::int from public.journal_entries), 1, 'finanzas lee el libro diario');
select is((select count(*)::int from public.vehicles), 0, 'finanzas no lee el inventario');

select set_config('request.jwt.claim.sub', 'f1111111-1111-4111-8111-000000000015', true);
select is((select count(*)::int from public.vehicles), 2, 'el visor lee el inventario');
select throws_ok(
  $$insert into public.vehicles (dealer_id, stock_no, vin, make, model, status)
    values ('f1111111-1111-4111-8111-000000000001', 'RLS-0003', 'RLSPERMISOSVIN003', 'Kia', 'Rio', 'available')$$,
  '42501', null, 'el visor no escribe en inventario');

-- ------------------------------ ajustes por usuario -------------------------------------------
reset role;
insert into public.profile_permission_overrides (profile_id, dealer_id, permission, granted) values
  ('f1111111-1111-4111-8111-000000000013', 'f1111111-1111-4111-8111-000000000001', 'accounting.view', true),
  ('f1111111-1111-4111-8111-000000000013', 'f1111111-1111-4111-8111-000000000001', 'inventory.delete', false);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f1111111-1111-4111-8111-000000000013', true);

select is((select count(*)::int from public.journal_entries), 1, 'conceder accounting.view abre el libro diario a ventas');
delete from public.vehicles where stock_no = 'RLS-0002';
select is((select count(*)::int from public.vehicles where stock_no = 'RLS-0002'), 1, 'quitar inventory.delete impide borrar vehículos');
select lives_ok(
  $$update public.vehicles set make = 'Editada' where stock_no = 'RLS-0002'$$,
  'sigue pudiendo editar vehículos');
select is((select count(*)::int from public.vehicles where make = 'Editada'), 1, 'la edición se aplicó');

-- Quitar el acceso al módulo cierra lectura y escritura de sus tablas.
reset role;
insert into public.profile_permission_overrides (profile_id, dealer_id, permission, granted)
values ('f1111111-1111-4111-8111-000000000013', 'f1111111-1111-4111-8111-000000000001', 'inventory.view', false);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f1111111-1111-4111-8111-000000000013', true);

select is((select count(*)::int from public.vehicles), 0, 'sin inventory.view no se lee el inventario');
select throws_ok(
  $$insert into public.vehicles (dealer_id, stock_no, vin, make, model, status)
    values ('f1111111-1111-4111-8111-000000000001', 'RLS-0004', 'RLSPERMISOSVIN004', 'Kia', 'Rio', 'available')$$,
  '42501', null, 'sin inventory.view tampoco se escribe');

-- Conceder funciones de otro módulo habilita sus tablas.
select throws_ok(
  $$insert into public.warehouses (dealer_id, name) values ('f1111111-1111-4111-8111-000000000001', 'Bodega RLS')$$,
  '42501', null, 'ventas no crea almacenes por defecto');
reset role;
insert into public.profile_permission_overrides (profile_id, dealer_id, permission, granted) values
  ('f1111111-1111-4111-8111-000000000013', 'f1111111-1111-4111-8111-000000000001', 'warehouse.view', true),
  ('f1111111-1111-4111-8111-000000000013', 'f1111111-1111-4111-8111-000000000001', 'warehouse.manage_warehouses', true);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f1111111-1111-4111-8111-000000000013', true);
select lives_ok(
  $$insert into public.warehouses (dealer_id, name) values ('f1111111-1111-4111-8111-000000000001', 'Bodega RLS')$$,
  'conceder warehouse.manage_warehouses permite crear almacenes');

-- ------------------------------ RPC ------------------------------------------------------------
reset role;
insert into public.profile_permission_overrides (profile_id, dealer_id, permission, granted)
values ('f1111111-1111-4111-8111-000000000013', 'f1111111-1111-4111-8111-000000000001', 'sales.reservations', false);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f1111111-1111-4111-8111-000000000013', true);
select throws_ok(
  $$select public.create_vehicle_reservation('f1111111-1111-4111-8111-000000000101', 'f1111111-1111-4111-8111-000000000999', 'f1111111-1111-4111-8111-000000000013', current_date + 5, null)$$,
  '42501', null, 'sin sales.reservations el RPC de reservas niega');

select set_config('request.jwt.claim.sub', 'f1111111-1111-4111-8111-000000000015', true);
select throws_ok(
  $$select public.create_journal_entry('f1111111-1111-4111-8111-000000000001', '{"entry_date":"2026-03-01","description":"x","lines":[]}'::jsonb)$$,
  '42501', null, 'sin accounting.journal no se crean asientos a mano');

-- Sin claim de rol (`auth.role()` nulo) tampoco se salta la comprobación de permiso.
select set_config('request.jwt.claim.role', '', true);
select throws_ok(
  $$select public.post_journal_entry('f1111111-1111-4111-8111-000000000301')$$,
  '42501', null, 'sin claim de rol y sin accounting.post no se contabiliza');

-- La bandera de contabilización del sistema solo vale dentro de su transacción.
select set_config('request.jwt.claim.role', 'authenticated', true);
select throws_ok(
  $$select public.post_journal_entry('f1111111-1111-4111-8111-000000000301')$$,
  '42501', null, 'sin accounting.post no se contabiliza');
select is(public.system_posting(), false, 'por defecto no hay contabilización del sistema');
select set_config('autiva.system_posting', 'on', true);
select is(public.system_posting(), true, 'la bandera se activa dentro de la transacción');
select throws_ok(
  $$select public.post_journal_entry('f1111111-1111-4111-8111-000000000301')$$,
  '23514', null, 'con la bandera el RPC de contabilizar pasa el permiso');

select * from finish();
rollback;
