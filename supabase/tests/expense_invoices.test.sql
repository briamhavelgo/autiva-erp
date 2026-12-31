create extension if not exists pgtap with schema extensions;

-- Facturas de gasto: la factura del 606 crea su cuenta por pagar y su asiento con la cuenta de gasto elegida.
begin;
select plan(25);

insert into public.dealers (id, name, slug, status) values
  ('b9707707-0000-4000-8000-000000000001', 'Gastos A', 'gastos-a', 'active'),
  ('b9707707-0000-4000-8000-000000000002', 'Gastos B', 'gastos-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'b9707707-0000-4000-8000-000000000010', 'authenticated', 'authenticated',
  'gastos-a@example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas gastos"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'b9707707-0000-4000-8000-000000000001', role = 'finance'
where id = 'b9707707-0000-4000-8000-000000000010';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('b9707707-0000-4000-8000-000000000001', 1, 'active', 'Gastos A', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type, is_active) values
  ('b9707707-0000-4000-8000-000000000101', 'b9707707-0000-4000-8000-000000000001', '1200', 'Inventario', 'asset', true),
  ('b9707707-0000-4000-8000-000000000102', 'b9707707-0000-4000-8000-000000000001', '2100', 'CxP', 'liability', true),
  ('b9707707-0000-4000-8000-000000000103', 'b9707707-0000-4000-8000-000000000001', '1300', 'ITBIS adelantado', 'asset', true),
  ('b9707707-0000-4000-8000-000000000104', 'b9707707-0000-4000-8000-000000000001', '6100', 'Energía eléctrica', 'expense', true),
  ('b9707707-0000-4000-8000-000000000105', 'b9707707-0000-4000-8000-000000000001', '6200', 'Cuenta de gasto inactiva', 'expense', false),
  ('b9707707-0000-4000-8000-000000000106', 'b9707707-0000-4000-8000-000000000001', '1100-B', 'Banco', 'asset', true),
  ('b9707707-0000-4000-8000-000000000107', 'b9707707-0000-4000-8000-000000000001', '2400', 'Retenciones por pagar', 'liability', true),
  ('b9707707-0000-4000-8000-000000000201', 'b9707707-0000-4000-8000-000000000002', '6100', 'Gasto de otro dealer', 'expense', true);

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('b9707707-0000-4000-8000-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id) values
  ('b9707707-0000-4000-8000-000000000001', 'purchase_credit', 'inventory', 'b9707707-0000-4000-8000-000000000101'),
  ('b9707707-0000-4000-8000-000000000001', 'purchase_credit', 'tax_receivable', 'b9707707-0000-4000-8000-000000000103'),
  ('b9707707-0000-4000-8000-000000000001', 'purchase_credit', 'accounts_payable', 'b9707707-0000-4000-8000-000000000102'),
  ('b9707707-0000-4000-8000-000000000001', 'supplier_payment_withholding', 'accounts_payable', 'b9707707-0000-4000-8000-000000000102'),
  ('b9707707-0000-4000-8000-000000000001', 'supplier_payment_withholding', 'bank', 'b9707707-0000-4000-8000-000000000106'),
  ('b9707707-0000-4000-8000-000000000001', 'supplier_payment_withholding', 'withholding_payable', 'b9707707-0000-4000-8000-000000000107');

insert into public.suppliers (id, dealer_id, name) values
  ('b9707707-0000-4000-8000-000000000301', 'b9707707-0000-4000-8000-000000000001', 'Edeeste de prueba');

-- ---------------------------------------------------------------------
-- A. Factura de gasto a crédito con cuenta de gasto elegida
--    gasto = 1000 + 30 (ITBIS al costo) + 10 (ISC) + 5 (otros) + 20 (propina) = 1065
--    ITBIS adelantado = 180 - 30 = 150 ; total = 1215
-- ---------------------------------------------------------------------
insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_services, amount_goods,
  itbis_facturado, itbis_to_cost, isc, other_taxes, legal_tip, source_file_path, source_mime,
  currency, exchange_rate, default_payment_form, created_by,
  expense_account_id, due_date, payment_mode
) values (
  'b9707707-0000-4000-8000-000000000401', 'b9707707-0000-4000-8000-000000000001',
  'b9707707-0000-4000-8000-000000000301', 'Edeeste de prueba', 1, 'enc-gasto-a', 'hash-gasto-a',
  'B0100000501', '2026-11-10', 2, 1000, 0,
  180, 30, 10, 5, 20, 'b9707707-0000-4000-8000-000000000001/606/gasto-a.pdf', 'application/pdf',
  'DOP', 1, 4, 'b9707707-0000-4000-8000-000000000010',
  'b9707707-0000-4000-8000-000000000104', '2026-12-10', 'credit'
);

create temp view asiento_a as
select e.id as entry_id, e.status, l.account_id, l.debit, l.credit
from public.journal_entries e
join public.journal_lines l on l.entry_id = e.id and l.dealer_id = e.dealer_id
where e.dealer_id = 'b9707707-0000-4000-8000-000000000001'
  and e.source_type = 'supplier_tax_document'
  and e.source_id = 'b9707707-0000-4000-8000-000000000401';

select is((select count(distinct entry_id) from asiento_a), 1::bigint, 'la factura deja un solo asiento');
select is((select min(status) from asiento_a), 'posted', 'el asiento queda contabilizado');
select is(
  (select coalesce(sum(debit), 0) from asiento_a where account_id = 'b9707707-0000-4000-8000-000000000104'),
  1065.00::numeric,
  'la cuenta de gasto elegida se debita por bienes y servicios más ITBIS al costo, ISC, otros impuestos y propina'
);
select is(
  (select count(*) from asiento_a where account_id = 'b9707707-0000-4000-8000-000000000101'),
  0::bigint,
  'ya no se usa «Inventario» cuando hay cuenta de gasto'
);
select is(
  (select coalesce(sum(debit), 0) from asiento_a where account_id = 'b9707707-0000-4000-8000-000000000103'),
  150.00::numeric,
  'el ITBIS adelantado es el ITBIS facturado menos el que va al costo'
);
select is(
  (select coalesce(sum(credit), 0) from asiento_a where account_id = 'b9707707-0000-4000-8000-000000000102'),
  1215.00::numeric,
  'cuentas por pagar se acredita por el total de la factura'
);
select is((select sum(debit) - sum(credit) from asiento_a), 0.00::numeric, 'el asiento cuadra');

-- cuenta por pagar enlazada
select is(
  (select count(*) from public.payables where supplier_tax_document_id = 'b9707707-0000-4000-8000-000000000401'),
  1::bigint,
  'la factura a crédito crea su cuenta por pagar'
);
select is(
  (select amount from public.payables where supplier_tax_document_id = 'b9707707-0000-4000-8000-000000000401'),
  1215.00::numeric,
  'la cuenta por pagar es por el total de la factura'
);
select is(
  (select due_date from public.payables where supplier_tax_document_id = 'b9707707-0000-4000-8000-000000000401'),
  '2026-12-10'::date,
  'la cuenta por pagar vence cuando dice la factura'
);
select is(
  (select supplier_id from public.payables where supplier_tax_document_id = 'b9707707-0000-4000-8000-000000000401'),
  'b9707707-0000-4000-8000-000000000301'::uuid,
  'la cuenta por pagar queda con el proveedor de la factura'
);

-- ---------------------------------------------------------------------
-- B. Factura sin cuenta de gasto ni forma de pago (camino anterior del 606)
-- ---------------------------------------------------------------------
insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_services, amount_goods,
  itbis_facturado, source_file_path, source_mime, currency, exchange_rate, default_payment_form, created_by
) values (
  'b9707707-0000-4000-8000-000000000402', 'b9707707-0000-4000-8000-000000000001',
  'b9707707-0000-4000-8000-000000000301', 'Edeeste de prueba', 1, 'enc-gasto-b', 'hash-gasto-a',
  'B0100000502', '2026-11-11', 2, 500, 0,
  90, 'b9707707-0000-4000-8000-000000000001/606/gasto-b.pdf', 'application/pdf',
  'DOP', 1, 4, 'b9707707-0000-4000-8000-000000000010'
);
select is(
  (select coalesce(sum(l.debit), 0) from public.journal_entries e
   join public.journal_lines l on l.entry_id = e.id and l.dealer_id = e.dealer_id
   where e.source_type = 'supplier_tax_document' and e.source_id = 'b9707707-0000-4000-8000-000000000402'
     and l.account_id = 'b9707707-0000-4000-8000-000000000101'),
  500.00::numeric,
  'sin cuenta de gasto se mantiene la regla del dealer («Inventario»)'
);
select is(
  (select count(*) from public.payables where supplier_tax_document_id = 'b9707707-0000-4000-8000-000000000402'),
  0::bigint,
  'sin forma de pago no se crea cuenta por pagar'
);

