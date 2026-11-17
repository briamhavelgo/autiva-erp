create extension if not exists pgtap with schema extensions;

begin;
select plan(17);

insert into public.dealers (id, name, slug, status)
values
  ('ea444444-4444-4444-8444-000000000001', 'Artifacts A', 'artifacts-a', 'active'),
  ('ea555555-5555-4555-8555-000000000002', 'Artifacts B', 'artifacts-b', 'active');

insert into public.sale_orders (id, dealer_id, order_no, status)
values ('ea444444-4444-4444-8444-000000000051', 'ea444444-4444-4444-8444-000000000001', 'ART-A-1', 'draft');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'ea444444-4444-4444-8444-000000000011',
   'authenticated', 'authenticated', 'artifacts-a@example.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}',
   '{"full_name":"Artifacts A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'ea555555-5555-4555-8555-000000000012',
   'authenticated', 'authenticated', 'artifacts-b@example.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}',
   '{"full_name":"Artifacts B"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'ea999999-9999-4999-8999-000000000099',
   'authenticated', 'authenticated', 'artifacts-superadmin@example.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"],"superadmin":true}',
   '{"full_name":"Global SuperAdmin"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'ea444444-4444-4444-8444-000000000001', role = 'owner'
where id = 'ea444444-4444-4444-8444-000000000011';
update public.profiles set dealer_id = 'ea555555-5555-4555-8555-000000000002', role = 'owner'
where id = 'ea555555-5555-4555-8555-000000000012';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.document_templates (id, dealer_id, code, name, document_type, status)
values
  ('ea444444-4444-4444-8444-000000000101', 'ea444444-4444-4444-8444-000000000001', 'contrato_venta_vehiculo', 'Contrato', 'contrato_venta_vehiculo', 'active'),
  ('ea555555-5555-4555-8555-000000000102', 'ea555555-5555-4555-8555-000000000002', 'contrato_venta_vehiculo', 'Contrato B', 'contrato_venta_vehiculo', 'active');

insert into public.document_template_versions (
  id, dealer_id, template_id, version_no, status, file_path, file_name, mime, size, sha256,
  approved_at, approved_by, effective_from
) values
  ('ea444444-4444-4444-8444-000000000201', 'ea444444-4444-4444-8444-000000000001',
   'ea444444-4444-4444-8444-000000000101', 1, 'approved', 'dealer/templates/contrato_venta_vehiculo.pdf',
   'contrato_venta_vehiculo.pdf', 'application/pdf', 100, repeat('a', 64), now(),
   'ea444444-4444-4444-8444-000000000011', current_date - 1),
  ('ea555555-5555-4555-8555-000000000202', 'ea555555-5555-4555-8555-000000000002',
   'ea555555-5555-4555-8555-000000000102', 1, 'approved', 'dealer-b/templates/contrato_venta_vehiculo.pdf',
   'contrato_venta_vehiculo.pdf', 'application/pdf', 100, repeat('b', 64), now(),
   'ea555555-5555-4555-8555-000000000012', current_date - 1),
  ('ea444444-4444-4444-8444-000000000203', 'ea444444-4444-4444-8444-000000000001',
   'ea444444-4444-4444-8444-000000000101', 2, 'draft', 'dealer/templates/contrato_venta_vehiculo-v2.pdf',
   'contrato_venta_vehiculo-v2.pdf', 'application/pdf', 100, repeat('c', 64), null, null, null);

