create extension if not exists pgtap with schema extensions;

begin;
select plan(16);

insert into public.dealers (id, name, slug, status)
values ('d9222222-2222-4222-8222-000000000001', 'Profitability A', 'profitability-a', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  'd9222222-2222-4222-8222-000000000011',
  'authenticated', 'authenticated', 'profitability-finance@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Profitability Finance"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'd9222222-2222-4222-8222-000000000001', role = 'finance'
where id = 'd9222222-2222-4222-8222-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name)
values ('d9222222-2222-4222-8222-000000000021', 'd9222222-2222-4222-8222-000000000001', 'Cliente Rentabilidad');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status, source, purchase_price, purchase_currency)
values
  ('d9222222-2222-4222-8222-000000000101', 'd9222222-2222-4222-8222-000000000001', 'PROF-1', 'PROFITABILITY00001', 'Toyota', 'Corolla', 'reserved', 'purchase', 800000, 'DOP'),
  ('d9222222-2222-4222-8222-000000000102', 'd9222222-2222-4222-8222-000000000001', 'PROF-2', 'PROFITABILITY00002', 'Honda', 'Civic', 'reserved', 'purchase', 700000, 'DOP'),
  ('d9222222-2222-4222-8222-000000000103', 'd9222222-2222-4222-8222-000000000001', 'PROF-3', 'PROFITABILITY00003', 'Hyundai', 'Tucson', 'reserved', 'consignment', 0, 'DOP'),
  ('d9222222-2222-4222-8222-000000000104', 'd9222222-2222-4222-8222-000000000001', 'PROF-4', 'PROFITABILITY00004', 'Kia', 'Sportage', 'reserved', 'purchase', 800000, 'DOP');

insert into public.consignments (dealer_id, vehicle_id, owner_name, status, commission_rate, commission_amount)
values ('d9222222-2222-4222-8222-000000000001', 'd9222222-2222-4222-8222-000000000103', 'Propietario Sintético', 'in', 5, 50000);

insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total, sale_type)
values
  ('d9222222-2222-4222-8222-000000000201', 'd9222222-2222-4222-8222-000000000001', 'PROF-ORD-1', 'd9222222-2222-4222-8222-000000000021', 'd9222222-2222-4222-8222-000000000101', 'confirmed', 1000000, 'DOP', 1000000, 0, 1000000, 'cash'),
  ('d9222222-2222-4222-8222-000000000202', 'd9222222-2222-4222-8222-000000000001', 'PROF-ORD-2', 'd9222222-2222-4222-8222-000000000021', 'd9222222-2222-4222-8222-000000000102', 'confirmed', 900000, 'DOP', 900000, 0, 900000, 'cash'),
  ('d9222222-2222-4222-8222-000000000203', 'd9222222-2222-4222-8222-000000000001', 'PROF-ORD-3', 'd9222222-2222-4222-8222-000000000021', 'd9222222-2222-4222-8222-000000000103', 'confirmed', 1000000, 'DOP', 1000000, 0, 1000000, 'cash'),
  ('d9222222-2222-4222-8222-000000000204', 'd9222222-2222-4222-8222-000000000001', 'PROF-ORD-4', 'd9222222-2222-4222-8222-000000000021', 'd9222222-2222-4222-8222-000000000104', 'confirmed', 15000, 'USD', 15000, 0, 15000, 'cash');

insert into public.vehicle_cost_components (
  dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization, validation_status, validated_at, validated_by
) values
  (
    'd9222222-2222-4222-8222-000000000001', 'd9222222-2222-4222-8222-000000000101',
    'purchase', 800000, 'DOP', 800000, 'capitalize', 'validated', now(), 'd9222222-2222-4222-8222-000000000011'
  ),
  (
    'd9222222-2222-4222-8222-000000000001', 'd9222222-2222-4222-8222-000000000104',
    'purchase', 800000, 'DOP', 800000, 'capitalize', 'validated', now(), 'd9222222-2222-4222-8222-000000000011'
  );

select has_table('public', 'vehicle_cost_components', 'cost components table exists');
select has_table('public', 'sale_profitability', 'profitability snapshot table exists');
select has_column('public', 'consignments', 'commission_amount', 'consignment commission is explicit');

insert into public.invoices (dealer_id, invoice_no, ncf_type, ncf, customer_name, order_id, issue_date)
values ('d9222222-2222-4222-8222-000000000001', 'PROF-INV-1', 'B02', 'B0200000091', 'Cliente Rentabilidad', 'd9222222-2222-4222-8222-000000000201', '2026-05-10');
select is(
  (select cost_status from public.sale_profitability where sale_order_id = 'd9222222-2222-4222-8222-000000000201'),
  'validated',
  'a validated purchase component produces a validated margin'
);
select is(
  (select margin_amount from public.sale_profitability where sale_order_id = 'd9222222-2222-4222-8222-000000000201'),
  200000::numeric,
  'own-vehicle margin is sale price minus validated cost'
);

