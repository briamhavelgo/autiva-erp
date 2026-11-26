begin;
select plan(25);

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

-- 3. Si se revisa y acepta vía RPC (documents + compliance), permite la transición
select is(
  public.review_sale_document(
    'f1111111-1111-4111-8111-111111111111',
    'f1111111-1111-4111-8111-000000000001',
    'f1111111-1111-4111-8111-000000000030',
    'f1111111-1111-4111-8111-000000000050',
    'conozca_cliente',
    'accepted',
    null,
    false
  ),
  'conozca_cliente',
  'review_sale_document atomically accepts document and compliance'
);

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

-- 5. Catálogo activo: requisito aplicable sin fila de cumplimiento bloquea
insert into public.document_templates (id, dealer_id, scope, code, name, document_type, family, process_code, fulfillment_mode, status, rules)
values
  ('f1111111-1111-4111-8111-000000000060', null, 'global', 'nueva_plantilla_global', 'Nueva Plantilla Global', 'sale_contract', 'formularios', 'formalizacion_venta', 'generable', 'active', '{"stage":"before_confirm","always_required":true,"requires_signature":true}'::jsonb),
  ('f1111111-1111-4111-8111-000000000061', null, 'global', 'conduce_sin_firma', 'Conduce sin firma', 'delivery_receipt', 'recepcion_entrega', 'entrega_comprador', 'generable', 'active', '{"stage":"before_delivery","always_required":true,"requires_signature":false}'::jsonb),
  ('f1111111-1111-4111-8111-000000000062', null, 'global', 'pagare_fin', 'Pagaré Financiero', 'promissory_note', 'pagares', 'financiamiento_interno', 'generable', 'active', '{"stage":"before_invoice","requires_signature":false}'::jsonb);

select is(
  (public.validate_sale_order_documents('f1111111-1111-4111-8111-000000000030', 'f1111111-1111-4111-8111-111111111111', 'before_confirm')->>'allowed')::boolean,
  false,
  'catalog template without compliance row blocks stage'
);

-- 6. Documento generado que exige firma bloquea aunque compliance esté en generated
insert into public.document_template_versions (id, template_id, dealer_id, version_no, status, effective_from, file_path, file_name, size, sha256, approved_by, approved_at)
values
  ('f1111111-1111-4111-8111-000000000070', 'f1111111-1111-4111-8111-000000000060', null, 1, 'approved', '2026-01-01', 'global/nueva.md', 'nueva.md', 100, repeat('a', 64), 'f1111111-1111-4111-8111-000000000001', now()),
  ('f1111111-1111-4111-8111-000000000071', 'f1111111-1111-4111-8111-000000000061', null, 1, 'approved', '2026-01-01', 'global/conduce.md', 'conduce.md', 100, repeat('b', 64), 'f1111111-1111-4111-8111-000000000001', now());

insert into public.sale_document_artifacts (id, dealer_id, sale_order_id, document_code, template_id, template_version_id, version_no, request_id, file_path, file_name, size, sha256)
values
  ('f1111111-1111-4111-8111-000000000080', 'f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-000000000030', 'nueva_plantilla_global', 'f1111111-1111-4111-8111-000000000060', 'f1111111-1111-4111-8111-000000000070', 1, 'f1111111-1111-4111-8111-000000000090', 'a/nueva.pdf', 'nueva.pdf', 100, repeat('a', 64)),
  ('f1111111-1111-4111-8111-000000000081', 'f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-000000000030', 'conduce_sin_firma', 'f1111111-1111-4111-8111-000000000061', 'f1111111-1111-4111-8111-000000000071', 1, 'f1111111-1111-4111-8111-000000000091', 'a/conduce.pdf', 'conduce.pdf', 100, repeat('b', 64));

insert into public.sale_document_compliance (dealer_id, sale_order_id, document_code, status, latest_artifact_id)
values ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-000000000030', 'nueva_plantilla_global', 'generated', 'f1111111-1111-4111-8111-000000000080');

select ok(
  'nueva_plantilla_global' = any(
    array(select jsonb_array_elements_text(public.validate_sale_order_documents('f1111111-1111-4111-8111-000000000030', 'f1111111-1111-4111-8111-111111111111', 'before_confirm')->'missing_codes'))
  ),
  'generated document requiring signature still blocks stage'
);

-- 7. FK compuesta impide vincular artefacto de otro código o dealer
select throws_ok(
  $$insert into public.documents (dealer_id, sale_order_id, sale_document_code, name, artifact_id)
    values ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-000000000030', 'conozca_cliente', 'Mismatch.pdf', 'f1111111-1111-4111-8111-000000000080')$$,
  '23503', null,
  'composite FK prevents linking an artifact from a different document_code'
);

