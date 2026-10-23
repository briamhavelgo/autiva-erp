create extension if not exists pgtap with schema extensions;

begin;
select plan(4);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  (
    '00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-4fff-8fff-000000000001',
    'authenticated', 'authenticated', 'setup-self@example.test', '', now(),
    '', '', '', '', '', '', '',
    '{"provider":"email","providers":["email"]}', '{"full_name":"Setup Owner"}', now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-4fff-8fff-000000000002',
    'authenticated', 'authenticated', 'setup-other@example.test', '', now(),
    '', '', '', '', '', '', '',
    '{"provider":"email","providers":["email"]}', '{"full_name":"Setup Other"}', now(), now()
  );

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', 'ffffffff-ffff-4fff-8fff-000000000001', 'role', 'authenticated')::text,
  true
);

select public.create_dealer(
  'Setup Tenant',
  'setup-tenant',
  'Setup Tenant SRL',
  'rnc',
  '131123456',
  '8095550100',
  'setup@example.test',
  'Av. Principal #1, Santo Domingo',
  null,
  '#10b981'
);

reset role;

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', 'ffffffff-ffff-4fff-8fff-000000000002', 'role', 'authenticated')::text,
  true
);
select public.create_dealer('Pending Tenant', 'pending-tenant');
reset role;

select is(
  (select setup_completed_at from public.dealers where slug = 'pending-tenant'),
  null::timestamptz,
  'creating a dealer without fiscal data leaves setup pending'
);

select is(
  (select setup_completed_at is not null from public.dealers where slug = 'setup-tenant'),
  true,
  'the self-service create_dealer form completes the setup'
);
select is(
  (select legal_name from public.dealers where slug = 'setup-tenant'),
  'Setup Tenant SRL',
  'create_dealer stores the legal name'
);
select is(
  (select issuer_document from public.dealers where slug = 'setup-tenant'),
  '131123456',
  'create_dealer stores the issuer document'
);

select * from finish();
rollback;
