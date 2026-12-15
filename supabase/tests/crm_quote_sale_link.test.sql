create extension if not exists pgtap with schema extensions;

begin;
select plan(15);

select has_column('public', 'sale_orders', 'lead_quote_id', 'sale orders keep the quote they came from');
select ok(
  exists (select 1 from pg_constraint where conname = 'sale_orders_lead_quote_fkey' and contype = 'f'),
  'the quote link is a composite dealer-scoped foreign key'
);
select ok(
  exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'sale_orders_lead_quote_key'),
  'a quote can originate at most one sale order'
);
select ok(
  not has_function_privilege('authenticated', 'public.guard_sale_order_lead_quote()', 'EXECUTE')
    and not has_function_privilege('anon', 'public.guard_sale_order_lead_quote()', 'EXECUTE'),
  'the quote link guard is not callable by API roles'
);

insert into public.dealers (id, name, slug, status, plan) values
  ('f9111111-1111-4111-8111-111111111111', 'Link Dealer A', 'link-dealer-a', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f9111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'link-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Link Seller"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f9111111-1111-4111-8111-111111111111', role = 'sales'
where id = 'f9111111-1111-4111-8111-111111111110';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.leads (id, dealer_id, name) values
  ('f9111111-1111-4111-8111-111111111100', 'f9111111-1111-4111-8111-111111111111', 'Link Lead 1'),
  ('f9111111-1111-4111-8111-111111111101', 'f9111111-1111-4111-8111-111111111111', 'Link Lead 2');

insert into public.customers (id, dealer_id, full_name)
values ('f9111111-1111-4111-8111-111111111201', 'f9111111-1111-4111-8111-111111111111', 'Link Customer');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status, source, list_price, list_currency)
values
  ('f9111111-1111-4111-8111-111111111301', 'f9111111-1111-4111-8111-111111111111', 'LK-001', 'LINKVIN0000000001', 'Honda', 'Civic', 'available', 'purchase', 850000, 'DOP'),
  ('f9111111-1111-4111-8111-111111111302', 'f9111111-1111-4111-8111-111111111111', 'LK-002', 'LINKVIN0000000002', 'Honda', 'Accord', 'available', 'purchase', 950000, 'DOP'),
  ('f9111111-1111-4111-8111-111111111303', 'f9111111-1111-4111-8111-111111111111', 'LK-003', 'LINKVIN0000000003', 'Honda', 'CR-V', 'available', 'purchase', 975000, 'DOP');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.sub', 'f9111111-1111-4111-8111-111111111110', true);

insert into public.lead_vehicle_quotes (
  id, dealer_id, lead_id, vehicle_id, vehicle_snapshot, price, currency, valid_until
)
select q.quote_id, v.dealer_id, q.lead_id, v.id,
  jsonb_build_object(
    'stock_no', v.stock_no, 'vin', v.vin, 'make', v.make, 'model', v.model,
    'year', v.year, 'color', v.color, 'mileage', v.mileage, 'engine', v.engine,
    'transmission', v.transmission, 'location', v.location, 'description', v.description,
    'photos', to_jsonb(v.photos)
  ),
  v.list_price, v.list_currency, '2099-12-31'
from (values
  ('f9111111-1111-4111-8111-111111111401'::uuid, 'f9111111-1111-4111-8111-111111111100'::uuid, 'f9111111-1111-4111-8111-111111111301'::uuid),
  ('f9111111-1111-4111-8111-111111111402'::uuid, 'f9111111-1111-4111-8111-111111111100'::uuid, 'f9111111-1111-4111-8111-111111111302'::uuid),
  ('f9111111-1111-4111-8111-111111111403'::uuid, 'f9111111-1111-4111-8111-111111111101'::uuid, 'f9111111-1111-4111-8111-111111111303'::uuid)
) as q(quote_id, lead_id, vehicle_id)
join public.vehicles v on v.id = q.vehicle_id;
update public.lead_vehicle_quotes set status = 'sent'
where id in ('f9111111-1111-4111-8111-111111111401', 'f9111111-1111-4111-8111-111111111402');
update public.lead_vehicle_quotes set status = 'accepted'
where id in ('f9111111-1111-4111-8111-111111111401', 'f9111111-1111-4111-8111-111111111402');

