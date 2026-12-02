create extension if not exists pgtap with schema extensions;

begin;
select plan(22);

insert into public.dealers (id, name, slug, status)
values ('d3111111-1111-4111-8111-111111111111', 'Invoice reversal', 'invoice-reversal-test', 'active');
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'd3111111-1111-4111-8111-111111111112',
  'authenticated', 'authenticated', 'invoice-reversal@example.test', '', now(),
  '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}',
  '{"full_name":"Invoice reversal test"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'd3111111-1111-4111-8111-111111111111', role = 'finance'
where id = 'd3111111-1111-4111-8111-111111111112';
insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name,
   effective_from, approved_at, approver_name, approver_function, evidence_reference)
values
  ('d3111111-1111-4111-8111-111111111111', 1, 'active', 'Invoice reversal', '000000001',
   'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('d3111111-1111-4111-8111-111111111201', 'd3111111-1111-4111-8111-111111111111', '1100', 'CxC', 'asset'),
  ('d3111111-1111-4111-8111-111111111202', 'd3111111-1111-4111-8111-111111111111', '1200', 'Inventario', 'asset'),
  ('d3111111-1111-4111-8111-111111111203', 'd3111111-1111-4111-8111-111111111111', '2100', 'CxP', 'liability'),
  ('d3111111-1111-4111-8111-111111111204', 'd3111111-1111-4111-8111-111111111111', '2200', 'ITBIS por pagar', 'liability'),
  ('d3111111-1111-4111-8111-111111111205', 'd3111111-1111-4111-8111-111111111111', '4100', 'Ingresos', 'income'),
  ('d3111111-1111-4111-8111-111111111206', 'd3111111-1111-4111-8111-111111111111', '5100', 'Costo de venta', 'expense'),
  ('d3111111-1111-4111-8111-111111111207', 'd3111111-1111-4111-8111-111111111111', '6100', 'Gasto comisión', 'expense'),
  ('d3111111-1111-4111-8111-111111111208', 'd3111111-1111-4111-8111-111111111111', '2300', 'Comisión por pagar', 'liability'),
  ('d3111111-1111-4111-8111-111111111209', 'd3111111-1111-4111-8111-111111111111', '1300', 'ITBIS adelantado', 'asset');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('d3111111-1111-4111-8111-111111111111', 'Reversal test', current_date - 365, current_date + 365, 'open');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
values
  ('d3111111-1111-4111-8111-111111111111', 'sale_credit', 'accounts_receivable', 'd3111111-1111-4111-8111-111111111201'),
  ('d3111111-1111-4111-8111-111111111111', 'sale_credit', 'sales_revenue', 'd3111111-1111-4111-8111-111111111205'),
  ('d3111111-1111-4111-8111-111111111111', 'sale_credit', 'tax_payable', 'd3111111-1111-4111-8111-111111111204'),
  ('d3111111-1111-4111-8111-111111111111', 'cost_of_sale', 'cost_of_sales', 'd3111111-1111-4111-8111-111111111206'),
  ('d3111111-1111-4111-8111-111111111111', 'cost_of_sale', 'inventory', 'd3111111-1111-4111-8111-111111111202'),
  ('d3111111-1111-4111-8111-111111111111', 'credit_note', 'sales_revenue', 'd3111111-1111-4111-8111-111111111205'),
  ('d3111111-1111-4111-8111-111111111111', 'credit_note', 'tax_payable', 'd3111111-1111-4111-8111-111111111204'),
  ('d3111111-1111-4111-8111-111111111111', 'credit_note', 'accounts_receivable', 'd3111111-1111-4111-8111-111111111201'),
  ('d3111111-1111-4111-8111-111111111111', 'purchase_credit', 'inventory', 'd3111111-1111-4111-8111-111111111202'),
  ('d3111111-1111-4111-8111-111111111111', 'purchase_credit', 'tax_receivable', 'd3111111-1111-4111-8111-111111111209'),
  ('d3111111-1111-4111-8111-111111111111', 'purchase_credit', 'accounts_payable', 'd3111111-1111-4111-8111-111111111203'),
  ('d3111111-1111-4111-8111-111111111111', 'commission_accrued', 'commission_expense', 'd3111111-1111-4111-8111-111111111207'),
  ('d3111111-1111-4111-8111-111111111111', 'commission_accrued', 'commission_payable', 'd3111111-1111-4111-8111-111111111208');

insert into public.vehicles (
  id, dealer_id, stock_no, vin, make, model, status, source, purchase_price, purchase_currency
) values (
  'd3111111-1111-4111-8111-111111111801', 'd3111111-1111-4111-8111-111111111111',
  'REV-OWN', 'REVOWN00000000001', 'Toyota', 'Corolla', 'reserved', 'purchase', 800, 'DOP'
);

insert into public.vehicle_cost_components (
  dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization, validation_status
) values (
  'd3111111-1111-4111-8111-111111111111', 'd3111111-1111-4111-8111-111111111801',
  'purchase', 800, 'DOP', 800, 'capitalize', 'validated'
);

insert into public.sale_orders (id, dealer_id, order_no, status, vehicle_id, sale_price, sale_currency)
values ('d3111111-1111-4111-8111-111111111301', 'd3111111-1111-4111-8111-111111111111', 'REV-OWN', 'confirmed', 'd3111111-1111-4111-8111-111111111801', 1000, 'DOP');
insert into public.sale_orders (id, dealer_id, order_no, status)
values
  ('d3111111-1111-4111-8111-111111111302', 'd3111111-1111-4111-8111-111111111111', 'REV-NC', 'confirmed'),
  ('d3111111-1111-4111-8111-111111111303', 'd3111111-1111-4111-8111-111111111111', 'REV-CLOSED', 'confirmed'),
  ('d3111111-1111-4111-8111-111111111304', 'd3111111-1111-4111-8111-111111111111', 'REV-COMM', 'confirmed');

insert into public.invoices (id, dealer_id, order_id, invoice_no, ncf_type, ncf, customer_name, subtotal, itbis, total, currency, issue_date)
values
  ('d3111111-1111-4111-8111-111111111401', 'd3111111-1111-4111-8111-111111111111', 'd3111111-1111-4111-8111-111111111301', 'REV-OWN', 'B01', 'B0100000001', 'Cliente', 1000, 180, 1180, 'DOP', current_date),
  ('d3111111-1111-4111-8111-111111111402', 'd3111111-1111-4111-8111-111111111111', 'd3111111-1111-4111-8111-111111111302', 'REV-NC', 'B01', 'E310000000002', 'Cliente', 1000, 180, 1180, 'DOP', current_date),
  ('d3111111-1111-4111-8111-111111111403', 'd3111111-1111-4111-8111-111111111111', 'd3111111-1111-4111-8111-111111111303', 'REV-CLOSED', 'B01', 'B0100000003', 'Cliente', 1000, 180, 1180, 'DOP', current_date),
  ('d3111111-1111-4111-8111-111111111404', 'd3111111-1111-4111-8111-111111111111', 'd3111111-1111-4111-8111-111111111304', 'REV-COMM-1', 'B01', 'B0100000004', 'Cliente', 1000, 180, 1180, 'DOP', current_date),
  ('d3111111-1111-4111-8111-111111111405', 'd3111111-1111-4111-8111-111111111111', 'd3111111-1111-4111-8111-111111111304', 'REV-COMM-2', 'B01', 'B0100000005', 'Cliente', 1000, 180, 1180, 'DOP', current_date);

insert into public.ecf_transmissions (id, dealer_id, invoice_id, encf, status)
values (
  'd3111111-1111-4111-8111-111111111502', 'd3111111-1111-4111-8111-111111111111',
  'd3111111-1111-4111-8111-111111111402', 'E310000000002', 'annulled'
);
insert into public.ecf_annulments (
  dealer_id, invoice_id, transmission_id, encf, ecf_type, reason,
  recipient_not_sent_confirmed, status, attempts, request_xml, request_sha256,
  response, response_received_at, response_sha256, sent_at, created_by
) values (
  'd3111111-1111-4111-8111-111111111111', 'd3111111-1111-4111-8111-111111111402',
  'd3111111-1111-4111-8111-111111111502', 'E310000000002', 'E31', 'ANECF de prueba',
  true, 'accepted', 1, '<ANECF/>', repeat('a', 64),
  '{"status":"accepted"}', now(), repeat('b', 64), now(), 'd3111111-1111-4111-8111-111111111112'
);

insert into public.ecf_adjustments (
  id, dealer_id, original_invoice_id, ecf_type, modification_code, reason, status, amount, itbis, total, currency, idempotency_key,
  applied_at, dgii_response, response_received_at, response_sha256
) values (
  'd3111111-1111-4111-8111-111111111501', 'd3111111-1111-4111-8111-111111111111',
  'd3111111-1111-4111-8111-111111111402', 'E34', '1', 'Nota de crédito total', 'accepted',
  1000, 180, 1180, 'DOP', 'invoice-void-total-credit-note', now(), '{"status":"accepted"}', now(), repeat('a', 64)
);

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_name, supplier_document_type, supplier_document_enc, supplier_document_hash, ncf,
  source_file_path, source_mime, issue_date, expense_type, currency, exchange_rate, amount_goods, itbis_facturado
) values (
  'd3111111-1111-4111-8111-111111111601', 'd3111111-1111-4111-8111-111111111111',
  'Proveedor', 1, 'test-enc-1', 'test-hash-1', 'B0100000006', 'dealer/606/void.pdf', 'application/pdf',
  current_date, 1, 'DOP', 1, 1000, 180
), (
  'd3111111-1111-4111-8111-111111111602', 'd3111111-1111-4111-8111-111111111111',
  'Proveedor', 1, 'test-enc-2', 'test-hash-2', 'B0100000007', 'dealer/606/paid.pdf', 'application/pdf',
  current_date, 1, 'DOP', 1, 1000, 180
);
insert into public.supplier_tax_document_payments (dealer_id, document_id, paid_at, amount_paid, payment_form)
values ('d3111111-1111-4111-8111-111111111111', 'd3111111-1111-4111-8111-111111111602', current_date, 100, 1);

