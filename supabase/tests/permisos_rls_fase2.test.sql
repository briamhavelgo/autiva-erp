create extension if not exists pgtap with schema extensions;

begin;
select plan(22);

insert into public.dealers (id, name, slug, status) values
  ('f3333333-3333-4333-8333-000000000001', 'RLS Permisos Fase 2', 'rls-permisos-fase2', 'active');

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
  ('f3333333-3333-4333-8333-000000000010'::uuid, 'f2-owner@example.test'),
  ('f3333333-3333-4333-8333-000000000013'::uuid, 'f2-sales@example.test'),
  ('f3333333-3333-4333-8333-000000000014'::uuid, 'f2-finance@example.test'),
  ('f3333333-3333-4333-8333-000000000015'::uuid, 'f2-viewer@example.test'),
  ('f3333333-3333-4333-8333-000000000017'::uuid, 'f2-manager@example.test')
) as u(id, email);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles p set dealer_id = 'f3333333-3333-4333-8333-000000000001', role = v.role::public.user_role, is_active = true
from (values
  ('f3333333-3333-4333-8333-000000000010'::uuid, 'owner'),
  ('f3333333-3333-4333-8333-000000000013'::uuid, 'sales'),
  ('f3333333-3333-4333-8333-000000000014'::uuid, 'finance'),
  ('f3333333-3333-4333-8333-000000000015'::uuid, 'viewer'),
  ('f3333333-3333-4333-8333-000000000017'::uuid, 'manager')
) as v(id, role)
where p.id = v.id;
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status)
values ('f3333333-3333-4333-8333-000000000061', 'f3333333-3333-4333-8333-000000000001', 'F2-0001', 'RLSFASE2VIN000001', 'Toyota', 'Corolla', 'available');
insert into public.purchase_orders (id, dealer_id, po_no) values ('f3333333-3333-4333-8333-000000000062', 'f3333333-3333-4333-8333-000000000001', 'PO-F2-1');
insert into public.sales_tax_607_reports (id, dealer_id, period, format_version, sha256, record_count, file_path)
values ('f3333333-3333-4333-8333-000000000063', 'f3333333-3333-4333-8333-000000000001', '202603', 'v1', repeat('a', 64), 1,
  'f3333333-3333-4333-8333-000000000001/607/f3333333-3333-4333-8333-000000000063.txt');

-- ------------------------------ valores por defecto: igual que antes --------------------------
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f3333333-3333-4333-8333-000000000013', true);

select lives_ok(
  $$insert into public.purchase_orders (dealer_id, po_no) values ('f3333333-3333-4333-8333-000000000001', 'PO-F2-2')$$,
  'ventas crea órdenes de compra');
select is((select count(*)::int from public.sales_tax_607_reports), 0, 'ventas no lee el reporte 607');
select ok(public.has_any_write(), 'ventas tiene algún permiso de escritura');
select throws_ok(
  $$insert into public.repair_orders (dealer_id, vehicle_id, ro_no) values ('f3333333-3333-4333-8333-000000000001', 'f3333333-3333-4333-8333-000000000061', 'RO-F2-1')$$,
  '42501', null, 'ventas no crea órdenes de taller');

select set_config('request.jwt.claim.sub', 'f3333333-3333-4333-8333-000000000014', true);
select is((select count(*)::int from public.sales_tax_607_reports), 1, 'finanzas lee el reporte 607');

select set_config('request.jwt.claim.sub', 'f3333333-3333-4333-8333-000000000015', true);
select is((select count(*)::int from public.purchase_orders), 2, 'el visor lee órdenes de compra');
select throws_ok(
  $$insert into public.purchase_orders (dealer_id, po_no) values ('f3333333-3333-4333-8333-000000000001', 'PO-F2-3')$$,
  '42501', null, 'el visor no crea órdenes de compra');
select ok(not public.has_any_write(), 'el visor no tiene permisos de escritura');
select throws_ok(
  $$insert into public.audit_logs (dealer_id, action) values ('f3333333-3333-4333-8333-000000000001', 'prueba')$$,
  '42501', null, 'el visor no escribe en la bitácora');

select set_config('request.jwt.claim.sub', 'f3333333-3333-4333-8333-000000000017', true);
select lives_ok(
  $$insert into public.sops (dealer_id, title) values ('f3333333-3333-4333-8333-000000000001', 'SOP manager')$$,
  'el gerente crea SOP por defecto');

