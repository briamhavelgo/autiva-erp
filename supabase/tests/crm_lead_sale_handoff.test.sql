create extension if not exists pgtap with schema extensions;

begin;
select plan(33);

select ok(
  to_regprocedure('public.create_sale_order_with_initial_payment_from_lead(uuid,uuid,jsonb,uuid,text,uuid,uuid,uuid)') is not null,
  'the CRM-to-ERP handoff uses a dedicated atomic server RPC'
);
select ok(
  has_function_privilege('service_role', 'public.create_sale_order_with_initial_payment_from_lead(uuid,uuid,jsonb,uuid,text,uuid,uuid,uuid)', 'EXECUTE'),
  'only the server sales flow can execute the handoff RPC'
);
select ok(
  not has_function_privilege('anon', 'public.create_sale_order_with_initial_payment_from_lead(uuid,uuid,jsonb,uuid,text,uuid,uuid,uuid)', 'EXECUTE'),
  'anonymous users cannot execute the handoff RPC'
);
select ok(
  not has_function_privilege('authenticated', 'public.create_sale_order_with_initial_payment_from_lead(uuid,uuid,jsonb,uuid,text,uuid,uuid,uuid)', 'EXECUTE'),
  'authenticated users cannot bypass the ERP sales action'
);
select has_column('public', 'sale_orders', 'lead_id', 'sale orders retain the originating CRM lead');
select ok(
  to_regprocedure('public.create_sale_order_with_initial_payment_from_lead_with_quote(uuid,uuid,jsonb,uuid,text,uuid,uuid,uuid,uuid)') is not null,
  'new ERP instances use a versioned handoff RPC that fails closed until the migration is applied'
);
select ok(
  has_function_privilege('service_role', 'public.create_sale_order_with_initial_payment_from_lead_with_quote(uuid,uuid,jsonb,uuid,text,uuid,uuid,uuid,uuid)', 'EXECUTE'),
  'only the server sales flow can execute the versioned handoff RPC'
);
select ok(
  not has_function_privilege('anon', 'public.create_sale_order_with_initial_payment_from_lead_with_quote(uuid,uuid,jsonb,uuid,text,uuid,uuid,uuid,uuid)', 'EXECUTE'),
  'anonymous users cannot execute the versioned handoff RPC'
);
select ok(
  not has_function_privilege('authenticated', 'public.create_sale_order_with_initial_payment_from_lead_with_quote(uuid,uuid,jsonb,uuid,text,uuid,uuid,uuid,uuid)', 'EXECUTE'),
  'authenticated users cannot bypass the versioned ERP handoff action'
);
select is(
  (
    select count(*)::integer
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname::text = 'create_sale_order_from_lead_with_quote_and_fees'
  ),
  1,
  'CRM fee handoff RPC keeps an exact PostgREST-compatible function name'
);

insert into public.dealers (id, name, slug, status, plan) values
  ('f6111111-1111-4111-8111-111111111111', 'Handoff Dealer A', 'handoff-dealer-a', 'active', 'pro'),
  ('f6222222-2222-4222-8222-222222222222', 'Handoff Dealer B', 'handoff-dealer-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f6111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'handoff-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Handoff Seller"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f6111111-1111-4111-8111-111111111111', role = 'sales'
where id = 'f6111111-1111-4111-8111-111111111110';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.leads (id, dealer_id, name) values
  ('f6111111-1111-4111-8111-111111111100', 'f6111111-1111-4111-8111-111111111111', 'Handoff Lead A'),
  ('f6222222-2222-4222-8222-222222222200', 'f6222222-2222-4222-8222-222222222222', 'Handoff Lead B');

insert into public.customers (id, dealer_id, full_name)
values ('f6111111-1111-4111-8111-111111111201', 'f6111111-1111-4111-8111-111111111111', 'ERP Customer');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status, source, list_price, list_currency)
values
  ('f6111111-1111-4111-8111-111111111301', 'f6111111-1111-4111-8111-111111111111', 'HO-001', 'HANDOFFVIN00000001', 'Honda', 'Civic', 'available', 'purchase', 850000, 'DOP'),
  ('f6111111-1111-4111-8111-111111111302', 'f6111111-1111-4111-8111-111111111111', 'HO-002', 'HANDOFFVIN00000002', 'Honda', 'Accord', 'available', 'purchase', 950000, 'DOP'),
  ('f6111111-1111-4111-8111-111111111303', 'f6111111-1111-4111-8111-111111111111', 'HO-003', 'HANDOFFVIN00000003', 'Honda', 'CR-V', 'available', 'purchase', 975000, 'DOP'),
  ('f6111111-1111-4111-8111-111111111304', 'f6111111-1111-4111-8111-111111111111', 'HO-004', 'HANDOFFVIN00000004', 'Honda', 'Fit', 'available', 'purchase', 700000, 'DOP'),
  ('f6111111-1111-4111-8111-111111111305', 'f6111111-1111-4111-8111-111111111111', 'HO-005', 'HANDOFFVIN00000005', 'Honda', 'Jazz', 'available', 'purchase', 710000, 'DOP');
