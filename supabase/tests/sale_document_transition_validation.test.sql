create extension if not exists pgtap with schema extensions;

begin;
select plan(67);

insert into public.dealers (id, name, slug, status)
values
  ('a8111111-1111-4111-8111-111111111111', 'Sale document validation A', 'sale-doc-validation-a', 'active'),
  ('a8111111-1111-4111-8111-111111111113', 'Sale document validation B', 'sale-doc-validation-b', 'active');
update public.dealers
set legal_name = 'Sale Document Test SRL', issuer_document_type = 'rnc', issuer_document = '132000005',
    address = 'Av. Test #1', phone = '8095550000', email = 'sale-doc-test@example.test'
where id = 'a8111111-1111-4111-8111-111111111111';

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'a8111111-1111-4111-8111-111111111114', 'authenticated', 'authenticated', 'sale-doc-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Policy Approver A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a8111111-1111-4111-8111-111111111115', 'authenticated', 'authenticated', 'sale-doc-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Policy Approver B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'a8111111-1111-4111-8111-111111111111', role = 'admin'
where id = 'a8111111-1111-4111-8111-111111111114';
update public.profiles set dealer_id = 'a8111111-1111-4111-8111-111111111113', role = 'admin'
where id = 'a8111111-1111-4111-8111-111111111115';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name)
values ('a8111111-1111-4111-8111-111111111116', 'a8111111-1111-4111-8111-111111111111', 'Cliente de prueba');
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status)
values ('a8111111-1111-4111-8111-111111111133', 'a8111111-1111-4111-8111-111111111111', 'SDV-TEST-1', 'SALEDOCTESTVIN0001', 'Toyota', 'Yaris', 'reserved');

insert into public.sale_orders (id, dealer_id, order_no, status, sale_type, vehicle_id, customer_id)
values
  ('a8111111-1111-4111-8111-111111111112', 'a8111111-1111-4111-8111-111111111111', 'SDV-001', 'draft', 'cash', 'a8111111-1111-4111-8111-111111111133', 'a8111111-1111-4111-8111-111111111116'),
  ('a8111111-1111-4111-8111-111111111117', 'a8111111-1111-4111-8111-111111111113', 'SDV-B-001', 'draft', 'cash', null, null);
insert into public.ncf_sequences (dealer_id, ncf_type, prefix, current)
values ('a8111111-1111-4111-8111-111111111111', 'B02', 'B02', 0);

insert into public.dealer_financial_entities (id, dealer_id, kind, name)
values
  ('a8111111-1111-4111-8111-111111111118', 'a8111111-1111-4111-8111-111111111111', 'financing', 'Financiera Personalizada'),
  ('a8111111-1111-4111-8111-111111111119', 'a8111111-1111-4111-8111-111111111111', 'financing', 'Banco Ejemplo');

insert into public.sale_orders (
  id, dealer_id, order_no, status, sale_type, financing_institution, financing_institution_id, financed_amount, dealer_financed_amount
) values
  ('a8111111-1111-4111-8111-111111111120', 'a8111111-1111-4111-8111-111111111111', 'SDV-FIN', 'draft', 'financed', 'Financiamiento propio del concesionario', null, 1000, 1000),
  ('a8111111-1111-4111-8111-111111111121', 'a8111111-1111-4111-8111-111111111111', 'SDV-BANK', 'draft', 'financed', 'Financiera Personalizada', 'a8111111-1111-4111-8111-111111111118', 1000, 0),
  ('a8111111-1111-4111-8111-111111111122', 'a8111111-1111-4111-8111-111111111111', 'SDV-ADDITIONAL', 'draft', 'financed', 'Banco Ejemplo', 'a8111111-1111-4111-8111-111111111119', 1000, 250);