insert into public.receivables (id, dealer_id, sale_order_id, principal, total, currency)
values ('d3111111-1111-4111-8111-111111111901', 'd3111111-1111-4111-8111-111111111111', 'd3111111-1111-4111-8111-111111111304', 1180, 1180, 'DOP');

insert into public.commissions (id, dealer_id, sale_order_id, amount, currency, status)
values ('d3111111-1111-4111-8111-111111111701', 'd3111111-1111-4111-8111-111111111111', 'd3111111-1111-4111-8111-111111111304', 50, 'DOP', 'pending');

select is((select status from public.journal_entries where source_type = 'invoice_revenue' and source_id = 'd3111111-1111-4111-8111-111111111401'), 'posted', 'own invoice revenue starts posted');
select is((select status from public.journal_entries where source_type = 'invoice_cost' and source_id = 'd3111111-1111-4111-8111-111111111401'), 'posted', 'own invoice cost starts posted');
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.cancel_invoice_transaction('d3111111-1111-4111-8111-111111111111', 'd3111111-1111-4111-8111-111111111401', null, 1::smallint, 'Prueba');
reset role;
select is((select status from public.journal_entries where source_type = 'invoice_revenue' and source_id = 'd3111111-1111-4111-8111-111111111401'), 'reversed', 'voiding reverses own invoice revenue');
select is((select status from public.journal_entries where source_type = 'invoice_revenue:reversal' and source_id = 'd3111111-1111-4111-8111-111111111401'), 'posted', 'revenue reversal is posted');
select is((select sum(l.credit - l.debit) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id where e.dealer_id = 'd3111111-1111-4111-8111-111111111111' and e.source_id = 'd3111111-1111-4111-8111-111111111401' and e.source_type in ('invoice_revenue','invoice_revenue:reversal') and l.account_id = 'd3111111-1111-4111-8111-111111111205'), 0::numeric, 'revenue net is zero');
select is((select status from public.journal_entries where source_type = 'invoice_cost' and source_id = 'd3111111-1111-4111-8111-111111111401'), 'reversed', 'voiding reverses own invoice cost');
select is((select status from public.journal_entries where source_type = 'invoice_cost:reversal' and source_id = 'd3111111-1111-4111-8111-111111111401'), 'posted', 'cost reversal is posted');
select is((select sum(l.debit - l.credit) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id where e.dealer_id = 'd3111111-1111-4111-8111-111111111111' and e.source_id = 'd3111111-1111-4111-8111-111111111401' and e.source_type in ('invoice_cost','invoice_cost:reversal') and l.account_id = 'd3111111-1111-4111-8111-111111111206'), 0::numeric, 'cost net is zero');