update public.vehicles set year = 2025
where id in ('f6111111-1111-4111-8111-111111111304', 'f6111111-1111-4111-8111-111111111305');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.sub', 'f6111111-1111-4111-8111-111111111110', true);

insert into public.lead_vehicle_quotes (
  id, dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until
)
select q.quote_id, v.dealer_id, 'f6111111-1111-4111-8111-111111111100', v.id,
  jsonb_build_object(
    'stock_no', v.stock_no, 'vin', v.vin, 'make', v.make, 'model', v.model,
    'year', v.year, 'color', v.color, 'mileage', v.mileage, 'engine', v.engine,
    'transmission', v.transmission, 'location', v.location, 'description', v.description,
    'photos', to_jsonb(v.photos)
  ),
  v.list_price, v.list_currency, '2099-12-31'
from (values
  ('f6111111-1111-4111-8111-111111111401'::uuid, 'f6111111-1111-4111-8111-111111111301'::uuid),
  ('f6111111-1111-4111-8111-111111111402'::uuid, 'f6111111-1111-4111-8111-111111111302'::uuid),
  ('f6111111-1111-4111-8111-111111111403'::uuid, 'f6111111-1111-4111-8111-111111111302'::uuid),
  ('f6111111-1111-4111-8111-111111111404'::uuid, 'f6111111-1111-4111-8111-111111111303'::uuid),
  ('f6111111-1111-4111-8111-111111111405'::uuid, 'f6111111-1111-4111-8111-111111111304'::uuid),
  ('f6111111-1111-4111-8111-111111111406'::uuid, 'f6111111-1111-4111-8111-111111111305'::uuid)
) as q(quote_id, vehicle_id)
join public.vehicles v on v.id = q.vehicle_id;
update public.lead_vehicle_quotes set status = 'sent'
where id in (
  'f6111111-1111-4111-8111-111111111401',
  'f6111111-1111-4111-8111-111111111402',
  'f6111111-1111-4111-8111-111111111404',
  'f6111111-1111-4111-8111-111111111405',
  'f6111111-1111-4111-8111-111111111406'
);
update public.lead_vehicle_quotes set status = 'accepted'
where id in (
  'f6111111-1111-4111-8111-111111111401',
  'f6111111-1111-4111-8111-111111111402',
  'f6111111-1111-4111-8111-111111111404',
  'f6111111-1111-4111-8111-111111111405',
  'f6111111-1111-4111-8111-111111111406'
);

select lives_ok(
  $$select public.create_sale_order_with_initial_payment_from_lead_with_quote(
    'f6111111-1111-4111-8111-111111111111',
    'f6111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-HANDOFF-01","customer_id":"f6111111-1111-4111-8111-111111111201","vehicle_id":"f6111111-1111-4111-8111-111111111301","sale_price":850000,"sale_currency":"DOP","subtotal":720338.98,"itbis":129661.02,"total":850000,"down_payment":0,"financed_amount":850000,"dealer_financed_amount":0,"dealer_term_months":0,"dealer_interest_rate":0,"term_months":0,"interest_rate":0,"placa_amount":0,"marbete_amount":0,"co2_amount":0,"sale_date":"2026-11-03","sale_type":"financed","ncf_type":"B02"}'::jsonb,
    null, null, null, null,
    'f6111111-1111-4111-8111-111111111100',
    'f6111111-1111-4111-8111-111111111401'
  )$$,
  'the versioned ERP handoff succeeds for the explicitly accepted quote'
);