-- 8. Idempotencia de record_generated_document_compliance conserva estado aceptado
insert into public.documents (id, dealer_id, sale_order_id, sale_document_code, name, artifact_id, review_status, is_signed_copy)
values ('f1111111-1111-4111-8111-000000000051', 'f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-000000000030', 'nueva_plantilla_global', 'Firmado.pdf', 'f1111111-1111-4111-8111-000000000080', 'accepted', true);

update public.sale_document_compliance
set status = 'accepted', review_status = 'accepted', signed_document_id = 'f1111111-1111-4111-8111-000000000051'
where sale_order_id = 'f1111111-1111-4111-8111-000000000030' and document_code = 'nueva_plantilla_global';

select public.record_generated_document_compliance(
  'f1111111-1111-4111-8111-111111111111',
  'f1111111-1111-4111-8111-000000000030',
  'nueva_plantilla_global',
  'f1111111-1111-4111-8111-000000000080',
  true
);

select is(
  (select status from public.sale_document_compliance where sale_order_id = 'f1111111-1111-4111-8111-000000000030' and document_code = 'nueva_plantilla_global'),
  'accepted',
  'idempotent retry with same artifact_id preserves accepted status'
);

-- 9. Invalidación selectiva: cambio en tasa invalida financiamiento pero no conduce_vehiculo; cambio en notes no invalida
insert into public.sale_document_compliance (dealer_id, sale_order_id, document_code, status, review_status, latest_artifact_id)
values
  ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-000000000030', 'conduce_vehiculo', 'accepted', 'accepted', null),
  ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-000000000030', 'pagare_notarial_con_descripcion', 'accepted', 'accepted', null);

update public.sale_orders set notes = 'Nota irrelevante' where id = 'f1111111-1111-4111-8111-000000000030';
select is(
  (select is_stale from public.sale_document_compliance where sale_order_id = 'f1111111-1111-4111-8111-000000000030' and document_code = 'pagare_notarial_con_descripcion'),
  false,
  'irrelevant notes change does not invalidate compliance'
);

update public.sale_orders set interest_rate = 18.5 where id = 'f1111111-1111-4111-8111-000000000030';
select is(
  (select is_stale from public.sale_document_compliance where sale_order_id = 'f1111111-1111-4111-8111-000000000030' and document_code = 'pagare_notarial_con_descripcion'),
  true,
  'relevant financing rate change invalidates pagare compliance'
);
select is(
  (select is_stale from public.sale_document_compliance where sale_order_id = 'f1111111-1111-4111-8111-000000000030' and document_code = 'conduce_vehiculo'),
  false,
  'financing rate change does not invalidate conduce_vehiculo'
);

-- 10. Permisos: authenticated no puede escribir directamente en sale_document_compliance
select ok(
  not has_table_privilege('authenticated', 'public.sale_document_compliance', 'INSERT'),
  'authenticated cannot insert into sale_document_compliance directly'
);
select ok(
  not has_table_privilege('authenticated', 'public.sale_document_compliance', 'UPDATE'),
  'authenticated cannot update sale_document_compliance directly'
);

-- 11. Aislamiento por dealer_id en sale_document_compliance
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"f2222222-2222-4222-8222-000000000002"}', true);
select is(
  (select count(*)::int from public.sale_document_compliance where sale_order_id = 'f1111111-1111-4111-8111-000000000030'),
  0,
  'dealer B cannot read dealer A document compliance rows'
);
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

-- 12. Evidencias externas: venta bancaria bloquea before_invoice sin evidencia_aprobacion_bancaria
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('f1111111-1111-4111-8111-000000000021', 'f1111111-1111-4111-8111-111111111111', 'STK-COMP-2', 'VINCOMP1234567891', 'Honda', 'CR-V', 'available');

insert into public.sale_orders (id, dealer_id, order_no, status, sale_type, customer_id, vehicle_id, sale_price, financed_amount, total, operation_context)
values (
  'f1111111-1111-4111-8111-000000000031',
  'f1111111-1111-4111-8111-111111111111',
  'OV-COMP-BANK',
  'confirmed',
  'financed',
  'f1111111-1111-4111-8111-000000000010',
  'f1111111-1111-4111-8111-000000000021',
  700000,
  700000,
  700000,
  '{"has_pending_registration": true}'::jsonb
);

select ok(
  'evidencia_aprobacion_bancaria' = any(
    array(select jsonb_array_elements_text(public.validate_sale_order_documents('f1111111-1111-4111-8111-000000000031', 'f1111111-1111-4111-8111-111111111111', 'before_invoice')->'missing_codes'))
  ),
  'bank sale without accepted evidencia_aprobacion_bancaria blocks before_invoice'
);

-- Evidencia pendiente no completa el requisito; aceptada sí
insert into public.documents (id, dealer_id, sale_order_id, sale_document_code, name, is_external_evidence, review_status)
values ('f1111111-1111-4111-8111-000000000052', 'f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-000000000031', 'evidencia_aprobacion_bancaria', 'Aprobacion.pdf', true, 'pending_review');
insert into public.sale_document_compliance (dealer_id, sale_order_id, document_code, status, review_status, signed_document_id)
values ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-000000000031', 'evidencia_aprobacion_bancaria', 'signed_pending_review', 'pending_review', 'f1111111-1111-4111-8111-000000000052');

