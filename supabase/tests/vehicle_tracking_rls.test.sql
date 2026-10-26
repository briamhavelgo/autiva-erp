create extension if not exists pgtap with schema extensions;

begin;
select plan(12);

insert into public.dealers (id, name, slug, status)
values
  ('eeeeeeee-eeee-4eee-8eee-000000000001', 'Tracking test A', 'tracking-test-a', 'active'),
  ('eeeeeeee-eeee-4eee-8eee-000000000003', 'Tracking test B', 'tracking-test-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-eeee-4eee-8eee-000000000002', 'authenticated', 'authenticated', 'tracking-owner-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Tracking Owner A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-eeee-4eee-8eee-000000000004', 'authenticated', 'authenticated', 'tracking-viewer-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Tracking Viewer A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-eeee-4eee-8eee-000000000005', 'authenticated', 'authenticated', 'tracking-owner-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Tracking Owner B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'eeeeeeee-eeee-4eee-8eee-000000000001', role = 'owner'
where id = 'eeeeeeee-eeee-4eee-8eee-000000000002';
update public.profiles set dealer_id = 'eeeeeeee-eeee-4eee-8eee-000000000001', role = 'viewer'
where id = 'eeeeeeee-eeee-4eee-8eee-000000000004';
update public.profiles set dealer_id = 'eeeeeeee-eeee-4eee-8eee-000000000003', role = 'owner'
where id = 'eeeeeeee-eeee-4eee-8eee-000000000005';

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status)
values (
  'eeeeeeee-eeee-4eee-8eee-000000000010',
  'eeeeeeee-eeee-4eee-8eee-000000000001',
  'TRK-0001', 'TRACKINGTESTVIN01', 'Toyota', 'Corolla', 'in_transit'
);

insert into public.vehicle_tracking_events (vehicle_id, dealer_id, stage, occurred_at, reference)
values (
  'eeeeeeee-eeee-4eee-8eee-000000000010',
  'eeeeeeee-eeee-4eee-8eee-000000000001',
  'acquisition', '2026-10-01', 'PO-1'
);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.vehicle_tracking_events'::regclass),
  'vehicle_tracking_events has RLS'
);
select ok(
  has_table_privilege('authenticated', 'public.vehicle_tracking_events', 'select'),
  'authenticated can read tracking events through tenant RLS'
);
select ok(
  not has_table_privilege('anon', 'public.vehicle_tracking_events', 'select'),
  'anonymous users cannot read tracking events'
);
select throws_ok(
  $$insert into public.vehicle_tracking_events (vehicle_id, dealer_id, stage, occurred_at)
    values ('eeeeeeee-eeee-4eee-8eee-000000000010', 'eeeeeeee-eeee-4eee-8eee-000000000001', 'acquisition', '2026-10-02')$$,
  '23505', null, 'a vehicle cannot repeat a tracking stage'
);

set local role authenticated;

select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000002', true);
select is(
  (select count(*) from public.vehicle_tracking_events),
  1::bigint,
  'owner A sees the tracking events of its dealer'
);
insert into public.vehicle_tracking_events (vehicle_id, dealer_id, stage, occurred_at, reference)
values ('eeeeeeee-eeee-4eee-8eee-000000000010', 'eeeeeeee-eeee-4eee-8eee-000000000001', 'shipping', '2026-10-05', 'BL-001');
select is(
  (select count(*) from public.vehicle_tracking_events),
  2::bigint,
  'owner A can record a new stage'
);
update public.vehicle_tracking_events set notes = 'corregido'
where vehicle_id = 'eeeeeeee-eeee-4eee-8eee-000000000010' and stage = 'acquisition';
select is(
  (select notes from public.vehicle_tracking_events where stage = 'acquisition'),
  'corregido',
  'owner A can correct an existing stage'
);
delete from public.vehicle_tracking_events
where vehicle_id = 'eeeeeeee-eeee-4eee-8eee-000000000010' and stage = 'shipping';
select is(
  (select count(*) from public.vehicle_tracking_events),
  1::bigint,
  'owner A can delete a stage recorded by mistake'
);
select throws_ok(
  $$insert into public.vehicle_tracking_events (vehicle_id, dealer_id, stage, occurred_at)
    values ('eeeeeeee-eeee-4eee-8eee-000000000010', 'eeeeeeee-eeee-4eee-8eee-000000000003', 'customs', '2026-10-06')$$,
  '42501', null, 'owner A cannot record stages for another dealer'
);

select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000005', true);
select is(
  (select count(*) from public.vehicle_tracking_events),
  0::bigint,
  'owner B cannot see dealer A tracking events'
);

select set_config('request.jwt.claim.sub', 'eeeeeeee-eeee-4eee-8eee-000000000004', true);
select is(
  (select count(*) from public.vehicle_tracking_events),
  1::bigint,
  'viewer can read tracking events of its dealer'
);
select throws_ok(
  $$insert into public.vehicle_tracking_events (vehicle_id, dealer_id, stage, occurred_at)
    values ('eeeeeeee-eeee-4eee-8eee-000000000010', 'eeeeeeee-eeee-4eee-8eee-000000000001', 'inspection', '2026-10-07')$$,
  '42501', null, 'viewer cannot record tracking stages'
);

reset role;
select * from finish();
rollback;
