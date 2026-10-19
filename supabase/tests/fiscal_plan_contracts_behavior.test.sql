create extension if not exists pgtap with schema extensions;

begin;
select plan(24);

-- =====================================================================
-- Datos base: dos dealers con owner, proveedor no residente, CxP marcada
-- como servicio al exterior, pago de Finanzas, registro 609 enlazado y
-- rango B17 autorizado con evidencia en el bucket privado tax-documents.
-- =====================================================================
insert into public.dealers (id, name, slug, status)
values
  ('b1700000-0000-4000-8000-0000000000a1', 'B17 behavior A', 'b17-behavior-a', 'active'),
  ('b1700000-0000-4000-8000-0000000000c1', 'B17 behavior C', 'b17-behavior-c', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'b1700000-0000-4000-8000-0000000000a2', 'authenticated', 'authenticated', 'b17-behavior-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"B17 Owner A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b1700000-0000-4000-8000-0000000000c2', 'authenticated', 'authenticated', 'b17-behavior-c@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"B17 Owner C"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'b1700000-0000-4000-8000-0000000000a1', role = 'owner' where id = 'b1700000-0000-4000-8000-0000000000a2';
update public.profiles set dealer_id = 'b1700000-0000-4000-8000-0000000000c1', role = 'owner' where id = 'b1700000-0000-4000-8000-0000000000c2';

insert into public.suppliers (id, dealer_id, name, is_foreign, country_code) values
  ('b1700000-0000-4000-8000-0000000000a3', 'b1700000-0000-4000-8000-0000000000a1', 'Acme Ads LLC', true, '840'),
  ('b1700000-0000-4000-8000-0000000000a4', 'b1700000-0000-4000-8000-0000000000a1', 'Taller Local SRL', false, null),
  ('b1700000-0000-4000-8000-0000000000c3', 'b1700000-0000-4000-8000-0000000000c1', 'Acme Ads LLC', true, '840');

insert into public.payables (id, dealer_id, supplier_id, description, amount, currency, status, is_609_reportable) values
  ('b1700000-0000-4000-8000-0000000000a5', 'b1700000-0000-4000-8000-0000000000a1', 'b1700000-0000-4000-8000-0000000000a3', 'Publicidad en el exterior', 500, 'DOP', 'open', true),
  ('b1700000-0000-4000-8000-0000000000a8', 'b1700000-0000-4000-8000-0000000000a1', 'b1700000-0000-4000-8000-0000000000a4', 'Servicio local', 100, 'DOP', 'open', false),
  ('b1700000-0000-4000-8000-0000000000aa', 'b1700000-0000-4000-8000-0000000000a1', 'b1700000-0000-4000-8000-0000000000a3', 'Consultoría', 300, 'DOP', 'open', true),
  ('b1700000-0000-4000-8000-0000000000c4', 'b1700000-0000-4000-8000-0000000000c1', 'b1700000-0000-4000-8000-0000000000c3', 'Publicidad en el exterior', 200, 'DOP', 'open', true);

insert into public.payments (id, dealer_id, payable_id, amount, currency, method, date, created_by) values
  ('b1700000-0000-4000-8000-0000000000a6', 'b1700000-0000-4000-8000-0000000000a1', 'b1700000-0000-4000-8000-0000000000a5', 500, 'DOP', 'transfer', current_date - 1, 'b1700000-0000-4000-8000-0000000000a2'),
  ('b1700000-0000-4000-8000-0000000000a9', 'b1700000-0000-4000-8000-0000000000a1', 'b1700000-0000-4000-8000-0000000000a8', 100, 'DOP', 'transfer', current_date - 1, 'b1700000-0000-4000-8000-0000000000a2'),
  ('b1700000-0000-4000-8000-0000000000ab', 'b1700000-0000-4000-8000-0000000000a1', 'b1700000-0000-4000-8000-0000000000aa', 300, 'DOP', 'transfer', current_date - 1, 'b1700000-0000-4000-8000-0000000000a2'),
  ('b1700000-0000-4000-8000-0000000000c5', 'b1700000-0000-4000-8000-0000000000c1', 'b1700000-0000-4000-8000-0000000000c4', 200, 'DOP', 'transfer', current_date - 1, 'b1700000-0000-4000-8000-0000000000c2');

insert into public.foreign_service_payments (id, dealer_id, beneficiary_name, beneficiary_type, beneficiary_id, country_code, service_type, service_detail, document_number, document_date, amount, isr_retained, isr_retained_at, isr_retention_type, payment_id, created_by) values
  ('b1700000-0000-4000-8000-0000000000a7', 'b1700000-0000-4000-8000-0000000000a1', 'Acme Ads LLC', 2, 'US-TAX-1', '840', 5, 52, 'PAGO-609-1', current_date - 2, 500, 100, current_date - 1, 1, 'b1700000-0000-4000-8000-0000000000a6', 'b1700000-0000-4000-8000-0000000000a2'),
  ('b1700000-0000-4000-8000-0000000000ac', 'b1700000-0000-4000-8000-0000000000a1', 'Acme Ads LLC', 2, 'US-TAX-1', '840', 5, 52, 'PAGO-609-2', current_date - 2, 300, 0, null, null, 'b1700000-0000-4000-8000-0000000000ab', 'b1700000-0000-4000-8000-0000000000a2'),
  ('b1700000-0000-4000-8000-0000000000ad', 'b1700000-0000-4000-8000-0000000000a1', 'Acme Ads LLC', 2, 'US-TAX-1', '840', 5, 52, 'PAGO-609-4', current_date - 2, 100, 0, null, null, 'b1700000-0000-4000-8000-0000000000a9', 'b1700000-0000-4000-8000-0000000000a2'),
  ('b1700000-0000-4000-8000-0000000000c6', 'b1700000-0000-4000-8000-0000000000c1', 'Acme Ads LLC', 2, 'US-TAX-1', '840', 5, 52, 'PAGO-609-3', current_date - 2, 200, 0, null, null, 'b1700000-0000-4000-8000-0000000000c5', 'b1700000-0000-4000-8000-0000000000c2');

insert into storage.objects (bucket_id, name) values
  ('tax-documents', 'b1700000-0000-4000-8000-0000000000a1/b17/11111111-2222-4333-8444-555555555555.pdf'),
  ('tax-documents', 'b1700000-0000-4000-8000-0000000000c1/b17/11111111-2222-4333-8444-555555555555.pdf');

insert into public.b17_sequences (dealer_id, range_start, range_end, valid_until, approval_reference, enabled, created_by, evidence_file_path) values
  ('b1700000-0000-4000-8000-0000000000a1', 1, 100, (current_date + 30)::date, 'OFV-2026-B17-A', true, 'b1700000-0000-4000-8000-0000000000a2', 'b1700000-0000-4000-8000-0000000000a1/b17/11111111-2222-4333-8444-555555555555.pdf'),
  ('b1700000-0000-4000-8000-0000000000c1', 1, 100, (current_date + 30)::date, 'OFV-2026-B17-C', true, 'b1700000-0000-4000-8000-0000000000c2', 'b1700000-0000-4000-8000-0000000000c1/b17/11111111-2222-4333-8444-555555555555.pdf');

-- =====================================================================
-- B) Retención fiscal de 10 años (protect_immutable_fiscal_artifact y
--    protect_fiscal_retention_period)
-- =====================================================================
insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name) values
  ('b1700000-0000-4000-8000-0000000000e1', 'b1700000-0000-4000-8000-0000000000a1', 'INV-B17-1', 'B01', 'E310000000091', 'Cliente E1'),
  ('b1700000-0000-4000-8000-0000000000e3', 'b1700000-0000-4000-8000-0000000000a1', 'INV-B17-2', 'B01', 'E310000000092', 'Cliente E2');

