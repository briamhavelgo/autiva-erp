begin;
select plan(3);

insert into public.dealers (id, name, slug)
values ('f5111111-1111-4111-8111-111111111111', 'Dealer discount gate', 'discount-gate');
insert into auth.users (id, email)
values ('f5111111-1111-4111-8111-000000000001', 'discount-gate@test.local');
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'f5111111-1111-4111-8111-111111111111', full_name = 'Gerencia', role = 'manager'
where id = 'f5111111-1111-4111-8111-000000000001';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name)
values ('f5111111-1111-4111-8111-000000000010', 'f5111111-1111-4111-8111-111111111111', 'Cliente descuento');
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status)
values ('f5111111-1111-4111-8111-000000000020', 'f5111111-1111-4111-8111-111111111111', 'STK-DISC', 'VINDISCOUNT123456', 'Toyota', 'Corolla', 'available');
insert into public.sale_orders (
  id, dealer_id, order_no, status, sale_type, customer_id, vehicle_id, sale_price, total, operation_context
) values (
  'f5111111-1111-4111-8111-000000000030', 'f5111111-1111-4111-8111-111111111111',
  'OV-DISC', 'draft', 'cash', 'f5111111-1111-4111-8111-000000000010',
  'f5111111-1111-4111-8111-000000000020', 500000, 500000, '{"has_discount": false}'
);

insert into public.sale_document_policies (id, dealer_id, modality, version)
values ('f5111111-1111-4111-8111-000000000040', 'f5111111-1111-4111-8111-111111111111', 'bank_cash', 1);
insert into public.sale_document_policy_requirements (dealer_id, policy_id, stage, document_code)
values
  ('f5111111-1111-4111-8111-111111111111', 'f5111111-1111-4111-8111-000000000040', 'before_confirm', 'req_confirm'),
  ('f5111111-1111-4111-8111-111111111111', 'f5111111-1111-4111-8111-000000000040', 'before_invoice', 'reconocimiento_descuento'),
  ('f5111111-1111-4111-8111-111111111111', 'f5111111-1111-4111-8111-000000000040', 'before_delivery', 'req_delivery');
select public.approve_sale_document_policy(
  'f5111111-1111-4111-8111-000000000040', 'f5111111-1111-4111-8111-000000000001', 'Gerencia', 'evidence://discount'
);
select public.activate_sale_document_policy(
  'f5111111-1111-4111-8111-000000000040', 'f5111111-1111-4111-8111-000000000001'
);

select is(
  (public.validate_sale_order_documents(
    'f5111111-1111-4111-8111-000000000030', 'f5111111-1111-4111-8111-111111111111', 'before_invoice'
  )->>'allowed')::boolean,
  true,
  'an approved discount policy requirement does not block a sale without persisted discount'
);

update public.sale_orders
set operation_context = '{"has_discount": true}'
where id = 'f5111111-1111-4111-8111-000000000030';
select is(
  (public.validate_sale_order_documents(
    'f5111111-1111-4111-8111-000000000030', 'f5111111-1111-4111-8111-111111111111', 'before_invoice'
  )->>'allowed')::boolean,
  false,
  'a persisted discount makes its approved applicable invoice requirement block'
);

insert into public.sale_document_policies (id, dealer_id, modality, version)
values ('f5111111-1111-4111-8111-000000000041', 'f5111111-1111-4111-8111-111111111111', 'financing', 1);
insert into public.sale_document_policy_requirements (dealer_id, policy_id, stage, document_code)
values
  ('f5111111-1111-4111-8111-111111111111', 'f5111111-1111-4111-8111-000000000041', 'before_confirm', 'req_confirm_financing'),
  ('f5111111-1111-4111-8111-111111111111', 'f5111111-1111-4111-8111-000000000041', 'before_invoice', 'reconocimiento_descuento'),
  ('f5111111-1111-4111-8111-111111111111', 'f5111111-1111-4111-8111-000000000041', 'before_delivery', 'req_delivery_financing');
select public.approve_sale_document_policy(
  'f5111111-1111-4111-8111-000000000041', 'f5111111-1111-4111-8111-000000000001', 'Gerencia', 'evidence://financing-discount'
);
select public.activate_sale_document_policy(
  'f5111111-1111-4111-8111-000000000041', 'f5111111-1111-4111-8111-000000000001'
);
update public.sale_orders
set sale_type = 'financed', financing_institution = 'Financiamiento propio',
    financed_amount = 500000, dealer_financed_amount = 500000
where id = 'f5111111-1111-4111-8111-000000000030';
select is(
  (public.validate_sale_order_documents(
    'f5111111-1111-4111-8111-000000000030', 'f5111111-1111-4111-8111-111111111111', 'before_invoice'
  )->>'allowed')::boolean,
  true,
  'discount recognition does not apply when the base modality is internal financing'
);

select * from finish();
rollback;
