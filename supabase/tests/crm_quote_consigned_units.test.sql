create extension if not exists pgtap with schema extensions;

begin;
select plan(17);

select ok(
  not has_function_privilege('anon', 'public.crm_vehicle_sale_price(uuid,uuid)', 'EXECUTE'),
  'anonymous users cannot read the CRM sale price'
);
select ok(
  has_function_privilege('authenticated', 'public.crm_vehicle_sale_price(uuid,uuid)', 'EXECUTE'),
  'the CRM price function is callable by the signed-in user, scoped to their dealer'
);

insert into public.dealers (id, name, slug, status, plan) values
  ('f7111111-1111-4111-8111-111111111111', 'Consigned Quote A', 'consigned-quote-a', 'active', 'pro'),
  ('f7222222-2222-4222-8222-222222222222', 'Consigned Quote B', 'consigned-quote-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f7111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'consigned-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Consigned Seller"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f7111111-1111-4111-8111-111111111111', role = 'sales'
where id = 'f7111111-1111-4111-8111-111111111110';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.leads (id, dealer_id, name) values
  ('f7111111-1111-4111-8111-111111111100', 'f7111111-1111-4111-8111-111111111111', 'Lead A');
insert into public.customers (id, dealer_id, full_name)
values ('f7111111-1111-4111-8111-111111111201', 'f7111111-1111-4111-8111-111111111111', 'Cliente A');

-- Vehículos del dealer A: tres consignados (con precio, sin precio, con precio) y uno propio disponible.
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status, source, list_price, list_currency) values
  ('f7111111-1111-4111-8111-111111111301', 'f7111111-1111-4111-8111-111111111111', 'CQ-001', 'CQVIN00000000001', 'Toyota', 'Corolla', 'available', 'purchase', 850000, 'DOP'),
  ('f7111111-1111-4111-8111-111111111302', 'f7111111-1111-4111-8111-111111111111', 'CQ-002', 'CQVIN00000000002', 'Toyota', 'Yaris', 'available', 'purchase', null, 'DOP'),
  ('f7111111-1111-4111-8111-111111111303', 'f7111111-1111-4111-8111-111111111111', 'CQ-003', 'CQVIN00000000003', 'Kia', 'Rio', 'available', 'purchase', 700000, 'DOP'),
  ('f7111111-1111-4111-8111-111111111304', 'f7111111-1111-4111-8111-111111111111', 'CQ-004', 'CQVIN00000000004', 'Honda', 'Fit', 'available', 'purchase', 500000, 'DOP'),
  ('f7222222-2222-4222-8222-222222222301', 'f7222222-2222-4222-8222-222222222222', 'CQ-B01', 'CQVIN0000000B001', 'Ford', 'Fiesta', 'available', 'purchase', 400000, 'DOP');

insert into public.consignments (id, dealer_id, vehicle_id, owner_name, list_price, agreed_currency) values
  ('f7111111-1111-4111-8111-111111111401', 'f7111111-1111-4111-8111-111111111111', 'f7111111-1111-4111-8111-111111111301', 'Propietario 1', 700000, 'DOP'),
  ('f7111111-1111-4111-8111-111111111402', 'f7111111-1111-4111-8111-111111111111', 'f7111111-1111-4111-8111-111111111302', 'Propietario 2', null, 'DOP'),
  ('f7111111-1111-4111-8111-111111111403', 'f7111111-1111-4111-8111-111111111111', 'f7111111-1111-4111-8111-111111111303', 'Propietario 3', 600000, 'DOP'),
  ('f7222222-2222-4222-8222-222222222401', 'f7222222-2222-4222-8222-222222222222', 'f7222222-2222-4222-8222-222222222301', 'Propietario B', 400000, 'DOP');

-- Las unidades 301, 302, 303 y la de B quedan consignadas; la 304 es propia y sigue disponible.
update public.vehicles set status = 'available' where id = 'f7111111-1111-4111-8111-111111111304';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f7111111-1111-4111-8111-111111111110","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'f7111111-1111-4111-8111-111111111110', true);

