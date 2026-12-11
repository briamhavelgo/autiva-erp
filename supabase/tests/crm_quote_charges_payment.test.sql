create extension if not exists pgtap with schema extensions;

begin;
select plan(18);

select has_column('public', 'lead_vehicle_quotes', 'charges', 'quotes keep their estimated charges');
select has_column('public', 'lead_vehicle_quotes', 'payment_form', 'quotes keep their payment form');
select has_column('public', 'lead_vehicle_quotes', 'payment_details', 'quotes keep their payment details');
select ok(
  has_function_privilege('authenticated', 'public.lead_quote_charges_valid(jsonb)', 'EXECUTE')
    and has_function_privilege('service_role', 'public.lead_quote_charges_valid(jsonb)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.lead_quote_charges_valid(jsonb)', 'EXECUTE'),
  'the charges validator is executable by CRM users and the server, never by anon'
);
select ok(public.lead_quote_charges_valid('[]'::jsonb), 'an empty charges list is valid');
select ok(
  public.lead_quote_charges_valid('[{"concept":"Placa","amount":3500.50,"currency":"DOP"}]'::jsonb),
  'a well-formed charge is valid'
);
select ok(
  not public.lead_quote_charges_valid('{"concept":"Placa","amount":10,"currency":"DOP"}'::jsonb),
  'charges must be an array'
);
select ok(
  not public.lead_quote_charges_valid('[{"concept":"Placa","amount":10.123,"currency":"DOP"}]'::jsonb),
  'charge amounts keep at most two decimals'
);

