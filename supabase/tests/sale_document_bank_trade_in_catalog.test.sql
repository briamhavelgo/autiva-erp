begin;
select plan(9);

insert into public.dealers (id, name, slug)
values ('f6111111-1111-4111-8111-111111111111', 'Dealer bank trade-in', 'bank-trade-in');
insert into auth.users (id, email)
values ('f6111111-1111-4111-8111-000000000001', 'bank-trade-in@test.local');
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'f6111111-1111-4111-8111-111111111111', full_name = 'Gerencia', role = 'manager'
where id = 'f6111111-1111-4111-8111-000000000001';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name)
values ('f6111111-1111-4111-8111-000000000010', 'f6111111-1111-4111-8111-111111111111', 'Cliente');
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('f6111111-1111-4111-8111-000000000020', 'f6111111-1111-4111-8111-111111111111', 'STK-BTI-SALE', 'VINBANKTRADEIN001', 'Toyota', 'Corolla', 'available'),
  ('f6111111-1111-4111-8111-000000000022', 'f6111111-1111-4111-8111-111111111111', 'STK-BTI-CASH', 'VINBANKTRADEIN003', 'Ford', 'Focus', 'available'),
  ('f6111111-1111-4111-8111-000000000023', 'f6111111-1111-4111-8111-111111111111', 'STK-BTI-FIN', 'VINBANKTRADEIN004', 'Kia', 'Rio', 'available'),
  ('f6111111-1111-4111-8111-000000000024', 'f6111111-1111-4111-8111-111111111111', 'STK-BTI-SALE2', 'VINBANKTRADEIN005', 'Nissan', 'Kicks', 'available');
insert into public.sale_orders (
  id, dealer_id, order_no, status, sale_type, customer_id, vehicle_id, sale_price, total,
  financing_institution, financed_amount, dealer_financed_amount
) values
  ('f6111111-1111-4111-8111-000000000030', 'f6111111-1111-4111-8111-111111111111', 'OV-BTI-BANK-NO-TRADE',
   'draft', 'financed', 'f6111111-1111-4111-8111-000000000010', 'f6111111-1111-4111-8111-000000000020',
   500000, 500000, 'Banco Uno', 500000, 0),
  ('f6111111-1111-4111-8111-000000000031', 'f6111111-1111-4111-8111-111111111111', 'OV-BTI-CASH',
   'draft', 'cash', 'f6111111-1111-4111-8111-000000000010', 'f6111111-1111-4111-8111-000000000022',
   500000, 500000, null, 0, 0),
  ('f6111111-1111-4111-8111-000000000034', 'f6111111-1111-4111-8111-111111111111', 'OV-BTI-FIN',
   'draft', 'financed', 'f6111111-1111-4111-8111-000000000010', 'f6111111-1111-4111-8111-000000000023',
   500000, 500000, 'Financiamiento propio', 500000, 500000);

insert into public.sale_document_policies (id, dealer_id, modality, version)
values ('f6111111-1111-4111-8111-000000000040', 'f6111111-1111-4111-8111-111111111111', 'bank', 1);
insert into public.sale_document_policy_requirements (dealer_id, policy_id, stage, document_code) values
  ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-000000000040', 'before_confirm', 'autorizacion_venta_vehiculo_recibido'),
  ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-000000000040', 'before_confirm', 'venta_firmada_vehiculo_recibido'),
  ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-000000000040', 'before_confirm', 'conduce_vehiculo_recibido'),
  ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-000000000040', 'before_confirm', 'pagare_notarial_monto_vehiculo_recibido'),
  ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-000000000040', 'before_invoice', 'req_invoice'),
  ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-000000000040', 'before_delivery', 'req_delivery');
