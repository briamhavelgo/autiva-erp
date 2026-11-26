create extension if not exists pgtap with schema extensions;

begin;
select plan(17);

insert into public.dealers (id, name, slug, status, plan)
values
  ('ffffffff-ffff-4fff-8fff-000000000001', 'Notif test A', 'notif-test-a', 'active', 'pro'),
  ('ffffffff-ffff-4fff-8fff-000000000003', 'Notif test B', 'notif-test-b', 'active', 'pro');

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
  'INV-NOTIF-1', 'B02', 'E310000000001', 'Cliente Notif', 1000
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

insert into public.ecf_annulments (
  id, dealer_id, invoice_id, transmission_id, encf, ecf_type, reason,
  recipient_not_sent_confirmed, request_xml, request_sha256, created_by
) values (
  'ffffffff-ffff-4fff-8fff-000000000017',
  'ffffffff-ffff-4fff-8fff-000000000001',
  'ffffffff-ffff-4fff-8fff-000000000010',
  'ffffffff-ffff-4fff-8fff-000000000011',
  'E310000000001', 'E31', 'Solicitud de prueba para alerta ANECF', true,
  '<ANECF/>', encode(extensions.digest(convert_to('<ANECF/>', 'UTF8'), 'sha256'), 'hex'),
  'ffffffff-ffff-4fff-8fff-000000000002'
);
update public.ecf_annulments
set status = 'sending', attempts = 1, sent_at = now()
where id = 'ffffffff-ffff-4fff-8fff-000000000017';
update public.ecf_annulments
set status = 'unknown', error = 'resultado incierto de prueba'
where id = 'ffffffff-ffff-4fff-8fff-000000000017';
update public.ecf_transmissions
set status = 'annulment_unknown'
where id = 'ffffffff-ffff-4fff-8fff-000000000011';

insert into public.ecf_adjustments (
  id, dealer_id, original_invoice_id, ecf_type, modification_code, reason,
  status, amount, itbis, total, idempotency_key
) values (
  'ffffffff-ffff-4fff-8fff-000000000018',
  'ffffffff-ffff-4fff-8fff-000000000001',
  'ffffffff-ffff-4fff-8fff-000000000010',
  'E34', '3', 'Ajuste de prueba para alerta', 'draft', 0, 0, 0, 'notif-adjustment-1'
);
update public.ecf_adjustments
set status = 'unknown'
where id = 'ffffffff-ffff-4fff-8fff-000000000018';

insert into public.sale_orders (id, dealer_id, order_no, sale_price)
values (
  'ffffffff-ffff-4fff-8fff-000000000019',
  'ffffffff-ffff-4fff-8fff-000000000001', 'ORD-NOTIF-RFCE', 1000
);
insert into public.invoices (id, dealer_id, invoice_no, order_id, ncf_type, ncf, customer_name, total)
values (
  'ffffffff-ffff-4fff-8fff-000000000020',
  'ffffffff-ffff-4fff-8fff-000000000001', 'INV-NOTIF-RFCE',
  'ffffffff-ffff-4fff-8fff-000000000019', 'B02', 'E320000000002', 'Cliente Notif RFCE', 1000
);
insert into public.ecf_transmissions (
  id, dealer_id, invoice_id, encf, status, signed_xml, content_sha256,
  dgii_response, response_received_at, response_sha256
)
values (
  'ffffffff-ffff-4fff-8fff-000000000021',
  'ffffffff-ffff-4fff-8fff-000000000001',
  'ffffffff-ffff-4fff-8fff-000000000020',
  'E320000000002', 'signed', '<SignedEcf/>',
  encode(extensions.digest(convert_to('<SignedEcf/>', 'UTF8'), 'sha256'), 'hex'),
  '{"codigo":0}'::jsonb, now(),
  encode(extensions.digest(convert_to('{"codigo":0}', 'UTF8'), 'sha256'), 'hex')
);
insert into public.ecf_rfce_transmissions (id, dealer_id, invoice_id, encf, status)
values (
  'ffffffff-ffff-4fff-8fff-000000000022',
  'ffffffff-ffff-4fff-8fff-000000000001',
  'ffffffff-ffff-4fff-8fff-000000000020',
  'E320000000002', 'pending'
);
update public.ecf_rfce_transmissions
set status = 'unknown'
where id = 'ffffffff-ffff-4fff-8fff-000000000022';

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
select is((select count(*) from public.notifications where dealer_id = 'ffffffff-ffff-4fff-8fff-000000000001' and type = 'invoice_issued'), 2::bigint, 'invoice trigger creates a notification');
select is(
  (select link from public.notifications where dealer_id = 'ffffffff-ffff-4fff-8fff-000000000001' and entity_id = 'ffffffff-ffff-4fff-8fff-000000000010' and type = 'invoice_issued'),
  '/invoices/ffffffff-ffff-4fff-8fff-000000000010',
  'invoice notification links to the invoice'
);
select throws_ok(
  $$insert into public.notifications (dealer_id, type, title, dedupe_key)
    values ('ffffffff-ffff-4fff-8fff-000000000001', 'invoice_issued', 'Duplicada', 'invoice:ffffffff-ffff-4fff-8fff-000000000010')$$,
  '23505', null, 'dedupe_key prevents duplicated notifications'
);
select is((select count(*) from public.notifications where type = 'lead_new' and app = 'crm' and dealer_id = 'ffffffff-ffff-4fff-8fff-000000000001'), 1::bigint, 'lead trigger creates a CRM notification');
select is((select count(*) from public.notifications where type = 'ecf_failed'), 4::bigint, 'e-CF, adjustment, RFCE, and ANECF failure triggers create notifications');
select is((select count(*) from public.notifications where dedupe_key = 'ecf-annulment:ffffffff-ffff-4fff-8fff-000000000010:unknown'), 1::bigint, 'ANECF uncertainty is deduplicated across operation and invoice status');
select ok(not exists (
  select 1 from public.notifications
  where type = 'ecf_failed'
    and (title like '%Cliente Notif%' or body like '%Cliente Notif%' or body like '%resultado incierto de prueba%')
), 'fiscal failure notifications do not expose customer names or raw DGII error details');
select is((select count(*) from public.notifications where type = 'member_joined'), 1::bigint, 'accepted invitation trigger creates a notification');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'ffffffff-ffff-4fff-8fff-000000000002', true);
select is((select count(*) from public.notifications), 8::bigint, 'owner A sees the notifications of its dealer');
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
  8::bigint,
  'owner can mark its notifications as read'
);

select * from finish();
rollback;
