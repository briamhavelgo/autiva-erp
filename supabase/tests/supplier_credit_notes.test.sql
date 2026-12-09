-- Notas de crédito y de débito de proveedor: clasificación por NCF, asiento propio, sin cuenta por pagar
-- para la nota de crédito, aplicación contra cuentas por pagar y anulaciones.
begin;
create extension if not exists pgtap with schema extensions;
select plan(76);

insert into public.dealers (id, name, slug, status) values
  ('c4e07707-0000-4000-8000-000000000001', 'Notas A', 'notas-a', 'active'),
  ('c4e07707-0000-4000-8000-000000000002', 'Notas B', 'notas-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'c4e07707-0000-4000-8000-000000000010', 'authenticated', 'authenticated',
  'notas-a@example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas notas"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c4e07707-0000-4000-8000-000000000001', role = 'finance'
where id = 'c4e07707-0000-4000-8000-000000000010';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('c4e07707-0000-4000-8000-000000000001', 1, 'active', 'Notas A', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type) values
  ('c4e07707-0000-4000-8000-000000000101', 'c4e07707-0000-4000-8000-000000000001', '1200', 'Inventario', 'asset'),
  ('c4e07707-0000-4000-8000-000000000102', 'c4e07707-0000-4000-8000-000000000001', '2100', 'CxP', 'liability'),
  ('c4e07707-0000-4000-8000-000000000103', 'c4e07707-0000-4000-8000-000000000001', '1300', 'ITBIS adelantado', 'asset'),
  ('c4e07707-0000-4000-8000-000000000104', 'c4e07707-0000-4000-8000-000000000001', '6100', 'Gasto de servicios', 'expense');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('c4e07707-0000-4000-8000-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id) values
  ('c4e07707-0000-4000-8000-000000000001', 'purchase_credit', 'inventory', 'c4e07707-0000-4000-8000-000000000101'),
  ('c4e07707-0000-4000-8000-000000000001', 'purchase_credit', 'tax_receivable', 'c4e07707-0000-4000-8000-000000000103'),
  ('c4e07707-0000-4000-8000-000000000001', 'purchase_credit', 'accounts_payable', 'c4e07707-0000-4000-8000-000000000102');

select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ---------------------------------------------------------------------
-- A. Reglas del evento nuevo
-- ---------------------------------------------------------------------
select is(
  public.save_accounting_posting_rules('c4e07707-0000-4000-8000-000000000001', '[
    {"event_type":"supplier_credit_note","role":"inventory","account_id":"c4e07707-0000-4000-8000-000000000101"},
    {"event_type":"supplier_credit_note","role":"tax_receivable","account_id":"c4e07707-0000-4000-8000-000000000103"},
    {"event_type":"supplier_credit_note","role":"accounts_payable","account_id":"c4e07707-0000-4000-8000-000000000102"}
  ]'::jsonb),
  3,
  'las reglas de la nota de crédito se pueden guardar'
);
select is(public.accounting_posting_side('supplier_credit_note', 'accounts_payable'), 'debit', 'la nota de crédito debita cuentas por pagar');
select is(public.accounting_posting_side('supplier_credit_note', 'inventory'), 'credit', 'y acredita el gasto o inventario');
select is(public.accounting_posting_side('supplier_credit_note', 'tax_receivable'), 'credit', 'y el ITBIS adelantado');
select is(public.accounting_posting_side('supplier_credit_note', 'bank'), null, 'otros roles no aplican al evento');

insert into public.suppliers (id, dealer_id, name) values
  ('c4e07707-0000-4000-8000-000000000301', 'c4e07707-0000-4000-8000-000000000001', 'Proveedor uno'),
  ('c4e07707-0000-4000-8000-000000000302', 'c4e07707-0000-4000-8000-000000000001', 'Proveedor dos'),
  ('c4e07707-0000-4000-8000-000000000303', 'c4e07707-0000-4000-8000-000000000002', 'Proveedor ajeno');

create temp view lineas as
select j.source_type, j.source_id, j.reversal_of, j.status, l.account_id, l.debit, l.credit
from public.journal_entries j
join public.journal_lines l on l.entry_id = j.id and l.dealer_id = j.dealer_id
where j.dealer_id = 'c4e07707-0000-4000-8000-000000000001';

-- ---------------------------------------------------------------------
-- B. Una factura sigue siendo una factura
--    1000 de servicios + 180 de ITBIS = 1180
-- ---------------------------------------------------------------------
insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_services, amount_goods,
  itbis_facturado, source_file_path, source_mime, currency, exchange_rate, default_payment_form,
  created_by, expense_account_id, due_date, payment_mode
) values (
  'c4e07707-0000-4000-8000-000000000401', 'c4e07707-0000-4000-8000-000000000001',
  'c4e07707-0000-4000-8000-000000000301', 'Proveedor uno', 1, 'enc-p1', 'hash-p1',
  'B0100000601', '2026-11-10', 2, 1000, 0, 180, 'c4e07707/606/factura.pdf', 'application/pdf',
  'DOP', 1, 4, 'c4e07707-0000-4000-8000-000000000010',
  'c4e07707-0000-4000-8000-000000000104', '2026-12-10', 'credit'
);
select is((select document_kind from public.supplier_tax_documents where id = 'c4e07707-0000-4000-8000-000000000401'), 'invoice', 'B01 se clasifica como factura');
select is((select amount from public.payables where supplier_tax_document_id = 'c4e07707-0000-4000-8000-000000000401'), 1180.00::numeric, 'la factura crea su cuenta por pagar');

-- ---------------------------------------------------------------------
-- C. Nota de débito: se comporta como una factura de compra
-- ---------------------------------------------------------------------
insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, modified_ncf, issue_date, expense_type, amount_services, amount_goods,
  itbis_facturado, source_file_path, source_mime, currency, exchange_rate, default_payment_form,
  created_by, expense_account_id, due_date, payment_mode
) values (
  'c4e07707-0000-4000-8000-000000000402', 'c4e07707-0000-4000-8000-000000000001',
  'c4e07707-0000-4000-8000-000000000301', 'Proveedor uno', 1, 'enc-p1', 'hash-p1',
  'B0300000001', 'B0100000601', '2026-11-12', 2, 100, 0, 18, 'c4e07707/606/debito.pdf', 'application/pdf',
  'DOP', 1, 4, 'c4e07707-0000-4000-8000-000000000010',
  'c4e07707-0000-4000-8000-000000000104', '2026-12-12', 'credit'
);
select is((select document_kind from public.supplier_tax_documents where id = 'c4e07707-0000-4000-8000-000000000402'), 'debit_note', 'B03 se clasifica como nota de débito');
select is((select modified_document_id from public.supplier_tax_documents where id = 'c4e07707-0000-4000-8000-000000000402'), 'c4e07707-0000-4000-8000-000000000401'::uuid, 'la nota se enlaza con la factura que modifica');
select is(
  (select amount::text || ' ' || description from public.payables where supplier_tax_document_id = 'c4e07707-0000-4000-8000-000000000402'),
  '118.00 Nota de débito B0300000001',
  'la nota de débito crea su cuenta por pagar'
);
select is(
  (select coalesce(sum(credit), 0) from lineas where source_type = 'supplier_tax_document' and source_id = 'c4e07707-0000-4000-8000-000000000402' and account_id = 'c4e07707-0000-4000-8000-000000000102'),
  118.00::numeric,
  'la nota de débito acredita cuentas por pagar como una compra'
);

