create extension if not exists pgtap with schema extensions;

begin;
select plan(5);

insert into public.dealers (id, name, slug, status)
values ('eeeeeeee-eeee-4eee-8eee-000000000021', 'Consignment status test', 'consignment-status-test', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  'eeeeeeee-eeee-4eee-8eee-000000000022',
  'authenticated', 'authenticated', 'consignment-status-owner@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Consignment Status Owner"}', now(), now()
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'eeeeeeee-eeee-4eee-8eee-000000000021', role = 'owner'
where id = 'eeeeeeee-eeee-4eee-8eee-000000000022';

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status)
values (
  'eeeeeeee-eeee-4eee-8eee-000000000023',
  'eeeeeeee-eeee-4eee-8eee-000000000021',
  'CON-0001', 'CONSIGNMENTSTATUS01', 'Toyota', 'Corolla', 'available'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000022', true);

insert into public.consignments (dealer_id, vehicle_id, owner_name)
values ('eeeeeeee-eeee-4eee-8eee-000000000021', 'eeeeeeee-eeee-4eee-8eee-000000000023', 'Propietario de prueba');
select is(
  (select status::text from public.vehicles where id = 'eeeeeeee-eeee-4eee-8eee-000000000023'),
  'consigned',
  'a new consignment marks its vehicle as consigned'
);

update public.consignments
set status = 'sold'
where vehicle_id = 'eeeeeeee-eeee-4eee-8eee-000000000023';
select is(
  (select status::text from public.vehicles where id = 'eeeeeeee-eeee-4eee-8eee-000000000023'),
  'sold',
  'a sold consignment marks its vehicle as sold'
);

update public.consignments
set status = 'returned'
where vehicle_id = 'eeeeeeee-eeee-4eee-8eee-000000000023';
select is(
  (select status::text from public.vehicles where id = 'eeeeeeee-eeee-4eee-8eee-000000000023'),
  'returned',
  'a returned consignment marks its vehicle as returned'
);

update public.consignments
set status = 'in'
where vehicle_id = 'eeeeeeee-eeee-4eee-8eee-000000000023';
select is(
  (select status::text from public.vehicles where id = 'eeeeeeee-eeee-4eee-8eee-000000000023'),
  'consigned',
  'returning a consignment to in restores the consigned vehicle status'
);

select ok(
  not has_function_privilege('anon', 'public.sync_consignment_vehicle_status()', 'execute'),
  'anonymous users cannot invoke the consignment trigger function'
);

reset role;
select * from finish();
rollback;
