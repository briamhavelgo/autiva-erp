create extension if not exists pgtap with schema extensions;

begin;
select plan(32);

insert into public.dealers (id, name, slug, status)
values
  ('ffffffff-ffff-4fff-8fff-fffffffffff1', '608/609 test A', 'dgii-608-609-a', 'active'),
  ('ffffffff-ffff-4fff-8fff-fffffffffff3', '608/609 test B', 'dgii-608-609-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-4fff-8fff-fffffffffff2', 'authenticated', 'authenticated', 'dgii-608-609-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"DGII Finance A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-4fff-8fff-fffffffffff4', 'authenticated', 'authenticated', 'dgii-608-609-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"DGII Finance B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'ffffffff-ffff-4fff-8fff-fffffffffff1', role = 'finance' where id = 'ffffffff-ffff-4fff-8fff-fffffffffff2';
update public.profiles set dealer_id = 'ffffffff-ffff-4fff-8fff-fffffffffff3', role = 'finance' where id = 'ffffffff-ffff-4fff-8fff-fffffffffff4';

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
  perform public.approve_sale_document_policy(p_policy_id, p_actor_profile_id, 'Aprobador sintético de prueba', 'test://dgii-608-609');
  perform public.activate_sale_document_policy(p_policy_id, p_actor_profile_id);
end;
$function$;

-- Factura emitida normal (anulable)
insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name)
values ('ffffffff-ffff-4fff-8fff-000000000001', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'INV-608-1', 'B01', 'B0100000001', 'Cliente A');
-- Factura e-CF transmitida (no anulable por este flujo)
insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name)
values ('ffffffff-ffff-4fff-8fff-000000000002', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'INV-608-2', 'B01', 'E310000000001', 'Cliente E');
insert into public.ecf_transmissions (dealer_id, invoice_id, encf, status, track_id)
values ('ffffffff-ffff-4fff-8fff-fffffffffff1', 'ffffffff-ffff-4fff-8fff-000000000002', 'E310000000001', 'sent', 'TRACK-608-1');
-- Factura e-CF sin intento DGII, para acreditar una respuesta ANECF en el camino feliz.
insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name)
values ('ffffffff-ffff-4fff-8fff-000000000004', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'INV-608-4', 'B01', 'E310000000004', 'Cliente E2');
insert into public.ecf_transmissions (id, dealer_id, invoice_id, encf, status)
values ('ffffffff-ffff-4fff-8fff-000000000005', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'ffffffff-ffff-4fff-8fff-000000000004', 'E310000000004', 'annulled');
insert into public.ecf_annulments (
  dealer_id, invoice_id, transmission_id, encf, ecf_type, reason,
  recipient_not_sent_confirmed, status, attempts, request_xml, request_sha256,
  response, response_received_at, response_sha256, sent_at, created_by
) values (
  'ffffffff-ffff-4fff-8fff-fffffffffff1', 'ffffffff-ffff-4fff-8fff-000000000004',
  'ffffffff-ffff-4fff-8fff-000000000005', 'E310000000004', 'E31', 'ANECF de prueba',
  true, 'accepted', 1, '<ANECF/>', repeat('a', 64),
  '{"rnc":"101234567","codigo":"000","mensajes":["Las secuencias fueron anuladas correctamente."]}',
  now(), repeat('b', 64), now(), 'ffffffff-ffff-4fff-8fff-fffffffffff2'
);
-- Factura con venta financiada y cobro registrado
insert into public.sale_orders (id, dealer_id, order_no, status)
values ('ffffffff-ffff-4fff-8fff-000000000010', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'SO-608-1', 'draft');
select pg_temp.create_active_sale_document_policy(
  'ffffffff-ffff-4fff-8fff-000000000013', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'bank', 'ffffffff-ffff-4fff-8fff-fffffffffff2'
);
with inserted as (
  insert into public.documents (dealer_id, sale_order_id, name, sale_document_code, review_status, is_external_evidence)
  values
    ('ffffffff-ffff-4fff-8fff-fffffffffff1', 'ffffffff-ffff-4fff-8fff-000000000010', 'Synthetic test document', 'test_confirm', 'accepted', false),
    ('ffffffff-ffff-4fff-8fff-fffffffffff1', 'ffffffff-ffff-4fff-8fff-000000000010', 'Synthetic test document', 'test_invoice', 'accepted', false),
    ('ffffffff-ffff-4fff-8fff-fffffffffff1', 'ffffffff-ffff-4fff-8fff-000000000010', 'Synthetic test document', 'test_delivery', 'accepted', false),
    ('ffffffff-ffff-4fff-8fff-fffffffffff1', 'ffffffff-ffff-4fff-8fff-000000000010', 'Synthetic bank approval', 'evidencia_aprobacion_bancaria', 'accepted', true),
    ('ffffffff-ffff-4fff-8fff-fffffffffff1', 'ffffffff-ffff-4fff-8fff-000000000010', 'Synthetic deposit receipt', 'evidencia_comprobante_deposito', 'accepted', true)
  returning id, dealer_id, sale_order_id, sale_document_code
)
insert into public.sale_document_compliance (dealer_id, sale_order_id, document_code, status, review_status, signed_document_id)
select dealer_id, sale_order_id, sale_document_code, 'accepted', 'accepted', id from inserted;
insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name, order_id)
values ('ffffffff-ffff-4fff-8fff-000000000003', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'INV-608-3', 'B02', 'B0200000010', 'Cliente C', 'ffffffff-ffff-4fff-8fff-000000000010');
update public.sale_orders set status = 'invoiced' where id = 'ffffffff-ffff-4fff-8fff-000000000010';
insert into public.receivables (id, dealer_id, sale_order_id, total)
values ('ffffffff-ffff-4fff-8fff-000000000011', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'ffffffff-ffff-4fff-8fff-000000000010', 1000);
insert into public.amortizations (id, dealer_id, receivable_id, due_date, amount, paid_amount, status)
values ('ffffffff-ffff-4fff-8fff-000000000012', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'ffffffff-ffff-4fff-8fff-000000000011', '2026-09-30', 250, 250, 'paid');