select public.approve_sale_document_policy(
  'f6111111-1111-4111-8111-000000000040', 'f6111111-1111-4111-8111-000000000001', 'Gerencia', 'evidence://bank-trade-in'
);
select public.activate_sale_document_policy(
  'f6111111-1111-4111-8111-000000000040', 'f6111111-1111-4111-8111-000000000001'
);
insert into public.sale_document_policies (id, dealer_id, modality, version)
values ('f6111111-1111-4111-8111-000000000041', 'f6111111-1111-4111-8111-111111111111', 'bank_additional', 1);
insert into public.sale_document_policy_requirements (dealer_id, policy_id, stage, document_code) values
  ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-000000000041', 'before_confirm', 'additional_policy_doc'),
  ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-000000000041', 'before_invoice', 'additional_invoice'),
  ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-000000000041', 'before_delivery', 'additional_delivery');
select public.approve_sale_document_policy(
  'f6111111-1111-4111-8111-000000000041', 'f6111111-1111-4111-8111-000000000001', 'Gerencia', 'evidence://additional'
);
select public.activate_sale_document_policy(
  'f6111111-1111-4111-8111-000000000041', 'f6111111-1111-4111-8111-000000000001'
);

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select public.create_sale_order_with_initial_payment(
  'f6111111-1111-4111-8111-111111111111',
  'f6111111-1111-4111-8111-000000000001',
  jsonb_build_object(
    'order_no', 'OV-BTI-BANK-TRADE',
    'customer_id', 'f6111111-1111-4111-8111-000000000010',
    'vehicle_id', 'f6111111-1111-4111-8111-000000000024',
    'sale_price', 500000,
    'sale_currency', 'DOP',
    'subtotal', 500000,
    'itbis', 0,
    'total', 500000,
    'down_payment', 0,
    'trade_in_amount', 100000,
    'financed_amount', 400000,
    'dealer_financed_amount', 100000,
    'dealer_term_months', 12,
    'dealer_interest_rate', 18,
    'term_months', 48,
    'interest_rate', 12,
    'sale_type', 'financed',
    'due_date', (current_date + 30)::text,
    'payment_method', 'financiamiento',
    'trade_in', jsonb_build_object(
      'mode', 'new',
      'new_vehicle', jsonb_build_object(
        'stock_no', 'STK-BTI-IN', 'vin', 'VINBANKTRADEIN002', 'make', 'Honda', 'model', 'Civic', 'year', 2024
      ),
      'owner_id', 'f6111111-1111-4111-8111-000000000010',
      'acquisition_doc_ref', 'ACT-BTI-001',
      'agreed_value', 100000,
      'currency', 'DOP',
      'applied_amount', 100000,
      'received_at', current_date
    )
  ),
  null, null, null, null
);
reset role;

insert into public.documents (dealer_id, sale_order_id, sale_document_code, name, review_status)
select 'f6111111-1111-4111-8111-111111111111', id, 'additional_policy_doc', 'Requisito overlay', 'accepted'
from public.sale_orders where order_no = 'OV-BTI-BANK-TRADE';
insert into public.sale_document_compliance (
  dealer_id, sale_order_id, document_code, status, review_status, signed_document_id
)
select 'f6111111-1111-4111-8111-111111111111', o.id, 'additional_policy_doc', 'accepted', 'accepted', d.id
from public.sale_orders o
join public.documents d on d.sale_order_id = o.id and d.sale_document_code = 'additional_policy_doc'
where o.order_no = 'OV-BTI-BANK-TRADE';
select is(
  public.resolve_sale_document_modalities(
    (select id from public.sale_orders where order_no = 'OV-BTI-BANK-TRADE'),
    'f6111111-1111-4111-8111-111111111111'
  )->'modalities',
  '["bank","bank_additional"]'::jsonb,
  'trade-in order resolves to bank base plus bank_additional overlay'
);
insert into public.documents (id, dealer_id, sale_order_id, sale_document_code, name)
values ('f6111111-1111-4111-8111-000000000060', 'f6111111-1111-4111-8111-111111111111',
        (select id from public.sale_orders where order_no = 'OV-BTI-BANK-TRADE'),
        'autorizacion_venta_vehiculo_recibido', 'Autorización pendiente');

