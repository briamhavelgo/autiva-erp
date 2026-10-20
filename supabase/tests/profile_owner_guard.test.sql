create extension if not exists pgtap with schema extensions;

begin;
select plan(4);

insert into public.dealers (id, name, slug, status)
values ('cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'Owner guard tenant', 'owner-guard-tenant', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2', 'authenticated', 'authenticated', 'owner-guard-owner@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Guard Owner"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3', 'authenticated', 'authenticated', 'owner-guard-admin@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Guard Admin"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', role = 'owner', full_name = 'Guard Owner' where id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2';
update public.profiles set dealer_id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', role = 'admin', full_name = 'Guard Admin' where id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3';
select set_config('autiva.bypass_profile_trigger', 'false', true);

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3', 'role', 'authenticated')::text, true);
select throws_ok(
  $$update public.profiles set role = 'owner' where id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3'$$,
  '42501', null, 'an admin cannot promote themselves to owner'
);
select throws_ok(
  $$update public.profiles set role = 'viewer' where id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2'$$,
  '42501', null, 'an admin cannot demote the current owner'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2', 'role', 'authenticated')::text, true);
select lives_ok(
  $$update public.profiles set full_name = 'Guard Owner Renamed' where id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2'$$,
  'the owner can still edit their own non-sensitive profile'
);
select is(
  (select full_name from public.profiles where id = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2'),
  'Guard Owner Renamed',
  'the owner profile update is persisted'
);
reset role;

select * from finish();
rollback;