select lives_ok(
  $$select public.create_sale_order_with_initial_payment_from_lead_with_quote(
    'f9111111-1111-4111-8111-111111111111',
    'f9111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-LINK-01","customer_id":"f9111111-1111-4111-8111-111111111201","vehicle_id":"f9111111-1111-4111-8111-111111111301","sale_price":850000,"sale_currency":"DOP","subtotal":720338.98,"itbis":129661.02,"total":850000,"down_payment":0,"financed_amount":850000,"dealer_financed_amount":0,"dealer_term_months":0,"dealer_interest_rate":0,"term_months":0,"interest_rate":0,"placa_amount":0,"marbete_amount":0,"co2_amount":0,"sale_date":"2026-11-03","sale_type":"financed","ncf_type":"B02"}'::jsonb,
    null, null, null, null,
    'f9111111-1111-4111-8111-111111111100',
    'f9111111-1111-4111-8111-111111111401'
  )$$,
  'the CRM handoff creates the order from an explicitly accepted quote'
);
select is(
  (select lead_quote_id::text from public.sale_orders where order_no = 'OV-LINK-01'),
  'f9111111-1111-4111-8111-111111111401',
  'the order records the quote it came from'
);
select is(
  (select lead_id::text from public.sale_orders where order_no = 'OV-LINK-01'),
  'f9111111-1111-4111-8111-111111111100',
  'the order still records the lead'
);

select lives_ok(
  $$select public.create_sale_order_with_initial_payment_from_lead(
    'f9111111-1111-4111-8111-111111111111',
    'f9111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-LINK-02","customer_id":"f9111111-1111-4111-8111-111111111201","vehicle_id":"f9111111-1111-4111-8111-111111111302","sale_price":950000,"sale_currency":"DOP","total":950000,"down_payment":0,"financed_amount":950000,"sale_type":"financed"}'::jsonb,
    null, null, null, null,
    'f9111111-1111-4111-8111-111111111100'
  )$$,
  'an older ERP payload without the quote ID still converts a matching accepted quote'
);
select is(
  (select lead_quote_id::text from public.sale_orders where order_no = 'OV-LINK-02'),
  'f9111111-1111-4111-8111-111111111402',
  'the legacy payload resolves and records the accepted quote it matched'
);

select throws_ok(
  $$update public.sale_orders set lead_quote_id = 'f9111111-1111-4111-8111-111111111402' where order_no = 'OV-LINK-01'$$,
  '42501', null, 'the quote link of an order cannot be changed once set'
);
select throws_ok(
  $$update public.sale_orders set lead_quote_id = null where order_no = 'OV-LINK-01'$$,
  '42501', null, 'the quote link of an order cannot be removed'
);

reset role;
insert into public.sale_orders (id, dealer_id, order_no, status, lead_id) values
  ('f9111111-1111-4111-8111-111111111501', 'f9111111-1111-4111-8111-111111111111', 'OV-LINK-03', 'draft', 'f9111111-1111-4111-8111-111111111100'),
  ('f9111111-1111-4111-8111-111111111502', 'f9111111-1111-4111-8111-111111111111', 'OV-LINK-04', 'draft', 'f9111111-1111-4111-8111-111111111101');
select throws_ok(
  $$update public.sale_orders set lead_quote_id = 'f9111111-1111-4111-8111-111111111403' where order_no = 'OV-LINK-03'$$,
  '23514', null, 'an order cannot link a quote that belongs to another lead'
);
select throws_ok(
  $$update public.sale_orders set lead_quote_id = 'f9111111-1111-4111-8111-111111111401' where order_no = 'OV-LINK-03'$$,
  '23505', null, 'a quote cannot originate a second sale order'
);

select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select throws_ok(
  $$update public.sale_orders set lead_quote_id = 'f9111111-1111-4111-8111-111111111403' where order_no = 'OV-LINK-04'$$,
  '42501', null, 'only the server flow can link an order to a quote'
);
select is(
  (select count(*) from public.sale_orders where lead_quote_id is not null),
  2::bigint,
  'only the two converted orders carry a quote link'
);

select * from finish();
rollback;
