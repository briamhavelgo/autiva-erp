create extension if not exists pgtap with schema extensions;

begin;
select plan(17);

insert into public.dealers (id, name, slug, status)
values
  ('f9444444-4444-4444-8444-000000000001', 'Templates A', 'templates-a', 'active'),
  ('f9555555-5555-4555-8555-000000000002', 'Templates B', 'templates-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  (
    '00000000-0000-0000-0000-000000000000',
    'f9444444-4444-4444-8444-000000000011',
    'authenticated', 'authenticated', 'templates-owner@example.test', '', now(),
    '', '', '', '', '', '', '',
    '{"provider":"email","providers":["email"]}', '{"full_name":"Templates Owner"}', now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    'f9666666-6666-4666-8666-000000000099',
    'authenticated', 'authenticated', 'templates-superadmin@example.test', '', now(),
    '', '', '', '', '', '', '',
    '{"provider":"email","providers":["email"],"superadmin":true}', '{"full_name":"Global SuperAdmin"}', now(), now()
  );
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f9444444-4444-4444-8444-000000000001', role = 'owner'
where id = 'f9444444-4444-4444-8444-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.document_templates (id, dealer_id, code, name, document_type)
values ('f9444444-4444-4444-8444-000000000101', 'f9444444-4444-4444-8444-000000000001', 'contrato', 'Contrato de compraventa', 'contrato');

insert into public.document_template_versions (
  id, dealer_id, template_id, version_no, file_path, file_name, mime, size, sha256
) values (
  'f9444444-4444-4444-8444-000000000201', 'f9444444-4444-4444-8444-000000000001',
  'f9444444-4444-4444-8444-000000000101', 1, 'dealer/templates/doc.pdf', 'contrato.pdf',
  'application/pdf', 100, repeat('a', 64)
);

select has_table('public', 'document_templates', 'document templates table exists');
select has_table('public', 'document_template_versions', 'document template versions table exists');
select ok(
  not has_table_privilege('authenticated', 'public.document_template_versions', 'INSERT'),
  'authenticated users cannot insert versions directly'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select lives_ok(
  $$select public.approve_document_template_version(
    'f9444444-4444-4444-8444-000000000201',
    'f9444444-4444-4444-8444-000000000001',
    'f9444444-4444-4444-8444-000000000011',
    '2026-06-01'
  )$$,
  'a draft version can be approved atomically'
);
select is(
  (select status from public.document_template_versions where id = 'f9444444-4444-4444-8444-000000000201'),
  'approved',
  'the approved version persists its status'
);
select is(
  (select status from public.document_templates where id = 'f9444444-4444-4444-8444-000000000101'),
  'active',
  'the template becomes active after approval'
);

insert into public.document_template_versions (
  id, dealer_id, template_id, version_no, file_path, file_name, sha256
) values (
  'f9444444-4444-4444-8444-000000000202', 'f9444444-4444-4444-8444-000000000001',
  'f9444444-4444-4444-8444-000000000101', 2, 'dealer/templates/doc-v2.pdf', 'contrato-v2.pdf', repeat('b', 64)
);
select lives_ok(
  $$select public.approve_document_template_version(
    'f9444444-4444-4444-8444-000000000202',
    'f9444444-4444-4444-8444-000000000001',
    'f9444444-4444-4444-8444-000000000011',
    '2026-07-01'
  )$$,
  'a new approved version retires the previous one'
);
select is(
  (select status from public.document_template_versions where id = 'f9444444-4444-4444-8444-000000000201'),
  'retired',
  'the previous approved version is retired'
);

select throws_ok(
  $$update public.document_template_versions set file_path = 'dealer/templates/alterado.pdf'
    where id = 'f9444444-4444-4444-8444-000000000202'$$,
  '23514', null,
  'an approved version cannot be edited'
);
select throws_ok(
  $$insert into public.document_template_versions (dealer_id, template_id, version_no, file_path, file_name, sha256)
    values ('f9555555-5555-4555-8555-000000000002', 'f9444444-4444-4444-8444-000000000101',
            3, 'otro/doc.pdf', 'otro.pdf', repeat('c', 64))$$,
  '23503', null,
  'a version cannot link another dealer template'
);

select throws_ok(
  $$insert into public.document_template_versions (
      dealer_id, template_id, version_no, file_path, file_name, sha256, required_phase
    ) values (
      'f9444444-4444-4444-8444-000000000001', 'f9444444-4444-4444-8444-000000000101',
      3, 'dealer/templates/doc-bad-phase.pdf', 'contrato-bad.pdf', repeat('d', 64), 'invalid_phase'
    )$$,
  '23514', null,
  'invalid required_phase is rejected'
);

insert into public.document_template_versions (
  id, dealer_id, template_id, version_no, file_path, file_name, sha256,
  custodian, modality, required_phase, signers, annexes, approval_evidence
) values (
  'f9444444-4444-4444-8444-000000000203', 'f9444444-4444-4444-8444-000000000001',
  'f9444444-4444-4444-8444-000000000101', 3, 'dealer/templates/doc-v3.pdf', 'contrato-v3.pdf', repeat('e', 64),
  'Operaciones', 'contado', 'before_confirm', '["Comprador", "Dealer"]'::jsonb, '["Cédula"]'::jsonb, 'Acta legal 2026-11-16'
);

select is(
  (select custodian || '|' || modality || '|' || required_phase || '|' || approval_evidence
   from public.document_template_versions where id = 'f9444444-4444-4444-8444-000000000203'),
  'Operaciones|contado|before_confirm|Acta legal 2026-11-16',
  'ficha metadata fields persist on draft version'
);

select public.approve_document_template_version(
  'f9444444-4444-4444-8444-000000000203',
  'f9444444-4444-4444-8444-000000000001',
  'f9444444-4444-4444-8444-000000000011',
  '2026-08-01'
);

select throws_ok(
  $$update public.document_template_versions set custodian = 'Otro'
    where id = 'f9444444-4444-4444-8444-000000000203'$$,
  '23514', null,
  'ficha metadata becomes immutable after approval'
);

insert into public.document_templates (id, dealer_id, scope, code, name, document_type, family, process_code)
values (
  'f9777777-7777-4777-8777-000000000301', null, 'global',
  'global_pagare_demo', 'Pagaré Global', 'pagares', 'pagares', 'financiamiento_interno'
);

insert into public.document_template_versions (
  id, dealer_id, template_id, version_no, file_path, file_name, sha256
) values (
  'f9777777-7777-4777-8777-000000000401', null,
  'f9777777-7777-4777-8777-000000000301', 1, 'global/templates/pagare.md', 'pagare-v1.md', repeat('f', 64)
);

select throws_ok(
  $$select public.admin_approve_global_template_version(
    'f9777777-7777-4777-8777-000000000401',
    'f9444444-4444-4444-8444-000000000011',
    '2026-09-01'
  )$$,
  '42501', null,
  'dealer owner cannot approve global template versions'
);

select lives_ok(
  $$select public.admin_approve_global_template_version(
    'f9777777-7777-4777-8777-000000000401',
    'f9666666-6666-4666-8666-000000000099',
    '2026-09-01'
  )$$,
  'superadmin can approve global template version'
);

select is(
  (select status from public.document_templates where id = 'f9777777-7777-4777-8777-000000000301'),
  'active',
  'global template becomes active after superadmin approval'
);

select lives_ok(
  $$select public.admin_retire_global_template_version(
    'f9777777-7777-4777-8777-000000000401',
    'f9666666-6666-4666-8666-000000000099'
  )$$,
  'superadmin can retire active global template version'
);

select * from finish();
rollback;