insert into public.document_templates (
  id, dealer_id, scope, code, name, document_type, family, process_code, fulfillment_mode, status, rules
) values
  ('f6111111-1111-4111-8111-000000000050', 'f6111111-1111-4111-8111-111111111111', 'dealer', 'autorizacion_venta_vehiculo_recibido', 'Autorización unidad recibida', 'signed_document', 'autorizaciones_poderes', 'venta_permuta', 'pending_content', 'draft', '{"stage":"before_confirm","payment_modes":["bank"],"requires_trade_in":true}'),
  ('f6111111-1111-4111-8111-000000000051', 'f6111111-1111-4111-8111-111111111111', 'dealer', 'venta_firmada_vehiculo_recibido', 'Venta firmada unidad recibida', 'signed_document', 'contratos', 'venta_permuta', 'pending_content', 'draft', '{"stage":"before_confirm","payment_modes":["bank"],"requires_trade_in":true}'),
  ('f6111111-1111-4111-8111-000000000052', 'f6111111-1111-4111-8111-111111111111', 'dealer', 'conduce_vehiculo_recibido', 'Conduce unidad recibida', 'signed_document', 'recepcion_entrega', 'venta_permuta', 'pending_content', 'draft', '{"stage":"before_confirm","payment_modes":["bank"],"requires_trade_in":true}'),
  ('f6111111-1111-4111-8111-000000000053', 'f6111111-1111-4111-8111-111111111111', 'dealer', 'pagare_notarial_monto_vehiculo_recibido', 'Pagaré de unidad recibida', 'signed_document', 'pagares', 'venta_permuta', 'pending_content', 'draft', '{"stage":"before_confirm","payment_modes":["bank"],"requires_trade_in":true}');

select is(
  (public.validate_sale_order_documents(
    (select id from public.sale_orders where order_no = 'OV-BTI-BANK-TRADE'),
    'f6111111-1111-4111-8111-111111111111', 'before_confirm'
  )->>'allowed')::boolean,
  true,
  'bank trade-in policy requirements do not activate without active catalog entries'
);

update public.document_templates set status = 'active'
where dealer_id = 'f6111111-1111-4111-8111-111111111111'
  and code in (
    'autorizacion_venta_vehiculo_recibido', 'venta_firmada_vehiculo_recibido',
    'conduce_vehiculo_recibido', 'pagare_notarial_monto_vehiculo_recibido'
  );
select is(
  (select array_agg(code order by code)
   from jsonb_array_elements_text(public.validate_sale_order_documents(
     (select id from public.sale_orders where order_no = 'OV-BTI-BANK-TRADE'),
     'f6111111-1111-4111-8111-111111111111', 'before_confirm'
   )->'missing_codes') as missing(code)),
  array[
    'autorizacion_venta_vehiculo_recibido', 'conduce_vehiculo_recibido',
    'pagare_notarial_monto_vehiculo_recibido', 'venta_firmada_vehiculo_recibido'
  ]::text[],
  'active applicable bank trade-in catalog entries block until all four documents are reviewed'
);

