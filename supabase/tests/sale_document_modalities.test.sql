begin;
select plan(8);

insert into public.dealers (id, name, slug)
values ('f4111111-1111-4111-8111-111111111111', 'Modalidades', 'modalidades-db');
insert into auth.users (id, email)
values ('f4111111-1111-4111-8111-000000000001', 'modalidades@db.test');
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'f4111111-1111-4111-8111-111111111111', full_name = 'Gerente', role = 'manager'
where id = 'f4111111-1111-4111-8111-000000000001';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name)
values ('f4111111-1111-4111-8111-000000000010', 'f4111111-1111-4111-8111-111111111111', 'Cliente modalidades');
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('f4111111-1111-4111-8111-000000000020', 'f4111111-1111-4111-8111-111111111111', 'STK-MOD-A', 'VINMODALITIES001', 'Toyota', 'Corolla', 'available'),
  ('f4111111-1111-4111-8111-000000000021', 'f4111111-1111-4111-8111-111111111111', 'STK-MOD-I', 'VINMODALITIES002', 'Honda', 'Civic', 'available'),
  ('f4111111-1111-4111-8111-000000000022', 'f4111111-1111-4111-8111-111111111111', 'STK-MOD-B', 'VINMODALITIES003', 'Ford', 'Focus', 'available');

insert into public.dealer_financial_entities (id, dealer_id, kind, name) values
  ('f4111111-1111-4111-8111-000000000030', 'f4111111-1111-4111-8111-111111111111', 'financing', 'Alfa Global'),
  ('f4111111-1111-4111-8111-000000000031', 'f4111111-1111-4111-8111-111111111111', 'financing', 'Banco Uno'),
  ('f4111111-1111-4111-8111-000000000032', 'f4111111-1111-4111-8111-111111111111', 'financing', 'Banco Dos');

insert into public.sale_orders (
  id, dealer_id, order_no, status, sale_type, customer_id, vehicle_id, sale_price, total,
  financing_institution, financing_institution_id, financed_amount, dealer_financed_amount
) values
  ('f4111111-1111-4111-8111-000000000040', 'f4111111-1111-4111-8111-111111111111', 'OV-MOD-A', 'draft', 'financed', 'f4111111-1111-4111-8111-000000000010', 'f4111111-1111-4111-8111-000000000020', 100000, 100000, 'Alfa Global', 'f4111111-1111-4111-8111-000000000030', 100000, 0),
  ('f4111111-1111-4111-8111-000000000041', 'f4111111-1111-4111-8111-111111111111', 'OV-MOD-I', 'draft', 'financed', 'f4111111-1111-4111-8111-000000000010', 'f4111111-1111-4111-8111-000000000021', 100000, 100000, 'Financiamiento propio', null, 100000, 100000),
  ('f4111111-1111-4111-8111-000000000042', 'f4111111-1111-4111-8111-111111111111', 'OV-MOD-B', 'draft', 'financed', 'f4111111-1111-4111-8111-000000000010', 'f4111111-1111-4111-8111-000000000022', 100000, 100000, 'Banco Uno', 'f4111111-1111-4111-8111-000000000031', 100000, 0);

insert into public.sale_order_financing_legs (
  id, dealer_id, sale_order_id, position, creditor_kind, financial_entity_id, entity_name, principal
) values
  ('f4111111-1111-4111-8111-000000000050', 'f4111111-1111-4111-8111-111111111111', 'f4111111-1111-4111-8111-000000000042', 1, 'external', 'f4111111-1111-4111-8111-000000000031', 'Banco Uno', 50000),
  ('f4111111-1111-4111-8111-000000000051', 'f4111111-1111-4111-8111-111111111111', 'f4111111-1111-4111-8111-000000000042', 2, 'external', 'f4111111-1111-4111-8111-000000000032', 'Banco Dos', 50000);

insert into public.sale_document_policies (id, dealer_id, modality, version) values
  ('f4111111-1111-4111-8111-000000000060', 'f4111111-1111-4111-8111-111111111111', 'financing', 1),
  ('f4111111-1111-4111-8111-000000000061', 'f4111111-1111-4111-8111-111111111111', 'bank', 1),
  ('f4111111-1111-4111-8111-000000000062', 'f4111111-1111-4111-8111-111111111111', 'bank_additional', 1);