-- ---------------------------------------------------------------------
-- D. Nota de crédito: sin cuenta por pagar, con asiento inverso
--    200 de servicios + 36 de ITBIS = 236
-- ---------------------------------------------------------------------
insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, modified_ncf, issue_date, expense_type, amount_services, amount_goods,
  itbis_facturado, source_file_path, source_mime, currency, exchange_rate, default_payment_form,
  created_by, expense_account_id, due_date, payment_mode
) values (
  'c4e07707-0000-4000-8000-000000000403', 'c4e07707-0000-4000-8000-000000000001',
  'c4e07707-0000-4000-8000-000000000301', 'Proveedor uno', 1, 'enc-p1', 'hash-p1',
  'B0400000001', 'B0100000601', '2026-11-15', 2, 200, 0, 36, 'c4e07707/606/credito.pdf', 'application/pdf',
  'DOP', 1, 4, 'c4e07707-0000-4000-8000-000000000010',
  'c4e07707-0000-4000-8000-000000000104', '2026-12-15', 'credit'
);
select is((select document_kind from public.supplier_tax_documents where id = 'c4e07707-0000-4000-8000-000000000403'), 'credit_note', 'B04 se clasifica como nota de crédito');
select is((select modified_document_id from public.supplier_tax_documents where id = 'c4e07707-0000-4000-8000-000000000403'), 'c4e07707-0000-4000-8000-000000000401'::uuid, 'se enlaza con la factura afectada');
select is((select payment_mode is null and due_date is null from public.supplier_tax_documents where id = 'c4e07707-0000-4000-8000-000000000403'), true, 'una nota de crédito no guarda forma de pago ni vencimiento');
select is((select count(*) from public.payables where supplier_tax_document_id = 'c4e07707-0000-4000-8000-000000000403'), 0::bigint, 'la nota de crédito no crea cuenta por pagar');
select is(
  (select coalesce(sum(debit), 0) from lineas where source_type = 'supplier_tax_document' and source_id = 'c4e07707-0000-4000-8000-000000000403' and account_id = 'c4e07707-0000-4000-8000-000000000102'),
  236.00::numeric,
  'debita cuentas por pagar por el total de la nota'
);
select is(
  (select coalesce(sum(credit), 0) from lineas where source_type = 'supplier_tax_document' and source_id = 'c4e07707-0000-4000-8000-000000000403' and account_id = 'c4e07707-0000-4000-8000-000000000104'),
  200.00::numeric,
  'acredita la cuenta de gasto elegida'
);
select is(
  (select coalesce(sum(credit), 0) from lineas where source_type = 'supplier_tax_document' and source_id = 'c4e07707-0000-4000-8000-000000000403' and account_id = 'c4e07707-0000-4000-8000-000000000103'),
  36.00::numeric,
  'acredita el ITBIS adelantado'
);
select is(
  (select sum(debit) - sum(credit) from lineas where source_type = 'supplier_tax_document' and source_id = 'c4e07707-0000-4000-8000-000000000403'),
  0.00::numeric,
  'el asiento de la nota cuadra'
);

