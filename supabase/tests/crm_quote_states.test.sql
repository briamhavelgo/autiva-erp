create extension if not exists pgtap with schema extensions;

begin;
select plan(14);

select ok(
  has_function_privilege('authenticated', 'public.expire_lead_vehicle_quotes()', 'EXECUTE')
    and not has_function_privilege('anon', 'public.expire_lead_vehicle_quotes()', 'EXECUTE')
    and not has_function_privilege('service_role', 'public.expire_lead_vehicle_quotes()', 'EXECUTE'),
  'only CRM users can run the quote expiry sweep'
);

insert into public.dealers (id, name, slug, status, plan) values
  ('fa111111-1111-4111-8111-111111111111', 'States Dealer A', 'states-dealer-a', 'active', 'pro'),
  ('fa222222-2222-4222-8222-222222222222', 'States Dealer B', 'states-dealer-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'fa111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'states-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"States Seller A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fa222222-2222-4222-8222-222222222220', 'authenticated', 'authenticated', 'states-b-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"States Seller B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'fa111111-1111-4111-8111-111111111111', role = 'sales'
where id = 'fa111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'fa222222-2222-4222-8222-222222222222', role = 'sales'
where id = 'fa222222-2222-4222-8222-222222222220';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.leads (id, dealer_id, name) values
  ('fa111111-1111-4111-8111-111111111100', 'fa111111-1111-4111-8111-111111111111', 'States Lead A'),
  ('fa222222-2222-4222-8222-222222222200', 'fa222222-2222-4222-8222-222222222222', 'States Lead B');

insert into public.customers (id, dealer_id, full_name)
values ('fa111111-1111-4111-8111-111111111201', 'fa111111-1111-4111-8111-111111111111', 'States Customer');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status, source, list_price, list_currency)
values
  ('fa111111-1111-4111-8111-111111111301', 'fa111111-1111-4111-8111-111111111111', 'ST-001', 'STATESVIN00000001', 'Honda', 'Civic', 'available', 'purchase', 850000, 'DOP'),
  ('fa111111-1111-4111-8111-111111111302', 'fa111111-1111-4111-8111-111111111111', 'ST-002', 'STATESVIN00000002', 'Honda', 'Accord', 'available', 'purchase', 950000, 'DOP'),
  ('fa111111-1111-4111-8111-111111111303', 'fa111111-1111-4111-8111-111111111111', 'ST-003', 'STATESVIN00000003', 'Honda', 'CR-V', 'available', 'purchase', 975000, 'DOP'),
  ('fa111111-1111-4111-8111-111111111304', 'fa111111-1111-4111-8111-111111111111', 'ST-004', 'STATESVIN00000004', 'Honda', 'Fit', 'available', 'purchase', 700000, 'DOP'),
  ('fa222222-2222-4222-8222-222222222301', 'fa222222-2222-4222-8222-222222222222', 'ST-005', 'STATESVIN00000005', 'Kia', 'Sportage', 'available', 'purchase', 26000, 'USD');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.sub', 'fa111111-1111-4111-8111-111111111110', true);

-- Q1 y Q2 se aceptan; Q3 queda en borrador; Q4 se acepta y luego vence.
insert into public.lead_vehicle_quotes (
  id, dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until
)
select q.quote_id, v.dealer_id, 'fa111111-1111-4111-8111-111111111100', v.id,
  jsonb_build_object(
    'stock_no', v.stock_no, 'vin', v.vin, 'make', v.make, 'model', v.model,
    'year', v.year, 'color', v.color, 'mileage', v.mileage, 'engine', v.engine,
    'transmission', v.transmission, 'location', v.location, 'description', v.description,
    'photos', to_jsonb(v.photos)
  ),
  v.list_price, v.list_currency, '2099-12-31'
from (values
  ('fa111111-1111-4111-8111-111111111401'::uuid, 'fa111111-1111-4111-8111-111111111301'::uuid),
  ('fa111111-1111-4111-8111-111111111402'::uuid, 'fa111111-1111-4111-8111-111111111302'::uuid),
  ('fa111111-1111-4111-8111-111111111403'::uuid, 'fa111111-1111-4111-8111-111111111303'::uuid),
  ('fa111111-1111-4111-8111-111111111404'::uuid, 'fa111111-1111-4111-8111-111111111304'::uuid)
) as q(quote_id, vehicle_id)
join public.vehicles v on v.id = q.vehicle_id;
update public.lead_vehicle_quotes set status = 'sent'
where id in ('fa111111-1111-4111-8111-111111111401', 'fa111111-1111-4111-8111-111111111402', 'fa111111-1111-4111-8111-111111111404');
update public.lead_vehicle_quotes set status = 'accepted'
where id in ('fa111111-1111-4111-8111-111111111401', 'fa111111-1111-4111-8111-111111111402', 'fa111111-1111-4111-8111-111111111404');