select results_eq(
  $$select lead_id::text from public.sale_orders where order_no = 'OV-HANDOFF-01'$$,
  array['f6111111-1111-4111-8111-111111111100']::text[],
  'the ERP order is linked to the validated CRM lead'
);
select is(
  (select status::text from public.vehicles where id = 'f6111111-1111-4111-8111-111111111301'),
  'reserved',
  'vehicle reservation occurs only when the explicit ERP RPC creates the order'
);
select is(
  (select count(*) from public.payments where sale_order_id = (select id from public.sale_orders where order_no = 'OV-HANDOFF-01')),
  0::bigint,
  'no initial payment is created when the ERP form submits no down payment'
);
select is(
  (select count(*) from public.transactions where sale_order_id = (select id from public.sale_orders where order_no = 'OV-HANDOFF-01')),
  0::bigint,
  'no cash or bank movement is created when the ERP form submits no down payment'
);
select is(
  (select count(*) from public.customers where dealer_id = 'f6111111-1111-4111-8111-111111111111'),
  1::bigint,
  'the ERP handoff reuses the explicitly selected customer and creates no customer'
);
select throws_ok(
  $$select public.create_sale_order_with_initial_payment_from_lead(
    'f6111111-1111-4111-8111-111111111111',
    'f6111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-HANDOFF-RESERVED","customer_id":"f6111111-1111-4111-8111-111111111201","vehicle_id":"f6111111-1111-4111-8111-111111111301","lead_quote_id":"f6111111-1111-4111-8111-111111111401","sale_price":850000,"sale_currency":"DOP","total":850000,"down_payment":0,"financed_amount":850000,"sale_type":"financed"}'::jsonb,
    null, null, null, null,
    'f6111111-1111-4111-8111-111111111100'
  )$$,
  '23514', null,
  'the handoff rejects a vehicle reserved by another order'
);
select is(
  (select count(*) from public.sale_orders where order_no = 'OV-HANDOFF-RESERVED'),
  0::bigint,
  'a reserved-vehicle rejection leaves no second sale order behind'
);

select throws_ok(
  $$select public.create_sale_order_with_initial_payment_from_lead(
    'f6111111-1111-4111-8111-111111111111',
    'f6111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-HANDOFF-UNACCEPTED","customer_id":"f6111111-1111-4111-8111-111111111201","vehicle_id":"f6111111-1111-4111-8111-111111111302","lead_quote_id":"f6111111-1111-4111-8111-111111111403","sale_price":950000,"sale_currency":"DOP","total":950000,"down_payment":0,"financed_amount":950000,"sale_type":"financed"}'::jsonb,
    null, null, null, null,
    'f6111111-1111-4111-8111-111111111100'
  )$$,
  '23514', null,
  'the handoff rejects a quote that is not accepted'
);
select is(
  (select count(*) from public.sale_orders where order_no = 'OV-HANDOFF-UNACCEPTED'),
  0::bigint,
  'an unaccepted-quote rejection leaves no sale order behind'
);

select lives_ok(
  $$select public.create_sale_order_with_initial_payment_from_lead(
    'f6111111-1111-4111-8111-111111111111',
    'f6111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-HANDOFF-LEGACY","customer_id":"f6111111-1111-4111-8111-111111111201","vehicle_id":"f6111111-1111-4111-8111-111111111303","sale_price":975000,"sale_currency":"DOP","total":975000,"down_payment":0,"financed_amount":975000,"sale_type":"financed"}'::jsonb,
    null, null, null, null,
    'f6111111-1111-4111-8111-111111111100'
  )$$,
  'an older ERP payload without quote ID still requires a matching current accepted quote'
);
select is(
  (select lead_id::text from public.sale_orders where order_no = 'OV-HANDOFF-LEGACY'),
  'f6111111-1111-4111-8111-111111111100',
  'the legacy payload creates an order linked to its lead'
);

update public.vehicles set list_price = 990000
where id = 'f6111111-1111-4111-8111-111111111302';
select throws_ok(
  $$select public.create_sale_order_with_initial_payment_from_lead(
    'f6111111-1111-4111-8111-111111111111',
    'f6111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-HANDOFF-STALE","customer_id":"f6111111-1111-4111-8111-111111111201","vehicle_id":"f6111111-1111-4111-8111-111111111302","lead_quote_id":"f6111111-1111-4111-8111-111111111402","sale_price":950000,"sale_currency":"DOP","total":950000,"down_payment":0,"financed_amount":950000,"sale_type":"financed"}'::jsonb,
    null, null, null, null,
    'f6111111-1111-4111-8111-111111111100'
  )$$,
  '23514', null,
  'the handoff rejects a quote after the live vehicle price changes'
);
select is(
  (select count(*) from public.sale_orders where order_no = 'OV-HANDOFF-STALE'),
  0::bigint,
  'a stale-quote rejection leaves no sale order behind'
);