insert into public.ecf_transmissions (id, dealer_id, invoice_id, encf, status) values
  ('b1700000-0000-4000-8000-0000000000e2', 'b1700000-0000-4000-8000-0000000000a1', 'b1700000-0000-4000-8000-0000000000e1', 'E310000000091', 'pending');

insert into public.ecf_transmissions (id, dealer_id, invoice_id, encf, status, created_at, retain_until) values
  ('b1700000-0000-4000-8000-0000000000e4', 'b1700000-0000-4000-8000-0000000000a1', 'b1700000-0000-4000-8000-0000000000e3', 'E310000000092', 'pending', '2000-01-01', '2010-01-01');

insert into public.fiscal_artifacts (id, dealer_id, artifact_type, source_table, source_id, content_text, sha256, mime_type) values
  ('b1700000-0000-4000-8000-0000000000f1', 'b1700000-0000-4000-8000-0000000000a1', 'signed_xml', 'ecf_transmissions', 'b1700000-0000-4000-8000-0000000000e2', '<XmlFisco/>', repeat('a', 64), 'application/xml');

insert into public.fiscal_artifacts (id, dealer_id, artifact_type, source_table, source_id, content_text, sha256, mime_type, created_at, retain_until) values
  ('b1700000-0000-4000-8000-0000000000f2', 'b1700000-0000-4000-8000-0000000000a1', 'signed_xml', 'ecf_transmissions', 'b1700000-0000-4000-8000-0000000000e4', '<XmlFisco/>', repeat('b', 64), 'application/xml', '2000-01-01', '2010-01-01');

