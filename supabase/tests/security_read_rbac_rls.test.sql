create extension if not exists pgtap with schema extensions;

begin;
select plan(61);

select ok(not has_column_privilege('authenticated', 'public.vehicles', 'purchase_price', 'SELECT'), 'authenticated cannot read vehicle purchase price directly');
select ok(not has_column_privilege('authenticated', 'public.vehicles', 'purchase_currency', 'SELECT'), 'authenticated cannot read vehicle purchase currency directly');
select ok(has_column_privilege('service_role', 'public.vehicles', 'purchase_price', 'SELECT'), 'server-side service role can read vehicle purchase price');
select ok(has_column_privilege('service_role', 'public.vehicles', 'purchase_currency', 'SELECT'), 'server-side service role can read vehicle purchase currency');

insert into public.dealers (id, name, slug, status, plan)
values
  ('dddddddd-dddd-4ddd-8ddd-000000000001', 'Read RBAC A', 'read-rbac-a', 'active', 'pro'),
  ('dddddddd-dddd-4ddd-8ddd-000000000002', 'Read RBAC B', 'read-rbac-b', 'active', 'starter');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000010', 'authenticated', 'authenticated', 'read-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Read Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000011', 'authenticated', 'authenticated', 'read-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Read Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000012', 'authenticated', 'authenticated', 'read-mechanic@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Read Mechanic"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000013', 'authenticated', 'authenticated', 'read-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Read Viewer"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000014', 'authenticated', 'authenticated', 'read-owner-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Read Owner B"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000015', 'authenticated', 'authenticated', 'read-manager-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Read Manager B"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000016', 'authenticated', 'authenticated', 'read-superadmin@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Read SuperAdmin"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-000000000001', role = 'sales'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000010';
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-000000000001', role = 'finance'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000011';
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-000000000001', role = 'mechanic'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000012';
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-000000000001', role = 'viewer'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000013';
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-000000000002', role = 'owner'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000014';
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-000000000002', role = 'manager'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000015';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status, list_price, list_currency)
values
  ('dddddddd-dddd-4ddd-8ddd-000000000020', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'READ-A', 'VINREADA000000001', 'Toyota', 'Corolla', 'available', 100, 'DOP'),
  ('dddddddd-dddd-4ddd-8ddd-000000000021', 'dddddddd-dddd-4ddd-8ddd-000000000002', 'READ-B', 'VINREADB000000001', 'Honda', 'Civic', 'available', 200, 'DOP');

insert into public.bank_accounts (id, dealer_id, name)
values
  ('dddddddd-dddd-4ddd-8ddd-000000000030', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'Bank A'),
  ('dddddddd-dddd-4ddd-8ddd-000000000031', 'dddddddd-dddd-4ddd-8ddd-000000000002', 'Bank B');

insert into public.cash_boxes (id, dealer_id, name)
values
  ('dddddddd-dddd-4ddd-8ddd-000000000032', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'Cash A'),
  ('dddddddd-dddd-4ddd-8ddd-000000000033', 'dddddddd-dddd-4ddd-8ddd-000000000002', 'Cash B');

insert into public.transactions (id, dealer_id, bank_account_id, amount)
values
  ('dddddddd-dddd-4ddd-8ddd-000000000034', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'dddddddd-dddd-4ddd-8ddd-000000000030', 1),
  ('dddddddd-dddd-4ddd-8ddd-000000000035', 'dddddddd-dddd-4ddd-8ddd-000000000002', 'dddddddd-dddd-4ddd-8ddd-000000000031', 1);

insert into public.payments (id, dealer_id, amount)
values
  ('dddddddd-dddd-4ddd-8ddd-000000000036', 'dddddddd-dddd-4ddd-8ddd-000000000001', 1),
  ('dddddddd-dddd-4ddd-8ddd-000000000037', 'dddddddd-dddd-4ddd-8ddd-000000000002', 1);

