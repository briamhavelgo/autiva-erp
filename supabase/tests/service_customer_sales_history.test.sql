create extension if not exists pgtap with schema extensions;

begin;
select plan(22);

insert into public.dealers (id, name, slug, status, plan)
values
  ('a1100000-0000-4000-8000-000000000001', 'Service History A', 'service-history-a', 'active', 'pro'),
  ('a1100000-0000-4000-8000-000000000002', 'Service History B', 'service-history-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'a1100000-0000-4000-8000-000000000010', 'authenticated', 'authenticated', 'service-history@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Service History"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a1100000-0000-4000-8000-000000000011', 'authenticated', 'authenticated', 'service-history-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Sales History"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'a1100000-0000-4000-8000-000000000001', role = 'service'
where id = 'a1100000-0000-4000-8000-000000000010';
update public.profiles set dealer_id = 'a1100000-0000-4000-8000-000000000001', role = 'sales'
where id = 'a1100000-0000-4000-8000-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name)
values
  ('a1100000-0000-4000-8000-000000000020', 'a1100000-0000-4000-8000-000000000001', 'Service Customer A'),
  ('a1100000-0000-4000-8000-000000000021', 'a1100000-0000-4000-8000-000000000002', 'Service Customer B');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, year)
values
  ('a1100000-0000-4000-8000-000000000022', 'a1100000-0000-4000-8000-000000000001', 'SH-A-VEH', 'SERVICEHISTORY0001', 'Honda', 'Civic', 2022),
  ('a1100000-0000-4000-8000-000000000023', 'a1100000-0000-4000-8000-000000000002', 'SH-B-VEH', 'SERVICEHISTORY0002', 'Toyota', 'Corolla', 2023);

insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, financed_amount, interest_rate, sale_date)
values
  ('a1100000-0000-4000-8000-000000000030', 'a1100000-0000-4000-8000-000000000001', 'SH-A-001', 'a1100000-0000-4000-8000-000000000020', 'a1100000-0000-4000-8000-000000000022', 'delivered', 1000000, 400000, 9.5, current_date - 30),
  ('a1100000-0000-4000-8000-000000000031', 'a1100000-0000-4000-8000-000000000002', 'SH-B-001', 'a1100000-0000-4000-8000-000000000021', 'a1100000-0000-4000-8000-000000000023', 'delivered', 2000000, 900000, 11.5, current_date - 30),
  ('a1100000-0000-4000-8000-000000000032', 'a1100000-0000-4000-8000-000000000001', 'SH-A-CROSS-CUSTOMER', 'a1100000-0000-4000-8000-000000000021', 'a1100000-0000-4000-8000-000000000022', 'delivered', 1000000, 400000, 9.5, current_date - 20),
  ('a1100000-0000-4000-8000-000000000033', 'a1100000-0000-4000-8000-000000000001', 'SH-A-CROSS-VEHICLE', 'a1100000-0000-4000-8000-000000000020', 'a1100000-0000-4000-8000-000000000023', 'delivered', 1000000, 400000, 9.5, current_date - 10);

insert into public.invoices (id, dealer_id, invoice_no, order_id, ncf_type, ncf, customer_id, customer_name, total)
values
  ('a1100000-0000-4000-8000-000000000040', 'a1100000-0000-4000-8000-000000000001', 'SH-INV-A-001', 'a1100000-0000-4000-8000-000000000030', 'B01', 'B0100000001', 'a1100000-0000-4000-8000-000000000020', 'Service Customer A', 1000000),
  ('a1100000-0000-4000-8000-000000000041', 'a1100000-0000-4000-8000-000000000002', 'SH-INV-B-001', 'a1100000-0000-4000-8000-000000000031', 'B01', 'B0100000002', 'a1100000-0000-4000-8000-000000000021', 'Service Customer B', 2000000);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1100000-0000-4000-8000-000000000010', true);