insert into public.documents (id, dealer_id, sale_order_id, sale_document_code, name) values
  ('f6111111-1111-4111-8111-000000000061', 'f6111111-1111-4111-8111-111111111111', (select id from public.sale_orders where order_no = 'OV-BTI-BANK-TRADE'), 'venta_firmada_vehiculo_recibido', 'Venta firmada'),
  ('f6111111-1111-4111-8111-000000000062', 'f6111111-1111-4111-8111-111111111111', (select id from public.sale_orders where order_no = 'OV-BTI-BANK-TRADE'), 'conduce_vehiculo_recibido', 'Conduce'),
  ('f6111111-1111-4111-8111-000000000063', 'f6111111-1111-4111-8111-111111111111', (select id from public.sale_orders where order_no = 'OV-BTI-BANK-TRADE'), 'pagare_notarial_monto_vehiculo_recibido', 'Pagaré');
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select public.review_sale_document('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-000000000001', (select id from public.sale_orders where order_no = 'OV-BTI-BANK-TRADE'), 'f6111111-1111-4111-8111-000000000060', 'autorizacion_venta_vehiculo_recibido', 'accepted', null, false);
select public.review_sale_document('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-000000000001', (select id from public.sale_orders where order_no = 'OV-BTI-BANK-TRADE'), 'f6111111-1111-4111-8111-000000000061', 'venta_firmada_vehiculo_recibido', 'accepted', null, false);
select public.review_sale_document('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-000000000001', (select id from public.sale_orders where order_no = 'OV-BTI-BANK-TRADE'), 'f6111111-1111-4111-8111-000000000062', 'conduce_vehiculo_recibido', 'accepted', null, false);
select public.review_sale_document('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-000000000001', (select id from public.sale_orders where order_no = 'OV-BTI-BANK-TRADE'), 'f6111111-1111-4111-8111-000000000063', 'pagare_notarial_monto_vehiculo_recibido', 'accepted', null, false);
reset role;
select is(
  (public.validate_sale_order_documents(
    (select id from public.sale_orders where order_no = 'OV-BTI-BANK-TRADE'),
    'f6111111-1111-4111-8111-111111111111', 'before_confirm'
  )->>'allowed')::boolean,
  true,
  'reviewed accepted bank trade-in documents allow confirmation'
);
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select public.void_sale_trade_in(
  'f6111111-1111-4111-8111-111111111111',
  'f6111111-1111-4111-8111-000000000001',
  (select id from public.sale_orders where order_no = 'OV-BTI-BANK-TRADE'),
  'Permuta anulada para verificar gate'
);
reset role;
select is(
  (select status from public.sale_trade_ins
   where sale_order_id = (select id from public.sale_orders where order_no = 'OV-BTI-BANK-TRADE')),
  'void',
  'voiding a trade-in retains the history row with void status'
);
update public.sale_document_compliance
set status = 'rejected', review_status = 'rejected'
where dealer_id = 'f6111111-1111-4111-8111-111111111111'
  and sale_order_id = (select id from public.sale_orders where order_no = 'OV-BTI-BANK-TRADE')
  and document_code in (
    'autorizacion_venta_vehiculo_recibido', 'venta_firmada_vehiculo_recibido',
    'conduce_vehiculo_recibido', 'pagare_notarial_monto_vehiculo_recibido'
  );
select is(
  (
    select jsonb_build_object(
      'allowed', (result->>'allowed')::boolean,
      'missing_codes', result->'missing_codes'
    )
    from (
      select public.validate_sale_order_documents(
        (select id from public.sale_orders where order_no = 'OV-BTI-BANK-TRADE'),
        'f6111111-1111-4111-8111-111111111111', 'before_confirm'
      ) as result
    ) as validation
  ),
  '{"allowed":false,"missing_codes":["additional_policy_doc"]}'::jsonb,
  'voided history removes four trade-in codes while changed overlay evidence remains blocking'
);
select is(
  (public.validate_sale_order_documents(
    'f6111111-1111-4111-8111-000000000031', 'f6111111-1111-4111-8111-111111111111', 'before_confirm'
  )->>'allowed')::boolean,
  true,
  'cash confirmation remains unaffected by bank trade-in catalog entries'
);
select is(
  (public.validate_sale_order_documents(
    'f6111111-1111-4111-8111-000000000030', 'f6111111-1111-4111-8111-111111111111', 'before_confirm'
  )->>'allowed')::boolean,
  true,
  'bank confirmation without trade-in remains unaffected by active trade-in templates'
);
select is(
  (public.validate_sale_order_documents(
    'f6111111-1111-4111-8111-000000000034', 'f6111111-1111-4111-8111-111111111111', 'before_confirm'
  )->>'allowed')::boolean,
  true,
  'internal-financing confirmation remains unaffected by bank trade-in catalog entries'
);

select * from finish();
rollback;