select throws_ok(
  $$select public.create_sale_order_with_initial_payment_from_lead(
    'f6111111-1111-4111-8111-111111111111',
    'f6111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-HANDOFF-ATTACK","customer_id":"f6111111-1111-4111-8111-111111111201","vehicle_id":"f6111111-1111-4111-8111-111111111301","lead_quote_id":"f6111111-1111-4111-8111-111111111401","sale_price":850000,"sale_currency":"DOP","total":850000,"down_payment":0,"financed_amount":850000,"sale_type":"financed"}'::jsonb,
    null, null, null, null,
    'f6222222-2222-4222-8222-222222222200'
  )$$,
  '42501', null,
  'the server RPC rejects a lead from another dealer'
);
select is(
  (select count(*) from public.sale_orders where order_no = 'OV-HANDOFF-ATTACK'),
  0::bigint,
  'a cross-dealer lead rejection leaves no sale order behind'
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set role = 'owner'
where id = 'f6111111-1111-4111-8111-111111111110';
select set_config('autiva.bypass_profile_trigger', 'false', true);
insert into storage.objects (bucket_id, name, metadata)
values (
  'tax-documents',
  'f6111111-1111-4111-8111-111111111111/sale-fee-policy/handoff-approval.pdf',
  '{"mimetype":"application/pdf","size":128}'::jsonb
);
create temp table handoff_fee_policy_state (key text primary key, version_id uuid);
grant all on table handoff_fee_policy_state to service_role;

select lives_ok(
  $$insert into pg_temp.handoff_fee_policy_state
    select 'v1', (public.create_dealer_sale_fee_policy_draft(
      'f6111111-1111-4111-8111-111111111111',
      'f6111111-1111-4111-8111-111111111110',
      '{
        "schema_version":2,
        "proposal_reference":["F-01","F-02"],
        "review_status":"pending_professional_review",
        "concept_origin_mapping":"complete",
        "effective":false,
        "origin_rules":{"purchase":"imported"},
        "rules":{
          "imported":{"proposal":"informational"},
          "local":{"proposal":"no_automatic_charge"},
          "dealer_purchase":{"proposal":"included","requirements":["supporting_evidence","agreed_price"]},
          "additional":{"proposal":"additional","requirements":["reason","finance_approval"],"currently_blocked":true}
        }
      }'::jsonb, null, null
    )->>'id')::uuid$$,
  'a dealer policy draft can be created for the CRM handoff test'
);
select lives_ok(
  $$select public.activate_dealer_sale_fee_policy(
    'f6111111-1111-4111-8111-111111111111',
    'f6111111-1111-4111-8111-111111111110',
    (select version_id from pg_temp.handoff_fee_policy_state where key = 'v1'),
    'Profesional Declarado', 'Contadora Pública', current_date, 'ACTA-HANDOFF-1',
    'f6111111-1111-4111-8111-111111111111/sale-fee-policy/handoff-approval.pdf'
  )$$,
  'an explicit v2 policy is activated before the CRM handoff'
);