insert into public.dealers (id, name, slug, status, plan) values
  ('f7111111-1111-4111-8111-111111111111', 'Charges Dealer A', 'charges-dealer-a', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f7111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'charges-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Charges Seller A"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f7111111-1111-4111-8111-111111111111', role = 'sales'
where id = 'f7111111-1111-4111-8111-111111111110';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.leads (id, dealer_id, name) values
  ('f7111111-1111-4111-8111-111111111100', 'f7111111-1111-4111-8111-111111111111', 'Charges Lead A');

insert into public.vehicles (
  id, dealer_id, stock_no, vin, make, model, year, color, mileage, engine, transmission,
  status, purchase_price, purchase_currency, list_price, list_currency, location, description, photos
) values
  ('f7111111-1111-4111-8111-111111111301', 'f7111111-1111-4111-8111-111111111111', 'CH-001', 'CHARGESVIN0000001', 'Honda', 'Civic', 2021, 'Azul', 50000, '2.0L', 'Automática', 'available', 400000, 'DOP', 850000, 'DOP', 'Santo Domingo', 'Sedán compacto', array[]::text[]),
  ('f7111111-1111-4111-8111-111111111302', 'f7111111-1111-4111-8111-111111111111', 'CH-002', 'CHARGESVIN0000002', 'Toyota', 'Camry', 2022, 'Gris', 30000, '2.5L', 'Automática', 'available', 12000, 'USD', 22000, 'USD', 'Santo Domingo', 'Sedán mediano', array[]::text[]);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f7111111-1111-4111-8111-111111111110', true);

select results_eq(
  $$insert into public.lead_vehicle_quotes (dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until, charges, payment_form, payment_details)
    values (
      'f7111111-1111-4111-8111-111111111111',
      'f7111111-1111-4111-8111-111111111100',
      'f7111111-1111-4111-8111-111111111301',
      '{"stock_no":"CH-001","vin":"CHARGESVIN0000001","make":"Honda","model":"Civic","year":2021,"color":"Azul","mileage":50000,"engine":"2.0L","transmission":"Automática","location":"Santo Domingo","description":"Sedán compacto","photos":[]}',
      850000, 'DOP', '2099-12-31',
      '[{"concept":"Placa","amount":3500,"currency":"DOP"},{"concept":"Marbete","amount":1200.50,"currency":"DOP"}]',
      'financing', 'Inicial de 20 % y 48 meses con la financiera del cliente.'
    ) returning status$$,
  array['draft']::text[], 'a sales user can create a quote with estimated charges and a payment form'
);
select is(
  (select jsonb_array_length(charges) from public.lead_vehicle_quotes where vehicle_id = 'f7111111-1111-4111-8111-111111111301'),
  2,
  'the estimated charges are stored with the quote'
);
select results_eq(
  $$insert into public.lead_vehicle_quotes (dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until)
    values (
      'f7111111-1111-4111-8111-111111111111',
      'f7111111-1111-4111-8111-111111111100',
      'f7111111-1111-4111-8111-111111111302',
      '{"stock_no":"CH-002","vin":"CHARGESVIN0000002","make":"Toyota","model":"Camry","year":2022,"color":"Gris","mileage":30000,"engine":"2.5L","transmission":"Automática","location":"Santo Domingo","description":"Sedán mediano","photos":[]}',
      22000, 'USD', '2099-12-31'
    ) returning charges$$,
  array['[]'::jsonb], 'a quote created without charges keeps an empty list and no payment form'
);

select throws_ok(
  $$insert into public.lead_vehicle_quotes (dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until, charges)
    values (
      'f7111111-1111-4111-8111-111111111111',
      'f7111111-1111-4111-8111-111111111100',
      'f7111111-1111-4111-8111-111111111301',
      '{"stock_no":"CH-001","vin":"CHARGESVIN0000001","make":"Honda","model":"Civic","year":2021,"color":"Azul","mileage":50000,"engine":"2.0L","transmission":"Automática","location":"Santo Domingo","description":"Sedán compacto","photos":[]}',
      850000, 'DOP', '2099-12-31',
      '[{"concept":"Placa","amount":-5,"currency":"DOP"}]'
    )$$,
  '23514', null, 'a negative charge amount is rejected'
);
select throws_ok(
  $$insert into public.lead_vehicle_quotes (dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until, charges)
    values (
      'f7111111-1111-4111-8111-111111111111',
      'f7111111-1111-4111-8111-111111111100',
      'f7111111-1111-4111-8111-111111111301',
      '{"stock_no":"CH-001","vin":"CHARGESVIN0000001","make":"Honda","model":"Civic","year":2021,"color":"Azul","mileage":50000,"engine":"2.0L","transmission":"Automática","location":"Santo Domingo","description":"Sedán compacto","photos":[]}',
      850000, 'DOP', '2099-12-31',
      (select jsonb_agg(jsonb_build_object('concept', 'Cargo ' || g, 'amount', 1, 'currency', 'DOP')) from generate_series(1, 13) as g)
    )$$,
  '23514', null, 'more than twelve charges are rejected'
);
select throws_ok(
  $$insert into public.lead_vehicle_quotes (dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until, payment_form)
    values (
      'f7111111-1111-4111-8111-111111111111',
      'f7111111-1111-4111-8111-111111111100',
      'f7111111-1111-4111-8111-111111111301',
      '{"stock_no":"CH-001","vin":"CHARGESVIN0000001","make":"Honda","model":"Civic","year":2021,"color":"Azul","mileage":50000,"engine":"2.0L","transmission":"Automática","location":"Santo Domingo","description":"Sedán compacto","photos":[]}',
      850000, 'DOP', '2099-12-31', 'barter'
    )$$,
  '23514', null, 'an unknown payment form is rejected'
);
select throws_ok(
  $$update public.lead_vehicle_quotes set charges = '[]' where vehicle_id = 'f7111111-1111-4111-8111-111111111301'$$,
  '42501', null, 'CRM users cannot edit the charges of an existing quote'
);
select throws_ok(
  $$update public.lead_vehicle_quotes set payment_form = 'cash' where vehicle_id = 'f7111111-1111-4111-8111-111111111301'$$,
  '42501', null, 'CRM users cannot edit the payment form of an existing quote'
);

reset role;
select throws_ok(
  $$update public.lead_vehicle_quotes set charges = '[]' where vehicle_id = 'f7111111-1111-4111-8111-111111111301'$$,
  '42501', null, 'even the table owner cannot change the charges through the snapshot trigger'
);
select is(
  (select count(*) from public.lead_vehicle_quotes where status = 'draft'),
  2::bigint,
  'creating quotes with charges does not create orders or change their status'
);

select * from finish();
rollback;