-- ---------------------------------------------------------------------
-- E. Validaciones de la nota
-- ---------------------------------------------------------------------
select throws_ok(
  $$insert into public.supplier_tax_documents (
      dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc, supplier_document_hash,
      ncf, issue_date, expense_type, amount_services, itbis_facturado, source_file_path, source_mime,
      currency, exchange_rate, default_payment_form, created_by
    ) values (
      'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000301', 'Proveedor uno', 1, 'enc-p1', 'hash-p1',
      'B0400000002', '2026-11-16', 2, 50, 9, 'c4e07707/606/x.pdf', 'application/pdf',
      'DOP', 1, 4, 'c4e07707-0000-4000-8000-000000000010'
    )$$,
  '23514', 'La nota requiere el NCF de la factura que modifica',
  'una nota sin NCF modificado se rechaza'
);
select throws_ok(
  $$insert into public.supplier_tax_documents (
      dealer_id, supplier_name, supplier_document_type, supplier_document_enc, supplier_document_hash,
      ncf, modified_ncf, issue_date, expense_type, amount_services, itbis_facturado, source_file_path, source_mime,
      currency, exchange_rate, default_payment_form, created_by
    ) values (
      'c4e07707-0000-4000-8000-000000000001', 'Proveedor suelto', 1, 'enc-p9', 'hash-p9',
      'B0400000003', 'B0100000601', '2026-11-16', 2, 50, 9, 'c4e07707/606/y.pdf', 'application/pdf',
      'DOP', 1, 4, 'c4e07707-0000-4000-8000-000000000010'
    )$$,
  '23514', 'La nota de crédito requiere un proveedor registrado',
  'una nota de crédito sin proveedor registrado se rechaza'
);
select lives_ok(
  $$insert into public.supplier_tax_documents (
      id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc, supplier_document_hash,
      ncf, modified_ncf, issue_date, expense_type, amount_services, itbis_facturado, source_file_path, source_mime,
      currency, exchange_rate, default_payment_form, created_by
    ) values (
      'c4e07707-0000-4000-8000-000000000404', 'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000301',
      'Proveedor uno', 1, 'enc-p1', 'hash-p1',
      'B0400000004', 'B0100009999', '2026-11-16', 2, 100, 0, 'c4e07707/606/z.pdf', 'application/pdf',
      'DOP', 1, 4, 'c4e07707-0000-4000-8000-000000000010'
    )$$,
  'una nota sobre una factura que no está registrada se acepta'
);
select is((select modified_document_id is null from public.supplier_tax_documents where id = 'c4e07707-0000-4000-8000-000000000404'), true, 'y queda sin enlace');
select is(
  (select count(*) from public.payables where supplier_tax_document_id = 'c4e07707-0000-4000-8000-000000000404'),
  0::bigint,
  'sin cuenta por pagar tampoco'
);

-- Un e-CF E34 también es nota de crédito; el enlace exige el mismo documento fiscal del emisor.
insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc, supplier_document_hash,
  ncf, modified_ncf, issue_date, expense_type, amount_services, itbis_facturado, source_file_path, source_mime,
  currency, exchange_rate, default_payment_form, created_by, ecf_status
) values (
  'c4e07707-0000-4000-8000-000000000405', 'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000302',
  'Proveedor dos', 1, 'enc-p2', 'hash-p2',
  'E340000000001', 'B0100000601', '2026-11-16', 2, 100, 18, 'c4e07707/606/e34.pdf', 'application/pdf',
  'DOP', 1, 4, 'c4e07707-0000-4000-8000-000000000010', 'accepted'
);
select is((select document_kind from public.supplier_tax_documents where id = 'c4e07707-0000-4000-8000-000000000405'), 'credit_note', 'E34 se clasifica como nota de crédito');
select is((select modified_document_id is null from public.supplier_tax_documents where id = 'c4e07707-0000-4000-8000-000000000405'), true, 'no se enlaza con la factura de otro emisor aunque tenga el mismo NCF');

