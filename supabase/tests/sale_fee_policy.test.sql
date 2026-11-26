create extension if not exists pgtap with schema extensions;

begin;
select plan(16);

insert into public.dealers (id, name, slug, status)
values ('f7333333-3333-4333-8333-333333333331', 'Sale integrity test', 'sale-integrity-test', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'f7333333-3333-4333-8333-333333333350', 'authenticated', 'authenticated', 'sale-integrity@example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Synthetic Test Approver"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f7333333-3333-4333-8333-333333333331', role = 'admin'
where id = 'f7333333-3333-4333-8333-333333333350';
select set_config('autiva.bypass_profile_trigger', 'false', true);

create function pg_temp.create_active_sale_document_policy(
  p_policy_id uuid, p_dealer_id uuid, p_modality text, p_actor_profile_id uuid
) returns void language plpgsql as $function$
begin
  insert into public.sale_document_policies (id, dealer_id, modality, version)
  values (p_policy_id, p_dealer_id, p_modality, 1);
  insert into public.sale_document_policy_requirements (dealer_id, policy_id, stage, document_code)
  values
    (p_dealer_id, p_policy_id, 'before_confirm', 'test_confirm'),
    (p_dealer_id, p_policy_id, 'before_invoice', 'test_invoice'),
    (p_dealer_id, p_policy_id, 'before_delivery', 'test_delivery');
  perform public.approve_sale_document_policy(p_policy_id, p_actor_profile_id, 'Aprobador sintético de prueba', 'test://sale-fee-policy');
  perform public.activate_sale_document_policy(p_policy_id, p_actor_profile_id);
end;
$function$;

create function pg_temp.attach_test_sale_documents(p_dealer_id uuid, p_order_id uuid)
returns void language sql as $function$
  with inserted as (
    insert into public.documents (dealer_id, sale_order_id, name, sale_document_code, review_status)
    values
      (p_dealer_id, p_order_id, 'Synthetic test document', 'test_confirm', 'accepted'),
      (p_dealer_id, p_order_id, 'Synthetic test document', 'test_invoice', 'accepted'),
      (p_dealer_id, p_order_id, 'Synthetic test document', 'test_delivery', 'accepted')
    returning id, dealer_id, sale_order_id, sale_document_code
  )
  insert into public.sale_document_compliance (dealer_id, sale_order_id, document_code, status, review_status, signed_document_id)
  select dealer_id, sale_order_id, sale_document_code, 'accepted', 'accepted', id from inserted;
$function$;

insert into public.customers (id, dealer_id, full_name)
values ('f7333333-3333-4333-8333-333333333332', 'f7333333-3333-4333-8333-333333333331', 'Cliente sintético');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status)
values
  ('f7333333-3333-4333-8333-333333333333', 'f7333333-3333-4333-8333-333333333331', 'SI-001', 'SALEINTEGRITY00001', 'Toyota', 'Corolla', 'reserved'),
  ('f7333333-3333-4333-8333-333333333334', 'f7333333-3333-4333-8333-333333333331', 'SI-002', 'SALEINTEGRITY00002', 'Toyota', 'Corolla', 'available'),
  ('f7333333-3333-4333-8333-333333333335', 'f7333333-3333-4333-8333-333333333331', 'SI-003', 'SALEINTEGRITY00003', 'Toyota', 'Corolla', 'sold');

insert into public.sale_orders (
  id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency,
  subtotal, itbis, total, sale_type
) values
  ('f7333333-3333-4333-8333-333333333336', 'f7333333-3333-4333-8333-333333333331', 'OV-SI-001', 'f7333333-3333-4333-8333-333333333332', 'f7333333-3333-4333-8333-333333333333', 'draft', 100000, 'DOP', 100000, 0, 100000, 'cash'),
  ('f7333333-3333-4333-8333-333333333337', 'f7333333-3333-4333-8333-333333333331', 'OV-SI-002', 'f7333333-3333-4333-8333-333333333332', 'f7333333-3333-4333-8333-333333333334', 'draft', 100000, 'DOP', 100000, 0, 100000, 'cash');

select pg_temp.create_active_sale_document_policy(
  'f7333333-3333-4333-8333-333333333351', 'f7333333-3333-4333-8333-333333333331', 'bank_cash', 'f7333333-3333-4333-8333-333333333350'
);
select pg_temp.attach_test_sale_documents('f7333333-3333-4333-8333-333333333331', 'f7333333-3333-4333-8333-333333333336');
select pg_temp.attach_test_sale_documents('f7333333-3333-4333-8333-333333333331', 'f7333333-3333-4333-8333-333333333337');