select has_column('public', 'documents', 'sale_document_code', 'documents can identify their exact sale-document code');
select has_table('public', 'sale_document_policies', 'versioned dealer and modality policies exist');
select has_table('public', 'sale_document_policy_requirements', 'policy requirements are configured by stage');
select ok(
  (select c.relrowsecurity from pg_catalog.pg_class c where c.oid = 'public.sale_document_policies'::regclass),
  'row-level security is enabled on sale-document policies'
);
select ok(
  (select c.relrowsecurity from pg_catalog.pg_class c where c.oid = 'public.sale_document_policy_requirements'::regclass),
  'row-level security is enabled on policy requirements'
);
select is(
  (select count(*)::int from public.sale_document_policies where dealer_id = 'a8111111-1111-4111-8111-111111111111'),
  0,
  'no sale-document policy is created or activated by default'
);
select ok(
  has_function_privilege('service_role', 'public.validate_sale_order_documents(uuid,uuid,text)', 'EXECUTE'),
  'the validation RPC is executable by service_role'
);
select ok(
  not has_function_privilege('authenticated', 'public.validate_sale_order_documents(uuid,uuid,text)', 'EXECUTE'),
  'authenticated cannot execute the validation RPC directly'
);
select ok(
  has_function_privilege('service_role', 'public.approve_sale_document_policy(uuid,uuid,text,text)', 'EXECUTE'),
  'service_role can call the policy approval RPC'
);
select ok(
  not has_function_privilege('authenticated', 'public.approve_sale_document_policy(uuid,uuid,text,text)', 'EXECUTE'),
  'authenticated cannot call the policy approval RPC directly'
);
select ok(
  has_function_privilege('service_role', 'public.activate_sale_document_policy(uuid,uuid)', 'EXECUTE'),
  'service_role can call the policy activation RPC'
);
select ok(
  not has_function_privilege('authenticated', 'public.activate_sale_document_policy(uuid,uuid)', 'EXECUTE'),
  'authenticated cannot call the policy activation RPC directly'
);
select ok(
  has_function_privilege('service_role', 'public.retire_sale_document_policy(uuid,uuid)', 'EXECUTE'),
  'service_role can call the policy retirement RPC'
);
select ok(
  not has_function_privilege('authenticated', 'public.retire_sale_document_policy(uuid,uuid)', 'EXECUTE'),
  'authenticated cannot call the policy retirement RPC directly'
);
select ok(
  has_table_privilege('authenticated', 'public.sale_document_policies', 'SELECT'),
  'authenticated can read policies subject to dealer RLS'
);
select ok(
  has_table_privilege('authenticated', 'public.sale_document_policy_requirements', 'SELECT'),
  'authenticated can read requirements subject to dealer RLS'
);
select ok(
  not has_table_privilege('authenticated', 'public.sale_document_policies', 'INSERT'),
  'authenticated cannot insert policies directly'
);
select ok(
  not has_table_privilege('authenticated', 'public.sale_document_policy_requirements', 'INSERT'),
  'authenticated cannot write policy requirements directly'
);
select throws_ok(
  $$insert into public.sale_document_policies (dealer_id, modality, version)
    values ('a8111111-1111-4111-8111-111111111111', 'bank_trade_in', 1)$$,
  '23514', null,
  'trade-in cannot be enabled until a persisted received-vehicle relation exists'
);

select is(
  public.validate_sale_order_documents(
    'a8111111-1111-4111-8111-111111111112', 'a8111111-1111-4111-8111-111111111111', 'before_confirm'
  )->>'allowed',
  'false',
  'cash sales require an active policy before confirmation'
);
select is(
  public.validate_sale_order_documents(
    'a8111111-1111-4111-8111-111111111112', 'a8111111-1111-4111-8111-111111111111', 'before_confirm'
  )->>'message',
  'No existe una política documental activa para modalidad bank_cash en etapa before_confirm; crea y aprueba la configuración antes de continuar.',
  'a missing policy returns a recoverable modality and stage message'
);
select is(
  public.validate_sale_order_documents(
    'a8111111-1111-4111-8111-111111111112', 'a8111111-1111-4111-8111-111111111111', 'before_confirm'
  )->'missing_codes',
  '[]'::jsonb,
  'a missing policy has no fabricated missing document codes'
);

select throws_ok(
  $$update public.sale_orders set status = 'confirmed' where id = 'a8111111-1111-4111-8111-111111111112'$$,
  '23514', null,
  'a transition without an active dealer/modality policy is rejected'
);

select is(
  (select status::text from public.sale_orders where id = 'a8111111-1111-4111-8111-111111111112'),
  'draft',
  'a rejected document transition rolls back the order status'
);

