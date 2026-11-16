create extension if not exists pgtap with schema extensions;

begin;
select plan(15);

insert into public.dealers (id, name, slug, status)
values
  ('b7111111-1111-4111-8111-000000000001', 'Fee persistence A', 'fee-persistence-a', 'active'),
  ('b7222222-2222-4222-8222-000000000002', 'Fee persistence B', 'fee-persistence-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  'b7111111-1111-4111-8111-000000000099',
  'authenticated', 'authenticated', 'fee-persistence@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Fee Sales"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'b7111111-1111-4111-8111-000000000001', role = 'sales'
where id = 'b7111111-1111-4111-8111-000000000099';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name)
values ('b7111111-1111-4111-8111-000000000011', 'b7111111-1111-4111-8111-000000000001', 'Cliente Fee');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status)
values ('b7111111-1111-4111-8111-000000000021', 'b7111111-1111-4111-8111-000000000001', 'FEE-1', 'FEEPERSISTENCE0001', 'Toyota', 'Corolla', 'available');

select has_table('public', 'sale_order_fees', 'sale order fees table exists');
select has_column('public', 'invoices', 'fee_breakdown', 'invoices freeze the fee breakdown');
select ok(
  has_function_privilege('service_role', 'public.create_sale_order_with_initial_payment_and_fees(uuid,uuid,jsonb,uuid,text,uuid,uuid,jsonb)', 'EXECUTE'),
  'service_role creates orders with their fee lines atomically'
);
select ok(
  not has_function_privilege('authenticated', 'public.create_sale_order_with_initial_payment_and_fees(uuid,uuid,jsonb,uuid,text,uuid,uuid,jsonb)', 'EXECUTE'),
  'authenticated users cannot bypass the sales action'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select lives_ok(
  $$select public.create_sale_order_with_initial_payment_and_fees(
    'b7111111-1111-4111-8111-000000000001',
    'b7111111-1111-4111-8111-000000000099',
    jsonb_build_object(
      'order_no', 'FEE-ORDER-1',
      'customer_id', 'b7111111-1111-4111-8111-000000000011',
      'vehicle_id', 'b7111111-1111-4111-8111-000000000021',
      'sale_currency', 'DOP',
      'sale_type', 'financed',
      'sale_price', 1000000,
      'subtotal', 1000000,
      'itbis', 0,
      'total', 1000000,
      'down_payment', 0,
      'financed_amount', 1000000
    ),
    null, null, null, null,
    '[
      {"concept":"placa","amount":102000,"currency":"DOP","mode":"informational","base_amount":102000,"sort_order":1},
      {"concept":"marbete","amount":3000,"currency":"DOP","mode":"included","base_amount":3000,"sort_order":2},
      {"concept":"co2","amount":6000,"currency":"DOP","mode":"additional","base_amount":6000,"sort_order":3}
    ]'::jsonb
  )$$,
  'the order and its fee lines are created in one transaction'
);
select is(
  (select count(*) from public.sale_order_fees where sale_order_id = (select id from public.sale_orders where order_no = 'FEE-ORDER-1')),
  3::bigint,
  'all three fee modes are persisted'
);
select is(
  (select min(policy_version) from public.sale_order_fees
   where sale_order_id = (select id from public.sale_orders where order_no = 'FEE-ORDER-1')),
  'd1-manual-v1',
  'without an active version the legacy policy marker is preserved'
);
select is(
  (select mode from public.sale_order_fees where sale_order_id = (select id from public.sale_orders where order_no = 'FEE-ORDER-1') and concept = 'placa'),
  'informational',
  'the informational mode persists for placa'
);
select is(
  (select co2_amount from public.sale_orders where order_no = 'FEE-ORDER-1'),
  6000::numeric,
  'only the additional fee remains in the chargeable order fields'
);

reset role;

insert into public.sale_orders (dealer_id, order_no, status, sale_price, sale_currency, subtotal, itbis, total, sale_type)
values ('b7111111-1111-4111-8111-000000000001', 'FEE-ORDER-2', 'draft', 1000, 'DOP', 1000, 0, 1000, 'financed');

select throws_ok(
  $$insert into public.sale_order_fees (dealer_id, sale_order_id, concept, amount, currency, mode, base_amount)
    values ('b7111111-1111-4111-8111-000000000001',
            (select id from public.sale_orders where order_no = 'FEE-ORDER-1'),
            'placa', 1, 'DOP', 'additional', 1)$$,
  '23505', null,
  'a concept cannot duplicate within the same order'
);
select throws_ok(
  $$insert into public.sale_order_fees (dealer_id, sale_order_id, concept, amount, currency, mode, base_amount)
    values ('b7222222-2222-4222-8222-000000000002',
            (select id from public.sale_orders where order_no = 'FEE-ORDER-2'),
            'placa', 1, 'DOP', 'additional', 1)$$,
  '23503', null,
  'a fee line cannot link another dealer order'
);

insert into public.invoices (dealer_id, invoice_no, ncf_type, ncf, customer_name, order_id)
values (
  'b7111111-1111-4111-8111-000000000001', 'FEE-INV-1', 'B02', 'B0200000090', 'Cliente Fee',
  (select id from public.sale_orders where order_no = 'FEE-ORDER-1')
);
select is(
  jsonb_array_length((select fee_breakdown from public.invoices where invoice_no = 'FEE-INV-1')),
  3,
  'the invoice freezes the full fee breakdown'
);
select is(
  (select fee_breakdown -> 0 ->> 'policy_version' from public.invoices where invoice_no = 'FEE-INV-1'),
  'd1-manual-v1',
  'the existing invoice snapshot keeps its original legacy version reference'
);

select throws_ok(
  $$update public.sale_order_fees set mode = 'additional'
    where sale_order_id = (select id from public.sale_orders where order_no = 'FEE-ORDER-1')
      and concept = 'placa'$$,
  '23514', null,
  'fees cannot change after the invoice exists'
);
select throws_ok(
  $$delete from public.sale_order_fees
    where sale_order_id = (select id from public.sale_orders where order_no = 'FEE-ORDER-1')
      and concept = 'marbete'$$,
  '23514', null,
  'frozen fees cannot be deleted'
);

select * from finish();
rollback;