-- ---------------------------------------------------------------------
-- C. Validaciones
-- ---------------------------------------------------------------------
select throws_ok(
  $$insert into public.supplier_tax_documents (
      id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
      supplier_document_hash, ncf, issue_date, expense_type, amount_services, source_file_path, source_mime,
      currency, exchange_rate, default_payment_form, created_by, payment_mode
    ) values (
      'b9707707-0000-4000-8000-000000000403', 'b9707707-0000-4000-8000-000000000001',
      'b9707707-0000-4000-8000-000000000301', 'Edeeste de prueba', 1, 'enc-gasto-a', 'hash-gasto-a',
      'B0100000501', '2026-11-12', 2, 100, 'b9707707-0000-4000-8000-000000000001/606/dup.pdf', 'application/pdf',
      'DOP', 1, 4, 'b9707707-0000-4000-8000-000000000010', 'credit')$$,
  '23505', null, 'el mismo proveedor y NCF no se registran dos veces'
);
select is(
  (select count(*) from public.payables where description = 'Factura B0100000501'),
  1::bigint,
  'una factura repetida no deja una segunda cuenta por pagar'
);
select throws_ok(
  $$insert into public.supplier_tax_documents (
      id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
      supplier_document_hash, ncf, issue_date, expense_type, amount_services, source_file_path, source_mime,
      currency, exchange_rate, default_payment_form, created_by, expense_account_id
    ) values (
      'b9707707-0000-4000-8000-000000000404', 'b9707707-0000-4000-8000-000000000001',
      'b9707707-0000-4000-8000-000000000301', 'Edeeste de prueba', 1, 'enc-gasto-a', 'hash-gasto-a',
      'B0100000503', '2026-11-12', 2, 100, 'b9707707-0000-4000-8000-000000000001/606/otro.pdf', 'application/pdf',
      'DOP', 1, 4, 'b9707707-0000-4000-8000-000000000010', 'b9707707-0000-4000-8000-000000000201')$$,
  '23503', null, 'la cuenta de gasto debe ser del mismo dealer'
);
select throws_ok(
  $$insert into public.supplier_tax_documents (
      id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
      supplier_document_hash, ncf, issue_date, expense_type, amount_services, source_file_path, source_mime,
      currency, exchange_rate, default_payment_form, created_by, due_date, payment_mode
    ) values (
      'b9707707-0000-4000-8000-000000000405', 'b9707707-0000-4000-8000-000000000001',
      'b9707707-0000-4000-8000-000000000301', 'Edeeste de prueba', 1, 'enc-gasto-a', 'hash-gasto-a',
      'B0100000504', '2026-11-12', 2, 100, 'b9707707-0000-4000-8000-000000000001/606/vence.pdf', 'application/pdf',
      'DOP', 1, 4, 'b9707707-0000-4000-8000-000000000010', '2026-11-01', 'credit')$$,
  '23514', null, 'el vencimiento no puede ser anterior a la fecha de la factura'
);