insert into public.sale_document_policies (id, dealer_id, modality, version)
values ('a8111111-1111-4111-8111-111111111123', 'a8111111-1111-4111-8111-111111111111', 'bank_cash', 1);
insert into public.sale_document_policy_requirements (dealer_id, policy_id, stage, document_code)
values
  ('a8111111-1111-4111-8111-111111111111', 'a8111111-1111-4111-8111-111111111123', 'before_confirm', 'conozca_cliente'),
  ('a8111111-1111-4111-8111-111111111111', 'a8111111-1111-4111-8111-111111111123', 'before_invoice', 'contrato_venta_vehiculo'),
  ('a8111111-1111-4111-8111-111111111111', 'a8111111-1111-4111-8111-111111111123', 'before_delivery', 'conduce_vehiculo');
insert into public.sale_document_policies (id, dealer_id, modality, version)
values ('a8111111-1111-4111-8111-111111111132', 'a8111111-1111-4111-8111-111111111113', 'bank_cash', 1);
insert into public.sale_document_policy_requirements (dealer_id, policy_id, stage, document_code)
values
  ('a8111111-1111-4111-8111-111111111113', 'a8111111-1111-4111-8111-111111111132', 'before_confirm', 'other_dealer_confirm'),
  ('a8111111-1111-4111-8111-111111111113', 'a8111111-1111-4111-8111-111111111132', 'before_invoice', 'other_dealer_invoice'),
  ('a8111111-1111-4111-8111-111111111113', 'a8111111-1111-4111-8111-111111111132', 'before_delivery', 'other_dealer_delivery');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'a8111111-1111-4111-8111-111111111114', true);
select set_config('request.jwt.claims', '{"sub":"a8111111-1111-4111-8111-111111111114","role":"authenticated","app_metadata":{}}', true);
select is(
  (select count(*)::int from public.sale_document_policies),
  1,
  'policy RLS exposes only the authenticated dealer policy'
);
select is(
  (select count(*)::int from public.sale_document_policy_requirements),
  3,
  'requirements RLS exposes only the authenticated dealer requirements'
);
reset role;

select throws_ok(
  $$select public.approve_sale_document_policy(
    'a8111111-1111-4111-8111-111111111123', null, 'Gerente de ventas', 'evidence://sale-doc-policy/1'
  )$$,
  '23514', null,
  'policy approval requires an explicit same-dealer profile identity'
);
select throws_ok(
  $$select public.approve_sale_document_policy(
    'a8111111-1111-4111-8111-111111111123', 'a8111111-1111-4111-8111-111111111114', 'Gerente de ventas', ' '
  )$$,
  '23514', null,
  'policy approval requires a non-empty evidence reference'
);
select lives_ok(
  $$select public.approve_sale_document_policy(
    'a8111111-1111-4111-8111-111111111123', 'a8111111-1111-4111-8111-111111111114', 'Gerente de ventas', 'evidence://sale-doc-policy/1'
  )$$,
  'an explicit approval records identity, function, date, and evidence'
);
select is(
  (select status from public.sale_document_policies where id = 'a8111111-1111-4111-8111-111111111123'),
  'verified',
  'approval moves a configured draft policy to verified'
);
select is(
  (select approved_by_profile_id from public.sale_document_policies where id = 'a8111111-1111-4111-8111-111111111123'),
  'a8111111-1111-4111-8111-111111111114'::uuid,
  'the approving profile is persisted'
);
select is(
  (select approved_by_function from public.sale_document_policies where id = 'a8111111-1111-4111-8111-111111111123'),
  'Gerente de ventas',
  'the approver function is persisted'
);
select is(
  (select evidence_reference from public.sale_document_policies where id = 'a8111111-1111-4111-8111-111111111123'),
  'evidence://sale-doc-policy/1',
  'the approval evidence reference is persisted'
);
select is(
  (select count(*)::int from public.audit_logs where entity = 'sale_document_policy' and actor_id = 'a8111111-1111-4111-8111-111111111114' and meta->>'event' = 'approved'),
  1,
  'approval writes an audit event with its explicit actor'
);
select lives_ok(
  $$select public.activate_sale_document_policy('a8111111-1111-4111-8111-111111111123', 'a8111111-1111-4111-8111-111111111114')$$,
  'a verified policy can be explicitly activated'
);
select is(
  (select status from public.sale_document_policies where id = 'a8111111-1111-4111-8111-111111111123'),
  'active',
  'activation persists the active state'
);