select lives_ok(
  $$select public.create_sale_order_from_lead_with_quote_and_fees(
    'f6111111-1111-4111-8111-111111111111',
    'f6111111-1111-4111-8111-111111111110',
    jsonb_build_object(
      'order_no', 'OV-HANDOFF-POLICY-1',
      'customer_id', 'f6111111-1111-4111-8111-111111111201',
      'vehicle_id', 'f6111111-1111-4111-8111-111111111304',
      'sale_price', 700000,
      'sale_currency', 'DOP',
      'subtotal', 593220.34,
      'itbis', 106779.66,
      'total', 700000,
      'down_payment', 0,
      'financed_amount', 700000,
      'dealer_financed_amount', 0,
      'dealer_term_months', 0,
      'dealer_interest_rate', 0,
      'term_months', 0,
      'interest_rate', 0,
      'placa_amount', 0,
      'marbete_amount', 0,
      'co2_amount', 0,
      'sale_date', current_date,
      'sale_type', 'financed',
      'ncf_type', 'B02',
      'fee_policy_id', (select version_id from pg_temp.handoff_fee_policy_state where key = 'v1'),
      'expected_vehicle_updated_at', (select updated_at from public.vehicles where id = 'f6111111-1111-4111-8111-111111111304')
    ),
    null, null, null, null,
    'f6111111-1111-4111-8111-111111111100',
    'f6111111-1111-4111-8111-111111111405',
    '[{"concept":"marbete","amount":3000,"currency":"DOP","mode":"informational","base_amount":3000,"exchange_rate":null,"policy_version":"client-tampered","sort_order":1}]'::jsonb
  )$$,
  'CRM handoff accepts a matching active policy version and quote'
);
select results_eq(
  $$select f.policy_version, f.mode, f.amount
    from public.sale_order_fees f
    join public.sale_orders o on o.id = f.sale_order_id and o.dealer_id = f.dealer_id
    where o.order_no = 'OV-HANDOFF-POLICY-1'$$,
  $$select
      (select version_id::text from pg_temp.handoff_fee_policy_state where key = 'v1'),
      'informational'::text,
      3000.00::numeric$$,
  'CRM handoff snapshots the active version and server-approved fee mode'
);

insert into pg_temp.handoff_fee_policy_state
select 'v2', (public.create_dealer_sale_fee_policy_draft(
  'f6111111-1111-4111-8111-111111111111',
  'f6111111-1111-4111-8111-111111111110',
  (select rules from public.dealer_sale_fee_policy_versions
    where id = (select version_id from pg_temp.handoff_fee_policy_state where key = 'v1')),
  null, null
)->>'id')::uuid;
select lives_ok(
  $$select public.activate_dealer_sale_fee_policy(
    'f6111111-1111-4111-8111-111111111111',
    'f6111111-1111-4111-8111-111111111110',
    (select version_id from pg_temp.handoff_fee_policy_state where key = 'v2'),
    'Profesional Declarado', 'Contadora Pública', current_date, 'ACTA-HANDOFF-2',
    'f6111111-1111-4111-8111-111111111111/sale-fee-policy/handoff-approval.pdf'
  )$$,
  'a newer active policy supersedes the version used by the prior handoff'
);
select throws_ok(
  $$select public.create_sale_order_from_lead_with_quote_and_fees(
    'f6111111-1111-4111-8111-111111111111',
    'f6111111-1111-4111-8111-111111111110',
    jsonb_build_object(
      'order_no', 'OV-HANDOFF-POLICY-STALE',
      'customer_id', 'f6111111-1111-4111-8111-111111111201',
      'vehicle_id', 'f6111111-1111-4111-8111-111111111305',
      'sale_price', 710000,
      'sale_currency', 'DOP',
      'subtotal', 601694.92,
      'itbis', 108305.08,
      'total', 710000,
      'down_payment', 0,
      'financed_amount', 710000,
      'dealer_financed_amount', 0,
      'dealer_term_months', 0,
      'dealer_interest_rate', 0,
      'term_months', 0,
      'interest_rate', 0,
      'placa_amount', 0,
      'marbete_amount', 0,
      'co2_amount', 0,
      'sale_date', current_date,
      'sale_type', 'financed',
      'ncf_type', 'B02',
      'fee_policy_id', (select version_id from pg_temp.handoff_fee_policy_state where key = 'v1'),
      'expected_vehicle_updated_at', (select updated_at from public.vehicles where id = 'f6111111-1111-4111-8111-111111111305')
    ),
    null, null, null, null,
    'f6111111-1111-4111-8111-111111111100',
    'f6111111-1111-4111-8111-111111111406',
    '[{"concept":"marbete","amount":3000,"currency":"DOP","mode":"informational","base_amount":3000,"exchange_rate":null,"policy_version":"client-tampered","sort_order":1}]'::jsonb
  )$$,
  '40001', null,
  'CRM handoff rejects a version that became stale before order creation'
);
select is(
  (select count(*) from public.sale_orders where order_no = 'OV-HANDOFF-POLICY-STALE'),
  0::bigint,
  'stale-policy rejection leaves no CRM handoff order behind'
);

select * from finish();
rollback;