-- ---------------------------------------------------------------------
-- F. Aplicar la nota de crédito a una cuenta por pagar
-- ---------------------------------------------------------------------
insert into public.payables (id, dealer_id, supplier_id, description, amount, currency, status) values
  ('c4e07707-0000-4000-8000-000000000501', 'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000301', 'Chica', 100, 'DOP', 'open'),
  ('c4e07707-0000-4000-8000-000000000502', 'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000302', 'Otro proveedor', 1000, 'DOP', 'open'),
  ('c4e07707-0000-4000-8000-000000000503', 'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000301', 'En dólares', 500, 'USD', 'open'),
  ('c4e07707-0000-4000-8000-000000000504', 'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000301', 'Mínima', 20, 'DOP', 'open');

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_services, source_file_path,
  source_mime, currency, exchange_rate, default_payment_form, created_by, expense_account_id,
  due_date, payment_mode
) values (
  'c4e07707-0000-4000-8000-000000000406', 'c4e07707-0000-4000-8000-000000000001',
  'c4e07707-0000-4000-8000-000000000301', 'Proveedor uno', 1, 'enc-p1', 'hash-p1',
  'B0100000606', '2026-11-18', 2, 100, 'c4e07707/606/factura-futura.pdf',
  'application/pdf', 'DOP', 1, 4, 'c4e07707-0000-4000-8000-000000000010',
  'c4e07707-0000-4000-8000-000000000104', '2026-12-18', 'credit'
);
insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, modified_ncf, issue_date, expense_type, amount_services,
  source_file_path, source_mime, currency, exchange_rate, default_payment_form, created_by
) values (
  'c4e07707-0000-4000-8000-000000000407', 'c4e07707-0000-4000-8000-000000000001',
  'c4e07707-0000-4000-8000-000000000301', 'Proveedor uno', 1, 'enc-p1', 'hash-p1',
  'B0400000007', 'B0100000601', '2026-11-16', 2, 100,
  'c4e07707/606/credito-anterior.pdf', 'application/pdf', 'DOP', 1, 4,
  'c4e07707-0000-4000-8000-000000000010'
);
insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_services, source_file_path,
  source_mime, currency, exchange_rate, default_payment_form, created_by, expense_account_id,
  due_date, payment_mode
) values (
  'c4e07707-0000-4000-8000-000000000408', 'c4e07707-0000-4000-8000-000000000001',
  'c4e07707-0000-4000-8000-000000000301', 'Proveedor uno', 1, 'enc-p1', 'hash-p1',
  'B0100000608', '2026-11-18', 2, 100, 'c4e07707/608/factura-anulada.pdf',
  'application/pdf', 'DOP', 1, 4, 'c4e07707-0000-4000-8000-000000000010',
  'c4e07707-0000-4000-8000-000000000104', '2026-12-18', 'credit'
);
update public.supplier_tax_documents
set record_status = 'voided', void_reason = 'Factura anulada', voided_at = now()
where id = 'c4e07707-0000-4000-8000-000000000408';
update public.payables set status = 'open'
where supplier_tax_document_id = 'c4e07707-0000-4000-8000-000000000408';
select throws_ok(
  $$select public.apply_supplier_credit_note(
    'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010',
    'c4e07707-0000-4000-8000-000000000a09', 'c4e07707-0000-4000-8000-000000000407',
    (select id from public.payables where supplier_tax_document_id = 'c4e07707-0000-4000-8000-000000000408'),
    10, '2026-11-18', null)$$,
  'P0002', 'The supplier invoice is not active for this dealer',
  'rechaza aplicar a una CxP ligada a factura anulada'
);
select is(
  (select count(*)::int from public.payments where id = 'c4e07707-0000-4000-8000-000000000a09'),
  0,
  'el rechazo de factura anulada no inserta un pago'
);
select throws_ok(
  $$select public.apply_supplier_credit_note(
    'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010',
    'c4e07707-0000-4000-8000-000000000a07', 'c4e07707-0000-4000-8000-000000000407',
    (select id from public.payables where supplier_tax_document_id = 'c4e07707-0000-4000-8000-000000000406'),
    10, '2026-11-17', null)$$,
  '23514', 'Application date cannot precede the supplier invoice',
  'rechaza aplicar antes de la fecha de la factura aunque la nota ya exista'
);
select is(
  (select count(*)::int from public.payments where id = 'c4e07707-0000-4000-8000-000000000a07'),
  0,
  'el rechazo no inserta el pago de aplicacion'
);
select is(
  (select status::text from public.payables where supplier_tax_document_id = 'c4e07707-0000-4000-8000-000000000406'),
  'open',
  'el rechazo no altera el estado de la CxP'
);
select lives_ok(
  $$select public.apply_supplier_credit_note(
    'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010',
    'c4e07707-0000-4000-8000-000000000a08', 'c4e07707-0000-4000-8000-000000000407',
    (select id from public.payables where supplier_tax_document_id = 'c4e07707-0000-4000-8000-000000000406'),
    10, '2026-11-18', null)$$,
  'permite aplicar en la fecha de la factura'
);
select is(
  (select date from public.payments where id = 'c4e07707-0000-4000-8000-000000000a08'),
  '2026-11-18'::date,
  'registra la fecha de aplicacion valida'
);

