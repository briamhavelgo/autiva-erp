create extension if not exists pgtap with schema extensions;

begin;
select plan(15);

insert into public.dealers (id, name, slug, status)
values
  ('ffffffff-ffff-4fff-8fff-000000000001', 'Notif test A', 'notif-test-a', 'active'),
  ('ffffffff-ffff-4fff-8fff-000000000003', 'Notif test B', 'notif-test-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-4fff-8fff-000000000002', 'authenticated', 'authenticated', 'notif-owner-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Notif Owner A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-4fff-8fff-000000000004', 'authenticated', 'authenticated', 'notif-finance-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Notif Finance A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-4fff-8fff-000000000005', 'authenticated', 'authenticated', 'notif-owner-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Notif Owner B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'ffffffff-ffff-4fff-8fff-000000000001', role = 'owner'
where id = 'ffffffff-ffff-4fff-8fff-000000000002';
update public.profiles set dealer_id = 'ffffffff-ffff-4fff-8fff-000000000001', role = 'finance'
where id = 'ffffffff-ffff-4fff-8fff-000000000004';
update public.profiles set dealer_id = 'ffffffff-ffff-4fff-8fff-000000000003', role = 'owner'
where id = 'ffffffff-ffff-4fff-8fff-000000000005';

insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name, total)
values (
  'ffffffff-ffff-4fff-8fff-000000000010',
  'ffffffff-ffff-4fff-8fff-000000000001',
  'INV-NOTIF-1', 'B02', 'B02NOTIF00000001', 'Cliente Notif', 1000
);

insert into public.leads (dealer_id, name, source)
values ('ffffffff-ffff-4fff-8fff-000000000001', 'Lead Notif', 'walkin');

insert into public.ecf_transmissions (id, dealer_id, invoice_id, encf, status)
values (
  'ffffffff-ffff-4fff-8fff-000000000011',
  'ffffffff-ffff-4fff-8fff-000000000001',
  'ffffffff-ffff-4fff-8fff-000000000010',
  'E310000000001', 'pending'
);
update public.ecf_transmissions set status = 'error'
where id = 'ffffffff-ffff-4fff-8fff-000000000011';

insert into public.dealer_invitations (id, dealer_id, email, token)
values (
  'ffffffff-ffff-4fff-8fff-000000000012',
  'ffffffff-ffff-4fff-8fff-000000000001',
  'notif-invited@example.test', 'notif-token-1'
);
update public.dealer_invitations set status = 'accepted', accepted_at = now()
where id = 'ffffffff-ffff-4fff-8fff-000000000012';

select ok((select relrowsecurity from pg_class where oid = 'public.notifications'::regclass), 'notifications has RLS');
select ok(has_table_privilege('authenticated', 'public.notifications', 'select'), 'authenticated can read notifications through tenant RLS');
select ok(not has_table_privilege('anon', 'public.notifications', 'select'), 'anonymous users cannot read notifications');
select is((select count(*) from public.notifications where type = 'invoice_issued'), 1::bigint, 'invoice trigger creates a notification');
select is(
  (select link from public.notifications where type = 'invoice_issued'),
  '/invoices/ffffffff-ffff-4fff-8fff-000000000010',
  'invoice notification links to the invoice'
);
select throws_ok(
  $$insert into public.notifications (dealer_id, type, title, dedupe_key)
    values ('ffffffff-ffff-4fff-8fff-000000000001', 'invoice_issued', 'Duplicada', 'invoice:ffffffff-ffff-4fff-8fff-000000000010')$$,
  '23505', null, 'dedupe_key prevents duplicated notifications'
);
select is((select count(*) from public.notifications where type = 'lead_new' and app = 'crm' and dealer_id = 'ffffffff-ffff-4fff-8fff-000000000001'), 1::bigint, 'lead trigger creates a CRM notification');
select is((select count(*) from public.notifications where type = 'ecf_failed'), 1::bigint, 'e-CF failure trigger creates a notification');
select is((select count(*) from public.notifications where type = 'member_joined'), 1::bigint, 'accepted invitation trigger creates a notification');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'ffffffff-ffff-4fff-8fff-000000000002', true);
select is((select count(*) from public.notifications), 4::bigint, 'owner A sees the four notifications of its dealer');
select throws_ok(
  $$insert into public.notifications (dealer_id, type, title) values ('ffffffff-ffff-4fff-8fff-000000000001', 'manual', 'Manual')$$,
  '42501', null, 'authenticated users cannot insert notifications directly'
);

select set_config('request.jwt.claim.sub', 'ffffffff-ffff-4fff-8fff-000000000005', true);
select is((select count(*) from public.notifications), 0::bigint, 'owner B cannot see dealer A notifications');

select set_config('request.jwt.claim.sub', 'ffffffff-ffff-4fff-8fff-000000000004', true);
select is((select count(*) from public.notifications), 0::bigint, 'finance role cannot see owner notifications');
update public.notifications set read_at = now();
reset role;
select is(
  (select count(*) from public.notifications where dealer_id = 'ffffffff-ffff-4fff-8fff-000000000001' and read_at is not null),
  0::bigint,
  'finance cannot mark owner notifications as read'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'ffffffff-ffff-4fff-8fff-000000000002', true);
update public.notifications set read_at = now();
reset role;
select is(
  (select count(*) from public.notifications where dealer_id = 'ffffffff-ffff-4fff-8fff-000000000001' and read_at is not null),
  4::bigint,
  'owner can mark its notifications as read'
);

select * from finish();
rollback;