update public.vehicles set purchase_price = 1, list_price = 2000000
where id = 'd9222222-2222-4222-8222-000000000101';
select is(
  (select margin_amount from public.sale_profitability where sale_order_id = 'd9222222-2222-4222-8222-000000000201'),
  200000::numeric,
  'later list/cost changes do not rewrite the historical margin'
);

insert into public.sale_profitability_adjustments (dealer_id, profitability_id, amount, reason)
values (
  'd9222222-2222-4222-8222-000000000001',
  (select id from public.sale_profitability where sale_order_id = 'd9222222-2222-4222-8222-000000000201'),
  10000, 'Ajuste de costo sintético'
);
select is(
  (select margin_amount - (select coalesce(sum(amount), 0) from public.sale_profitability_adjustments a where a.profitability_id = p.id)
   from public.sale_profitability p where p.sale_order_id = 'd9222222-2222-4222-8222-000000000201'),
  190000::numeric,
  'a later cost adjustment changes the adjusted margin without rewriting the original'
);

insert into public.sale_profitability_adjustments (dealer_id, profitability_id, amount, reason)
values (
  'd9222222-2222-4222-8222-000000000001',
  (select id from public.sale_profitability where sale_order_id = 'd9222222-2222-4222-8222-000000000201'),
  -5000, 'Reverso parcial sintético'
);
select is(
  (select margin_amount - (select coalesce(sum(amount), 0) from public.sale_profitability_adjustments a where a.profitability_id = p.id)
   from public.sale_profitability p where p.sale_order_id = 'd9222222-2222-4222-8222-000000000201'),
  195000::numeric,
  'a negative adjustment reduces the adjustment total without rewriting the original'
);

insert into public.invoices (dealer_id, invoice_no, ncf_type, ncf, customer_name, order_id, issue_date)
values ('d9222222-2222-4222-8222-000000000001', 'PROF-INV-2', 'B02', 'B0200000092', 'Cliente Rentabilidad', 'd9222222-2222-4222-8222-000000000202', '2026-05-11');
select is(
  (select cost_status from public.sale_profitability where sale_order_id = 'd9222222-2222-4222-8222-000000000202'),
  'pending',
  'a sale without validated components keeps the cost pending'
);
select is(
  (select margin_amount from public.sale_profitability where sale_order_id = 'd9222222-2222-4222-8222-000000000202'),
  null,
  'pending cost does not produce a definitive margin'
);

insert into public.invoices (dealer_id, invoice_no, ncf_type, ncf, customer_name, order_id, issue_date)
values ('d9222222-2222-4222-8222-000000000001', 'PROF-INV-3', 'B02', 'B0200000093', 'Cliente Rentabilidad', 'd9222222-2222-4222-8222-000000000203', '2026-05-12');
select is(
  (select sale_kind from public.sale_profitability where sale_order_id = 'd9222222-2222-4222-8222-000000000203'),
  'consignment',
  'the snapshot distinguishes consignment sales'
);
select is(
  (select revenue_amount from public.sale_profitability where sale_order_id = 'd9222222-2222-4222-8222-000000000203'),
  50000::numeric,
  'consignment revenue is the dealer commission, not the full unit price'
);
select is(
  (select owner_amount from public.sale_profitability where sale_order_id = 'd9222222-2222-4222-8222-000000000203'),
  950000::numeric,
  'the consignment owner amount stays separate'
);

insert into public.invoices (dealer_id, invoice_no, ncf_type, ncf, customer_name, order_id, issue_date)
values ('d9222222-2222-4222-8222-000000000001', 'PROF-INV-4', 'B02', 'B0200000094', 'Cliente Rentabilidad', 'd9222222-2222-4222-8222-000000000204', '2026-05-13');
select is(
  (select cost_status from public.sale_profitability where sale_order_id = 'd9222222-2222-4222-8222-000000000204'),
  'pending',
  'a USD sale without historical rate keeps profitability pending'
);
select is(
  (select revenue_amount from public.sale_profitability where sale_order_id = 'd9222222-2222-4222-8222-000000000204'),
  null,
  'a USD sale without rate does not invent revenue'
);

select throws_ok(
  $$update public.vehicle_cost_components set notes = 'alterado'
    where vehicle_id = 'd9222222-2222-4222-8222-000000000101'$$,
  '23514', null,
  'validated cost components are immutable'
);

select * from finish();
rollback;