select is(
  public.apply_supplier_credit_note(
    'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010',
    'c4e07707-0000-4000-8000-000000000a01', 'c4e07707-0000-4000-8000-000000000403',
    (select id from public.payables where supplier_tax_document_id = 'c4e07707-0000-4000-8000-000000000401'),
    200, '2026-11-20', 'Devolución de servicio'
  ),
  'c4e07707-0000-4000-8000-000000000a01'::uuid,
  'aplica 200 de la nota a la factura'
);
select is(
  (select method || ':' || credit_note_id::text from public.payments where id = 'c4e07707-0000-4000-8000-000000000a01'),
  'credit_note:c4e07707-0000-4000-8000-000000000403',
  'la aplicación es un pago con método credit_note enlazado a la nota'
);
select is(
  (select status::text from public.payables where supplier_tax_document_id = 'c4e07707-0000-4000-8000-000000000401'),
  'open',
  'la factura sigue abierta con saldo pendiente'
);
select is((select count(*) from lineas where source_type = 'payment_supplier' and source_id = 'c4e07707-0000-4000-8000-000000000a01'), 0::bigint, 'aplicar una nota no genera asiento propio');
select is(
  public.apply_supplier_credit_note(
    'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010',
    'c4e07707-0000-4000-8000-000000000a01', 'c4e07707-0000-4000-8000-000000000403',
    (select id from public.payables where supplier_tax_document_id = 'c4e07707-0000-4000-8000-000000000401'),
    200, '2026-11-20', 'Devolución de servicio'
  ),
  'c4e07707-0000-4000-8000-000000000a01'::uuid,
  'repetir la llamada es idempotente'
);
select is((select count(*)::int from public.payments where credit_note_id = 'c4e07707-0000-4000-8000-000000000403'), 1, 'sin duplicar la aplicación');
select throws_ok(
  $$select public.apply_supplier_credit_note('c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010',
    'c4e07707-0000-4000-8000-000000000a01', 'c4e07707-0000-4000-8000-000000000403',
    (select id from public.payables where supplier_tax_document_id = 'c4e07707-0000-4000-8000-000000000401'),
    150, '2026-11-20', null)$$,
  '23505', null, 'la misma clave con otros datos se rechaza'
);
select throws_ok(
  $$select public.apply_supplier_credit_note('c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010',
    'c4e07707-0000-4000-8000-000000000a02', 'c4e07707-0000-4000-8000-000000000403',
    (select id from public.payables where supplier_tax_document_id = 'c4e07707-0000-4000-8000-000000000401'),
    36.01, '2026-11-20', null)$$,
  '23514', 'La aplicación excede el saldo de la nota de crédito', 'no se aplica más que el saldo de la nota'
);
select throws_ok(
  $$select public.apply_supplier_credit_note('c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010',
    'c4e07707-0000-4000-8000-000000000a02', 'c4e07707-0000-4000-8000-000000000403',
    'c4e07707-0000-4000-8000-000000000502', 10, '2026-11-20', null)$$,
  '23514', 'La nota de crédito y la cuenta por pagar son de proveedores distintos', 'solo se aplica al mismo proveedor'
);
select throws_ok(
  $$select public.apply_supplier_credit_note('c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010',
    'c4e07707-0000-4000-8000-000000000a02', 'c4e07707-0000-4000-8000-000000000403',
    'c4e07707-0000-4000-8000-000000000503', 10, '2026-11-20', null)$$,
  '23514', 'La nota de crédito y la cuenta por pagar tienen monedas distintas', 'ni a otra moneda'
);
select throws_ok(
  $$select public.apply_supplier_credit_note('c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010',
    'c4e07707-0000-4000-8000-000000000a02', 'c4e07707-0000-4000-8000-000000000403',
    'c4e07707-0000-4000-8000-000000000501', 10, '2026-11-14', null)$$,
  '23514', 'La nota de crédito no se puede aplicar antes de su fecha', 'no antes de la fecha de la nota'
);
select throws_ok(
  $$select public.apply_supplier_credit_note('c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010',
    'c4e07707-0000-4000-8000-000000000a02', 'c4e07707-0000-4000-8000-000000000403',
    'c4e07707-0000-4000-8000-000000000501', 10.005, '2026-11-20', null)$$,
  '22023', null, 'los montos llevan máximo dos decimales'
);
select throws_ok(
  $$select public.apply_supplier_credit_note('c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010',
    'c4e07707-0000-4000-8000-000000000a02', 'c4e07707-0000-4000-8000-000000000401',
    'c4e07707-0000-4000-8000-000000000501', 10, '2026-11-20', null)$$,
  'P0002', null, 'una factura no se puede aplicar como nota de crédito'
);
select throws_ok(
  $$select public.apply_supplier_credit_note('c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010',
    'c4e07707-0000-4000-8000-000000000a02', 'c4e07707-0000-4000-8000-000000000403',
    'c4e07707-0000-4000-8000-000000000504', 30, '2026-11-20', null)$$,
  '23514', 'La aplicación excede el saldo de la cuenta por pagar', 'no se aplica más que el saldo de la cuenta por pagar'
);

