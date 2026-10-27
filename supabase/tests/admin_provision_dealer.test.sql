create extension if not exists pgtap with schema extensions;

begin;
select plan(9);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  (
    '00000000-0000-0000-0000-000000000000',
    'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
    'authenticated', 'authenticated', 'provision-superadmin@example.test', '',
    now(), '', '', '', '', '', '', '',
    '{"provider":"email","providers":["email"],"superadmin":true}',
    '{"full_name":"Provision Superadmin"}', now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    'dddddddd-dddd-4ddd-8ddd-ddddddddddd2',
    'authenticated', 'authenticated', 'provision-owner@example.test', '',
    null, '', '', '', '', '', '', '',
    '{"provider":"email","providers":["email"]}',
    '{"full_name":"Provision Owner"}', now(), now()
  );

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
    'role', 'authenticated',
    'app_metadata', json_build_object('superadmin', true)
  )::text,
  true
);

create temporary table qa_provision as
select public.admin_provision_dealer(
  'provision-new-owner@example.test',
  'Provision Tenant',
  'provision-tenant',
  'pro'
) as res;

select isnt((select res->>'token' from qa_provision), null, 'creates an owner invitation token');
select is(
  (select res->>'email' from qa_provision),
  'provision-new-owner@example.test',
  'returns the invited owner email'
);
select is(
  (
    select count(*)::int
    from public.dealer_invitations
    where email = 'provision-new-owner@example.test'
      and role = 'owner'
      and status = 'pending'
  ),
  1,
  'creates a pending owner invitation'
);
select is(
  (
    select count(*)::int
    from public.ncf_sequences s
    join public.dealers d on d.id = s.dealer_id
    where d.slug = 'provision-tenant'
  ),
  4,
  'creates the four NCF sequences'
);
select is(
  (select setup_completed_at from public.dealers where slug = 'provision-tenant'),
  null::timestamptz,
  'provisioned dealers start with setup pending'
);

select public.accept_dealer_invitation(
  (select res->>'token' from qa_provision),
  'Provision Owner',
  'Password123!',
  '8095550000'
);

reset role;

select is(
  (
    select p.role::text
    from public.profiles p
    join auth.users u on u.id = p.id
    where u.email = 'provision-new-owner@example.test'
  ),
  'owner',
  'assigns the owner role on acceptance'
);
select is(
  (
    select u.email_confirmed_at is not null
    from auth.users u
    where u.email = 'provision-new-owner@example.test'
  ),
  true,
  'creates the invited email confirmed'
);
select is(
  (select setup_completed_at from public.dealers where slug = 'provision-tenant'),
  null::timestamptz,
  'accepting the invitation does not complete the setup'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2',
    'role', 'authenticated',
    'app_metadata', json_build_object()
  )::text,
  true
);
select throws_ok(
  $$select public.admin_provision_dealer('another@example.test', 'Another Tenant', 'another-tenant', 'starter')$$,
  'P0001',
  'superadmin required',
  'rejects non-superadmin callers'
);

reset role;
select * from finish();
rollback;