update public.sale_orders set sale_type = 'financed'
where id = 'a8111111-1111-4111-8111-111111111112';
select is(
  public.validate_sale_order_documents(
    'a8111111-1111-4111-8111-111111111112', 'a8111111-1111-4111-8111-111111111111', 'before_confirm'
  )->>'message',
  'No existe una política documental activa para modalidad bank en etapa before_confirm; crea y aprueba la configuración antes de continuar.',
  'changing the persisted sale modality reevaluates the required active policy'
);
update public.sale_orders set sale_type = 'cash'
where id = 'a8111111-1111-4111-8111-111111111112';

select is(
  public.validate_sale_order_documents(
    'a8111111-1111-4111-8111-111111111112', 'a8111111-1111-4111-8111-111111111111', 'before_confirm'
  )->>'allowed',
  'false',
  'an active policy still blocks when its stage document is missing'
);
select is(
  public.validate_sale_order_documents(
    'a8111111-1111-4111-8111-111111111112', 'a8111111-1111-4111-8111-111111111111', 'before_confirm'
  )->'missing_codes',
  '["conozca_cliente"]'::jsonb,
  'missing codes are returned from the active policy stage configuration'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select throws_ok(
  $$select public.emit_invoice_transaction(
      'a8111111-1111-4111-8111-111111111112', 'a8111111-1111-4111-8111-111111111111',
      jsonb_build_object(
        'customer_name', 'Cliente de prueba', 'ncf_type', 'B02',
        'lines', jsonb_build_array(jsonb_build_object(
          'description', 'Vehículo sintético', 'qty', 1, 'unit_price', 1000, 'amount', 1000,
          'itbis', 0, 'itbis_rate', 0, 'is_exempt', false
        ))
      )
    )$$,
  '23514', 'Faltan documentos obligatorios para avanzar la etapa (before_confirm): conozca_cliente.',
  'invoice emission rolls back when the active policy has a missing document'
);
select is(
  (select count(*)::int from public.invoices where order_id = 'a8111111-1111-4111-8111-111111111112'),
  0,
  'a rejected invoice emission leaves no invoice row'
);
select is(
  (select status::text from public.sale_orders where id = 'a8111111-1111-4111-8111-111111111112'),
  'draft',
  'a rejected invoice emission leaves the order in draft'
);
select is(
  (select status::text from public.vehicles where id = 'a8111111-1111-4111-8111-111111111133'),
  'reserved',
  'a rejected invoice emission leaves inventory unchanged'
);
select is(
  (select count(*)::int from public.receivables where sale_order_id = 'a8111111-1111-4111-8111-111111111112'),
  0,
  'a rejected invoice emission leaves no receivable rows'
);
select is(
  (select current from public.ncf_sequences where dealer_id = 'a8111111-1111-4111-8111-111111111111' and ncf_type = 'B02'),
  0,
  'a rejected invoice emission does not consume an NCF'
);
reset role;

insert into public.documents (id, dealer_id, sale_order_id, name, file_path, sale_document_code)
values ('a8111111-1111-4111-8111-111111111124', 'a8111111-1111-4111-8111-111111111113', 'a8111111-1111-4111-8111-111111111117', 'Other dealer document', 'dealer-b/doc.pdf', 'conozca_cliente');
select is(
  public.validate_sale_order_documents(
    'a8111111-1111-4111-8111-111111111112', 'a8111111-1111-4111-8111-111111111111', 'before_confirm'
  )->'missing_codes',
  '["conozca_cliente"]'::jsonb,
  'a matching code on another dealer order cannot satisfy this order'
);

insert into public.documents (id, dealer_id, sale_order_id, name, file_path, sale_document_code)
values ('a8111111-1111-4111-8111-111111111125', 'a8111111-1111-4111-8111-111111111111', 'a8111111-1111-4111-8111-111111111112', 'Wrong case', 'dealer-a/wrong.pdf', 'CONOZCA_CLIENTE');
select is(
  public.validate_sale_order_documents(
    'a8111111-1111-4111-8111-111111111112', 'a8111111-1111-4111-8111-111111111111', 'before_confirm'
  )->'missing_codes',
  '["conozca_cliente"]'::jsonb,
  'document code matching is exact and case-sensitive'
);
insert into public.documents (id, dealer_id, sale_order_id, name, file_path, sale_document_code, review_status)
values ('a8111111-1111-4111-8111-111111111126', 'a8111111-1111-4111-8111-111111111111', 'a8111111-1111-4111-8111-111111111112', 'Correct code', 'dealer-a/correct.pdf', 'conozca_cliente', 'accepted');
insert into public.sale_document_compliance (dealer_id, sale_order_id, document_code, status, review_status, signed_document_id)
values ('a8111111-1111-4111-8111-111111111111', 'a8111111-1111-4111-8111-111111111112', 'conozca_cliente', 'accepted', 'accepted', 'a8111111-1111-4111-8111-111111111126');
select is(
  public.validate_sale_order_documents(
    'a8111111-1111-4111-8111-111111111112', 'a8111111-1111-4111-8111-111111111111', 'before_confirm'
  )->>'allowed',
  'true',
  'a document with the exact code on the same dealer and order satisfies the stage'
);
select lives_ok(
  $$update public.sale_orders set status = 'confirmed' where id = 'a8111111-1111-4111-8111-111111111112'$$,
  'the confirmed transition succeeds after its exact document is attached'
);
select is(
  (select status::text from public.sale_orders where id = 'a8111111-1111-4111-8111-111111111112'),
  'confirmed',
  'the confirmed status is persisted'
);
select is(
  public.validate_sale_order_documents(
    'a8111111-1111-4111-8111-111111111112', 'a8111111-1111-4111-8111-111111111111', 'before_invoice'
  )->'missing_codes',
  '["contrato_venta_vehiculo"]'::jsonb,
  'before_invoice has its own document configuration, separate from before_confirm'
);

-- Los documentos de venta ya no se pueden recodificar (#18). Esta prueba necesita simular que un
-- documento deja de cumplir el código exigido, así que apaga la guarda solo dentro de su transacción.
alter table public.documents disable trigger documents_sale_evidence_no_update;

insert into public.invoices (
  id, dealer_id, invoice_no, order_id, ncf_type, ncf, customer_id, customer_name, total, currency
) values (
  'a8111111-1111-4111-8111-111111111127', 'a8111111-1111-4111-8111-111111111111', 'INV-SDV-001',
  'a8111111-1111-4111-8111-111111111112', 'B02', 'B0200081111', 'a8111111-1111-4111-8111-111111111116', 'Cliente de prueba', 1000, 'DOP'
);
update public.sale_document_compliance set status = 'rejected', review_status = 'rejected'
where sale_order_id = 'a8111111-1111-4111-8111-111111111112' and document_code = 'conozca_cliente';
select throws_ok(
  $$update public.sale_orders set status = 'invoiced' where id = 'a8111111-1111-4111-8111-111111111112'$$,
  '23514', 'Faltan documentos obligatorios para avanzar la etapa (before_confirm): conozca_cliente.',
  'invoicing revalidates the earlier confirmation stage in the same transaction'
);
select is(
  (select status::text from public.sale_orders where id = 'a8111111-1111-4111-8111-111111111112'),
  'confirmed',
  'a failed cumulative invoice validation rolls back the order status'
);
update public.sale_document_compliance set status = 'accepted', review_status = 'accepted'
where sale_order_id = 'a8111111-1111-4111-8111-111111111112' and document_code = 'conozca_cliente';
select throws_ok(
  $$update public.sale_orders set status = 'invoiced' where id = 'a8111111-1111-4111-8111-111111111112'$$,
  '23514', 'Faltan documentos obligatorios para avanzar la etapa (before_invoice): contrato_venta_vehiculo.',
  'invoicing is blocked until its distinct before_invoice documents are attached'
);
select is(
  (select status::text from public.sale_orders where id = 'a8111111-1111-4111-8111-111111111112'),
  'confirmed',
  'a missing invoice-stage document leaves the status confirmed'
);
insert into public.document_templates (id, dealer_id, scope, code, name, document_type, family, process_code, fulfillment_mode, status, rules)
values
  ('a8111111-1111-4111-8111-111111111201', 'a8111111-1111-4111-8111-111111111111', 'dealer', 'contrato_venta_vehiculo', 'Contrato Venta', 'sale_contract', 'contratos', 'formalizacion_venta', 'generable', 'active', '{"stage":"before_invoice","requires_signature":true}'::jsonb),
  ('a8111111-1111-4111-8111-111111111202', 'a8111111-1111-4111-8111-111111111111', 'dealer', 'conduce_vehiculo', 'Conduce', 'delivery_receipt', 'recepcion_entrega', 'entrega_comprador', 'generable', 'active', '{"stage":"before_delivery","requires_signature":true}'::jsonb);
insert into public.document_template_versions (id, template_id, dealer_id, version_no, status, effective_from, file_path, file_name, size, sha256, approved_by, approved_at)
values
  ('a8111111-1111-4111-8111-111111111211', 'a8111111-1111-4111-8111-111111111201', 'a8111111-1111-4111-8111-111111111111', 1, 'approved', '2026-01-01', 'dealer-a/contrato.md', 'contrato.md', 100, repeat('c', 64), 'a8111111-1111-4111-8111-111111111114', now()),
  ('a8111111-1111-4111-8111-111111111212', 'a8111111-1111-4111-8111-111111111202', 'a8111111-1111-4111-8111-111111111111', 1, 'approved', '2026-01-01', 'dealer-a/conduce.md', 'conduce.md', 100, repeat('d', 64), 'a8111111-1111-4111-8111-111111111114', now());
insert into public.sale_document_artifacts (id, dealer_id, sale_order_id, document_code, template_id, template_version_id, version_no, request_id, file_path, file_name, size, sha256)
values
  ('a8111111-1111-4111-8111-111111111221', 'a8111111-1111-4111-8111-111111111111', 'a8111111-1111-4111-8111-111111111112', 'contrato_venta_vehiculo', 'a8111111-1111-4111-8111-111111111201', 'a8111111-1111-4111-8111-111111111211', 1, 'a8111111-1111-4111-8111-111111111231', 'dealer-a/contrato.pdf', 'contrato.pdf', 100, repeat('c', 64)),
  ('a8111111-1111-4111-8111-111111111222', 'a8111111-1111-4111-8111-111111111111', 'a8111111-1111-4111-8111-111111111112', 'conduce_vehiculo', 'a8111111-1111-4111-8111-111111111202', 'a8111111-1111-4111-8111-111111111212', 1, 'a8111111-1111-4111-8111-111111111232', 'dealer-a/conduce.pdf', 'conduce.pdf', 100, repeat('d', 64));
insert into public.documents (id, dealer_id, sale_order_id, name, file_path, sale_document_code, artifact_id, is_signed_copy, review_status)
values ('a8111111-1111-4111-8111-111111111128', 'a8111111-1111-4111-8111-111111111111', 'a8111111-1111-4111-8111-111111111112', 'Invoice-stage document', 'dealer-a/invoice.pdf', 'contrato_venta_vehiculo', 'a8111111-1111-4111-8111-111111111221', true, 'accepted');
insert into public.sale_document_compliance (dealer_id, sale_order_id, document_code, status, review_status, latest_artifact_id, signed_document_id)
values ('a8111111-1111-4111-8111-111111111111', 'a8111111-1111-4111-8111-111111111112', 'contrato_venta_vehiculo', 'accepted', 'accepted', 'a8111111-1111-4111-8111-111111111221', 'a8111111-1111-4111-8111-111111111128');
select lives_ok(
  $$update public.sale_orders set status = 'invoiced' where id = 'a8111111-1111-4111-8111-111111111112'$$,
  'the invoiced transition succeeds when confirmation and invoice stages both validate'
);
select is(
  (select status::text from public.sale_orders where id = 'a8111111-1111-4111-8111-111111111112'),
  'invoiced',
  'the invoiced status is persisted'
);
update public.sale_document_compliance set status = 'rejected', review_status = 'rejected'
where sale_order_id = 'a8111111-1111-4111-8111-111111111112' and document_code = 'contrato_venta_vehiculo';
select throws_ok(
  $$update public.sale_orders set status = 'delivered' where id = 'a8111111-1111-4111-8111-111111111112'$$,
  '23514', 'Faltan documentos obligatorios para avanzar la etapa (before_invoice): contrato_venta_vehiculo.',
  'delivery revalidates confirmation and invoice requirements before its own stage'
);
select is(
  (select status::text from public.sale_orders where id = 'a8111111-1111-4111-8111-111111111112'),
  'invoiced',
  'a failed cumulative delivery validation rolls back the order status'
);
update public.sale_document_compliance set status = 'accepted', review_status = 'accepted'
where sale_order_id = 'a8111111-1111-4111-8111-111111111112' and document_code = 'contrato_venta_vehiculo';
select throws_ok(
  $$update public.sale_orders set status = 'delivered' where id = 'a8111111-1111-4111-8111-111111111112'$$,
  '23514', 'Faltan documentos obligatorios para avanzar la etapa (before_delivery): conduce_vehiculo.',
  'delivery is blocked until before_delivery requirements are met'
);
select is(
  (select status::text from public.sale_orders where id = 'a8111111-1111-4111-8111-111111111112'),
  'invoiced',
  'a failed delivery validation rolls back the order status'
);
insert into public.documents (id, dealer_id, sale_order_id, name, file_path, sale_document_code, artifact_id, is_signed_copy, review_status)
values ('a8111111-1111-4111-8111-111111111129', 'a8111111-1111-4111-8111-111111111111', 'a8111111-1111-4111-8111-111111111112', 'Delivery-stage document', 'dealer-a/delivery.pdf', 'conduce_vehiculo', 'a8111111-1111-4111-8111-111111111222', true, 'accepted');
insert into public.sale_document_compliance (dealer_id, sale_order_id, document_code, status, review_status, latest_artifact_id, signed_document_id)
values ('a8111111-1111-4111-8111-111111111111', 'a8111111-1111-4111-8111-111111111112', 'conduce_vehiculo', 'accepted', 'accepted', 'a8111111-1111-4111-8111-111111111222', 'a8111111-1111-4111-8111-111111111129');
select lives_ok(
  $$update public.sale_orders set status = 'delivered' where id = 'a8111111-1111-4111-8111-111111111112'$$,
  'delivery succeeds after all three ordered stages validate'
);
select is(
  (select status::text from public.sale_orders where id = 'a8111111-1111-4111-8111-111111111112'),
  'delivered',
  'the delivered status is persisted'
);

select is(
  public.validate_sale_order_documents(
    'a8111111-1111-4111-8111-111111111120', 'a8111111-1111-4111-8111-111111111111', 'before_confirm'
  )->>'message',
  'No existe una política documental activa para modalidad financing en etapa before_confirm; crea y aprueba la configuración antes de continuar.',
  'internal financing is inferred from persisted dealer-financed amount'
);
create function pg_temp.create_active_sale_document_policy(
  p_policy_id uuid,
  p_dealer_id uuid,
  p_modality text,
  p_actor_profile_id uuid,
  p_confirm_code text,
  p_invoice_code text,
  p_delivery_code text
) returns void language plpgsql as $function$
begin
  insert into public.sale_document_policies (id, dealer_id, modality, version)
  values (p_policy_id, p_dealer_id, p_modality, 1);
  insert into public.sale_document_policy_requirements (dealer_id, policy_id, stage, document_code)
  values
    (p_dealer_id, p_policy_id, 'before_confirm', p_confirm_code),
    (p_dealer_id, p_policy_id, 'before_invoice', p_invoice_code),
    (p_dealer_id, p_policy_id, 'before_delivery', p_delivery_code);
  perform public.approve_sale_document_policy(p_policy_id, p_actor_profile_id, 'Gerente de ventas', 'evidence://sale-doc-policy/test');
  perform public.activate_sale_document_policy(p_policy_id, p_actor_profile_id);
end;
$function$;
select lives_ok(
  $$select pg_temp.create_active_sale_document_policy(
    'a8111111-1111-4111-8111-111111111130', 'a8111111-1111-4111-8111-111111111111', 'bank',
    'a8111111-1111-4111-8111-111111111114', 'bank_conozca_cliente', 'bank_contrato', 'bank_conduce'
  )$$,
  'another financier can use an explicitly approved bank policy'
);
select is(
  public.validate_sale_order_documents(
    'a8111111-1111-4111-8111-111111111121', 'a8111111-1111-4111-8111-111111111111', 'before_confirm'
  )->'missing_codes',
  '["bank_conozca_cliente"]'::jsonb,
  'custom dealer financing institution with zero dealer-financed amount is inferred as bank'
);
select is(
  public.validate_sale_order_documents(
    'a8111111-1111-4111-8111-111111111122', 'a8111111-1111-4111-8111-111111111111', 'before_confirm'
  )->>'message',
  'No existe una política documental activa para modalidad bank_additional en etapa before_confirm; crea y aprueba la configuración antes de continuar.',
  'a positive persisted dealer-financed amount requires the additional policy overlay'
);

select * from finish();
rollback;