-- Saldar una cuenta por pagar con la nota la deja pagada; anular la aplicación la reabre.
select public.apply_supplier_credit_note(
  'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010',
  'c4e07707-0000-4000-8000-000000000a03', 'c4e07707-0000-4000-8000-000000000403',
  'c4e07707-0000-4000-8000-000000000501', 36, '2026-11-21', null
);
select is((select status::text from public.payables where id = 'c4e07707-0000-4000-8000-000000000501'), 'open', '36 de 100 no la salda');
select public.apply_supplier_credit_note(
  'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010',
  'c4e07707-0000-4000-8000-000000000a04', 'c4e07707-0000-4000-8000-000000000404',
  'c4e07707-0000-4000-8000-000000000501', 64, '2026-11-22', null
);
select is((select status::text from public.payables where id = 'c4e07707-0000-4000-8000-000000000501'), 'paid', 'la cuenta por pagar queda pagada cuando las notas cubren el saldo');
select throws_ok(
  $$select public.apply_supplier_credit_note('c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010',
    'c4e07707-0000-4000-8000-000000000a05', 'c4e07707-0000-4000-8000-000000000404',
    'c4e07707-0000-4000-8000-000000000501', 10, '2026-11-22', null)$$,
  'P0002', null, 'no se aplica a una cuenta por pagar ya pagada'
);

-- ---------------------------------------------------------------------
-- G. Anulaciones
-- ---------------------------------------------------------------------
select ok(
  (
    select
      position('where p.supplier_tax_document_id = p_id and p.dealer_id = p_dealer_id for update;' in source) > 0
      and position('where p.supplier_tax_document_id = p_id and p.dealer_id = p_dealer_id for update;' in source)
        < position('where id = p_id and dealer_id = p_dealer_id for update;' in source)
    from (
      select pg_get_functiondef('public.void_supplier_tax_document(uuid,uuid,uuid,text)'::regprocedure) as source
    ) function_source
  ),
  'void locks the linked payable before the supplier invoice'
);
select ok(
  (
    select
      position('if v_locked_payable_id is distinct from v_current_payable_id then' in source)
        > position('where id = p_id and dealer_id = p_dealer_id for update;' in source)
      and position('if v_locked_payable_id is distinct from v_current_payable_id then' in source)
        < position('update public.supplier_tax_documents' in source)
      and position('using errcode = ''40001''' in source)
        > position('if v_locked_payable_id is distinct from v_current_payable_id then' in source)
    from (
      select pg_get_functiondef('public.void_supplier_tax_document(uuid,uuid,uuid,text)'::regprocedure) as source
    ) function_source
  ),
  'void aborts on a payable link change after locking the invoice without relocking the payable'
);
select throws_ok(
  $$select public.void_supplier_tax_document('c4e07707-0000-4000-8000-000000000403', 'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010', 'Nota duplicada')$$,
  '23514', 'No se puede anular la nota de crédito porque tiene aplicaciones activas.',
  'una nota con aplicaciones activas no se anula'
);
select throws_ok(
  $$select public.void_supplier_tax_document('c4e07707-0000-4000-8000-000000000401', 'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010', 'Factura duplicada')$$,
  '23514', 'No se puede anular el documento porque tiene pagos o aplicaciones activos.',
  'una factura con aplicaciones de notas no se anula'
);