-- Una cuenta de gasto inactiva no bloquea el registro: el evento queda fallido para revisarlo.
insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_services, source_file_path, source_mime,
  currency, exchange_rate, default_payment_form, created_by, expense_account_id
) values (
  'b9707707-0000-4000-8000-000000000406', 'b9707707-0000-4000-8000-000000000001',
  'b9707707-0000-4000-8000-000000000301', 'Edeeste de prueba', 1, 'enc-gasto-a', 'hash-gasto-a',
  'B0100000505', '2026-11-12', 2, 100, 'b9707707-0000-4000-8000-000000000001/606/inactiva.pdf', 'application/pdf',
  'DOP', 1, 4, 'b9707707-0000-4000-8000-000000000010', 'b9707707-0000-4000-8000-000000000105'
);
select is(
  (select status from public.accounting_event_outbox where source_type = 'supplier_tax_document' and source_id = 'b9707707-0000-4000-8000-000000000406'),
  'failed',
  'una cuenta de gasto inactiva deja el evento fallido en vez de contabilizar'
);
select is(
  (select count(*) from public.supplier_tax_documents where id = 'b9707707-0000-4000-8000-000000000406'),
  1::bigint,
  'y la factura queda registrada'
);

-- ---------------------------------------------------------------------
-- D. Pagar la cuenta por pagar enlazada
-- ---------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.record_supplier_payable_payment(
  'b9707707-0000-4000-8000-000000000001', 'b9707707-0000-4000-8000-000000000010',
  'b9707707-0000-4000-8000-000000000501',
  (select id from public.payables where supplier_tax_document_id = 'b9707707-0000-4000-8000-000000000401'),
  1215, '2026-11-20', 'transfer', 'Pago de la factura de gasto', 'b9707707-0000-4000-8000-000000000401',
  2::smallint, 1::numeric, 0::numeric, null::smallint, 0::numeric
);
select is(
  (select status::text from public.payables where supplier_tax_document_id = 'b9707707-0000-4000-8000-000000000401'),
  'paid',
  'pagar el total deja la cuenta por pagar pagada'
);