insert into public.leads (id, dealer_id, name)
values
  ('dddddddd-dddd-4ddd-8ddd-000000000040', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'Lead A'),
  ('dddddddd-dddd-4ddd-8ddd-000000000041', 'dddddddd-dddd-4ddd-8ddd-000000000002', 'Lead B');

insert into public.customers (id, dealer_id, full_name)
values
  ('dddddddd-dddd-4ddd-8ddd-000000000060', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'Customer A'),
  ('dddddddd-dddd-4ddd-8ddd-000000000061', 'dddddddd-dddd-4ddd-8ddd-000000000002', 'Customer B');

insert into public.post_sale_claims (id, dealer_id, customer_id, category, description)
values
  ('dddddddd-dddd-4ddd-8ddd-000000000070', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'dddddddd-dddd-4ddd-8ddd-000000000060', 'service', 'Claim A'),
  ('dddddddd-dddd-4ddd-8ddd-000000000071', 'dddddddd-dddd-4ddd-8ddd-000000000002', 'dddddddd-dddd-4ddd-8ddd-000000000061', 'service', 'Claim B');

insert into public.vehicle_tracking_events (id, dealer_id, vehicle_id, stage, occurred_at)
values
  ('dddddddd-dddd-4ddd-8ddd-000000000080', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'dddddddd-dddd-4ddd-8ddd-000000000020', 'acquisition', current_date),
  ('dddddddd-dddd-4ddd-8ddd-000000000081', 'dddddddd-dddd-4ddd-8ddd-000000000002', 'dddddddd-dddd-4ddd-8ddd-000000000021', 'acquisition', current_date);

insert into public.dealer_financial_entities (id, dealer_id, kind, name)
values
  ('dddddddd-dddd-4ddd-8ddd-000000000090', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'bank', 'Entity A'),
  ('dddddddd-dddd-4ddd-8ddd-000000000091', 'dddddddd-dddd-4ddd-8ddd-000000000002', 'bank', 'Entity B');

insert into public.dealer_lead_stages (dealer_id, stage_key, label, category, sort_order)
values
  ('dddddddd-dddd-4ddd-8ddd-000000000001', 'test_stage', 'Test Stage A', 'open', 9000),
  ('dddddddd-dddd-4ddd-8ddd-000000000002', 'test_stage', 'Test Stage B', 'open', 9000);

select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000015', true);
insert into public.lead_activities (id, dealer_id, lead_id, activity_type, note, actor_id)
values ('dddddddd-dddd-4ddd-8ddd-000000000100', 'dddddddd-dddd-4ddd-8ddd-000000000002', 'dddddddd-dddd-4ddd-8ddd-000000000041', 'note', 'Starter plan activity', 'dddddddd-dddd-4ddd-8ddd-000000000015');
insert into public.lead_followups (id, dealer_id, lead_id, followup_type, assigned_to, scheduled_at, created_by)
values ('dddddddd-dddd-4ddd-8ddd-000000000101', 'dddddddd-dddd-4ddd-8ddd-000000000002', 'dddddddd-dddd-4ddd-8ddd-000000000041', 'call', 'dddddddd-dddd-4ddd-8ddd-000000000015', now() + interval '1 day', 'dddddddd-dddd-4ddd-8ddd-000000000015');
insert into public.lead_vehicle_quotes (id, dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until, created_by)
select
  'dddddddd-dddd-4ddd-8ddd-000000000102', v.dealer_id, 'dddddddd-dddd-4ddd-8ddd-000000000041', v.id,
  jsonb_build_object(
    'stock_no', v.stock_no, 'vin', v.vin, 'make', v.make, 'model', v.model,
    'year', v.year, 'color', v.color, 'mileage', v.mileage, 'engine', v.engine,
    'transmission', v.transmission, 'location', v.location, 'description', v.description,
    'photos', to_jsonb(v.photos)
  ),
  v.list_price, v.list_currency, '2099-12-31', 'dddddddd-dddd-4ddd-8ddd-000000000015'