select lives_ok(
  $$select public.void_supplier_payable_payment('c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010', 'c4e07707-0000-4000-8000-000000000a04', 'Aplicación equivocada')$$,
  'anular la aplicación funciona aunque no tenga asiento'
);
select is((select status::text from public.payables where id = 'c4e07707-0000-4000-8000-000000000501'), 'open', 'la cuenta por pagar se reabre');
select is(
  (select count(*)::int from public.payments where credit_note_id = 'c4e07707-0000-4000-8000-000000000404' and record_status = 'active'),
  0,
  'y la nota recupera su saldo'
);
select lives_ok(
  $$select public.void_supplier_tax_document('c4e07707-0000-4000-8000-000000000404', 'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010', 'Nota sin aplicar')$$,
  'una nota sin aplicaciones activas se anula'
);
select is((select record_status from public.supplier_tax_documents where id = 'c4e07707-0000-4000-8000-000000000404'), 'voided', 'queda anulada');
select throws_ok(
  $$select public.apply_supplier_credit_note('c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010',
    'c4e07707-0000-4000-8000-000000000a06', 'c4e07707-0000-4000-8000-000000000404',
    'c4e07707-0000-4000-8000-000000000501', 10, '2026-11-23', null)$$,
  'P0002', null, 'una nota anulada no se aplica'
);
select is(
  (select count(*) from lineas where source_type = 'supplier_tax_document' and source_id = 'c4e07707-0000-4000-8000-000000000403' and reversal_of is not null),
  0::bigint,
  'la nota vigente no tiene reverso'
);

-- El saldo agregado incluye todas las notas, pero excluye las anuladas y
-- permanece aislado al dealer aunque exceda las 100 filas visibles en ficha.
insert into public.suppliers (id, dealer_id, name) values
  ('c4e07707-0000-4000-8000-000000000304', 'c4e07707-0000-4000-8000-000000000001', 'Proveedor saldo');

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, modified_ncf, issue_date, expense_type, amount_services,
  source_file_path, source_mime, currency, exchange_rate, default_payment_form, created_by
)
select
  md5('supplier-credit-balance-' || n)::uuid, 'c4e07707-0000-4000-8000-000000000001',
  'c4e07707-0000-4000-8000-000000000304', 'Proveedor saldo', 1, 'enc-balance-' || n,
  'hash-balance-' || n, 'B04' || lpad(n::text, 10, '0'), 'B0100000601', '2026-11-23', 2, 1,
  'c4e07707/606/balance-' || n || '.pdf', 'application/pdf', 'DOP', 1, 4,
  'c4e07707-0000-4000-8000-000000000010'
from generate_series(1, 101) n;

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, modified_ncf, issue_date, expense_type, amount_services,
  source_file_path, source_mime, currency, exchange_rate, default_payment_form, created_by
) values
  ('c4e07707-0000-4000-8000-000000000606', 'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000304',
   'Proveedor saldo', 1, 'enc-balance-active', 'hash-balance-active', 'B0400000602', 'B0100000601', '2026-11-23', 2, 10.02,
   'c4e07707/606/balance-active.pdf', 'application/pdf', 'DOP', 1, 4, 'c4e07707-0000-4000-8000-000000000010'),
  ('c4e07707-0000-4000-8000-000000000607', 'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000304',
   'Proveedor saldo', 1, 'enc-balance-usd', 'hash-balance-usd', 'B0400000603', 'B0100000601', '2026-11-23', 2, 2.35,
   'c4e07707/606/balance-usd.pdf', 'application/pdf', 'USD', 1, 4, 'c4e07707-0000-4000-8000-000000000010'),
  ('c4e07707-0000-4000-8000-000000000608', 'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000302',
   'Proveedor dos', 1, 'enc-other-supplier', 'hash-other-supplier', 'B0400000604', 'B0100000601', '2026-11-23', 2, 77.78,
   'c4e07707/606/other-supplier.pdf', 'application/pdf', 'DOP', 1, 4, 'c4e07707-0000-4000-8000-000000000010'),
  ('c4e07707-0000-4000-8000-000000000609', 'c4e07707-0000-4000-8000-000000000002', 'c4e07707-0000-4000-8000-000000000303',
   'Proveedor ajeno', 1, 'enc-foreign-dealer', 'hash-foreign-dealer', 'B0400000605', 'B0100000601', '2026-11-23', 2, 0,
   'c4e07707/606/foreign-dealer.pdf', 'application/pdf', 'DOP', 1, 4, 'c4e07707-0000-4000-8000-000000000010');

insert into public.payables (id, dealer_id, supplier_id, description, amount, currency, status) values
  ('c4e07707-0000-4000-8000-000000000505', 'c4e07707-0000-4000-8000-000000000001',
   'c4e07707-0000-4000-8000-000000000304', 'Saldo de nota', 100, 'DOP', 'open');

select public.apply_supplier_credit_note(
  'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000010',
  'c4e07707-0000-4000-8000-000000000a07', 'c4e07707-0000-4000-8000-000000000606',
  'c4e07707-0000-4000-8000-000000000505', 10.01, '2026-11-23', null
);

select public.void_supplier_tax_document(
  md5('supplier-credit-balance-1')::uuid, 'c4e07707-0000-4000-8000-000000000001',
  'c4e07707-0000-4000-8000-000000000010', 'Anulación de prueba'
);

