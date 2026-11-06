create extension if not exists pgtap with schema extensions;

begin;
select plan(25);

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
  ('f6111111-1111-4111-8111-111111111303', 'f6111111-1111-4111-8111-111111111111', 'HO-003', 'HANDOFFVIN00000003', 'Honda', 'CR-V', 'available', 'purchase', 975000, 'DOP');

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
  ('f6111111-1111-4111-8111-111111111404'::uuid, 'f6111111-1111-4111-8111-111111111303'::uuid)
) as q(quote_id, vehicle_id)
join public.vehicles v on v.id = q.vehicle_id;
update public.lead_vehicle_quotes set status = 'sent'
where id in ('f6111111-1111-4111-8111-111111111401', 'f6111111-1111-4111-8111-111111111402', 'f6111111-1111-4111-8111-111111111404');
update public.lead_vehicle_quotes set status = 'accepted'
where id in ('f6111111-1111-4111-8111-111111111401', 'f6111111-1111-4111-8111-111111111402', 'f6111111-1111-4111-8111-111111111404');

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

select * from finish();
rollback;