select ok((select relrowsecurity from pg_class where oid = 'public.sales_tax_608_reports'::regclass), '608 report history has RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.sales_tax_609_reports'::regclass), '609 report history has RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.foreign_service_payments'::regclass), '609 payments have RLS');
select ok(has_table_privilege('authenticated', 'public.sales_tax_608_reports', 'select'), 'authenticated reads the 608 archive through tenant RLS');
select ok(has_table_privilege('authenticated', 'public.foreign_service_payments', 'select'), 'authenticated reads the 609 registry through tenant RLS');
select ok(not has_table_privilege('authenticated', 'public.sales_tax_608_reports', 'insert,update,delete'), '608 mutations stay in checked server actions');
select ok(not has_table_privilege('authenticated', 'public.foreign_service_payments', 'insert,update,delete'), '609 payment mutations stay in checked server actions');

-- Anulación: guardas y camino feliz (service_role)
select ok(not has_function_privilege('authenticated', 'public.cancel_invoice_transaction(uuid, uuid, uuid, smallint, text)', 'execute'), 'authenticated users cannot cancel invoices directly');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select is(
  public.cancel_invoice_transaction('ffffffff-ffff-4fff-8fff-fffffffffff1', 'ffffffff-ffff-4fff-8fff-000000000001', 'ffffffff-ffff-4fff-8fff-fffffffffff2', 4::smallint, 'Datos incorrectos'),
  'B0100000001',
  'cancelling an emitted invoice returns its NCF'
);
select is((select status from public.invoices where id = 'ffffffff-ffff-4fff-8fff-000000000001'), 'cancelled', 'invoice is marked cancelled');
select is((select cancellation_type from public.invoices where id = 'ffffffff-ffff-4fff-8fff-000000000001'), 4::smallint, 'cancellation type is stored');
select is((select cancelled_by from public.invoices where id = 'ffffffff-ffff-4fff-8fff-000000000001'), 'ffffffff-ffff-4fff-8fff-fffffffffff2'::uuid, 'cancellation actor is stored');
select throws_ok(
  $$select public.cancel_invoice_transaction('ffffffff-ffff-4fff-8fff-fffffffffff1', 'ffffffff-ffff-4fff-8fff-000000000001', 'ffffffff-ffff-4fff-8fff-fffffffffff2', 4::smallint, '')$$,
  '23514', null, 'an invoice cannot be cancelled twice'
);
select throws_ok(
  $$select public.cancel_invoice_transaction('ffffffff-ffff-4fff-8fff-fffffffffff1', 'ffffffff-ffff-4fff-8fff-000000000002', 'ffffffff-ffff-4fff-8fff-fffffffffff2', 4::smallint, '')$$,
  '23514', null, 'a transmitted e-CF receipt is not cancelled through this flow'
);
select is(
  public.cancel_invoice_transaction('ffffffff-ffff-4fff-8fff-fffffffffff1', 'ffffffff-ffff-4fff-8fff-000000000004', 'ffffffff-ffff-4fff-8fff-fffffffffff2', 4::smallint, 'e-CF nunca transmitido'),
  'E310000000004',
  'an e-CF is cancelled only after the accepted ANECF response is recorded'
);
select is((select status from public.invoices where id = 'ffffffff-ffff-4fff-8fff-000000000004'), 'cancelled', 'unissued e-CF is marked cancelled');
select throws_ok(
  $$select public.cancel_invoice_transaction('ffffffff-ffff-4fff-8fff-fffffffffff1', 'ffffffff-ffff-4fff-8fff-000000000003', 'ffffffff-ffff-4fff-8fff-fffffffffff2', 4::smallint, '')$$,
  '23514', null, 'an invoice with recorded collections cannot be cancelled'
);