from public.vehicles v
where v.id = 'dddddddd-dddd-4ddd-8ddd-000000000021';

insert into public.repair_orders (id, dealer_id, vehicle_id, ro_no)
values
  ('dddddddd-dddd-4ddd-8ddd-000000000050', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'dddddddd-dddd-4ddd-8ddd-000000000020', 'RO-READ-A'),
  ('dddddddd-dddd-4ddd-8ddd-000000000051', 'dddddddd-dddd-4ddd-8ddd-000000000002', 'dddddddd-dddd-4ddd-8ddd-000000000021', 'RO-READ-B');

set local role authenticated;

select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000010', true);
select is((select count(*) from public.vehicles where id in ('dddddddd-dddd-4ddd-8ddd-000000000020', 'dddddddd-dddd-4ddd-8ddd-000000000021')), 1::bigint, 'sales reads inventory only for its dealer');
select is((select count(*) from public.leads where id in ('dddddddd-dddd-4ddd-8ddd-000000000040', 'dddddddd-dddd-4ddd-8ddd-000000000041')), 1::bigint, 'sales can read CRM leads for its dealer');
select is((select count(*) from public.bank_accounts where id in ('dddddddd-dddd-4ddd-8ddd-000000000030', 'dddddddd-dddd-4ddd-8ddd-000000000031')), 0::bigint, 'sales cannot read finance accounts directly');
select is((select count(*) from public.cash_boxes where id in ('dddddddd-dddd-4ddd-8ddd-000000000032', 'dddddddd-dddd-4ddd-8ddd-000000000033')), 0::bigint, 'sales cannot read cash boxes directly');
select is((select count(*) from public.transactions where id in ('dddddddd-dddd-4ddd-8ddd-000000000034', 'dddddddd-dddd-4ddd-8ddd-000000000035')), 0::bigint, 'sales cannot read financial transactions directly');
select is((select count(*) from public.payments where id in ('dddddddd-dddd-4ddd-8ddd-000000000036', 'dddddddd-dddd-4ddd-8ddd-000000000037')), 0::bigint, 'sales cannot read payments directly');
select is((select count(*) from public.repair_orders where id in ('dddddddd-dddd-4ddd-8ddd-000000000050', 'dddddddd-dddd-4ddd-8ddd-000000000051')), 0::bigint, 'sales cannot read workshop orders');
select is((select count(*) from public.post_sale_claims where id in ('dddddddd-dddd-4ddd-8ddd-000000000070', 'dddddddd-dddd-4ddd-8ddd-000000000071')), 1::bigint, 'sales can read claims for its dealer');
select is((select count(*) from public.vehicle_tracking_events where id in ('dddddddd-dddd-4ddd-8ddd-000000000080', 'dddddddd-dddd-4ddd-8ddd-000000000081')), 1::bigint, 'sales can read inventory tracking for its dealer');
select is((select count(*) from public.dealer_financial_entities where id in ('dddddddd-dddd-4ddd-8ddd-000000000090', 'dddddddd-dddd-4ddd-8ddd-000000000091')), 1::bigint, 'sales can read payment catalogs for its dealer');
select is((select count(*) from public.dealer_lead_stages where dealer_id in ('dddddddd-dddd-4ddd-8ddd-000000000001', 'dddddddd-dddd-4ddd-8ddd-000000000002') and stage_key = 'test_stage'), 1::bigint, 'sales can read CRM pipeline stages for its dealer');