select ok(
  'evidencia_aprobacion_bancaria' = any(
    array(select jsonb_array_elements_text(public.validate_sale_order_documents('f1111111-1111-4111-8111-000000000031', 'f1111111-1111-4111-8111-111111111111', 'before_invoice')->'missing_codes'))
  ),
  'pending_review external evidence still blocks before_invoice'
);

select public.review_sale_document(
  'f1111111-1111-4111-8111-111111111111',
  'f1111111-1111-4111-8111-000000000001',
  'f1111111-1111-4111-8111-000000000031',
  'f1111111-1111-4111-8111-000000000052',
  'evidencia_aprobacion_bancaria',
  'accepted',
  null,
  false
);

select ok(
  not ('evidencia_aprobacion_bancaria' = any(
    array(select jsonb_array_elements_text(public.validate_sale_order_documents('f1111111-1111-4111-8111-000000000031', 'f1111111-1111-4111-8111-111111111111', 'before_invoice')->'missing_codes'))
  )),
  'accepted external evidence completes the requirement'
);

-- Trámite post_delivery aparece en post_delivery pero no bloquea before_delivery
select ok(
  'evidencia_autorizacion_pago_dgii' = any(
    array(select jsonb_array_elements_text(public.validate_sale_order_documents('f1111111-1111-4111-8111-000000000031', 'f1111111-1111-4111-8111-111111111111', 'post_delivery')->'missing_codes'))
  ),
  'post_delivery requirement is tracked in post_delivery stage'
);
select ok(
  not ('evidencia_autorizacion_pago_dgii' = any(
    array(select jsonb_array_elements_text(public.validate_sale_order_documents('f1111111-1111-4111-8111-000000000031', 'f1111111-1111-4111-8111-111111111111', 'before_delivery')->'missing_codes'))
  )),
  'post_delivery requirement does not block before_delivery'
);

-- 13. Invalidación por cambios en payments (alta, irrelevante, otra orden, anulación)
insert into public.sale_document_compliance (dealer_id, sale_order_id, document_code, status, review_status)
values
  ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-000000000031', 'declaracion_depositos_cliente', 'accepted', 'accepted'),
  ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-000000000031', 'cierre_operacion', 'accepted', 'accepted'),
  ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-000000000031', 'conduce_vehiculo', 'accepted', 'accepted');

-- Pago en otra orden no afecta OV-COMP-BANK
insert into public.payments (id, dealer_id, sale_order_id, amount, currency, method, date, record_status)
values ('f1111111-1111-4111-8111-000000000095', 'f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-000000000030', 50000, 'DOP', 'cash', '2026-11-17', 'active');

select is(
  (select is_stale from public.sale_document_compliance where sale_order_id = 'f1111111-1111-4111-8111-000000000031' and document_code = 'declaracion_depositos_cliente'),
  false,
  'payment on another order does not invalidate this order'
);

-- Pago en esta orden invalida declaracion_depositos_cliente y cierre_operacion, pero no conduce_vehiculo
insert into public.payments (id, dealer_id, sale_order_id, amount, currency, method, date, record_status)
values ('f1111111-1111-4111-8111-000000000096', 'f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-000000000031', 75000, 'DOP', 'transfer', '2026-11-17', 'active');

select is(
  (select is_stale from public.sale_document_compliance where sale_order_id = 'f1111111-1111-4111-8111-000000000031' and document_code = 'declaracion_depositos_cliente'),
  true,
  'adding a payment invalidates declaracion_depositos_cliente'
);
select is(
  (select is_stale from public.sale_document_compliance where sale_order_id = 'f1111111-1111-4111-8111-000000000031' and document_code = 'conduce_vehiculo'),
  false,
  'adding a payment does not invalidate unrelated conduce_vehiculo'
);

-- Anular un pago tras aceptar declaracion_depositos_cliente vuelve a invalidar
update public.sale_document_compliance
set status = 'accepted', review_status = 'accepted', is_stale = false
where sale_order_id = 'f1111111-1111-4111-8111-000000000031' and document_code = 'declaracion_depositos_cliente';

update public.payments
set record_status = 'voided', void_reason = 'Error', voided_at = now(), voided_by = 'f1111111-1111-4111-8111-000000000001'
where id = 'f1111111-1111-4111-8111-000000000096';

select is(
  (select is_stale from public.sale_document_compliance where sale_order_id = 'f1111111-1111-4111-8111-000000000031' and document_code = 'declaracion_depositos_cliente'),
  true,
  'voiding a payment invalidates accepted declaracion_depositos_cliente'
);

select * from finish();
rollback;
