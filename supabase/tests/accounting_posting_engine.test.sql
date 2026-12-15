create extension if not exists pgtap with schema extensions;

begin;
select plan(48);

insert into public.dealers (id, name, slug, status)
values ('b9444444-4444-4444-8444-000000000001', 'Posting A', 'posting-a', 'active');

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('b9444444-4444-4444-8444-000000000001', 1, 'active', 'Posting A', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.sale_orders (id, dealer_id, order_no, status)
values ('b9444444-4444-4444-8444-000000000051', 'b9444444-4444-4444-8444-000000000001', 'POST-A-1', 'confirmed');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('b9444444-4444-4444-8444-000000000101', 'b9444444-4444-4444-8444-000000000001', '1100', 'CxC', 'asset'),
  ('b9444444-4444-4444-8444-000000000102', 'b9444444-4444-4444-8444-000000000001', '1200', 'Inventario', 'asset'),
  ('b9444444-4444-4444-8444-000000000103', 'b9444444-4444-4444-8444-000000000001', '2100', 'CxP', 'liability'),
  ('b9444444-4444-4444-8444-000000000104', 'b9444444-4444-4444-8444-000000000001', '2200', 'ITBIS por pagar', 'liability'),
  ('b9444444-4444-4444-8444-000000000105', 'b9444444-4444-4444-8444-000000000001', '4100', 'Ingresos', 'income'),
  ('b9444444-4444-4444-8444-000000000106', 'b9444444-4444-4444-8444-000000000001', '5100', 'Costo de venta', 'expense'),
  ('b9444444-4444-4444-8444-000000000107', 'b9444444-4444-4444-8444-000000000001', '1100-B', 'Banco', 'asset'),
  ('b9444444-4444-4444-8444-000000000108', 'b9444444-4444-4444-8444-000000000001', '6100', 'Gasto comisión', 'expense'),
  ('b9444444-4444-4444-8444-000000000109', 'b9444444-4444-4444-8444-000000000001', '2300', 'Comisión por pagar', 'liability'),
  ('b9444444-4444-4444-8444-000000000110', 'b9444444-4444-4444-8444-000000000001', '1300', 'ITBIS adelantado', 'asset'),
  ('b9444444-4444-4444-8444-000000000111', 'b9444444-4444-4444-8444-000000000001', '2400', 'Retenciones por pagar', 'liability'),
  ('b9444444-4444-4444-8444-000000000112', 'b9444444-4444-4444-8444-000000000001', '1100-C', 'Caja', 'asset'),
  ('b9444444-4444-4444-8444-000000000113', 'b9444444-4444-4444-8444-000000000001', '4200', 'Ingresos por interés', 'income');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'b9444444-4444-4444-8444-000000000011',
  'authenticated', 'authenticated', 'posting-fin@example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Posting Fin"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'b9444444-4444-4444-8444-000000000001', role = 'finance'
where id = 'b9444444-4444-4444-8444-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.bank_accounts (id, dealer_id, name, currency)
values ('b9444444-4444-4444-8444-000000000701', 'b9444444-4444-4444-8444-000000000001', 'Banco Posting', 'DOP');
insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, open_at)
values ('b9444444-4444-4444-8444-000000000702', 'b9444444-4444-4444-8444-000000000001', 'Caja Posting', 'DOP', 5000, 5000, now());

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('b9444444-4444-4444-8444-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
values
  ('b9444444-4444-4444-8444-000000000001', 'sale_credit', 'accounts_receivable', 'b9444444-4444-4444-8444-000000000101'),
  ('b9444444-4444-4444-8444-000000000001', 'sale_credit', 'sales_revenue', 'b9444444-4444-4444-8444-000000000105'),
  ('b9444444-4444-4444-8444-000000000001', 'sale_credit', 'tax_payable', 'b9444444-4444-4444-8444-000000000104'),
  ('b9444444-4444-4444-8444-000000000001', 'sale_cash', 'cash', 'b9444444-4444-4444-8444-000000000112'),
  ('b9444444-4444-4444-8444-000000000001', 'sale_cash', 'bank', 'b9444444-4444-4444-8444-000000000107'),
  ('b9444444-4444-4444-8444-000000000001', 'sale_cash', 'sales_revenue', 'b9444444-4444-4444-8444-000000000105'),
  ('b9444444-4444-4444-8444-000000000001', 'sale_cash', 'tax_payable', 'b9444444-4444-4444-8444-000000000104'),
  ('b9444444-4444-4444-8444-000000000001', 'cost_of_sale', 'cost_of_sales', 'b9444444-4444-4444-8444-000000000106'),
  ('b9444444-4444-4444-8444-000000000001', 'cost_of_sale', 'inventory', 'b9444444-4444-4444-8444-000000000102'),
  ('b9444444-4444-4444-8444-000000000001', 'customer_collection', 'bank', 'b9444444-4444-4444-8444-000000000107'),
  ('b9444444-4444-4444-8444-000000000001', 'customer_collection', 'tax_receivable', 'b9444444-4444-4444-8444-000000000110'),
  ('b9444444-4444-4444-8444-000000000001', 'customer_collection', 'accounts_receivable', 'b9444444-4444-4444-8444-000000000101'),
  ('b9444444-4444-4444-8444-000000000001', 'purchase_credit', 'inventory', 'b9444444-4444-4444-8444-000000000102'),
  ('b9444444-4444-4444-8444-000000000001', 'purchase_credit', 'tax_receivable', 'b9444444-4444-4444-8444-000000000110'),
  ('b9444444-4444-4444-8444-000000000001', 'purchase_credit', 'accounts_payable', 'b9444444-4444-4444-8444-000000000103'),
  ('b9444444-4444-4444-8444-000000000001', 'supplier_payment_withholding', 'accounts_payable', 'b9444444-4444-4444-8444-000000000103'),
  ('b9444444-4444-4444-8444-000000000001', 'supplier_payment_withholding', 'bank', 'b9444444-4444-4444-8444-000000000107'),
  ('b9444444-4444-4444-8444-000000000001', 'supplier_payment_withholding', 'withholding_payable', 'b9444444-4444-4444-8444-000000000111'),
  ('b9444444-4444-4444-8444-000000000001', 'commission_accrued', 'commission_expense', 'b9444444-4444-4444-8444-000000000108'),
  ('b9444444-4444-4444-8444-000000000001', 'commission_accrued', 'commission_payable', 'b9444444-4444-4444-8444-000000000109'),
  ('b9444444-4444-4444-8444-000000000001', 'commission_paid', 'commission_payable', 'b9444444-4444-4444-8444-000000000109'),
  ('b9444444-4444-4444-8444-000000000001', 'commission_paid', 'cash', 'b9444444-4444-4444-8444-000000000112'),
  ('b9444444-4444-4444-8444-000000000001', 'transfer', 'bank', 'b9444444-4444-4444-8444-000000000107'),
  ('b9444444-4444-4444-8444-000000000001', 'transfer', 'cash', 'b9444444-4444-4444-8444-000000000112'),
  ('b9444444-4444-4444-8444-000000000001', 'credit_note', 'sales_revenue', 'b9444444-4444-4444-8444-000000000105'),
  ('b9444444-4444-4444-8444-000000000001', 'credit_note', 'tax_payable', 'b9444444-4444-4444-8444-000000000104'),
  ('b9444444-4444-4444-8444-000000000001', 'credit_note', 'accounts_receivable', 'b9444444-4444-4444-8444-000000000101');

select has_column('public', 'accounting_posting_rules', 'side', 'rules keep the posting side');

insert into public.invoices (
  id, dealer_id, invoice_no, ncf_type, ncf, customer_name,
  subtotal, itbis, total, currency, issue_date
) values (
  'b9444444-4444-4444-8444-000000000201', 'b9444444-4444-4444-8444-000000000001',
  'POST-INV-1', 'B01', 'B0100000001', 'Cliente Posting',
  1000, 180, 1180, 'DOP', '2026-11-11'
);

select is(
  (select status from public.journal_entries where source_type = 'invoice_revenue' and source_id = 'b9444444-4444-4444-8444-000000000201'),
  'posted',
  'invoice trigger posts the revenue entry'
);
select is(
  (select count(*) from public.journal_lines l
   join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
   where e.source_type = 'invoice_revenue' and e.source_id = 'b9444444-4444-4444-8444-000000000201'),
  3::bigint,
  'revenue entry has receivable, revenue and tax lines'
);

insert into public.sale_profitability (
  dealer_id, sale_order_id, invoice_id, sale_kind, sale_price, sale_currency,
  revenue_amount, cost_amount, margin_amount, cost_status, recognized_at
) values (
  'b9444444-4444-4444-8444-000000000001', 'b9444444-4444-4444-8444-000000000051',
  'b9444444-4444-4444-8444-000000000201', 'own', 1000, 'DOP',
  1000, 800, 200, 'validated', '2026-11-11'
);

select is(
  (select status from public.journal_entries where source_type = 'invoice_cost' and source_id = 'b9444444-4444-4444-8444-000000000201'),
  'posted',
  'profitability trigger posts the cost entry'
);
select is(
  (select count(*) from public.journal_entries where source_type = 'invoice_cost' and source_id = 'b9444444-4444-4444-8444-000000000201'),
  1::bigint,
  'invoice and profitability do not duplicate the cost entry'
);

insert into public.receivables (id, dealer_id, sale_order_id, principal, total, currency)
values ('b9444444-4444-4444-8444-000000000301', 'b9444444-4444-4444-8444-000000000001', 'b9444444-4444-4444-8444-000000000051', 500, 500, 'DOP');

insert into public.payments (id, dealer_id, receivable_id, amount, currency, method, date)
values ('b9444444-4444-4444-8444-000000000401', 'b9444444-4444-4444-8444-000000000001', 'b9444444-4444-4444-8444-000000000301', 500, 'DOP', 'transfer', '2026-11-11');

select is(
  (select status from public.journal_entries where source_type = 'payment_collection' and source_id = 'b9444444-4444-4444-8444-000000000401'),
  'posted',
  'payment trigger posts the collection entry'
);

update public.payments
set record_status = 'voided', void_reason = 'Anulación sintética', voided_at = now()
where id = 'b9444444-4444-4444-8444-000000000401';
select is(
  (select status from public.journal_entries where source_type = 'payment_collection' and source_id = 'b9444444-4444-4444-8444-000000000401'),
  'reversed',
  'voiding a payment reverses its original entry'
);
select is(
  (select status from public.journal_entries where source_type = 'payment_collection:reversal' and source_id = 'b9444444-4444-4444-8444-000000000401'),
  'posted',
  'voiding a payment posts a compensating entry'
);

insert into public.sale_orders (id, dealer_id, order_no, status, sale_type, exchange_rate)
values
  ('b9444444-4444-4444-8444-000000000055', 'b9444444-4444-4444-8444-000000000001', 'POST-USD-1', 'confirmed', 'financed', 58.5),
  ('b9444444-4444-4444-8444-000000000056', 'b9444444-4444-4444-8444-000000000001', 'POST-USD-NORATE', 'confirmed', 'financed', null);

insert into public.invoices (
  id, dealer_id, invoice_no, order_id, ncf_type, ncf, customer_name,
  subtotal, itbis, total, currency, issue_date
) values
  ('b9444444-4444-4444-8444-000000000205', 'b9444444-4444-4444-8444-000000000001', 'POST-USD-INV', 'b9444444-4444-4444-8444-000000000055', 'B01', 'B0100000005', 'Cliente USD', 1000, 180, 1180, 'USD', '2026-11-11'),
  ('b9444444-4444-4444-8444-000000000206', 'b9444444-4444-4444-8444-000000000001', 'POST-USD-NORATE-INV', 'b9444444-4444-4444-8444-000000000056', 'B01', 'B0100000006', 'Cliente USD sin tasa', 1000, 180, 1180, 'USD', '2026-11-11');

select is(
  (select status from public.journal_entries where source_type = 'invoice_revenue' and source_id = 'b9444444-4444-4444-8444-000000000205'),
  'posted',
  'USD invoice posts with the historical sale rate'
);
select is(
  (select sum(base_debit) from public.journal_lines l
   join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
   where e.source_type = 'invoice_revenue' and e.source_id = 'b9444444-4444-4444-8444-000000000205'
     and l.account_id = 'b9444444-4444-4444-8444-000000000101'),
  69030::numeric,
  'USD receivable base uses the historical rate'
);
select is(
  (select distinct exchange_rate from public.journal_lines l
   join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
   where e.source_type = 'invoice_revenue' and e.source_id = 'b9444444-4444-4444-8444-000000000205'),
  58.5::numeric,
  'the journal keeps the USD exchange rate'
);
select is(
  (select status from public.accounting_event_outbox where source_type = 'invoice_revenue' and source_id = 'b9444444-4444-4444-8444-000000000206'),
  'failed',
  'a USD invoice without rate is queued as failed without aborting the invoice'
);

insert into public.sale_orders (id, dealer_id, order_no, status, sale_type, down_payment)
values ('b9444444-4444-4444-8444-000000000057', 'b9444444-4444-4444-8444-000000000001', 'POST-CASH-TRANSFER', 'confirmed', 'cash', 1180);
insert into public.payments (id, dealer_id, sale_order_id, amount, currency, method, date)
values ('b9444444-4444-4444-8444-000000000405', 'b9444444-4444-4444-8444-000000000001', 'b9444444-4444-4444-8444-000000000057', 1180, 'DOP', 'transfer', '2026-11-11');
insert into public.invoices (
  id, dealer_id, invoice_no, order_id, ncf_type, ncf, customer_name,
  subtotal, itbis, total, currency, issue_date
) values (
  'b9444444-4444-4444-8444-000000000208', 'b9444444-4444-4444-8444-000000000001',
  'POST-CASH-TRANSFER-INV', 'b9444444-4444-4444-8444-000000000057', 'B01', 'B0100000008', 'Cliente Contado Transferencia', 1000, 180, 1180, 'DOP', '2026-11-11'
);
select is(
  (select sum(debit) from public.journal_lines l
   join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
   where e.source_type = 'invoice_revenue' and e.source_id = 'b9444444-4444-4444-8444-000000000208'
     and l.account_id = 'b9444444-4444-4444-8444-000000000107'),
  1180::numeric,
  'a cash sale paid by transfer debits the bank, not generic cash'
);

insert into public.payments (id, dealer_id, receivable_id, amount, itbis_retained, currency, method, date)
values ('b9444444-4444-4444-8444-000000000404', 'b9444444-4444-4444-8444-000000000001', 'b9444444-4444-4444-8444-000000000301', 200, 36, 'DOP', 'transfer', '2026-11-11');
select is(
  (select status from public.journal_entries where source_type = 'payment_collection' and source_id = 'b9444444-4444-4444-8444-000000000404'),
  'posted',
  'a partial collection with ITBIS withheld posts'
);
select is(
  (select sum(debit) from public.journal_lines l
   join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
   where e.source_type = 'payment_collection' and e.source_id = 'b9444444-4444-4444-8444-000000000404'
     and l.account_id = 'b9444444-4444-4444-8444-000000000107'),
  200::numeric,
  'the partial collection debits the bank for the cash received'
);
select is(
  (select sum(debit) from public.journal_lines l
   join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
   where e.source_type = 'payment_collection' and e.source_id = 'b9444444-4444-4444-8444-000000000404'
     and l.account_id = 'b9444444-4444-4444-8444-000000000110'),
  36::numeric,
  'the withheld ITBIS is debited to the tax receivable'
);
select is(
  (select sum(credit) from public.journal_lines l
   join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
   where e.source_type = 'payment_collection' and e.source_id = 'b9444444-4444-4444-8444-000000000404'
     and l.account_id = 'b9444444-4444-4444-8444-000000000101'),
  236::numeric,
  'the receivable is credited for cash plus withheld ITBIS'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into public.sale_orders (id, dealer_id, order_no, status, sale_type, down_payment)
values
  ('b9444444-4444-4444-8444-000000000052', 'b9444444-4444-4444-8444-000000000001', 'POST-CASH-1', 'confirmed', 'cash', 1180),
  ('b9444444-4444-4444-8444-000000000053', 'b9444444-4444-4444-8444-000000000001', 'POST-CONS-1', 'confirmed', 'financed', 0);

insert into public.payments (id, dealer_id, sale_order_id, amount, currency, method, date)
values ('b9444444-4444-4444-8444-000000000402', 'b9444444-4444-4444-8444-000000000001', 'b9444444-4444-4444-8444-000000000052', 1180, 'DOP', 'cash', '2026-11-11');

insert into public.invoices (
  id, dealer_id, invoice_no, order_id, ncf_type, ncf, customer_name,
  subtotal, itbis, total, currency, issue_date
) values
  ('b9444444-4444-4444-8444-000000000203', 'b9444444-4444-4444-8444-000000000001', 'POST-CASH-INV', 'b9444444-4444-4444-8444-000000000052', 'B01', 'B0100000003', 'Cliente Contado', 1000, 180, 1180, 'DOP', '2026-11-11'),
  ('b9444444-4444-4444-8444-000000000204', 'b9444444-4444-4444-8444-000000000001', 'POST-CONS-INV', 'b9444444-4444-4444-8444-000000000053', 'B01', 'B0100000004', 'Cliente Consignación', 1000, 180, 1180, 'DOP', '2026-11-11');

select is(
  (select status from public.journal_entries where source_type = 'invoice_revenue' and source_id = 'b9444444-4444-4444-8444-000000000203'),
  'posted',
  'cash invoice posts a sale_cash entry'
);
select is(
  (select sum(debit) from public.journal_lines l
   join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
   where e.source_type = 'invoice_revenue' and e.source_id = 'b9444444-4444-4444-8444-000000000203' and l.account_id = 'b9444444-4444-4444-8444-000000000112'),
  1180::numeric,
  'cash invoice debits the cash account once'
);
select is(
  (select count(*) from public.journal_entries where source_type = 'payment_collection' and source_id = 'b9444444-4444-4444-8444-000000000402'),
  0::bigint,
  'cash initial payment does not duplicate the cash movement'
);

update public.sale_profitability
set sale_kind = 'consignment', revenue_amount = 1000, cost_amount = 500,
    margin_amount = 0, owner_amount = 950, commission_amount = 50, cost_status = 'validated'
where dealer_id = 'b9444444-4444-4444-8444-000000000001' and invoice_id = 'b9444444-4444-4444-8444-000000000204';
select is(
  (select count(*) from public.journal_entries where source_type = 'invoice_cost' and source_id = 'b9444444-4444-4444-8444-000000000204'),
  0::bigint,
  'consignment does not generate own inventory/cost'
);

insert into public.sale_orders (id, dealer_id, order_no, status, sale_type, down_payment)
values ('b9444444-4444-4444-8444-000000000054', 'b9444444-4444-4444-8444-000000000001', 'POST-FIN-1', 'confirmed', 'financed', 200);
insert into public.payments (id, dealer_id, sale_order_id, amount, currency, method, date)
values ('b9444444-4444-4444-8444-000000000403', 'b9444444-4444-4444-8444-000000000001', 'b9444444-4444-4444-8444-000000000054', 200, 'DOP', 'transfer', '2026-11-11');
select is(
  (select status from public.journal_entries where source_type = 'payment_collection' and source_id = 'b9444444-4444-4444-8444-000000000403'),
  'posted',
  'financed initial payment posts a collection entry'
);
select is(
  (select sum(debit) from public.journal_lines l
   join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
   where e.source_type = 'payment_collection' and e.source_id = 'b9444444-4444-4444-8444-000000000403' and l.account_id = 'b9444444-4444-4444-8444-000000000107'),
  200::numeric,
  'financed initial payment debits the bank account'
);

select lives_ok(
  $$select public.enqueue_accounting_event(
    'b9444444-4444-4444-8444-000000000001', 'sale_credit', 'manual_sale', 'b9444444-4444-4444-8444-000000000501',
    '2026-11-11', 'Venta manual', '{"accounts_receivable":100,"sales_revenue":100}'::jsonb, 'DOP', 1, '{}'::jsonb
  )$$,
  'a service-role event can be queued'
);
select lives_ok(
  $$select public.process_accounting_event((select id from public.accounting_event_outbox where source_type = 'manual_sale' and source_id = 'b9444444-4444-4444-8444-000000000501'))$$,
  'queued event posts and returns its journal entry'
);
select is(
  (select count(*) from public.journal_entries where source_type = 'manual_sale' and source_id = 'b9444444-4444-4444-8444-000000000501'),
  1::bigint,
  'the queued event creates one journal entry'
);

select lives_ok(
  $$select public.enqueue_accounting_event(
    'b9444444-4444-4444-8444-000000000001', 'interest_income', 'manual_interest', 'b9444444-4444-4444-8444-000000000502',
    '2026-11-11', 'Interés sin reglas', '{"accounts_receivable":50,"interest_income":50}'::jsonb, 'DOP', 1, '{}'::jsonb
  )$$,
  'an event without rules is queued instead of losing the operation'
);
select is(
  public.process_accounting_event((select id from public.accounting_event_outbox where source_type = 'manual_interest' and source_id = 'b9444444-4444-4444-8444-000000000502')),
  null::uuid,
  'the missing-rule event stays failed'
);
select is(
  (select status from public.accounting_event_outbox where source_type = 'manual_interest' and source_id = 'b9444444-4444-4444-8444-000000000502'),
  'failed',
  'the failed outbox row is visible'
);

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
values
  ('b9444444-4444-4444-8444-000000000001', 'interest_income', 'accounts_receivable', 'b9444444-4444-4444-8444-000000000101'),
  ('b9444444-4444-4444-8444-000000000001', 'interest_income', 'interest_income', 'b9444444-4444-4444-8444-000000000113');

select lives_ok(
  $$select public.process_accounting_event((select id from public.accounting_event_outbox where source_type = 'manual_interest' and source_id = 'b9444444-4444-4444-8444-000000000502'))$$,
  'a failed event can be recovered after adding its rules'
);

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, source_file_path, source_mime,
  issue_date, expense_type, currency, exchange_rate, amount_goods, itbis_facturado
) values (
  'b9444444-4444-4444-8444-000000000601', 'b9444444-4444-4444-8444-000000000001',
  'Proveedor Posting', 1, 'test-enc', 'test-hash', 'B0100000002',
  'dealer/606/posting.pdf', 'application/pdf', '2026-11-11', 1, 'DOP', 1, 1000, 180
);
select is(
  (select status from public.journal_entries where source_type = 'supplier_tax_document' and source_id = 'b9444444-4444-4444-8444-000000000601'),
  'posted',
  'purchase trigger posts the purchase entry'
);
select is(
  (select count(*) from public.journal_lines l
   join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
   where e.source_type = 'supplier_tax_document' and e.source_id = 'b9444444-4444-4444-8444-000000000601'),
  3::bigint,
  'purchase entry has inventory, tax and payable lines'
);

insert into public.suppliers (id, dealer_id, name)
values ('b9444444-4444-4444-8444-000000000609', 'b9444444-4444-4444-8444-000000000001', 'Proveedor con PO');
insert into public.purchase_orders (id, dealer_id, po_no, supplier_id)
values ('b9444444-4444-4444-8444-000000000610', 'b9444444-4444-4444-8444-000000000001', 'PO-POST-1', 'b9444444-4444-4444-8444-000000000609');
insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, purchase_order_id, supplier_name, supplier_document_type,
  supplier_document_enc, supplier_document_hash, ncf, source_file_path, source_mime,
  issue_date, expense_type, currency, exchange_rate, amount_goods, itbis_facturado
) values (
  'b9444444-4444-4444-8444-000000000611', 'b9444444-4444-4444-8444-000000000001',
  'b9444444-4444-4444-8444-000000000609', 'b9444444-4444-4444-8444-000000000610',
  'Proveedor con PO', 1, 'test-enc', 'test-hash', 'B0100000007',
  'dealer/606/posting-po.pdf', 'application/pdf', '2026-11-11', 1, 'DOP', 1, 1000, 180
);
select is(
  (select count(*) from public.accounting_event_outbox where source_type = 'supplier_tax_document' and source_id = 'b9444444-4444-4444-8444-000000000611'),
  1::bigint,
  'a purchase linked to a purchase order also posts its purchase_credit event'
);

