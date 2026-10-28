create extension if not exists pgtap with schema extensions;

begin;
select plan(20);

insert into public.dealers (id, name, slug, status)
values
  ('cccccccc-cccc-4ccc-8ccc-000000000001', 'Security A', 'security-a', 'active'),
  ('cccccccc-cccc-4ccc-8ccc-000000000002', 'Security B', 'security-b', 'suspended');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'cccccccc-cccc-4ccc-8ccc-000000000010', 'authenticated', 'authenticated', 'security-owner-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Security Owner A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'cccccccc-cccc-4ccc-8ccc-000000000011', 'authenticated', 'authenticated', 'security-mechanic-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Security Mechanic A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'cccccccc-cccc-4ccc-8ccc-000000000012', 'authenticated', 'authenticated', 'security-inactive-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Security Inactive A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'cccccccc-cccc-4ccc-8ccc-000000000013', 'authenticated', 'authenticated', 'security-owner-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Security Owner B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'cccccccc-cccc-4ccc-8ccc-000000000001', role = 'owner'
where id = 'cccccccc-cccc-4ccc-8ccc-000000000010';
update public.profiles set dealer_id = 'cccccccc-cccc-4ccc-8ccc-000000000001', role = 'mechanic'
where id = 'cccccccc-cccc-4ccc-8ccc-000000000011';
update public.profiles set dealer_id = 'cccccccc-cccc-4ccc-8ccc-000000000001', role = 'sales', is_active = false
where id = 'cccccccc-cccc-4ccc-8ccc-000000000012';
update public.profiles set dealer_id = 'cccccccc-cccc-4ccc-8ccc-000000000002', role = 'owner'
where id = 'cccccccc-cccc-4ccc-8ccc-000000000013';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model)
values (
  'cccccccc-cccc-4ccc-8ccc-000000000020',
  'cccccccc-cccc-4ccc-8ccc-000000000001',
  'SEC-1', 'VINSECA000000001', 'Toyota', 'Corolla'
);

select ok(
  not has_table_privilege('authenticated', 'public.profiles', 'insert'),
  'authenticated cannot insert profiles directly'
);
select ok(
  not has_table_privilege('authenticated', 'public.profiles', 'delete'),
  'authenticated cannot delete profiles directly'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'cccccccc-cccc-4ccc-8ccc-000000000010', true);

select is(
  public.current_dealer_id(),
  'cccccccc-cccc-4ccc-8ccc-000000000001'::uuid,
  'active owner resolves its dealer'
);
select is(
  (select count(*) from public.dealers),
  1::bigint,
  'active owner sees only its dealer'
);
select is(
  (select count(*) from public.vehicles),
  1::bigint,
  'active owner sees dealer vehicles'
);
with updated as (
  update public.vehicles set status = 'reserved'
  where id = 'cccccccc-cccc-4ccc-8ccc-000000000020'
  returning id
)
select is((select count(*) from updated), 1::bigint, 'owner can update inventory');
select throws_ok(
  $$delete from public.profiles where id = 'cccccccc-cccc-4ccc-8ccc-000000000010'$$,
  '42501', null, 'deleting a profile is denied at the table level'
);
select throws_ok(
  $$insert into public.profiles (id, full_name) values ('cccccccc-cccc-4ccc-8ccc-000000000099', 'Fake')$$,
  '42501', null, 'inserting a profile is denied at the table level'
);

select set_config('request.jwt.claim.sub', 'cccccccc-cccc-4ccc-8ccc-000000000011', true);

select is(
  public.current_dealer_id(),
  'cccccccc-cccc-4ccc-8ccc-000000000001'::uuid,
  'active mechanic resolves its dealer'
);
select is(
  (select count(*) from public.vehicles),
  1::bigint,
  'active mechanic keeps read access'
);
select throws_ok(
  $$insert into public.vehicles (dealer_id, stock_no, vin, make, model)
    values ('cccccccc-cccc-4ccc-8ccc-000000000001', 'SEC-2', 'VINMECH000000002', 'Toyota', 'Yaris')$$,
  '42501', null, 'mechanic cannot write inventory'
);

select set_config('request.jwt.claim.sub', 'cccccccc-cccc-4ccc-8ccc-000000000012', true);

select is(public.current_dealer_id(), null::uuid, 'inactive profile resolves no dealer');
select is(public.has_role(array['sales']), false, 'inactive profile has no roles');
select is((select count(*) from public.vehicles), 0::bigint, 'inactive profile cannot read tenant data');
with updated as (
  update public.vehicles set status = 'sold'
  where id = 'cccccccc-cccc-4ccc-8ccc-000000000020'
  returning id
)
select is((select count(*) from updated), 0::bigint, 'inactive profile cannot write tenant data');
select is((select count(*) from public.dealers), 1::bigint, 'inactive profile still sees its dealer');

select set_config('request.jwt.claim.sub', 'cccccccc-cccc-4ccc-8ccc-000000000013', true);

select is(public.current_dealer_id(), null::uuid, 'suspended dealer resolves no active dealer');
select is((select count(*) from public.vehicles), 0::bigint, 'suspended dealer cannot read tenant data');
select is((select count(*) from public.dealers), 1::bigint, 'suspended dealer still sees its dealer row');
select is(public.has_role(array['owner']), false, 'suspended dealer has no roles');

select * from finish();
rollback;
