create extension if not exists pgtap with schema extensions;

begin;
select plan(13);

select has_column('public', 'lead_vehicle_quotes', 'quote_no', 'quotes carry a per-dealer number');
select has_table('public', 'lead_quote_counters', 'the quote number counter lives in its own table');
select ok(
  not has_function_privilege('authenticated', 'public.generate_lead_quote_no(uuid,timestamptz)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.generate_lead_quote_no(uuid,timestamptz)', 'EXECUTE')
    and not has_function_privilege('service_role', 'public.generate_lead_quote_no(uuid,timestamptz)', 'EXECUTE'),
  'only the insert trigger can draw quote numbers'
);
select ok(
  exists (select 1 from pg_constraint where conname = 'lead_vehicle_quotes_dealer_quote_no_key' and contype = 'u'),
  'a quote number is unique within its dealer'
);

insert into public.dealers (id, name, slug, status, plan) values
  ('f8111111-1111-4111-8111-111111111111', 'Number Dealer A', 'number-dealer-a', 'active', 'pro'),
  ('f8222222-2222-4222-8222-222222222222', 'Number Dealer B', 'number-dealer-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f8111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'number-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Number Seller A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f8222222-2222-4222-8222-222222222220', 'authenticated', 'authenticated', 'number-b-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Number Seller B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f8111111-1111-4111-8111-111111111111', role = 'sales'
where id = 'f8111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'f8222222-2222-4222-8222-222222222222', role = 'sales'
where id = 'f8222222-2222-4222-8222-222222222220';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.leads (id, dealer_id, name) values
  ('f8111111-1111-4111-8111-111111111100', 'f8111111-1111-4111-8111-111111111111', 'Number Lead A'),
  ('f8222222-2222-4222-8222-222222222200', 'f8222222-2222-4222-8222-222222222222', 'Number Lead B');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, year, status, source, list_price, list_currency)
values
  ('f8111111-1111-4111-8111-111111111301', 'f8111111-1111-4111-8111-111111111111', 'NU-001', 'NUMBERVIN00000001', 'Honda', 'Civic', 2021, 'available', 'purchase', 850000, 'DOP'),
  ('f8222222-2222-4222-8222-222222222301', 'f8222222-2222-4222-8222-222222222222', 'NU-002', 'NUMBERVIN00000002', 'Kia', 'Sportage', 2023, 'available', 'purchase', 26000, 'USD');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select set_config('request.jwt.claim.sub', 'f8111111-1111-4111-8111-111111111110', true);
insert into public.lead_vehicle_quotes (id, dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until)
select 'f8111111-1111-4111-8111-111111111401', v.dealer_id, 'f8111111-1111-4111-8111-111111111100', v.id,
  jsonb_build_object(
    'stock_no', v.stock_no, 'vin', v.vin, 'make', v.make, 'model', v.model,
    'year', v.year, 'color', v.color, 'mileage', v.mileage, 'engine', v.engine,
    'transmission', v.transmission, 'location', v.location, 'description', v.description,
    'photos', to_jsonb(v.photos)
  ),
  v.list_price, v.list_currency, '2099-12-31'
from public.vehicles v where v.id = 'f8111111-1111-4111-8111-111111111301';

-- Un número enviado por el cliente se descarta: la base siempre asigna el siguiente.
insert into public.lead_vehicle_quotes (id, dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until, quote_no)
select 'f8111111-1111-4111-8111-111111111402', v.dealer_id, 'f8111111-1111-4111-8111-111111111100', v.id,
  jsonb_build_object(
    'stock_no', v.stock_no, 'vin', v.vin, 'make', v.make, 'model', v.model,
    'year', v.year, 'color', v.color, 'mileage', v.mileage, 'engine', v.engine,
    'transmission', v.transmission, 'location', v.location, 'description', v.description,
    'photos', to_jsonb(v.photos)
  ),
  v.list_price, v.list_currency, '2099-12-31', 'COT-2000-9999'
from public.vehicles v where v.id = 'f8111111-1111-4111-8111-111111111301';