set local role service_role;
select public.cancel_invoice_transaction('d3111111-1111-4111-8111-111111111111', 'd3111111-1111-4111-8111-111111111402', null, 1::smallint, 'Prueba nota');
reset role;
select is((select status from public.journal_entries where source_type = 'credit_note' and source_id = 'd3111111-1111-4111-8111-111111111501'), 'reversed', 'active E34 note is also reversed');
select is((select status from public.journal_entries where source_type = 'credit_note:reversal' and source_id = 'd3111111-1111-4111-8111-111111111501'), 'posted', 'E34 reversal is posted');
select is((select sum(l.credit - l.debit) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id where e.dealer_id = 'd3111111-1111-4111-8111-111111111111' and e.source_id in ('d3111111-1111-4111-8111-111111111402','d3111111-1111-4111-8111-111111111501') and e.source_type in ('invoice_revenue','invoice_revenue:reversal','credit_note','credit_note:reversal') and l.account_id = 'd3111111-1111-4111-8111-111111111205'), 0::numeric, 'invoice and total credit note net to zero');

set local role service_role;
select public.void_supplier_tax_document('d3111111-1111-4111-8111-111111111601', 'd3111111-1111-4111-8111-111111111111', null, 'Prueba anulación');
reset role;
select is((select status from public.journal_entries where source_type = 'supplier_tax_document' and source_id = 'd3111111-1111-4111-8111-111111111601'), 'reversed', 'voiding 606 reverses purchase entry');
select is((select status from public.journal_entries where source_type = 'supplier_tax_document:reversal' and source_id = 'd3111111-1111-4111-8111-111111111601'), 'posted', 'purchase reversal is posted');