insert into public.supplier_tax_document_payments (
  id, dealer_id, document_id, paid_at, amount_paid, payment_form,
  exchange_rate, itbis_retained, isr_retention_type, isr_retained
) values (
  'b9444444-4444-4444-8444-000000000602', 'b9444444-4444-4444-8444-000000000001',
  'b9444444-4444-4444-8444-000000000601', '2026-11-11', 500, 1, 1, 90, 1, 10
);
select is(
  (select status from public.journal_entries where source_type = 'supplier_tax_payment' and source_id = 'b9444444-4444-4444-8444-000000000602'),
  'posted',
  'supplier payment trigger posts the payment and withholding entry'
);

insert into public.commissions (id, dealer_id, sale_order_id, amount, currency, status)
values ('b9444444-4444-4444-8444-000000000603', 'b9444444-4444-4444-8444-000000000001', 'b9444444-4444-4444-8444-000000000051', 50, 'DOP', 'pending');
select is(
  (select status from public.journal_entries where source_type = 'commission_accrued' and source_id = 'b9444444-4444-4444-8444-000000000603'),
  'posted',
  'commission accrual trigger posts the expense'
);
set local role service_role;
select public.pay_commission(
  'b9444444-4444-4444-8444-000000000001',
  'b9444444-4444-4444-8444-000000000011',
  'b9444444-4444-4444-8444-000000000603',
  '2026-11-11',
  'cash',
  'b9444444-4444-4444-8444-000000000702'
);
reset role;
select is(
  (select status from public.journal_entries where source_type = 'commission_paid' and source_id = 'b9444444-4444-4444-8444-000000000603'),
  'posted',
  'commission payment trigger posts the settlement'
);