select lives_ok(
  $$select public.create_sale_order_with_initial_payment_from_lead_with_quote(
    'fa111111-1111-4111-8111-111111111111',
    'fa111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-STATES-01","customer_id":"fa111111-1111-4111-8111-111111111201","vehicle_id":"fa111111-1111-4111-8111-111111111301","sale_price":850000,"sale_currency":"DOP","subtotal":720338.98,"itbis":129661.02,"total":850000,"down_payment":0,"financed_amount":850000,"dealer_financed_amount":0,"dealer_term_months":0,"dealer_interest_rate":0,"term_months":0,"interest_rate":0,"placa_amount":0,"marbete_amount":0,"co2_amount":0,"sale_date":"2026-11-03","sale_type":"financed","ncf_type":"B02"}'::jsonb,
    null, null, null, null,
    'fa111111-1111-4111-8111-111111111100',
    'fa111111-1111-4111-8111-111111111401'
  )$$,
  'the CRM handoff converts an accepted quote into a sale'
);
select is(
  (select status from public.lead_vehicle_quotes where id = 'fa111111-1111-4111-8111-111111111401'),
  'converted',
  'the quote becomes converted when its sale is created'
);
select throws_ok(
  $$select public.create_sale_order_with_initial_payment_from_lead_with_quote(
    'fa111111-1111-4111-8111-111111111111',
    'fa111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-STATES-02","customer_id":"fa111111-1111-4111-8111-111111111201","vehicle_id":"fa111111-1111-4111-8111-111111111301","sale_price":850000,"sale_currency":"DOP","total":850000,"down_payment":0,"financed_amount":850000,"sale_type":"financed"}'::jsonb,
    null, null, null, null,
    'fa111111-1111-4111-8111-111111111100',
    'fa111111-1111-4111-8111-111111111401'
  )$$,
  '23514', 'La cotización ya se convirtió en venta',
  'a converted quote cannot be converted again'
);
select is(
  (select count(*) from public.sale_orders where order_no = 'OV-STATES-02'),
  0::bigint,
  'the second conversion attempt leaves no sale order behind'
);

reset role;
select throws_ok(
  $$update public.lead_vehicle_quotes set status = 'sent' where id = 'fa111111-1111-4111-8111-111111111401'$$,
  '42501', null, 'a converted quote cannot go back to another status'
);
select throws_ok(
  $$update public.lead_vehicle_quotes set status = 'converted' where id = 'fa111111-1111-4111-8111-111111111402'$$,
  '23514', null, 'a quote cannot be marked converted without its sale order'
);
select throws_ok(
  $$update public.lead_vehicle_quotes set status = 'expired' where id = 'fa111111-1111-4111-8111-111111111402'$$,
  '23514', null, 'a quote still within its validity cannot be marked expired'
);

-- Q4 aceptada vence por el calendario; Q3 (borrador) también.
alter table public.lead_vehicle_quotes disable trigger lead_vehicle_quotes_enforce_snapshot;
update public.lead_vehicle_quotes
set valid_until = (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date - 1
where id in ('fa111111-1111-4111-8111-111111111403', 'fa111111-1111-4111-8111-111111111404');
alter table public.lead_vehicle_quotes enable trigger lead_vehicle_quotes_enforce_snapshot;

select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'fa222222-2222-4222-8222-222222222220', true);
set local role authenticated;
select is(
  public.expire_lead_vehicle_quotes(),
  0,
  'the sweep of another dealer does not touch the quotes of this dealer'
);

select set_config('request.jwt.claim.sub', 'fa111111-1111-4111-8111-111111111110', true);
select is(
  public.expire_lead_vehicle_quotes(),
  2,
  'the sweep expires the draft and accepted quotes past their validity'
);
reset role;
select results_eq(
  $$select id::text, status from public.lead_vehicle_quotes
    where dealer_id = 'fa111111-1111-4111-8111-111111111111' order by id$$,
  $$values
    ('fa111111-1111-4111-8111-111111111401', 'converted'),
    ('fa111111-1111-4111-8111-111111111402', 'accepted'),
    ('fa111111-1111-4111-8111-111111111403', 'expired'),
    ('fa111111-1111-4111-8111-111111111404', 'expired')$$,
  'only overdue quotes expire; converted and valid ones keep their state'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select throws_ok(
  $$select public.create_sale_order_with_initial_payment_from_lead_with_quote(
    'fa111111-1111-4111-8111-111111111111',
    'fa111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-STATES-03","customer_id":"fa111111-1111-4111-8111-111111111201","vehicle_id":"fa111111-1111-4111-8111-111111111304","sale_price":700000,"sale_currency":"DOP","total":700000,"down_payment":0,"financed_amount":700000,"sale_type":"financed"}'::jsonb,
    null, null, null, null,
    'fa111111-1111-4111-8111-111111111100',
    'fa111111-1111-4111-8111-111111111404'
  )$$,
  '23514', 'La cotización está vencida',
  'an expired quote cannot be converted'
);
reset role;
select is(
  (select count(*) from public.sale_orders where order_no = 'OV-STATES-03'),
  0::bigint,
  'the expired-quote rejection leaves no sale order behind'
);
select throws_ok(
  $$update public.lead_vehicle_quotes set status = 'accepted' where id = 'fa111111-1111-4111-8111-111111111404'$$,
  '42501', null, 'an expired quote cannot be accepted again'
);

select * from finish();
rollback;