select throws_ok(
  $$delete from public.fiscal_artifacts where id = 'b1700000-0000-4000-8000-0000000000f1'$$,
  '23514', null, 'a fiscal artifact cannot be deleted inside its 10-year retention window'
);
select throws_ok(
  $$update public.fiscal_artifacts set content_text = '<Tampered/>' where id = 'b1700000-0000-4000-8000-0000000000f1'$$,
  '23514', null, 'the archived content of a fiscal artifact is immutable'
);
select throws_ok(
  $$update public.fiscal_artifacts set retain_until = current_date where id = 'b1700000-0000-4000-8000-0000000000f1'$$,
  '23514', null, 'the retention period of a fiscal artifact cannot be shortened'
);
select lives_ok(
  $$delete from public.fiscal_artifacts where id = 'b1700000-0000-4000-8000-0000000000f2'$$,
  'a fiscal artifact past its retention window can be removed'
);
select is(
  (select count(*) from public.fiscal_artifacts where id = 'b1700000-0000-4000-8000-0000000000f2'),
  0::bigint,
  'the expired fiscal artifact row is really gone'
);
select throws_ok(
  $$delete from public.ecf_transmissions where id = 'b1700000-0000-4000-8000-0000000000e2'$$,
  '23514', null, 'an e-CF transmission cannot be deleted inside its retention window'
);
select throws_ok(
  $$update public.ecf_transmissions set retain_until = current_date where id = 'b1700000-0000-4000-8000-0000000000e2'$$,
  '23514', null, 'the retention period of an e-CF transmission cannot be shortened'
);
select lives_ok(
  $$delete from public.ecf_transmissions where id = 'b1700000-0000-4000-8000-0000000000e4'$$,
  'an e-CF transmission past its retention window can be removed'
);