select is(
  (select count(*) from public.journal_lines where dealer_id = 'b9444444-4444-4444-8444-000000000001' and account_id = 'b9444444-4444-4444-8444-000000000108'),
  1::bigint,
  'accrued and paid commission do not duplicate the expense'
);

insert into public.invoices (
  id, dealer_id, invoice_no, ncf_type, ncf, customer_name,
  subtotal, itbis, total, currency, issue_date
) values (
  'b9444444-4444-4444-8444-000000000207', 'b9444444-4444-4444-8444-000000000001',
  'POST-ECF-1', 'B01', 'E310000000001', 'Cliente e-CF', 1000, 180, 1180, 'DOP', '2026-11-11'
);

insert into public.ecf_adjustments (
  id, dealer_id, original_invoice_id, ecf_type, modification_code, reason,
  status, amount, itbis, total, currency, idempotency_key, applied_at,
  dgii_response, response_received_at, response_sha256
) values (
  'b9444444-4444-4444-8444-000000000608', 'b9444444-4444-4444-8444-000000000001',
  'b9444444-4444-4444-8444-000000000207', 'E34', '1', 'Nota de crédito sintética',
  'accepted', 100, 18, 118, 'DOP', 'posting-credit-note-0001', now(),
  '{"status":"accepted"}'::jsonb, now(), repeat('a', 64)
);
select is(
  (select status from public.journal_entries where source_type = 'credit_note' and source_id = 'b9444444-4444-4444-8444-000000000608'),
  'posted',
  'an accepted E34 note posts a credit note entry'
);
select is(
  (select count(*) from public.journal_lines l
   join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
   where e.source_type = 'credit_note' and e.source_id = 'b9444444-4444-4444-8444-000000000608'),
  3::bigint,
  'the credit note has revenue, tax and receivable lines'
);
select is(
  (select sum(credit) from public.journal_lines l
   join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
   where e.source_type = 'credit_note' and e.source_id = 'b9444444-4444-4444-8444-000000000608'
     and l.account_id = 'b9444444-4444-4444-8444-000000000101'),
  118::numeric,
  'the credit note reduces the receivable by its total'
);