select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000012', true);
select is((select count(*) from public.vehicles where id in ('dddddddd-dddd-4ddd-8ddd-000000000020', 'dddddddd-dddd-4ddd-8ddd-000000000021')), 1::bigint, 'mechanic reads inventory needed by workshop');
select is((select count(*) from public.repair_orders where id in ('dddddddd-dddd-4ddd-8ddd-000000000050', 'dddddddd-dddd-4ddd-8ddd-000000000051')), 1::bigint, 'mechanic reads workshop orders for its dealer');
select is((select count(*) from public.bank_accounts where id in ('dddddddd-dddd-4ddd-8ddd-000000000030', 'dddddddd-dddd-4ddd-8ddd-000000000031')), 0::bigint, 'mechanic cannot read financial accounts');
select is((select count(*) from public.leads where id in ('dddddddd-dddd-4ddd-8ddd-000000000040', 'dddddddd-dddd-4ddd-8ddd-000000000041')), 0::bigint, 'mechanic cannot read CRM leads');
select is((select count(*) from public.post_sale_claims where id in ('dddddddd-dddd-4ddd-8ddd-000000000070', 'dddddddd-dddd-4ddd-8ddd-000000000071')), 0::bigint, 'mechanic cannot read claims');
select is((select count(*) from public.vehicle_tracking_events where id in ('dddddddd-dddd-4ddd-8ddd-000000000080', 'dddddddd-dddd-4ddd-8ddd-000000000081')), 1::bigint, 'mechanic can read inventory tracking for its dealer');
select is((select count(*) from public.dealer_lead_stages where dealer_id in ('dddddddd-dddd-4ddd-8ddd-000000000001', 'dddddddd-dddd-4ddd-8ddd-000000000002') and stage_key = 'test_stage'), 1::bigint, 'mechanic can read shared CRM pipeline labels');

select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000011', true);
select is((select count(*) from public.bank_accounts where id in ('dddddddd-dddd-4ddd-8ddd-000000000030', 'dddddddd-dddd-4ddd-8ddd-000000000031')), 1::bigint, 'finance reads accounts for its dealer');
select is((select count(*) from public.cash_boxes where id in ('dddddddd-dddd-4ddd-8ddd-000000000032', 'dddddddd-dddd-4ddd-8ddd-000000000033')), 1::bigint, 'finance reads cash boxes for its dealer');
select is((select count(*) from public.transactions where id in ('dddddddd-dddd-4ddd-8ddd-000000000034', 'dddddddd-dddd-4ddd-8ddd-000000000035')), 1::bigint, 'finance reads transactions for its dealer');
select is((select count(*) from public.payments where id in ('dddddddd-dddd-4ddd-8ddd-000000000036', 'dddddddd-dddd-4ddd-8ddd-000000000037')), 1::bigint, 'finance reads payments for its dealer');
select is((select count(*) from public.vehicles where id in ('dddddddd-dddd-4ddd-8ddd-000000000020', 'dddddddd-dddd-4ddd-8ddd-000000000021')), 0::bigint, 'finance cannot read inventory directly');
select is((select count(*) from public.leads where id in ('dddddddd-dddd-4ddd-8ddd-000000000040', 'dddddddd-dddd-4ddd-8ddd-000000000041')), 0::bigint, 'finance cannot read CRM leads');
select is((select count(*) from public.dealer_financial_entities where id in ('dddddddd-dddd-4ddd-8ddd-000000000090', 'dddddddd-dddd-4ddd-8ddd-000000000091')), 0::bigint, 'finance cannot read sales payment catalogs');
select is((select count(*) from public.dealer_lead_stages where dealer_id in ('dddddddd-dddd-4ddd-8ddd-000000000001', 'dddddddd-dddd-4ddd-8ddd-000000000002') and stage_key = 'test_stage'), 1::bigint, 'finance can read shared CRM pipeline labels');

select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000013', true);
select is((select count(*) from public.vehicles where id in ('dddddddd-dddd-4ddd-8ddd-000000000020', 'dddddddd-dddd-4ddd-8ddd-000000000021')), 1::bigint, 'viewer reads inventory for its dealer');
select is((select count(*) from public.bank_accounts where id in ('dddddddd-dddd-4ddd-8ddd-000000000030', 'dddddddd-dddd-4ddd-8ddd-000000000031')), 1::bigint, 'viewer retains read-only finance access');
select is((select count(*) from public.leads where id in ('dddddddd-dddd-4ddd-8ddd-000000000040', 'dddddddd-dddd-4ddd-8ddd-000000000041')), 0::bigint, 'viewer cannot read CRM without CRM access');
select is((select count(*) from public.post_sale_claims where id in ('dddddddd-dddd-4ddd-8ddd-000000000070', 'dddddddd-dddd-4ddd-8ddd-000000000071')), 1::bigint, 'viewer retains claims read access');
select is((select count(*) from public.dealer_financial_entities where id in ('dddddddd-dddd-4ddd-8ddd-000000000090', 'dddddddd-dddd-4ddd-8ddd-000000000091')), 0::bigint, 'viewer cannot read sales payment catalogs');

