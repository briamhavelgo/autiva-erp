create extension if not exists pgtap with schema extensions;

begin;
select plan(36);

select has_view('public', 'crm_available_vehicles', 'CRM inventory exposes only a dedicated view');
select has_table('public', 'lead_vehicle_quotes', 'CRM quotes have a dedicated snapshot table');
select is(
  (select reloptions @> array['security_invoker=true'] from pg_class where oid = 'public.crm_available_vehicles'::regclass),
  true,
  'CRM inventory view runs with the querying user permissions'
);
select ok(
  not exists (
    select 1 from pg_attribute
    where attrelid = 'public.crm_available_vehicles'::regclass
      and attname in ('purchase_price', 'purchase_currency', 'cif_usd', 'cif_exchange_rate', 'co2_amount')
      and not attisdropped
  ),
  'CRM inventory view omits purchase and tax cost columns'
);
select ok(
  (select definition !~* 'vehicle_costs|purchase_price|purchase_currency|cif_usd|cif_exchange_rate|co2_amount'
   from pg_views where schemaname = 'public' and viewname = 'crm_available_vehicles'),
  'CRM inventory view never reads cost or accounting relations'
);
select ok(
  exists (select 1 from pg_constraint where conname = 'lead_vehicle_quotes_vehicle_id_fkey' and contype = 'f'),
  'quotes retain a vehicle relationship'
);