insert into public.sale_document_policy_requirements (dealer_id, policy_id, stage, document_code) values
  ('f4111111-1111-4111-8111-111111111111', 'f4111111-1111-4111-8111-000000000060', 'before_confirm', 'req_financing'),
  ('f4111111-1111-4111-8111-111111111111', 'f4111111-1111-4111-8111-000000000060', 'before_invoice', 'req_financing_invoice'),
  ('f4111111-1111-4111-8111-111111111111', 'f4111111-1111-4111-8111-000000000060', 'before_delivery', 'req_financing_delivery'),
  ('f4111111-1111-4111-8111-111111111111', 'f4111111-1111-4111-8111-000000000061', 'before_confirm', 'req_bank'),
  ('f4111111-1111-4111-8111-111111111111', 'f4111111-1111-4111-8111-000000000061', 'before_invoice', 'req_bank_invoice'),
  ('f4111111-1111-4111-8111-111111111111', 'f4111111-1111-4111-8111-000000000061', 'before_delivery', 'req_bank_delivery'),
  ('f4111111-1111-4111-8111-111111111111', 'f4111111-1111-4111-8111-000000000062', 'before_confirm', 'req_additional'),
  ('f4111111-1111-4111-8111-111111111111', 'f4111111-1111-4111-8111-000000000062', 'before_invoice', 'req_additional_invoice'),
  ('f4111111-1111-4111-8111-111111111111', 'f4111111-1111-4111-8111-000000000062', 'before_delivery', 'req_additional_delivery');
select public.approve_sale_document_policy('f4111111-1111-4111-8111-000000000060', 'f4111111-1111-4111-8111-000000000001', 'Gerencia', 'evidence://financing');
select public.approve_sale_document_policy('f4111111-1111-4111-8111-000000000061', 'f4111111-1111-4111-8111-000000000001', 'Gerencia', 'evidence://bank');
select public.approve_sale_document_policy('f4111111-1111-4111-8111-000000000062', 'f4111111-1111-4111-8111-000000000001', 'Gerencia', 'evidence://additional');
select public.activate_sale_document_policy('f4111111-1111-4111-8111-000000000060', 'f4111111-1111-4111-8111-000000000001');
select public.activate_sale_document_policy('f4111111-1111-4111-8111-000000000061', 'f4111111-1111-4111-8111-000000000001');
select public.activate_sale_document_policy('f4111111-1111-4111-8111-000000000062', 'f4111111-1111-4111-8111-000000000001');

select is(
  public.resolve_sale_document_modalities('f4111111-1111-4111-8111-000000000040', 'f4111111-1111-4111-8111-111111111111')->'modalities',
  '["financing"]'::jsonb,
  'Alfa Global resolves to financing'
);
select ok(
  'req_financing' = any(array(select jsonb_array_elements_text(public.validate_sale_order_documents(
    'f4111111-1111-4111-8111-000000000040', 'f4111111-1111-4111-8111-111111111111', 'before_confirm'
  )->'missing_codes'))),
  'Alfa order gate uses the financing policy'
);
select is(
  public.resolve_sale_document_modalities('f4111111-1111-4111-8111-000000000041', 'f4111111-1111-4111-8111-111111111111')->'modalities',
  '["financing"]'::jsonb,
  'internal financing remains financing'
);
select ok(
  'req_financing' = any(array(select jsonb_array_elements_text(public.validate_sale_order_documents(
    'f4111111-1111-4111-8111-000000000041', 'f4111111-1111-4111-8111-111111111111', 'before_confirm'
  )->'missing_codes'))),
  'internal financing gate uses the financing policy'
);
select is(
  public.resolve_sale_document_modalities('f4111111-1111-4111-8111-000000000042', 'f4111111-1111-4111-8111-111111111111')->'modalities',
  '["bank","bank_additional"]'::jsonb,
  'multiple external financing legs resolve to bank plus additional'
);
select ok(
  'req_bank' = any(array(select jsonb_array_elements_text(public.validate_sale_order_documents(
    'f4111111-1111-4111-8111-000000000042', 'f4111111-1111-4111-8111-111111111111', 'before_confirm'
  )->'missing_codes')))
  and 'req_additional' = any(array(select jsonb_array_elements_text(public.validate_sale_order_documents(
    'f4111111-1111-4111-8111-000000000042', 'f4111111-1111-4111-8111-111111111111', 'before_confirm'
  )->'missing_codes'))),
  'bank plus additional gate enforces both active policies'
);
select is(
  public.resolve_sale_document_modalities('f4111111-1111-4111-8111-000000000042', 'f4111111-1111-4111-8111-111111111111')->>'base',
  'bank',
  'financing modality resolver does not rewrite operational payment_mode'
);
select ok(
  not has_function_privilege('authenticated', 'public.resolve_sale_document_modalities(uuid, uuid)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.resolve_sale_document_modalities(uuid, uuid)', 'EXECUTE'),
  'resolver is service-only for trusted server use by gate and sale detail'
);

select * from finish();
rollback;