select is(
  (select list_price from public.crm_available_vehicles where id = 'f7111111-1111-4111-8111-111111111301'),
  700000.00::numeric,
  'a consigned unit is offered at the price agreed with its owner, not the vehicle list price'
);
select is(
  (select is_consigned from public.crm_available_vehicles where id = 'f7111111-1111-4111-8111-111111111301'),
  true,
  'the CRM inventory marks the unit as consigned'
);
select is(
  (select count(*) from public.crm_available_vehicles where id = 'f7111111-1111-4111-8111-111111111302'),
  0::bigint,
  'a consigned unit without an agreed price is not offered'
);
select is(
  (select count(*) from public.crm_available_vehicles where id = 'f7222222-2222-4222-8222-222222222301'),
  0::bigint,
  'a consigned unit of another dealer is never visible'
);
select is(
  (select count(*) from public.crm_vehicle_sale_price('f7222222-2222-4222-8222-222222222222', 'f7222222-2222-4222-8222-222222222301')),
  0::bigint,
  'the price function does not reveal prices of another dealer'
);
select is(
  (select list_price from public.crm_available_vehicles where id = 'f7111111-1111-4111-8111-111111111304'),
  500000.00::numeric,
  'an own available unit keeps its list price'
);

reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.sub', 'f7111111-1111-4111-8111-111111111110', true);

select throws_ok(
  $$insert into public.lead_vehicle_quotes (id, dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until)
    select 'f7111111-1111-4111-8111-111111111501', v.dealer_id, 'f7111111-1111-4111-8111-111111111100', v.id,
      jsonb_build_object('stock_no', v.stock_no, 'vin', v.vin, 'make', v.make, 'model', v.model, 'year', v.year,
        'color', v.color, 'mileage', v.mileage, 'engine', v.engine, 'transmission', v.transmission,
        'location', v.location, 'description', v.description, 'photos', to_jsonb(v.photos)),
      v.list_price, v.list_currency, '2099-12-31'
    from public.vehicles v where v.id = 'f7111111-1111-4111-8111-111111111301'$$,
  '23514', null,
  'a quote at the vehicle list price is rejected for a consigned unit'
);

select lives_ok(
  $$insert into public.lead_vehicle_quotes (id, dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until)
    select 'f7111111-1111-4111-8111-111111111502', v.dealer_id, 'f7111111-1111-4111-8111-111111111100', v.id,
      jsonb_build_object('stock_no', v.stock_no, 'vin', v.vin, 'make', v.make, 'model', v.model, 'year', v.year,
        'color', v.color, 'mileage', v.mileage, 'engine', v.engine, 'transmission', v.transmission,
        'location', v.location, 'description', v.description, 'photos', to_jsonb(v.photos)),
      700000, 'DOP', '2099-12-31'
    from public.vehicles v where v.id = 'f7111111-1111-4111-8111-111111111301'$$,
  'a quote at the consignment price is accepted for a consigned unit'
);

select throws_ok(
  $$insert into public.lead_vehicle_quotes (id, dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until)
    select 'f7111111-1111-4111-8111-111111111503', v.dealer_id, 'f7111111-1111-4111-8111-111111111100', v.id,
      jsonb_build_object('stock_no', v.stock_no, 'vin', v.vin, 'make', v.make, 'model', v.model, 'year', v.year,
        'color', v.color, 'mileage', v.mileage, 'engine', v.engine, 'transmission', v.transmission,
        'location', v.location, 'description', v.description, 'photos', to_jsonb(v.photos)),
      500000, 'DOP', '2099-12-31'
    from public.vehicles v where v.id = 'f7111111-1111-4111-8111-111111111302'$$,
  '23514', null,
  'a consigned unit without an agreed price cannot be quoted'
);

select lives_ok(
  $$update public.lead_vehicle_quotes set status = 'sent' where id = 'f7111111-1111-4111-8111-111111111502';
    update public.lead_vehicle_quotes set status = 'accepted' where id = 'f7111111-1111-4111-8111-111111111502'$$,
  'the consigned-unit quote can be sent and accepted'
);