select has_table('public', 'sale_document_artifacts', 'artifact table exists');
select ok(
  not has_table_privilege('authenticated', 'public.sale_document_artifacts', 'INSERT'),
  'authenticated cannot insert artifacts directly'
);
select ok(
  has_table_privilege('authenticated', 'public.sale_document_artifacts', 'SELECT'),
  'authenticated can read scoped artifacts'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select lives_ok(
  $$select public.create_sale_document_artifact(
    'ea444444-4444-4444-8444-000000000001', 'ea444444-4444-4444-8444-000000000011',
    'ea444444-4444-4444-8444-000000000051', 'contrato_venta_vehiculo', 'ea444444-4444-4444-8444-000000000201',
    'ea444444-4444-4444-8444-000000000301', 'dealer/generated/a.pdf', 'contrato_venta_vehiculo-a.pdf',
    'application/pdf', 10, repeat('d', 64), '{"vin":"VIN-A"}'::jsonb
  )$$,
  'an approved template version creates an artifact'
);
select is(
  (select version_no from public.sale_document_artifacts where request_id = 'ea444444-4444-4444-8444-000000000301'),
  1,
  'the first artifact uses version 1'
);
select is(
  public.create_sale_document_artifact(
    'ea444444-4444-4444-8444-000000000001', 'ea444444-4444-4444-8444-000000000011',
    'ea444444-4444-4444-8444-000000000051', 'contrato_venta_vehiculo', 'ea444444-4444-4444-8444-000000000201',
    'ea444444-4444-4444-8444-000000000301', 'dealer/generated/otra-ruta.pdf', 'otro.pdf',
    'application/pdf', 11, repeat('e', 64), '{"vin":"VIN-B"}'::jsonb
  ),
  (select id from public.sale_document_artifacts where request_id = 'ea444444-4444-4444-8444-000000000301'),
  'repeating the request returns the existing artifact'
);
select lives_ok(
  $$select public.create_sale_document_artifact(
    'ea444444-4444-4444-8444-000000000001', 'ea444444-4444-4444-8444-000000000011',
    'ea444444-4444-4444-8444-000000000051', 'contrato_venta_vehiculo', 'ea444444-4444-4444-8444-000000000201',
    'ea444444-4444-4444-8444-000000000302', 'dealer/generated/b.pdf', 'contrato_venta_vehiculo-b.pdf',
    'application/pdf', 12, repeat('f', 64), '{"vin":"VIN-A"}'::jsonb
  )$$,
  'a new request creates a new artifact'
);
select is(
  (select version_no from public.sale_document_artifacts where request_id = 'ea444444-4444-4444-8444-000000000302'),
  2,
  'a new request increments the artifact version'
);

select throws_ok(
  $$select public.create_sale_document_artifact(
    'ea444444-4444-4444-8444-000000000001', 'ea444444-4444-4444-8444-000000000011',
    'ea444444-4444-4444-8444-000000000051', 'contrato_venta_vehiculo', 'ea444444-4444-4444-8444-000000000203',
    'ea444444-4444-4444-8444-000000000303', 'dealer/generated/draft.pdf', 'draft.pdf',
    'application/pdf', 12, repeat('1', 64), '{}'::jsonb
  )$$,
  '23514', null,
  'a draft template version cannot generate artifacts'
);
select throws_ok(
  $$select public.create_sale_document_artifact(
    'ea444444-4444-4444-8444-000000000001', 'ea444444-4444-4444-8444-000000000011',
    'ea444444-4444-4444-8444-000000000051', 'contrato_venta_vehiculo', 'ea555555-5555-4555-8555-000000000202',
    'ea444444-4444-4444-8444-000000000304', 'dealer/generated/cross.pdf', 'cross.pdf',
    'application/pdf', 12, repeat('2', 64), '{}'::jsonb
  )$$,
  '22023', null,
  'a template version from another dealer is rejected'
);
select throws_ok(
  $$select public.create_sale_document_artifact(
    'ea444444-4444-4444-8444-000000000001', 'ea555555-5555-4555-8555-000000000012',
    'ea444444-4444-4444-8444-000000000051', 'contrato_venta_vehiculo', 'ea444444-4444-4444-8444-000000000201',
    'ea444444-4444-4444-8444-000000000305', 'dealer/generated/actor.pdf', 'actor.pdf',
    'application/pdf', 12, repeat('3', 64), '{}'::jsonb
  )$$,
  '42501', null,
  'an actor from another dealer cannot generate artifacts'
);

reset role;
select throws_ok(
  $$update public.sale_document_artifacts set file_path = 'dealer/generated/alterado.pdf'
    where request_id = 'ea444444-4444-4444-8444-000000000301'$$,
  '23514', null,
  'an issued artifact cannot be edited'
);
select throws_ok(
  $$delete from public.sale_document_artifacts
    where request_id = 'ea444444-4444-4444-8444-000000000301'$$,
  '23514', null,
  'an issued artifact cannot be deleted'
);

-- Global template artifact generation, cross-dealer isolation, and historical preservation.
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into public.document_templates (id, dealer_id, scope, code, name, document_type, family, status)
values (
  'ea888888-8888-4888-8888-000000000101', null, 'global',
  'cuadre_operacion_test_global', 'Cuadre Global', 'cuadre_cierre', 'cuadre_cierre', 'active'
);

insert into public.document_template_versions (
  id, dealer_id, template_id, version_no, status, file_path, file_name, mime, size, sha256,
  approved_at, approved_by, effective_from
) values
  ('ea888888-8888-4888-8888-000000000201', null,
   'ea888888-8888-4888-8888-000000000101', 1, 'approved', 'global/templates/cuadre-v1.md',
   'cuadre-v1.md', 'text/plain', 100, repeat('4', 64), now(),
   'ea999999-9999-4999-8999-000000000099', current_date - 1),
  ('ea888888-8888-4888-8888-000000000202', null,
   'ea888888-8888-4888-8888-000000000101', 2, 'draft', 'global/templates/cuadre-v2.md',
   'cuadre-v2.md', 'text/plain', 120, repeat('5', 64), null, null, null);

select lives_ok(
  $$select public.create_sale_document_artifact(
    'ea444444-4444-4444-8444-000000000001', 'ea444444-4444-4444-8444-000000000011',
    'ea444444-4444-4444-8444-000000000051', 'cuadre_operacion_test_global', 'ea888888-8888-4888-8888-000000000201',
    'ea888888-8888-4888-8888-000000000301', 'dealer-a/generated/cuadre.pdf', 'cuadre.pdf',
    'application/pdf', 50, repeat('6', 64), '{"sale_price":"900000"}'::jsonb
  )$$,
  'dealer can generate an artifact from an active global template'
);

select lives_ok(
  $$select public.admin_approve_global_template_version(
    'ea888888-8888-4888-8888-000000000202',
    'ea999999-9999-4999-8999-000000000099',
    current_date
  )$$,
  'approving global v2 retires global v1'
);

select is(
  (select template_version_id from public.sale_document_artifacts where request_id = 'ea888888-8888-4888-8888-000000000301'),
  'ea888888-8888-4888-8888-000000000201'::uuid,
  'historical artifact retains reference to retired global v1'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"ea555555-5555-4555-8555-000000000012"}', true);
select is(
  (select count(*)::int from public.sale_document_artifacts where request_id = 'ea888888-8888-4888-8888-000000000301'),
  0,
  'dealer B cannot read artifacts issued by dealer A using a global template'
);

select * from finish();
rollback;