select throws_ok(
  $$insert into public.sale_orders (
    id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency,
    subtotal, itbis, total, sale_type
  ) values (
    'f7333333-3333-4333-8333-333333333338', 'f7333333-3333-4333-8333-333333333331', 'OV-SI-003',
    'f7333333-3333-4333-8333-333333333332', 'f7333333-3333-4333-8333-333333333333', 'draft',
    100000, 'DOP', 100000, 0, 100000, 'cash'
  )$$,
  '23514', null,
  'a reserved vehicle cannot be attached to a second active sale order'
);
select is(
  (select count(*) from public.sale_orders where vehicle_id = 'f7333333-3333-4333-8333-333333333333' and status <> 'cancelled'),
  1::bigint,
  'the rejected duplicate leaves the original sale order intact'
);

insert into public.invoices (
  id, dealer_id, invoice_no, order_id, ncf_type, ncf, customer_id, customer_name, total, currency
) values (
  'f7333333-3333-4333-8333-333333333340', 'f7333333-3333-4333-8333-333333333331', 'INV-SI-001',
  'f7333333-3333-4333-8333-333333333336', 'B02', 'B0200099001',
  'f7333333-3333-4333-8333-333333333332', 'Cliente sintético', 100000, 'DOP'
);
select lives_ok(
  $$update public.sale_orders set status = 'invoiced' where id = 'f7333333-3333-4333-8333-333333333336'$$,
  'an order with its persisted invoice can complete the invoice transition'
);
select is(
  (select status::text from public.sale_orders where id = 'f7333333-3333-4333-8333-333333333336'),
  'invoiced',
  'the invoice transition is persisted'
);
update public.vehicles set status = 'sold'
where id = 'f7333333-3333-4333-8333-333333333333';
select lives_ok(
  $$update public.sale_orders set status = 'delivered' where id = 'f7333333-3333-4333-8333-333333333336'$$,
  'delivery of the already invoiced sale is allowed after the vehicle is sold'
);
select is(
  (select status::text from public.sale_orders where id = 'f7333333-3333-4333-8333-333333333336'),
  'delivered',
  'delivery state is persisted for its own invoiced sale'
);
select throws_ok(
  $$update public.sale_orders set status = 'cancelled' where id = 'f7333333-3333-4333-8333-333333333336'$$,
  '23514', null,
  'an emitted sale cannot be cancelled by changing its order status'
);
select is(
  (select status::text from public.sale_orders where id = 'f7333333-3333-4333-8333-333333333336'),
  'delivered',
  'a rejected post-invoice cancellation preserves the sale history'
);

select throws_ok(
  $$update public.sale_orders set status = 'invoiced' where id = 'f7333333-3333-4333-8333-333333333337'$$,
  '23514', null,
  'an order cannot be marked invoiced before its invoice exists'
);
select is(
  (select status::text from public.sale_orders where id = 'f7333333-3333-4333-8333-333333333337'),
  'draft',
  'an unbacked invoice transition leaves the order unchanged'
);

update public.vehicles set status = 'sold'
where id = 'f7333333-3333-4333-8333-333333333334';
select throws_ok(
  $$update public.sale_orders set status = 'invoiced' where id = 'f7333333-3333-4333-8333-333333333337'$$,
  '23514', null,
  'an order for a sold vehicle cannot be invoiced'
);
select is(
  (select status::text from public.sale_orders where id = 'f7333333-3333-4333-8333-333333333337'),
  'draft',
  'a rejected invoice transition leaves the order unchanged'
);

insert into public.sale_orders (
  id, dealer_id, order_no, customer_id, status, sale_price, sale_currency,
  subtotal, itbis, total, sale_type
) values (
  'f7333333-3333-4333-8333-333333333341', 'f7333333-3333-4333-8333-333333333331', 'OV-SI-005',
  'f7333333-3333-4333-8333-333333333332', 'draft', 100000, 'DOP', 100000, 0, 100000, 'cash'
);
select pg_temp.attach_test_sale_documents('f7333333-3333-4333-8333-333333333331', 'f7333333-3333-4333-8333-333333333341');
select throws_ok(
  $$update public.sale_orders set status = 'invoiced' where id = 'f7333333-3333-4333-8333-333333333341'$$,
  '23514', null,
  'an order without a vehicle still requires a persisted invoice before invoiced status'
);
select is(
  (select status::text from public.sale_orders where id = 'f7333333-3333-4333-8333-333333333341'),
  'draft',
  'a vehicle-less unbacked invoice transition leaves the order unchanged'
);

select throws_ok(
  $$insert into public.sale_orders (
    id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency,
    subtotal, itbis, total, sale_type
  ) values (
    'f7333333-3333-4333-8333-333333333339', 'f7333333-3333-4333-8333-333333333331', 'OV-SI-004',
    'f7333333-3333-4333-8333-333333333332', 'f7333333-3333-4333-8333-333333333335', 'draft',
    100000, 'DOP', 100000, 0, 100000, 'cash'
  )$$,
  '23514', null,
  'a sold vehicle cannot start a new sale order'
);
select is(
  (select count(*) from public.sale_orders where order_no = 'OV-SI-004'),
  0::bigint,
  'a sold-vehicle rejection leaves no sale order behind'
);

select * from finish();
rollback;