-- =====================================================================
-- A) RPC issue_b17_from_foreign_payment (solo service_role)
-- =====================================================================
select ok(
  not has_function_privilege('authenticated', 'public.issue_b17_from_foreign_payment(uuid)', 'execute'),
  'authenticated users cannot issue B17 documents directly'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- A1. Consecutivo correcto y registro fiscal completo
select is(
  public.issue_b17_from_foreign_payment('b1700000-0000-4000-8000-0000000000a6') ->> 'ncf',
  'B1700000001',
  'issuing B17 consumes the first approved consecutive'
);
select ok(
  exists (
    select 1 from public.supplier_tax_documents
    where b17_payment_id = 'b1700000-0000-4000-8000-0000000000a6'
      and ncf = 'B1700000001'
      and source_file_path is null
      and dealer_id = 'b1700000-0000-4000-8000-0000000000a1'
  ),
  'the B17 document is archived without a source file and linked to its payment'
);
select ok(
  exists (
    select 1 from public.supplier_tax_document_payments
    where payment_id = 'b1700000-0000-4000-8000-0000000000a6'
      and amount_paid = 500
      and isr_retained = 100
      and isr_retention_type = 1
  ),
  'the B17 payment event records the withheld ISR from the 609 record'
);
select is(
  (select current from public.b17_sequences where dealer_id = 'b1700000-0000-4000-8000-0000000000a1'),
  1::bigint,
  'the B17 sequence advances to the issued consecutive'
);

-- A2. Idempotencia por pago
select is(
  public.issue_b17_from_foreign_payment('b1700000-0000-4000-8000-0000000000a6') ->> 'document_id',
  (select id::text from public.supplier_tax_documents where b17_payment_id = 'b1700000-0000-4000-8000-0000000000a6'),
  'a retry returns the same B17 document id'
);
select is(
  public.issue_b17_from_foreign_payment('b1700000-0000-4000-8000-0000000000a6') ->> 'ncf',
  'B1700000001',
  'a retry returns the same B17 consecutive'
);
select ok(
  (select count(*) from public.supplier_tax_documents where b17_payment_id = 'b1700000-0000-4000-8000-0000000000a6') = 1
  and (select count(*) from public.supplier_tax_document_payments where payment_id = 'b1700000-0000-4000-8000-0000000000a6') = 1
  and (select current from public.b17_sequences where dealer_id = 'b1700000-0000-4000-8000-0000000000a1') = 1,
  'a retry creates no duplicate document, payment event or consecutive'
);

-- A3. Clasificación del pago al exterior
select throws_ok(
  $$select public.issue_b17_from_foreign_payment('b1700000-0000-4000-8000-0000000000a9')$$,
  '23514', null, 'a payable outside the 609 workflow cannot issue B17'
);
update public.payables set is_609_reportable = true where id = 'b1700000-0000-4000-8000-0000000000a8';
select throws_ok(
  $$select public.issue_b17_from_foreign_payment('b1700000-0000-4000-8000-0000000000a9')$$,
  '23514', null, 'a resident supplier cannot issue B17'
);
update public.suppliers set is_foreign = true, country_code = '840' where id = 'b1700000-0000-4000-8000-0000000000a4';
delete from public.foreign_service_payments where payment_id = 'b1700000-0000-4000-8000-0000000000a9';
select throws_ok(
  $$select public.issue_b17_from_foreign_payment('b1700000-0000-4000-8000-0000000000a9')$$,
  '23514', null, 'B17 requires the linked 609 record before issuance'
);

-- A4. Rango vencido o agotado
update public.payments set date = (current_date + 45)::date where id = 'b1700000-0000-4000-8000-0000000000ab';
select throws_ok(
  $$select public.issue_b17_from_foreign_payment('b1700000-0000-4000-8000-0000000000ab')$$,
  '23514', null, 'a payment outside the approved B17 range validity is rejected'
);
update public.payments set date = current_date where id = 'b1700000-0000-4000-8000-0000000000ab';
update public.b17_sequences set range_end = 1 where dealer_id = 'b1700000-0000-4000-8000-0000000000a1';
select throws_ok(
  $$select public.issue_b17_from_foreign_payment('b1700000-0000-4000-8000-0000000000ab')$$,
  '22003', null, 'an exhausted B17 range rejects issuance'
);

-- A5. Rango sin evidencia privada y rango deshabilitado (dealer C)
select set_config('storage.allow_delete_query', 'true', true);
delete from storage.objects
where bucket_id = 'tax-documents'
  and name = 'b1700000-0000-4000-8000-0000000000c1/b17/11111111-2222-4333-8444-555555555555.pdf';
select throws_ok(
  $$select public.issue_b17_from_foreign_payment('b1700000-0000-4000-8000-0000000000c5')$$,
  '23514', null, 'a B17 range whose private evidence is missing cannot issue'
);
update public.b17_sequences set enabled = false where dealer_id = 'b1700000-0000-4000-8000-0000000000c1';
select throws_ok(
  $$select public.issue_b17_from_foreign_payment('b1700000-0000-4000-8000-0000000000c5')$$,
  'P0002', null, 'without an enabled approved range no B17 is issued'
);

-- A6. El registro 609 de un B17 emitido queda inmutable
select throws_ok(
  $$update public.foreign_service_payments set notes = 'editado tras el B17' where payment_id = 'b1700000-0000-4000-8000-0000000000a6'$$,
  '23514', null, 'the 609 record behind an issued B17 is immutable'
);

select * from finish();
rollback;