-- Expediente 608: constraints de archivo y constancia
select throws_ok(
  $$insert into public.sales_tax_608_reports (id, dealer_id, period, format_version, sha256, record_count, file_path)
    values ('ffffffff-ffff-4fff-8fff-000000000020', 'ffffffff-ffff-4fff-8fff-fffffffffff1', '202609', 'DGII-608-2026-02', repeat('a', 64), 1, 'wrong/path.txt')$$,
  '23514', null, '608 stored file path must live under the dealer 608 prefix'
);
select throws_ok(
  $$insert into public.sales_tax_608_reports (id, dealer_id, period, format_version, sha256, record_count, file_path)
    values ('ffffffff-ffff-4fff-8fff-000000000021', 'ffffffff-ffff-4fff-8fff-fffffffffff1', '202609', 'DGII-608-2026-02', repeat('a', 64), 5000, 'ffffffff-ffff-4fff-8fff-fffffffffff1/608/ffffffff-ffff-4fff-8fff-000000000021.txt')$$,
  '23514', null, '608 reports cap at 4,999 records'
);
insert into public.sales_tax_608_reports (id, dealer_id, period, format_version, sha256, record_count, file_path)
values ('ffffffff-ffff-4fff-8fff-000000000022', 'ffffffff-ffff-4fff-8fff-fffffffffff1', '202609', 'DGII-608-2026-02', repeat('a', 64), 1, 'ffffffff-ffff-4fff-8fff-fffffffffff1/608/ffffffff-ffff-4fff-8fff-000000000022.txt');
select lives_ok(
  $$update public.sales_tax_608_reports
    set receipt_file_path = 'ffffffff-ffff-4fff-8fff-fffffffffff1/608/ffffffff-ffff-4fff-8fff-000000000022/receipt-123e4567-e89b-12d3-a456-426614174000.pdf'
    where id = 'ffffffff-ffff-4fff-8fff-000000000022'$$,
  '608 receipts accept the per-upload uuid suffix'
);

-- 609: coherencia de catálogo y de retención
select lives_ok(
  $$insert into public.foreign_service_payments (id, dealer_id, beneficiary_name, beneficiary_type, beneficiary_id, country_code, service_type, service_detail, document_number, document_date, amount, renta_presunta, isr_retained, isr_retained_at, isr_retention_type)
    values ('ffffffff-ffff-4fff-8fff-000000000030', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'Acme Ads LLC', 2, 'US-TAX-1', '840', 5, 52, 'INV-1', '2026-09-10', 1000, 1000, 270, '2026-09-12', 1)$$,
  'valid foreign service payments are accepted'
);
select throws_ok(
  $$insert into public.foreign_service_payments (id, dealer_id, beneficiary_name, beneficiary_type, beneficiary_id, country_code, service_type, service_detail, document_number, document_date, amount)
    values ('ffffffff-ffff-4fff-8fff-000000000031', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'Bad Detail', 2, 'US-TAX-2', '840', 5, 99, 'INV-2', '2026-09-10', 100)$$,
  '23514', null, 'service detail must belong to the official catalog'
);
select throws_ok(
  $$insert into public.foreign_service_payments (id, dealer_id, beneficiary_name, beneficiary_type, beneficiary_id, country_code, service_type, service_detail, document_number, document_date, amount, isr_retained)
    values ('ffffffff-ffff-4fff-8fff-000000000032', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'No Date', 2, 'US-TAX-3', '840', 5, 52, 'INV-3', '2026-09-10', 100, 27)$$,
  '23514', null, 'retained ISR requires its retention date'
);
select throws_ok(
  $$insert into public.foreign_service_payments (id, dealer_id, beneficiary_name, beneficiary_type, beneficiary_id, country_code, service_type, service_detail, document_number, document_date, amount)
    values ('ffffffff-ffff-4fff-8fff-000000000033', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'Bad Country', 2, 'US-TAX-4', '84', 5, 52, 'INV-4', '2026-09-10', 100)$$,
  '23514', null, 'country codes are three-digit ISO numbers'
);