insert into public.dealers (id, name, slug, status, plan) values
  ('f5111111-1111-4111-8111-111111111111', 'Quote Dealer A', 'quote-dealer-a', 'active', 'pro'),
  ('f5222222-2222-4222-8222-222222222222', 'Quote Dealer B', 'quote-dealer-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f5111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'quote-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Quote Seller A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f5111111-1111-4111-8111-111111111112', 'authenticated', 'authenticated', 'quote-a-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Quote Finance A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f5222222-2222-4222-8222-222222222220', 'authenticated', 'authenticated', 'quote-b-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Quote Seller B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f5111111-1111-4111-8111-111111111111', role = 'sales'
where id = 'f5111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'f5111111-1111-4111-8111-111111111111', role = 'finance'
where id = 'f5111111-1111-4111-8111-111111111112';
update public.profiles set dealer_id = 'f5222222-2222-4222-8222-222222222222', role = 'sales'
where id = 'f5222222-2222-4222-8222-222222222220';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.leads (id, dealer_id, name) values
  ('f5111111-1111-4111-8111-111111111100', 'f5111111-1111-4111-8111-111111111111', 'Quote Lead A'),
  ('f5222222-2222-4222-8222-222222222200', 'f5222222-2222-4222-8222-222222222222', 'Quote Lead B');

insert into public.vehicles (
  id, dealer_id, stock_no, vin, make, model, year, color, mileage, engine, transmission,
  status, purchase_price, purchase_currency, list_price, list_currency, location, description, photos
) values
  ('f5111111-1111-4111-8111-111111111301', 'f5111111-1111-4111-8111-111111111111', 'QA-001', 'QUOTEAVIN000000001', 'Honda', 'Civic', 2021, 'Azul', 50000, '2.0L', 'Automática', 'available', 400000, 'DOP', 850000, 'DOP', 'Santo Domingo', 'Sedán compacto', array['https://example.test/civic.jpg']),
  ('f5111111-1111-4111-8111-111111111302', 'f5111111-1111-4111-8111-111111111111', 'QA-002', 'QUOTEAVIN000000002', 'Toyota', 'Camry', 2022, 'Gris', 30000, '2.5L', 'Automática', 'available', 12000, 'USD', 22000, 'USD', 'Santo Domingo', 'Sedán mediano', array[]::text[]),
  ('f5111111-1111-4111-8111-111111111303', 'f5111111-1111-4111-8111-111111111111', 'QA-003', 'QUOTEAVIN000000003', 'Nissan', 'Versa', 2020, 'Blanco', 60000, '1.6L', 'Manual', 'sold', 300000, 'DOP', 650000, 'DOP', 'Santo Domingo', 'Vehículo vendido', array[]::text[]),
  ('f5222222-2222-4222-8222-222222222301', 'f5222222-2222-4222-8222-222222222222', 'QB-001', 'QUOTEAVIN000000004', 'Kia', 'Sportage', 2023, 'Negro', 20000, '2.0L', 'Automática', 'available', 14000, 'USD', 26000, 'USD', 'Santiago', 'SUV', array[]::text[]);

insert into public.vehicle_costs (dealer_id, vehicle_id, type, amount, currency)
values ('f5111111-1111-4111-8111-111111111111', 'f5111111-1111-4111-8111-111111111301', 'purchase', 400000, 'DOP');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f5111111-1111-4111-8111-111111111110', true);

select results_eq(
  $$select make from public.vehicles where id = 'f5111111-1111-4111-8111-111111111301'$$,
  array['Honda']::text[], 'authenticated users retain access to non-cost vehicle columns'
);
select throws_ok(
  $$select purchase_price from public.vehicles where id = 'f5111111-1111-4111-8111-111111111301'$$,
  '42501', null, 'authenticated users cannot read vehicle purchase costs directly'
);
select throws_ok(
  $$select dealer_invoice_no from public.vehicles where id = 'f5111111-1111-4111-8111-111111111301'$$,
  '42501', null, 'authenticated users cannot read dealer invoice identifiers directly'
);
select throws_ok(
  $$select amount from public.vehicle_costs where vehicle_id = 'f5111111-1111-4111-8111-111111111301'$$,
  '42501', null, 'authenticated users cannot read vehicle_costs directly'
);
reset role;
set local role anon;
select throws_ok(
  $$select amount from public.vehicle_costs where vehicle_id = 'f5111111-1111-4111-8111-111111111301'$$,
  '42501', null, 'anonymous users cannot read vehicle_costs'
);
reset role;
set local role service_role;
select is(
  (select purchase_price from public.vehicles where id = 'f5111111-1111-4111-8111-111111111301'),
  400000::numeric, 'ERP server role retains access to vehicle purchase costs'
);
select is(
  (select amount from public.vehicle_costs where vehicle_id = 'f5111111-1111-4111-8111-111111111301'),
  400000::numeric, 'ERP server role retains access to vehicle_costs'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f5111111-1111-4111-8111-111111111110', true);

select is((select count(*) from public.crm_available_vehicles), 2::bigint, 'sales sees only available vehicles from their dealer');
select results_eq(
  $$insert into public.lead_vehicle_quotes (dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, conditions, valid_until)
    values (
      'f5111111-1111-4111-8111-111111111111',
      'f5111111-1111-4111-8111-111111111100',
      'f5111111-1111-4111-8111-111111111301',
      '{"stock_no":"QA-001","vin":"QUOTEAVIN000000001","make":"Honda","model":"Civic","year":2021,"color":"Azul","mileage":50000,"engine":"2.0L","transmission":"Automática","location":"Santo Domingo","description":"Sedán compacto","photos":["https://example.test/civic.jpg"]}',
      850000, 'DOP', 'Precio sujeto a disponibilidad.', '2099-12-31'
    ) returning status$$,
  array['draft']::text[], 'a sales user can create a DOP quote from a vehicle snapshot'
);
select results_eq(
  $$insert into public.lead_vehicle_quotes (dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, conditions, valid_until)
    values (
      'f5111111-1111-4111-8111-111111111111',
      'f5111111-1111-4111-8111-111111111100',
      'f5111111-1111-4111-8111-111111111302',
      '{"stock_no":"QA-002","vin":"QUOTEAVIN000000002","make":"Toyota","model":"Camry","year":2022,"color":"Gris","mileage":30000,"engine":"2.5L","transmission":"Automática","location":"Santo Domingo","description":"Sedán mediano","photos":[]}',
      22000, 'USD', null, '2099-12-31'
    ) returning status$$,
  array['draft']::text[], 'a USD quote preserves its own amount and currency'
);
select throws_ok(
  $$insert into public.lead_vehicle_quotes (dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until)
    values (
      'f5111111-1111-4111-8111-111111111111',
      'f5111111-1111-4111-8111-111111111100',
      'f5111111-1111-4111-8111-111111111301',
      '{"stock_no":"QA-001","vin":"QUOTEAVIN000000001","make":"Honda","model":"Civic","year":2021,"color":"Azul","mileage":50000,"engine":"2.0L","transmission":"Automática","location":"Santo Domingo","description":"Sedán compacto","photos":["https://example.test/civic.jpg"]}',
      1, 'DOP', '2099-12-31'
    )$$,
  '23514', null, 'quote prices cannot be forged below current list price'
);
select throws_ok(
  $$insert into public.lead_vehicle_quotes (dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until)
    values (
      'f5111111-1111-4111-8111-111111111111',
      'f5111111-1111-4111-8111-111111111100',
      'f5111111-1111-4111-8111-111111111303',
      '{"stock_no":"QA-003","vin":"QUOTEAVIN000000003","make":"Nissan","model":"Versa","year":2020,"color":"Blanco","mileage":60000,"engine":"1.6L","transmission":"Manual","location":"Santo Domingo","description":"Vehículo vendido","photos":[]}',
      650000, 'DOP', '2099-12-31'
    )$$,
  '23514', null, 'sold vehicles cannot be quoted'
);
select is((select status::text from public.vehicles where id = 'f5111111-1111-4111-8111-111111111301'), 'available', 'creating a quote does not reserve a vehicle');
select is((select count(*) from public.sale_orders where lead_id = 'f5111111-1111-4111-8111-111111111100'), 0::bigint, 'creating a quote does not create an ERP sale order');
select is((select price from public.lead_vehicle_quotes where vehicle_id = 'f5111111-1111-4111-8111-111111111301'), 850000::numeric, 'DOP quote amount is not converted');
select is((select currency::text from public.lead_vehicle_quotes where vehicle_id = 'f5111111-1111-4111-8111-111111111301'), 'DOP', 'DOP currency is snapshotted');
select is((select price from public.lead_vehicle_quotes where vehicle_id = 'f5111111-1111-4111-8111-111111111302'), 22000::numeric, 'USD quote amount is not converted');
select is((select currency::text from public.lead_vehicle_quotes where vehicle_id = 'f5111111-1111-4111-8111-111111111302'), 'USD', 'USD currency is snapshotted');

update public.vehicles set list_price = 900000 where id = 'f5111111-1111-4111-8111-111111111301';
select is((select price from public.lead_vehicle_quotes where vehicle_id = 'f5111111-1111-4111-8111-111111111301'), 850000::numeric, 'changing the list price cannot change an existing quote');
select is((select vehicle_snapshot->>'stock_no' from public.lead_vehicle_quotes where vehicle_id = 'f5111111-1111-4111-8111-111111111301'), 'QA-001', 'vehicle characteristics remain snapshotted');
select throws_ok(
  $$update public.lead_vehicle_quotes set price = 1 where vehicle_id = 'f5111111-1111-4111-8111-111111111301'$$,
  '42501', null, 'authenticated CRM users cannot update quote price'
);
select results_eq(
  $$update public.lead_vehicle_quotes set status = 'sent' where vehicle_id = 'f5111111-1111-4111-8111-111111111301' returning status$$,
  array['sent']::text[], 'draft quote can be marked sent'
);

update public.vehicles set status = 'sold' where id = 'f5111111-1111-4111-8111-111111111301';
select throws_ok(
  $$update public.lead_vehicle_quotes set status = 'accepted' where vehicle_id = 'f5111111-1111-4111-8111-111111111301'$$,
  '23514', null, 'a quote for a sold vehicle cannot be accepted'
);
select is((select status from public.lead_vehicle_quotes where vehicle_id = 'f5111111-1111-4111-8111-111111111301'), 'sent', 'failed acceptance leaves quote status unchanged');

reset role;
alter table public.lead_vehicle_quotes disable trigger lead_vehicle_quotes_enforce_snapshot;
update public.lead_vehicle_quotes
set valid_until = (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date - 1
where vehicle_id = 'f5111111-1111-4111-8111-111111111302';
alter table public.lead_vehicle_quotes enable trigger lead_vehicle_quotes_enforce_snapshot;
set local role authenticated;
select throws_ok(
  $$update public.lead_vehicle_quotes set status = 'sent' where vehicle_id = 'f5111111-1111-4111-8111-111111111302'$$,
  '23514', null, 'expired draft cannot be sent'
);

reset role;
update public.leads set archived_at = now()
where id = 'f5111111-1111-4111-8111-111111111100';
select set_config('request.jwt.claim.sub', 'f5111111-1111-4111-8111-111111111110', true);
set local role authenticated;
select throws_ok(
  $$update public.lead_vehicle_quotes set status = 'rejected' where vehicle_id = 'f5111111-1111-4111-8111-111111111301'$$,
  '23514', null, 'archived lead quotes cannot change status'
);

reset role;
select set_config('request.jwt.claim.sub', 'f5222222-2222-4222-8222-222222222220', true);
set local role authenticated;
select is((select count(*) from public.crm_available_vehicles), 1::bigint, 'other dealer sees only its available vehicle');
select is((select count(*) from public.lead_vehicle_quotes), 0::bigint, 'other dealer cannot read quotes');

select set_config('request.jwt.claim.sub', 'f5111111-1111-4111-8111-111111111112', true);
select is((select count(*) from public.crm_available_vehicles), 0::bigint, 'non-CRM roles cannot read the CRM inventory view');
select is((select count(*) from public.lead_vehicle_quotes), 0::bigint, 'non-CRM roles cannot read CRM quotes');

select * from finish();
rollback;