select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000015', true);
select set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-000000000015","role":"authenticated","app_metadata":{"plan":"pro"}}', true);
select is((select count(*) from public.leads where id = 'dddddddd-dddd-4ddd-8ddd-000000000041'), 0::bigint, 'starter-plan CRM role cannot read leads directly');
select is((select count(*) from public.lead_activities where id = 'dddddddd-dddd-4ddd-8ddd-000000000100'), 0::bigint, 'starter-plan CRM role cannot read lead activity directly');
select is((select count(*) from public.lead_followups where id = 'dddddddd-dddd-4ddd-8ddd-000000000101'), 0::bigint, 'starter-plan CRM role cannot read follow-ups directly');
select is((select count(*) from public.lead_vehicle_quotes where id = 'dddddddd-dddd-4ddd-8ddd-000000000102'), 0::bigint, 'starter-plan CRM role cannot read quotes directly');
select is((select count(*) from public.crm_available_vehicles where id = 'dddddddd-dddd-4ddd-8ddd-000000000021'), 0::bigint, 'starter-plan CRM role cannot read the commercial inventory view');
select is(public.has_crm_access(), false, 'CRM RLS helper checks the live starter plan');
select is((select count(*) from public.dealer_lead_stages where dealer_id = 'dddddddd-dddd-4ddd-8ddd-000000000002' and stage_key = 'test_stage'), 1::bigint, 'starter-plan members can still read tenant CRM pipeline labels');
select throws_ok($$insert into public.leads (dealer_id, name) values ('dddddddd-dddd-4ddd-8ddd-000000000002', 'Unauthorized starter lead')$$, '42501', null, 'starter-plan CRM role cannot create leads directly');
select throws_ok($$insert into public.lead_activities (dealer_id, lead_id, activity_type, note) values ('dddddddd-dddd-4ddd-8ddd-000000000002', 'dddddddd-dddd-4ddd-8ddd-000000000041', 'note', 'Unauthorized starter note')$$, '42501', null, 'starter-plan CRM role cannot create lead activity directly');
select throws_ok($$insert into public.lead_followups (dealer_id, lead_id, followup_type, assigned_to, scheduled_at) values ('dddddddd-dddd-4ddd-8ddd-000000000002', 'dddddddd-dddd-4ddd-8ddd-000000000041', 'call', 'dddddddd-dddd-4ddd-8ddd-000000000015', now() + interval '1 day')$$, '42501', null, 'starter-plan CRM role cannot create follow-ups directly');
select throws_ok($$insert into public.lead_vehicle_quotes (dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until) select v.dealer_id, 'dddddddd-dddd-4ddd-8ddd-000000000041', v.id, jsonb_build_object('stock_no', v.stock_no, 'vin', v.vin, 'make', v.make, 'model', v.model, 'year', v.year, 'color', v.color, 'mileage', v.mileage, 'engine', v.engine, 'transmission', v.transmission, 'location', v.location, 'description', v.description, 'photos', to_jsonb(v.photos)), v.list_price, v.list_currency, '2099-12-31' from public.vehicles v where v.id = 'dddddddd-dddd-4ddd-8ddd-000000000021'$$, '23514', 'Quotes require an active lead in the same dealer', 'starter-plan CRM role cannot create a quote for a lead hidden by the plan gate');
select throws_ok($$insert into public.dealer_lead_stages (dealer_id, stage_key, label, category, sort_order) values ('dddddddd-dddd-4ddd-8ddd-000000000002', 'starter_only', 'Starter only', 'open', 9001)$$, '42501', null, 'starter-plan manager cannot edit CRM pipeline labels');