-- Puente Finanzas → 609: proveedor no residente y enlace único por pago
select throws_ok(
  $$insert into public.suppliers (id, dealer_id, name, country_code)
    values ('ffffffff-ffff-4fff-8fff-000000000040', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'Local con país', '840')$$,
  '23514', null, 'only non-resident suppliers may store a country'
);
select throws_ok(
  $$insert into public.suppliers (id, dealer_id, name, is_foreign, country_code)
    values ('ffffffff-ffff-4fff-8fff-000000000041', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'Extranjero ISO malo', true, '84')$$,
  '23514', null, 'supplier country codes are three-digit ISO numbers'
);
select lives_ok(
  $$insert into public.suppliers (id, dealer_id, name, is_foreign, country_code)
    values ('ffffffff-ffff-4fff-8fff-000000000042', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'Acme Ads LLC', true, '840')$$,
  'non-resident suppliers store their ISO country'
);
insert into public.payables (id, dealer_id, supplier_id, description, amount, currency, status)
values ('ffffffff-ffff-4fff-8fff-000000000043', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'ffffffff-ffff-4fff-8fff-000000000042', 'Publicidad', 50000, 'DOP', 'open');
insert into public.payments (id, dealer_id, payable_id, amount, currency, method, date)
values ('ffffffff-ffff-4fff-8fff-000000000044', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'ffffffff-ffff-4fff-8fff-000000000043', 50000, 'DOP', 'transfer', '2026-10-02');
select lives_ok(
  $$insert into public.foreign_service_payments (id, dealer_id, beneficiary_name, beneficiary_type, beneficiary_id, country_code, service_type, service_detail, document_number, document_date, amount, payment_id)
    values ('ffffffff-ffff-4fff-8fff-000000000045', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'Acme Ads LLC', 2, 'US-TAX-1', '840', 5, 52, 'PAGO-1', '2026-10-02', 50000, 'ffffffff-ffff-4fff-8fff-000000000044')$$,
  'a 609 record links to its finance payment'
);
select throws_ok(
  $$insert into public.foreign_service_payments (id, dealer_id, beneficiary_name, beneficiary_type, beneficiary_id, country_code, service_type, service_detail, document_number, document_date, amount, payment_id)
    values ('ffffffff-ffff-4fff-8fff-000000000046', 'ffffffff-ffff-4fff-8fff-fffffffffff1', 'Acme Ads LLC', 2, 'US-TAX-1', '840', 5, 52, 'PAGO-2', '2026-10-02', 50000, 'ffffffff-ffff-4fff-8fff-000000000044')$$,
  '23505', null, 'one finance payment can only feed one 609 record'
);

-- Aislamiento por dealer (authenticated)
set local role authenticated;
set local request.jwt.claim.sub = 'ffffffff-ffff-4fff-8fff-fffffffffff2';
select is((select count(*) from public.sales_tax_608_reports), 1::bigint, 'dealer A sees its own 608 report');
select is((select count(*) from public.foreign_service_payments), 2::bigint, 'dealer A sees its own 609 payments');
select is((select count(*) from public.foreign_service_payments where dealer_id = 'ffffffff-ffff-4fff-8fff-fffffffffff3'), 0::bigint, 'dealer A cannot see dealer B payments');

select * from finish();
rollback;