select ok(
  to_regprocedure('public.get_service_customer_sales_history(uuid)') is not null,
  'the limited customer history RPC exists'
);
select ok(
  has_function_privilege('authenticated', 'public.get_service_customer_sales_history(uuid)', 'EXECUTE'),
  'authenticated callers can request service customer history'
);
select ok(
  not has_function_privilege('anon', 'public.get_service_customer_sales_history(uuid)', 'EXECUTE'),
  'anonymous callers cannot request service customer history'
);
select ok(
  pg_get_function_result('public.get_service_customer_sales_history(uuid)'::regprocedure)
    !~ '(down_payment|financed_amount|term_months|interest_rate|customer_snapshot|issuer_snapshot)',
  'the RPC does not return financing or full invoice snapshot fields'
);
select ok(
  to_regprocedure('public.get_service_claim_orders(uuid,uuid[])') is not null,
  'the limited service claim-order RPC exists'
);
select ok(
  has_function_privilege('authenticated', 'public.get_service_claim_orders(uuid,uuid[])', 'EXECUTE'),
  'authenticated callers can request service claim-order options'
);
select ok(
  not has_function_privilege('anon', 'public.get_service_claim_orders(uuid,uuid[])', 'EXECUTE'),
  'anonymous callers cannot request service claim-order options'
);
select ok(
  pg_get_function_result('public.get_service_claim_orders(uuid,uuid[])'::regprocedure)
    !~ '(sale_price|financed_amount|interest_rate|ncf|invoice)',
  'claim-order options exclude sales prices and invoice data'
);
select is(
  (select count(*) from public.sale_orders where id = 'a1100000-0000-4000-8000-000000000030'),
  0::bigint,
  'service cannot directly read full sale order rows'
);
select is(
  (select count(*) from public.invoices where id = 'a1100000-0000-4000-8000-000000000040'),
  0::bigint,
  'service cannot directly read full invoice rows'
);
select results_eq(
  $$select order_id, order_no, order_status, sale_price, sale_currency, vehicle_make, vehicle_model, vehicle_year, vehicle_vin, invoice_id, invoice_ncf
    from public.get_service_customer_sales_history('a1100000-0000-4000-8000-000000000020')
    where order_id = 'a1100000-0000-4000-8000-000000000030'$$,
  $$select
    'a1100000-0000-4000-8000-000000000030'::uuid, 'SH-A-001'::text, 'delivered'::public.order_status,
    1000000::numeric, 'DOP'::public.currency, 'Honda'::text, 'Civic'::text, 2022::integer, 'SERVICEHISTORY0001'::text,
    'a1100000-0000-4000-8000-000000000040'::uuid, 'B0100000001'::text$$,
  'service receives only the customer-history fields for its own dealer'
);
select is(
  (select count(*) from public.get_service_customer_sales_history('a1100000-0000-4000-8000-000000000021')),
  0::bigint,
  'service cannot query another dealer customer history'
);
select results_eq(
  $$select id, order_no, customer_id, vehicle_id
    from public.get_service_claim_orders(null, null)$$,
  $$select
    'a1100000-0000-4000-8000-000000000030'::uuid, 'SH-A-001'::text,
    'a1100000-0000-4000-8000-000000000020'::uuid, 'a1100000-0000-4000-8000-000000000022'::uuid$$,
  'service gets only claim order options from its own dealer'
);
select is(
  (select count(*) from public.get_service_claim_orders('a1100000-0000-4000-8000-000000000021', null)),
  0::bigint,
  'service cannot query claim orders for another dealer customer'
);
select is(
  (select count(*) from public.get_service_claim_orders('a1100000-0000-4000-8000-000000000021', null)
    where id = 'a1100000-0000-4000-8000-000000000032'),
  0::bigint,
  'claim options reject orders with another dealer customer references'
);
select is(
  (select count(*) from public.get_service_claim_orders('a1100000-0000-4000-8000-000000000020', null)
    where id = 'a1100000-0000-4000-8000-000000000033'),
  0::bigint,
  'claim options reject orders with another dealer vehicle references'
);
select is(
  (select count(*) from public.get_service_claim_orders(null, array['a1100000-0000-4000-8000-000000000031'::uuid])
    where id = 'a1100000-0000-4000-8000-000000000031'),
  0::bigint,
  'claim order IDs cannot bypass dealer isolation'
);

select set_config('request.jwt.claims', '{"sub":"a1100000-0000-4000-8000-000000000010","role":"authenticated","app_metadata":{"superadmin":true}}', true);
select is(
  (select count(*) from public.sale_orders where id in ('a1100000-0000-4000-8000-000000000030', 'a1100000-0000-4000-8000-000000000031')),
  2::bigint,
  'SuperAdmin retains cross-dealer sale order access'
);
select is(
  (select count(*) from public.invoices where id in ('a1100000-0000-4000-8000-000000000040', 'a1100000-0000-4000-8000-000000000041')),
  2::bigint,
  'SuperAdmin retains cross-dealer invoice access'
);

select set_config('request.jwt.claim.sub', 'a1100000-0000-4000-8000-000000000011', true);
select set_config('request.jwt.claims', '{"sub":"a1100000-0000-4000-8000-000000000011","role":"authenticated","app_metadata":{}}', true);
select is(
  (select count(*) from public.sale_orders where id = 'a1100000-0000-4000-8000-000000000030'),
  1::bigint,
  'sales keeps direct order access'
);
select is(
  (select count(*) from public.get_service_customer_sales_history('a1100000-0000-4000-8000-000000000020')),
  0::bigint,
  'non-service roles cannot use the service history RPC'
);
select is(
  (select count(*) from public.get_service_claim_orders(null, null)),
  0::bigint,
  'non-service roles cannot use the service claim-order RPC'
);

select * from finish();
rollback;