set local role authenticated;
set local request.jwt.claim.sub = 'c4e07707-0000-4000-8000-000000000010';
select is(
  (select available_amount from public.get_supplier_credit_note_balances(
    'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000304'
  ) where currency = 'DOP'),
  100.01::numeric,
  'el saldo suma todas las notas activas, aplica centavos y excluye anuladas y otros proveedores'
);
select is(
  (select available_amount from public.get_supplier_credit_note_balances(
    'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000304'
  ) where currency = 'USD'),
  2.35::numeric,
  'el saldo se agrupa por moneda'
);
select is(
  (select applied_amount || ':' || available_amount
   from public.get_supplier_credit_note_balances(
     'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000304',
     array['c4e07707-0000-4000-8000-000000000606'::uuid]
   ) where note_id = 'c4e07707-0000-4000-8000-000000000606'),
  '10.01:0.01',
  'el detalle por nota refleja aplicaciones activas con precisión de centavos'
);
select is(
  (select count(*) from public.get_supplier_credit_note_balances(
    'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000301',
    array['c4e07707-0000-4000-8000-000000000404'::uuid]
  ) where note_id is not null),
  0::bigint,
  'el detalle no devuelve notas anuladas'
);
select is(
  (select count(*) from public.get_supplier_credit_note_balances(
    'c4e07707-0000-4000-8000-000000000001', 'c4e07707-0000-4000-8000-000000000304',
    array['c4e07707-0000-4000-8000-000000000608'::uuid]
  ) where note_id is not null),
  0::bigint,
  'el detalle no devuelve notas de otro proveedor del mismo dealer'
);
select is(
  (select count(*) from public.get_supplier_credit_note_balances(
    'c4e07707-0000-4000-8000-000000000001',
    'c4e07707-0000-4000-8000-000000000304',
    array['c4e07707-0000-4000-8000-000000000606'::uuid], true
  )),
  1::bigint,
  'el modo detalle omite agregados y limita la consulta a los IDs solicitados'
);
select is(
  (select count(*) from public.get_supplier_credit_note_balances(
    'c4e07707-0000-4000-8000-000000000001',
    'c4e07707-0000-4000-8000-000000000304',
    array(select md5('credit-note-batch-' || n)::uuid from generate_series(1, 1001) n)
      || array['c4e07707-0000-4000-8000-000000000606'::uuid],
    true
  ) where note_id is not null),
  1::bigint,
  'el modo detalle acepta más de 1,000 IDs y devuelve solo los que pertenecen al proveedor solicitado'
);
select is(
  (select array_agg(note_id order by note_id) from public.get_supplier_credit_note_balances(
    'c4e07707-0000-4000-8000-000000000001', null,
    array['c4e07707-0000-4000-8000-000000000606'::uuid,
          'c4e07707-0000-4000-8000-000000000608'::uuid,
          'c4e07707-0000-4000-8000-000000000609'::uuid], true
  ) where note_id is not null),
  array['c4e07707-0000-4000-8000-000000000606'::uuid,
        'c4e07707-0000-4000-8000-000000000608'::uuid],
  'el detalle con proveedor null mezcla proveedores del dealer y excluye IDs de otro dealer'
);
select throws_ok(
  $$select * from public.get_supplier_credit_note_balances(
    'c4e07707-0000-4000-8000-000000000001', null
  )$$,
  '22023', 'Supplier is required unless non-empty detail IDs are requested',
  'proveedor null se rechaza fuera del modo detalle con IDs'
);
select throws_ok(
  $$select * from public.get_supplier_credit_note_balances(
    'c4e07707-0000-4000-8000-000000000002', 'c4e07707-0000-4000-8000-000000000301'
  )$$,
  '42501', null,
  'la RPC rechaza consultas de otro dealer'
);
select throws_ok(
  $$select * from public.get_supplier_credit_note_balances(null, 'c4e07707-0000-4000-8000-000000000301')$$,
  '22023', null,
  'la RPC rechaza parámetros incompletos'
);
select ok(
  has_function_privilege('authenticated', 'public.get_supplier_credit_note_balances(uuid,uuid,uuid[],boolean)', 'execute'),
  'authenticated puede leer el saldo para la ficha'
);
select ok(
  not has_function_privilege('anon', 'public.get_supplier_credit_note_balances(uuid,uuid,uuid[],boolean)', 'execute'),
  'anon no puede ejecutar la RPC'
);

-- ---------------------------------------------------------------------
-- H. Permisos
-- ---------------------------------------------------------------------
select is(
  has_function_privilege('authenticated', 'public.apply_supplier_credit_note(uuid,uuid,uuid,uuid,uuid,numeric,date,text)', 'execute'),
  false,
  'authenticated no ejecuta la aplicación directamente'
);
select is(
  has_function_privilege('service_role', 'public.apply_supplier_credit_note(uuid,uuid,uuid,uuid,uuid,numeric,date,text)', 'execute'),
  true,
  'el servidor sí'
);

select * from finish();
rollback;