-- ---------------------------------------------------------------------
-- E. Anular la factura cancela su cuenta por pagar
-- ---------------------------------------------------------------------
insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_services, source_file_path, source_mime,
  currency, exchange_rate, default_payment_form, created_by, expense_account_id, payment_mode
) values (
  'b9707707-0000-4000-8000-000000000407', 'b9707707-0000-4000-8000-000000000001',
  'b9707707-0000-4000-8000-000000000301', 'Edeeste de prueba', 1, 'enc-gasto-a', 'hash-gasto-a',
  'B0100000506', '2026-11-13', 2, 100, 'b9707707-0000-4000-8000-000000000001/606/anular.pdf', 'application/pdf',
  'DOP', 1, 4, 'b9707707-0000-4000-8000-000000000010', 'b9707707-0000-4000-8000-000000000104', 'cash'
);
select is(
  (select due_date from public.payables where supplier_tax_document_id = 'b9707707-0000-4000-8000-000000000407'),
  '2026-11-13'::date,
  'sin vencimiento la cuenta por pagar vence el día de la factura'
);
update public.supplier_tax_documents
set record_status = 'voided', void_reason = 'Factura duplicada', voided_at = now()
where id = 'b9707707-0000-4000-8000-000000000407';
select is(
  (select status::text from public.payables where supplier_tax_document_id = 'b9707707-0000-4000-8000-000000000407'),
  'cancelled',
  'anular la factura cancela su cuenta por pagar'
);

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_services, itbis_facturado,
  source_file_path, source_mime, currency, exchange_rate, default_payment_form, created_by,
  expense_account_id, payment_mode, note, invoice_itbis_retained, invoice_isr_retained,
  invoice_isr_retention_type
) values (
  'b9707707-0000-4000-8000-000000000409', 'b9707707-0000-4000-8000-000000000001',
  'b9707707-0000-4000-8000-000000000301', 'Edeeste de prueba', 1, 'enc-gasto-a', 'hash-gasto-a',
  'B0100000509', '2026-11-13', 2, 1000, 180, 'prueba/retenciones.pdf', 'application/pdf',
  'DOP', 1, 4, 'b9707707-0000-4000-8000-000000000010',
  'b9707707-0000-4000-8000-000000000104', 'credit', 'Gasto con retenciones', 50, 30, 1
);

select is(
  (select amount from public.payables where supplier_tax_document_id = 'b9707707-0000-4000-8000-000000000409'),
  1100::numeric, 'CxP registra el neto de ambas retenciones'
);
select is(
  (select description from public.payables where supplier_tax_document_id = 'b9707707-0000-4000-8000-000000000409'),
  'Gasto con retenciones', 'CxP conserva la nota de la factura'
);
select results_eq(
  $$select a.code, sum(l.debit)::numeric, sum(l.credit)::numeric
    from public.journal_entries e
    join public.journal_lines l on l.entry_id = e.id
    join public.accounting_accounts a on a.id = l.account_id
    where e.source_type = 'supplier_tax_document' and e.source_id = 'b9707707-0000-4000-8000-000000000409'
    group by a.code order by a.code$$,
  $$values ('1300'::text, 180::numeric, 0::numeric), ('2100', 0, 1100),
    ('2400', 0, 80), ('6100', 1000, 0)$$,
  'el asiento carga gasto e ITBIS y acredita CxP neto y las retenciones'
);

select * from finish();
rollback;