select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000014', true);
select is((select count(*) from public.vehicles where id in ('dddddddd-dddd-4ddd-8ddd-000000000020', 'dddddddd-dddd-4ddd-8ddd-000000000021')), 1::bigint, 'dealer B owner reads only dealer B inventory');
select is((select count(*) from public.bank_accounts where id in ('dddddddd-dddd-4ddd-8ddd-000000000030', 'dddddddd-dddd-4ddd-8ddd-000000000031')), 1::bigint, 'dealer B owner reads only dealer B accounts');
select is((select count(*) from public.leads where id in ('dddddddd-dddd-4ddd-8ddd-000000000040', 'dddddddd-dddd-4ddd-8ddd-000000000041')), 0::bigint, 'starter-plan dealer B owner cannot read CRM leads');

select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000016', true);
select set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-000000000016","role":"authenticated","app_metadata":{"superadmin":true}}', true);
select is(public.has_crm_access(), true, 'SuperAdmin has CRM plan access without a dealer role');
select is((select count(*) from public.crm_available_vehicles where id in ('dddddddd-dddd-4ddd-8ddd-000000000020', 'dddddddd-dddd-4ddd-8ddd-000000000021')), 2::bigint, 'SuperAdmin retains commercial inventory view access without a CRM role');
select is((select count(*) from public.vehicles where id in ('dddddddd-dddd-4ddd-8ddd-000000000020', 'dddddddd-dddd-4ddd-8ddd-000000000021')), 2::bigint, 'SuperAdmin retains cross-dealer inventory access');
select is((select count(*) from public.bank_accounts where id in ('dddddddd-dddd-4ddd-8ddd-000000000030', 'dddddddd-dddd-4ddd-8ddd-000000000031')), 2::bigint, 'SuperAdmin retains cross-dealer finance access');
select is((select count(*) from public.cash_boxes where id in ('dddddddd-dddd-4ddd-8ddd-000000000032', 'dddddddd-dddd-4ddd-8ddd-000000000033')), 2::bigint, 'SuperAdmin retains cross-dealer cash box access');
select is((select count(*) from public.transactions where id in ('dddddddd-dddd-4ddd-8ddd-000000000034', 'dddddddd-dddd-4ddd-8ddd-000000000035')), 2::bigint, 'SuperAdmin retains cross-dealer transaction access');
select is((select count(*) from public.payments where id in ('dddddddd-dddd-4ddd-8ddd-000000000036', 'dddddddd-dddd-4ddd-8ddd-000000000037')), 2::bigint, 'SuperAdmin retains cross-dealer payment access');
select is((select count(*) from public.leads where id in ('dddddddd-dddd-4ddd-8ddd-000000000040', 'dddddddd-dddd-4ddd-8ddd-000000000041')), 2::bigint, 'SuperAdmin retains cross-dealer CRM access');
select is((select count(*) from public.post_sale_claims where id in ('dddddddd-dddd-4ddd-8ddd-000000000070', 'dddddddd-dddd-4ddd-8ddd-000000000071')), 2::bigint, 'SuperAdmin retains cross-dealer claim access');
select is((select count(*) from public.vehicle_tracking_events where id in ('dddddddd-dddd-4ddd-8ddd-000000000080', 'dddddddd-dddd-4ddd-8ddd-000000000081')), 2::bigint, 'SuperAdmin retains cross-dealer vehicle tracking access');
select is((select count(*) from public.dealer_financial_entities where id in ('dddddddd-dddd-4ddd-8ddd-000000000090', 'dddddddd-dddd-4ddd-8ddd-000000000091')), 2::bigint, 'SuperAdmin retains cross-dealer financial catalog access');

select * from finish();
rollback;