select lives_ok(
  $$select public.process_accounting_event(public.enqueue_accounting_event(
    'b9444444-4444-4444-8444-000000000001', 'transfer', 'manual_transfer', 'b9444444-4444-4444-8444-000000000604',
    '2026-11-11', 'Transferencia sintética', '{"bank":100,"cash":100}'::jsonb, 'DOP', 1, '{}'::jsonb
  ))$$,
  'transfer event posts without revenue or expense'
);
select is(
  (select count(*) from public.journal_lines l
   join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
   where e.source_type = 'manual_transfer' and e.source_id = 'b9444444-4444-4444-8444-000000000604'
     and l.account_id in ('b9444444-4444-4444-8444-000000000105', 'b9444444-4444-4444-8444-000000000106', 'b9444444-4444-4444-8444-000000000108')),
  0::bigint,
  'transfer lines touch only cash and bank'
);

select lives_ok(
  $$select public.process_accounting_event(public.enqueue_accounting_event(
    'b9444444-4444-4444-8444-000000000001', 'sale_credit', 'out_of_period', 'b9444444-4444-4444-8444-000000000605',
    '2027-01-01', 'Venta fuera de período', '{"accounts_receivable":100,"sales_revenue":100}'::jsonb, 'DOP', 1, '{}'::jsonb
  ))$$,
  'an event outside an open period is queued without aborting the caller'
);
select is(
  (select status from public.accounting_event_outbox where source_type = 'out_of_period' and source_id = 'b9444444-4444-4444-8444-000000000605'),
  'failed',
  'the out-of-period event remains visible as failed'
);