select set_config('request.jwt.claim.sub', 'f8222222-2222-4222-8222-222222222220', true);
insert into public.lead_vehicle_quotes (id, dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until)
select 'f8222222-2222-4222-8222-222222222401', v.dealer_id, 'f8222222-2222-4222-8222-222222222200', v.id,
  jsonb_build_object(
    'stock_no', v.stock_no, 'vin', v.vin, 'make', v.make, 'model', v.model,
    'year', v.year, 'color', v.color, 'mileage', v.mileage, 'engine', v.engine,
    'transmission', v.transmission, 'location', v.location, 'description', v.description,
    'photos', to_jsonb(v.photos)
  ),
  v.list_price, v.list_currency, '2099-12-31'
from public.vehicles v where v.id = 'f8222222-2222-4222-8222-222222222301';

select is(
  (select quote_no from public.lead_vehicle_quotes where id = 'f8111111-1111-4111-8111-111111111401'),
  'COT-' || to_char(now() at time zone 'America/Santo_Domingo', 'YYYY') || '-0001',
  'the first quote of a dealer is numbered COT-AAAA-0001'
);
select is(
  (select quote_no from public.lead_vehicle_quotes where id = 'f8111111-1111-4111-8111-111111111402'),
  'COT-' || to_char(now() at time zone 'America/Santo_Domingo', 'YYYY') || '-0002',
  'the next quote is sequential and ignores a number supplied by the caller'
);
select is(
  (select quote_no from public.lead_vehicle_quotes where id = 'f8222222-2222-4222-8222-222222222401'),
  'COT-' || to_char(now() at time zone 'America/Santo_Domingo', 'YYYY') || '-0001',
  'each dealer numbers its own quotes from 0001'
);

-- Una alta que falla no consume número: la numeración sigue sin huecos.
select set_config('request.jwt.claim.sub', 'f8111111-1111-4111-8111-111111111110', true);
select throws_ok(
  $$insert into public.lead_vehicle_quotes (dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until, charges)
    select v.dealer_id, 'f8111111-1111-4111-8111-111111111100', v.id,
      jsonb_build_object(
        'stock_no', v.stock_no, 'vin', v.vin, 'make', v.make, 'model', v.model,
        'year', v.year, 'color', v.color, 'mileage', v.mileage, 'engine', v.engine,
        'transmission', v.transmission, 'location', v.location, 'description', v.description,
        'photos', to_jsonb(v.photos)
      ),
      v.list_price, v.list_currency, '2099-12-31', '[{"concept":"","amount":1,"currency":"DOP"}]'::jsonb
    from public.vehicles v where v.id = 'f8111111-1111-4111-8111-111111111301'$$,
  '23514', null, 'an invalid quote is rejected'
);
insert into public.lead_vehicle_quotes (id, dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until)
select 'f8111111-1111-4111-8111-111111111403', v.dealer_id, 'f8111111-1111-4111-8111-111111111100', v.id,
  jsonb_build_object(
    'stock_no', v.stock_no, 'vin', v.vin, 'make', v.make, 'model', v.model,
    'year', v.year, 'color', v.color, 'mileage', v.mileage, 'engine', v.engine,
    'transmission', v.transmission, 'location', v.location, 'description', v.description,
    'photos', to_jsonb(v.photos)
  ),
  v.list_price, v.list_currency, '2099-12-31'
from public.vehicles v where v.id = 'f8111111-1111-4111-8111-111111111301';
select is(
  (select quote_no from public.lead_vehicle_quotes where id = 'f8111111-1111-4111-8111-111111111403'),
  'COT-' || to_char(now() at time zone 'America/Santo_Domingo', 'YYYY') || '-0003',
  'a rejected insert leaves no gap in the numbering'
);

reset role;
select throws_ok(
  $$update public.lead_vehicle_quotes set quote_no = 'COT-2000-0001' where id = 'f8111111-1111-4111-8111-111111111401'$$,
  '42501', null, 'a quote number cannot be changed once assigned'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f8111111-1111-4111-8111-111111111110', true);
select throws_ok(
  $$update public.lead_vehicle_quotes set quote_no = 'COT-2000-0001' where id = 'f8111111-1111-4111-8111-111111111401'$$,
  '42501', null, 'CRM users cannot edit the quote number'
);
select throws_ok(
  $$select last_value from public.lead_quote_counters$$,
  '42501', null, 'CRM users cannot read or move the quote counters'
);
select is(
  (select count(*) from public.lead_vehicle_quotes where quote_no is not null),
  3::bigint,
  'a CRM user reads the numbers of the quotes of their own dealer only'
);

select * from finish();
rollback;