-- ------------------------------ ajustes por usuario -------------------------------------------
reset role;
insert into public.profile_permission_overrides (profile_id, dealer_id, permission, granted) values
  ('f3333333-3333-4333-8333-000000000015', 'f3333333-3333-4333-8333-000000000001', 'purchases.create_order', true),
  ('f3333333-3333-4333-8333-000000000014', 'f3333333-3333-4333-8333-000000000001', 'ncf.sales_report', false),
  ('f3333333-3333-4333-8333-000000000013', 'f3333333-3333-4333-8333-000000000001', 'ncf.view', true),
  ('f3333333-3333-4333-8333-000000000013', 'f3333333-3333-4333-8333-000000000001', 'ncf.sales_report', true),
  ('f3333333-3333-4333-8333-000000000013', 'f3333333-3333-4333-8333-000000000001', 'workshop.view', true),
  ('f3333333-3333-4333-8333-000000000013', 'f3333333-3333-4333-8333-000000000001', 'workshop.create_order', true),
  ('f3333333-3333-4333-8333-000000000017', 'f3333333-3333-4333-8333-000000000001', 'branches.sops', false);
set local role authenticated;

select set_config('request.jwt.claim.sub', 'f3333333-3333-4333-8333-000000000015', true);
select lives_ok(
  $$insert into public.purchase_orders (dealer_id, po_no) values ('f3333333-3333-4333-8333-000000000001', 'PO-F2-4')$$,
  'conceder purchases.create_order permite al visor crear órdenes');
select ok(public.has_any_write(), 'con un permiso de escritura ya no es solo lectura');
select lives_ok(
  $$insert into public.audit_logs (dealer_id, action) values ('f3333333-3333-4333-8333-000000000001', 'prueba')$$,
  'y puede escribir en la bitácora');

select set_config('request.jwt.claim.sub', 'f3333333-3333-4333-8333-000000000014', true);
select is((select count(*)::int from public.sales_tax_607_reports), 0, 'quitar ncf.sales_report oculta el reporte 607 a finanzas');

select set_config('request.jwt.claim.sub', 'f3333333-3333-4333-8333-000000000013', true);
select is((select count(*)::int from public.sales_tax_607_reports), 1, 'conceder ncf.sales_report abre el reporte 607 a ventas');
select lives_ok(
  $$insert into public.repair_orders (dealer_id, vehicle_id, ro_no) values ('f3333333-3333-4333-8333-000000000001', 'f3333333-3333-4333-8333-000000000061', 'RO-F2-2')$$,
  'conceder workshop.create_order permite crear órdenes de taller');

select set_config('request.jwt.claim.sub', 'f3333333-3333-4333-8333-000000000017', true);
select throws_ok(
  $$insert into public.sops (dealer_id, title) values ('f3333333-3333-4333-8333-000000000001', 'SOP sin permiso')$$,
  '42501', null, 'quitar branches.sops impide crear SOP al gerente');
select lives_ok(
  $$insert into public.branches (dealer_id, name) values ('f3333333-3333-4333-8333-000000000001', 'Oficina F2')$$,
  'pero conserva branches.edit');

-- ------------------------------ RPC ------------------------------------------------------------
select set_config('request.jwt.claim.sub', 'f3333333-3333-4333-8333-000000000014', true);
select throws_ok(
  $$select public.update_ncf_sequence('f3333333-3333-4333-8333-000000000001', 'f3333333-3333-4333-8333-000000000099', 1, 100, null, 'AUT', 1, true)$$,
  '42501', null, 'sin ncf.series no se cambia una serie fiscal');

select set_config('request.jwt.claim.sub', 'f3333333-3333-4333-8333-000000000013', true);
select throws_ok(
  $$select public.save_ecf_policy('f3333333-3333-4333-8333-000000000001', '[]'::jsonb, '{}')$$,
  '42501', null, 'sin settings.ecf no se guarda la política e-CF');
select throws_ok(
  $$select public.record_followup_attempt('f3333333-3333-4333-8333-000000000099', 'no_answer', null, null)$$,
  '42501', null, 'sin claims.followup no se registra un intento de seguimiento');

reset role;
insert into public.profile_permission_overrides (profile_id, dealer_id, permission, granted) values
  ('f3333333-3333-4333-8333-000000000013', 'f3333333-3333-4333-8333-000000000001', 'claims.view', true), ('f3333333-3333-4333-8333-000000000013', 'f3333333-3333-4333-8333-000000000001', 'claims.followup', true);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f3333333-3333-4333-8333-000000000013', true);
select throws_ok(
  $$select public.record_followup_attempt('f3333333-3333-4333-8333-000000000099', 'no_answer', null, null)$$,
  '23503', null, 'con claims.followup pasa el permiso y falla porque el seguimiento no existe');

select * from finish();
rollback;