select lives_ok(
  $$select public.create_sale_order_with_initial_payment_from_lead_with_quote(
    'f7111111-1111-4111-8111-111111111111',
    'f7111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-CQ-01","customer_id":"f7111111-1111-4111-8111-111111111201","vehicle_id":"f7111111-1111-4111-8111-111111111301","sale_price":700000,"sale_currency":"DOP","subtotal":593220.34,"itbis":106779.66,"total":700000,"down_payment":0,"financed_amount":700000,"dealer_financed_amount":0,"dealer_term_months":0,"dealer_interest_rate":0,"term_months":0,"interest_rate":0,"placa_amount":0,"marbete_amount":0,"co2_amount":0,"sale_date":"2026-11-13","sale_type":"financed","ncf_type":"B02"}'::jsonb,
    null, null, null, null,
    'f7111111-1111-4111-8111-111111111100',
    'f7111111-1111-4111-8111-111111111502'
  )$$,
  'the CRM quote of a consigned unit hands off to an ERP sale order'
);
select is(
  (select lead_id::text from public.sale_orders where order_no = 'OV-CQ-01'),
  'f7111111-1111-4111-8111-111111111100',
  'the resulting order is linked to the lead'
);

-- Un cambio del precio pactado invalida la cotización aceptada.
insert into public.lead_vehicle_quotes (id, dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until)
select 'f7111111-1111-4111-8111-111111111504', v.dealer_id, 'f7111111-1111-4111-8111-111111111100', v.id,
  jsonb_build_object('stock_no', v.stock_no, 'vin', v.vin, 'make', v.make, 'model', v.model, 'year', v.year,
    'color', v.color, 'mileage', v.mileage, 'engine', v.engine, 'transmission', v.transmission,
    'location', v.location, 'description', v.description, 'photos', to_jsonb(v.photos)),
  600000, 'DOP', '2099-12-31'
from public.vehicles v where v.id = 'f7111111-1111-4111-8111-111111111303';
update public.lead_vehicle_quotes set status = 'sent' where id = 'f7111111-1111-4111-8111-111111111504';
update public.lead_vehicle_quotes set status = 'accepted' where id = 'f7111111-1111-4111-8111-111111111504';
update public.consignments set list_price = 650000 where id = 'f7111111-1111-4111-8111-111111111403';

select throws_ok(
  $$select public.create_sale_order_with_initial_payment_from_lead_with_quote(
    'f7111111-1111-4111-8111-111111111111',
    'f7111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-CQ-STALE","customer_id":"f7111111-1111-4111-8111-111111111201","vehicle_id":"f7111111-1111-4111-8111-111111111303","sale_price":600000,"sale_currency":"DOP","total":600000,"down_payment":0,"financed_amount":600000,"sale_type":"financed"}'::jsonb,
    null, null, null, null,
    'f7111111-1111-4111-8111-111111111100',
    'f7111111-1111-4111-8111-111111111504'
  )$$,
  '23514', null,
  'the handoff rejects a quote after the agreed consignment price changes'
);
select is(
  (select count(*) from public.sale_orders where order_no = 'OV-CQ-STALE'),
  0::bigint,
  'a stale-price rejection leaves no sale order behind'
);

-- Devuelta al propietario, la unidad deja de poder cotizarse.
update public.consignments set status = 'returned' where id = 'f7111111-1111-4111-8111-111111111403';
select throws_ok(
  $$insert into public.lead_vehicle_quotes (id, dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until)
    select 'f7111111-1111-4111-8111-111111111505', v.dealer_id, 'f7111111-1111-4111-8111-111111111100', v.id,
      jsonb_build_object('stock_no', v.stock_no, 'vin', v.vin, 'make', v.make, 'model', v.model, 'year', v.year,
        'color', v.color, 'mileage', v.mileage, 'engine', v.engine, 'transmission', v.transmission,
        'location', v.location, 'description', v.description, 'photos', to_jsonb(v.photos)),
      650000, 'DOP', '2099-12-31'
    from public.vehicles v where v.id = 'f7111111-1111-4111-8111-111111111303'$$,
  '23514', null,
  'a unit returned to its owner can no longer be quoted'
);

select * from finish();
rollback;