update public.accounting_periods set status = 'closed' where dealer_id = 'd3111111-1111-4111-8111-111111111111' and name = 'Reversal test';
set local role service_role;
select public.cancel_invoice_transaction('d3111111-1111-4111-8111-111111111111', 'd3111111-1111-4111-8111-111111111403', null, 1::smallint, 'Período cerrado');
reset role;
select is((select status from public.accounting_event_outbox where dealer_id = 'd3111111-1111-4111-8111-111111111111' and event_type = 'source_reversal' and source_type = 'invoice_revenue' and source_id = 'd3111111-1111-4111-8111-111111111403'), 'failed', 'closed-period reversal remains retryable');
select ok((select last_error is not null from public.accounting_event_outbox where dealer_id = 'd3111111-1111-4111-8111-111111111111' and event_type = 'source_reversal' and source_type = 'invoice_revenue' and source_id = 'd3111111-1111-4111-8111-111111111403'), 'closed-period failure records its cause');
update public.accounting_periods set status = 'open' where dealer_id = 'd3111111-1111-4111-8111-111111111111' and name = 'Reversal test';
set local role service_role;
select public.process_accounting_event((select id from public.accounting_event_outbox where dealer_id = 'd3111111-1111-4111-8111-111111111111' and event_type = 'source_reversal' and source_type = 'invoice_revenue' and source_id = 'd3111111-1111-4111-8111-111111111403'));
reset role;
select is((select status from public.accounting_event_outbox where dealer_id = 'd3111111-1111-4111-8111-111111111111' and event_type = 'source_reversal' and source_type = 'invoice_revenue' and source_id = 'd3111111-1111-4111-8111-111111111403'), 'processed', 'reversal completes after reopening and retrying');

select throws_ok(
  $$select public.void_supplier_tax_document('d3111111-1111-4111-8111-111111111602', 'd3111111-1111-4111-8111-111111111111', null, 'Prueba bloqueo')$$,
  '23514', 'No se puede anular el documento porque tiene pagos activos.',
  '606 with active payments remains blocked'
);
select is((select record_status from public.supplier_tax_documents where id = 'd3111111-1111-4111-8111-111111111602'), 'active', 'blocked 606 remains active');

select public.cancel_invoice_transaction('d3111111-1111-4111-8111-111111111111', 'd3111111-1111-4111-8111-111111111404', null, 1::smallint, 'Comisión compartida');
select is((select status from public.journal_entries where source_type = 'commission_accrued' and source_id = 'd3111111-1111-4111-8111-111111111701'), 'posted', 'one remaining invoice keeps accrued commission');
select is((select status from public.receivables where id = 'd3111111-1111-4111-8111-111111111901'), 'active', 'receivable survives while one invoice remains');
select public.cancel_invoice_transaction('d3111111-1111-4111-8111-111111111111', 'd3111111-1111-4111-8111-111111111405', null, 1::smallint, 'Última factura');
select is((select status from public.journal_entries where source_type = 'commission_accrued' and source_id = 'd3111111-1111-4111-8111-111111111701'), 'reversed', 'commission reverses when last invoice is voided');
select is((select status from public.journal_entries where source_type = 'commission_accrued:reversal' and source_id = 'd3111111-1111-4111-8111-111111111701'), 'posted', 'commission reversal is posted');

select * from finish();
rollback;
