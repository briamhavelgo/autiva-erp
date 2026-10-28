create extension if not exists pgtap with schema extensions;

begin;
select plan(8);

insert into public.dealers (id, name, slug, plan, status)
values ('eeeeeeee-eeee-4eee-8eee-000000000001', 'License Tenant', 'license-tenant', 'starter', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  (
    '00000000-0000-0000-0000-000000000000',
    'eeeeeeee-eeee-4eee-8eee-000000000010',
    'authenticated', 'authenticated', 'license-superadmin@example.test', '',
    now(), '', '', '', '', '', '', '',
    '{"provider":"email","providers":["email"],"superadmin":true}',
    '{"full_name":"License Superadmin"}', now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    'eeeeeeee-eeee-4eee-8eee-000000000011',
    'authenticated', 'authenticated', 'license-owner@example.test', '',
    now(), '', '', '', '', '', '', '',
    '{"provider":"email","providers":["email"]}',
    '{"full_name":"License Owner"}', now(), now()
  );

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'eeeeeeee-eeee-4eee-8eee-000000000001', role = 'owner'
where id = 'eeeeeeee-eeee-4eee-8eee-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

select is(
  (select license_exempt from public.dealers where id = 'eeeeeeee-eeee-4eee-8eee-000000000001'),
  false,
  'dealer starts billable'
);

set local role authenticated;

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub', 'eeeeeeee-eeee-4eee-8eee-000000000011',
    'role', 'authenticated',
    'app_metadata', json_build_object('superadmin', false)
  )::text,
  true
);

select throws_ok(
  $$update public.dealers set license_exempt = true
    where id = 'eeeeeeee-eeee-4eee-8eee-000000000001'$$,
  '42501', null, 'owner cannot self-exempt the license'
);

update public.dealers
set name = 'License Tenant Renamed'
where id = 'eeeeeeee-eeee-4eee-8eee-000000000001';
select is(
  (select name from public.dealers where id = 'eeeeeeee-eeee-4eee-8eee-000000000001'),
  'License Tenant Renamed',
  'owner can still edit non-sensitive dealer fields'
);

select throws_ok(
  $$select public.admin_update_dealer(
    'eeeeeeee-eeee-4eee-8eee-000000000001', null, null, null, true
  )$$,
  'P0001', null, 'owner cannot call the superadmin RPC'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub', 'eeeeeeee-eeee-4eee-8eee-000000000010',
    'role', 'authenticated',
    'app_metadata', json_build_object('superadmin', true)
  )::text,
  true
);

select public.admin_update_dealer(
  'eeeeeeee-eeee-4eee-8eee-000000000001', 'pro', 'active', null, true
);
select is(
  (select license_exempt from public.dealers where id = 'eeeeeeee-eeee-4eee-8eee-000000000001'),
  true,
  'superadmin can exempt a dealer regardless of plan'
);
select is(
  (
    select (meta->>'license_exempt_new')::boolean
    from public.audit_logs
    where entity = 'dealers'
      and entity_id = 'eeeeeeee-eeee-4eee-8eee-000000000001'
    order by created_at desc
    limit 1
  ),
  true,
  'audit records the new exemption value'
);

select public.admin_update_dealer('eeeeeeee-eeee-4eee-8eee-000000000001', 'starter');
select is(
  (select license_exempt from public.dealers where id = 'eeeeeeee-eeee-4eee-8eee-000000000001'),
  true,
  'plan-only updates preserve the exemption'
);

select public.admin_update_dealer(
  'eeeeeeee-eeee-4eee-8eee-000000000001', null, null, null, false
);
select is(
  (select license_exempt from public.dealers where id = 'eeeeeeee-eeee-4eee-8eee-000000000001'),
  false,
  'superadmin can remove the exemption'
);

select * from finish();
rollback;