select public.enqueue_accounting_event(
  'b9444444-4444-4444-8444-000000000001', 'consignment_sale', 'manual_retry', 'b9444444-4444-4444-8444-000000000612',
  '2026-11-11', 'Consignación sin reglas', '{"accounts_receivable":100,"consignment_payable":90,"commission_income":10}'::jsonb, 'DOP', 1, '{}'::jsonb
);
select public.process_accounting_event((select id from public.accounting_event_outbox where source_type = 'manual_retry' and source_id = 'b9444444-4444-4444-8444-000000000612'));
insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
values
  ('b9444444-4444-4444-8444-000000000001', 'consignment_sale', 'accounts_receivable', 'b9444444-4444-4444-8444-000000000101'),
  ('b9444444-4444-4444-8444-000000000001', 'consignment_sale', 'consignment_payable', 'b9444444-4444-4444-8444-000000000103'),
  ('b9444444-4444-4444-8444-000000000001', 'consignment_sale', 'commission_income', 'b9444444-4444-4444-8444-000000000105');
select public.retry_accounting_event((select id from public.accounting_event_outbox where source_type = 'manual_retry' and source_id = 'b9444444-4444-4444-8444-000000000612'));
select public.process_accounting_event((select id from public.accounting_event_outbox where source_type = 'manual_retry' and source_id = 'b9444444-4444-4444-8444-000000000612'));
select is(
  (select status from public.accounting_event_outbox where source_type = 'manual_retry' and source_id = 'b9444444-4444-4444-8444-000000000612'),
  'processed',
  'retry_accounting_event re-queues a failed event for recovery'
);

reset role;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"b9444444-4444-4444-8444-000000000011"}', true);
set local role authenticated;
select throws_ok(
  $$select public.post_accounting_event(
    'b9444444-4444-4444-8444-000000000001', null, 'sale_credit', 'direct', 'b9444444-4444-4444-8444-000000000606',
    '2026-11-11', 'Evento directo', '{"accounts_receivable":100,"sales_revenue":100}'::jsonb, 'DOP', 1, '{}'::jsonb
  )$$,
  '42501', null,
  'authenticated cannot post an accounting event directly'
);
select throws_ok(
  $$select public.process_accounting_event('b9444444-4444-4444-8444-000000000607')$$,
  '42501', null,
  'authenticated cannot process another dealer outbox event'
);
select throws_ok(
  $$select public.close_accounting_year(
    'b9444444-4444-4444-8444-000000000001', 2026, 'b9444444-4444-4444-8444-000000000101',
    'Cierre ajeno', null, true
  )$$,
  '42501', null,
  'authenticated cannot close another dealer accounting year'
);

select * from finish();
rollback;
