begin;
select plan(6);

insert into public.dealers (id, name, slug) values
  ('f1111111-1111-4111-8111-111111111111', 'Dealer A', 'dealer-a-comp'),
  ('f2222222-2222-4222-8222-222222222222', 'Dealer B', 'dealer-b-comp');

insert into auth.users (id, email) values
  ('f1111111-1111-4111-8111-000000000001', 'sales-a@comp.test'),
  ('f2222222-2222-4222-8222-000000000002', 'sales-b@comp.test');

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f1111111-1111-4111-8111-111111111111', full_name = 'Sales A', role = 'sales'
where id = 'f1111111-1111-4111-8111-000000000001';
update public.profiles set dealer_id = 'f2222222-2222-4222-8222-222222222222', full_name = 'Sales B', role = 'sales'
where id = 'f2222222-2222-4222-8222-000000000002';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name) values
  ('f1111111-1111-4111-8111-000000000010', 'f1111111-1111-4111-8111-111111111111', 'Cliente Comp');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('f1111111-1111-4111-8111-000000000020', 'f1111111-1111-4111-8111-111111111111', 'STK-COMP', 'VINCOMP1234567890', 'Toyota', 'Corolla', 'available');

insert into public.sale_orders (id, dealer_id, order_no, status, sale_type, customer_id, vehicle_id, sale_price, total) values
  ('f1111111-1111-4111-8111-000000000030', 'f1111111-1111-4111-8111-111111111111', 'OV-COMP-1', 'draft', 'cash', 'f1111111-1111-4111-8111-000000000010', 'f1111111-1111-4111-8111-000000000020', 500000, 500000);

insert into public.sale_document_policies (id, dealer_id, modality, version)
values ('f1111111-1111-4111-8111-000000000040', 'f1111111-1111-4111-8111-111111111111', 'bank_cash', 1);

insert into public.sale_document_policy_requirements (dealer_id, policy_id, stage, document_code)
values
  ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-000000000040', 'before_confirm', 'conozca_cliente'),
  ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-000000000040', 'before_invoice', 'contrato_venta_vehiculo'),
  ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-000000000040', 'before_delivery', 'conduce_vehiculo');

select public.approve_sale_document_policy('f1111111-1111-4111-8111-000000000040', 'f1111111-1111-4111-8111-000000000001', 'Gerente', 'evidence://comp-policy');
select public.activate_sale_document_policy('f1111111-1111-4111-8111-000000000040', 'f1111111-1111-4111-8111-000000000001');

-- 1. Documento subido sin cumplimiento aceptado conserva pending_review y is_signed_copy = false
insert into public.documents (id, dealer_id, sale_order_id, sale_document_code, name)
values ('f1111111-1111-4111-8111-000000000050', 'f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-000000000030', 'conozca_cliente', 'KYC.pdf');

select is(
  (select review_status from public.documents where id = 'f1111111-1111-4111-8111-000000000050'),
  'pending_review',
  'attachments default to pending_review and are not auto-accepted'
);

select is(
  (select is_signed_copy from public.documents where id = 'f1111111-1111-4111-8111-000000000050'),
  false,
  'attachments default to is_signed_copy = false'
);

-- 2. Si compliance está signed_pending_review o rejected o outdated, bloquea la transición
insert into public.sale_document_compliance (dealer_id, sale_order_id, document_code, status, signed_document_id)
values ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-000000000030', 'conozca_cliente', 'signed_pending_review', 'f1111111-1111-4111-8111-000000000050');

select is(
  (public.validate_sale_order_documents('f1111111-1111-4111-8111-000000000030', 'f1111111-1111-4111-8111-111111111111', 'before_confirm')->>'allowed')::boolean,
  false,
  'signed_pending_review blocks stage transition until human acceptance'
);

-- 3. Si compliance pasa a accepted, permite la transición
update public.sale_document_compliance
set status = 'accepted', review_status = 'accepted', is_stale = false
where sale_order_id = 'f1111111-1111-4111-8111-000000000030' and document_code = 'conozca_cliente';

select is(
  (public.validate_sale_order_documents('f1111111-1111-4111-8111-000000000030', 'f1111111-1111-4111-8111-111111111111', 'before_confirm')->>'allowed')::boolean,
  true,
  'accepted compliance allows stage transition'
);

-- 4. Si se marca is_stale = true, vuelve a bloquear
update public.sale_document_compliance
set status = 'outdated', is_stale = true, stale_reason = 'Cambio de precio'
where sale_order_id = 'f1111111-1111-4111-8111-000000000030' and document_code = 'conozca_cliente';

select is(
  (public.validate_sale_order_documents('f1111111-1111-4111-8111-000000000030', 'f1111111-1111-4111-8111-111111111111', 'before_confirm')->>'allowed')::boolean,
  false,
  'outdated compliance blocks stage transition'
);

-- 5. Aislamiento por dealer_id en sale_document_compliance
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"f2222222-2222-4222-8222-000000000002"}', true);
select is(
  (select count(*)::int from public.sale_document_compliance where sale_order_id = 'f1111111-1111-4111-8111-000000000030'),
  0,
  'dealer B cannot read dealer A document compliance rows'
);

select * from finish();
rollback;
