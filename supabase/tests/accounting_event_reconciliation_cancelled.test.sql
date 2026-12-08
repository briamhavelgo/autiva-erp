create extension if not exists pgtap with schema extensions;

begin;
select plan(8);

-- Conciliación de eventos: una factura cancelada con sus asientos reversados no debe
-- listarse como «missing»; si el reverso quedó pendiente (período cerrado) debe verse
-- como diferencia, no como conciliada.

insert into public.dealers (id, name, slug, status)
values ('e7111111-1111-4111-8111-111111111111', 'Event reconciliation', 'event-reconciliation-test', 'active');
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'e7111111-1111-4111-8111-111111111112',
  'authenticated', 'authenticated', 'event-reconciliation@example.test', '', now(),
  '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}',
  '{"full_name":"Event reconciliation test"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'e7111111-1111-4111-8111-111111111111', role = 'finance'
where id = 'e7111111-1111-4111-8111-111111111112';
insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name,
   effective_from, approved_at, approver_name, approver_function, evidence_reference)
values
  ('e7111111-1111-4111-8111-111111111111', 1, 'active', 'Event reconciliation', '000000001',
   'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('e7111111-1111-4111-8111-111111111201', 'e7111111-1111-4111-8111-111111111111', '1100', 'CxC', 'asset'),
  ('e7111111-1111-4111-8111-111111111202', 'e7111111-1111-4111-8111-111111111111', '1200', 'Inventario', 'asset'),
  ('e7111111-1111-4111-8111-111111111203', 'e7111111-1111-4111-8111-111111111111', '2100', 'CxP', 'liability'),
  ('e7111111-1111-4111-8111-111111111204', 'e7111111-1111-4111-8111-111111111111', '2200', 'ITBIS por pagar', 'liability'),
  ('e7111111-1111-4111-8111-111111111205', 'e7111111-1111-4111-8111-111111111111', '4100', 'Ingresos', 'income'),
  ('e7111111-1111-4111-8111-111111111206', 'e7111111-1111-4111-8111-111111111111', '5100', 'Costo de venta', 'expense'),
  ('e7111111-1111-4111-8111-111111111207', 'e7111111-1111-4111-8111-111111111111', '6100', 'Gasto comisión', 'expense'),
  ('e7111111-1111-4111-8111-111111111208', 'e7111111-1111-4111-8111-111111111111', '2300', 'Comisión por pagar', 'liability'),
  ('e7111111-1111-4111-8111-111111111209', 'e7111111-1111-4111-8111-111111111111', '1300', 'ITBIS adelantado', 'asset');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('e7111111-1111-4111-8111-111111111111', 'Reconciliation test', current_date - 365, current_date + 365, 'open');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
values
  ('e7111111-1111-4111-8111-111111111111', 'sale_credit', 'accounts_receivable', 'e7111111-1111-4111-8111-111111111201'),
  ('e7111111-1111-4111-8111-111111111111', 'sale_credit', 'sales_revenue', 'e7111111-1111-4111-8111-111111111205'),
  ('e7111111-1111-4111-8111-111111111111', 'sale_credit', 'tax_payable', 'e7111111-1111-4111-8111-111111111204'),
  ('e7111111-1111-4111-8111-111111111111', 'cost_of_sale', 'cost_of_sales', 'e7111111-1111-4111-8111-111111111206'),
  ('e7111111-1111-4111-8111-111111111111', 'cost_of_sale', 'inventory', 'e7111111-1111-4111-8111-111111111202'),
  ('e7111111-1111-4111-8111-111111111111', 'credit_note', 'sales_revenue', 'e7111111-1111-4111-8111-111111111205'),
  ('e7111111-1111-4111-8111-111111111111', 'credit_note', 'tax_payable', 'e7111111-1111-4111-8111-111111111204'),
  ('e7111111-1111-4111-8111-111111111111', 'credit_note', 'accounts_receivable', 'e7111111-1111-4111-8111-111111111201'),
  ('e7111111-1111-4111-8111-111111111111', 'purchase_credit', 'inventory', 'e7111111-1111-4111-8111-111111111202'),
  ('e7111111-1111-4111-8111-111111111111', 'purchase_credit', 'tax_receivable', 'e7111111-1111-4111-8111-111111111209'),
  ('e7111111-1111-4111-8111-111111111111', 'purchase_credit', 'accounts_payable', 'e7111111-1111-4111-8111-111111111203'),
  ('e7111111-1111-4111-8111-111111111111', 'commission_accrued', 'commission_expense', 'e7111111-1111-4111-8111-111111111207'),
  ('e7111111-1111-4111-8111-111111111111', 'commission_accrued', 'commission_payable', 'e7111111-1111-4111-8111-111111111208');

insert into public.vehicles (
  id, dealer_id, stock_no, vin, make, model, status, source, purchase_price, purchase_currency
) values (
  'e7111111-1111-4111-8111-111111111801', 'e7111111-1111-4111-8111-111111111111',
  'REC-OWN', 'RECOWN00000000001', 'Toyota', 'Corolla', 'reserved', 'purchase', 800, 'DOP'
);
insert into public.vehicle_cost_components (
  dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization, validation_status
) values (
  'e7111111-1111-4111-8111-111111111111', 'e7111111-1111-4111-8111-111111111801',
  'purchase', 800, 'DOP', 800, 'capitalize', 'validated'
);

insert into public.sale_orders (id, dealer_id, order_no, status, vehicle_id, sale_price, sale_currency)
values ('e7111111-1111-4111-8111-111111111301', 'e7111111-1111-4111-8111-111111111111', 'REC-OWN', 'confirmed', 'e7111111-1111-4111-8111-111111111801', 1000, 'DOP');
insert into public.sale_orders (id, dealer_id, order_no, status)
values
  ('e7111111-1111-4111-8111-111111111302', 'e7111111-1111-4111-8111-111111111111', 'REC-LIVE', 'confirmed'),
  ('e7111111-1111-4111-8111-111111111303', 'e7111111-1111-4111-8111-111111111111', 'REC-CLOSED', 'confirmed');

insert into public.invoices (id, dealer_id, order_id, invoice_no, ncf_type, ncf, customer_name, subtotal, itbis, total, currency, issue_date)
values
  ('e7111111-1111-4111-8111-111111111401', 'e7111111-1111-4111-8111-111111111111', 'e7111111-1111-4111-8111-111111111301', 'REC-OWN', 'B01', 'B0100000001', 'Cliente', 1000, 180, 1180, 'DOP', current_date),
  ('e7111111-1111-4111-8111-111111111402', 'e7111111-1111-4111-8111-111111111111', 'e7111111-1111-4111-8111-111111111302', 'REC-LIVE', 'B01', 'B0100000002', 'Cliente', 1000, 180, 1180, 'DOP', current_date),
  ('e7111111-1111-4111-8111-111111111403', 'e7111111-1111-4111-8111-111111111111', 'e7111111-1111-4111-8111-111111111303', 'REC-CLOSED', 'B01', 'B0100000003', 'Cliente', 1000, 180, 1180, 'DOP', current_date);

-- Factura propia cancelada con período abierto: ingreso y costo quedan reversados.
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.cancel_invoice_transaction('e7111111-1111-4111-8111-111111111111', 'e7111111-1111-4111-8111-111111111401', null, 1::smallint, 'Prueba');
reset role;

-- Factura cancelada con período cerrado: el reverso falla y el asiento original sigue vigente.
update public.accounting_periods set status = 'closed' where dealer_id = 'e7111111-1111-4111-8111-111111111111';
set local role service_role;
select public.cancel_invoice_transaction('e7111111-1111-4111-8111-111111111111', 'e7111111-1111-4111-8111-111111111403', null, 1::smallint, 'Período cerrado');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e7111111-1111-4111-8111-111111111112","role":"authenticated"}', true);

select is(
  (select count(*)::int from public.get_accounting_event_reconciliation() where invoice_id = 'e7111111-1111-4111-8111-111111111401' and source_type = 'invoice_revenue'),
  0, 'factura cancelada y reversada no aparece como ingreso faltante'
);
select is(
  (select count(*)::int from public.get_accounting_event_reconciliation() where invoice_id = 'e7111111-1111-4111-8111-111111111401' and source_type = 'invoice_cost'),
  0, 'factura cancelada y reversada no aparece como costo faltante'
);
select is(
  (select reconciliation_status from public.get_accounting_event_reconciliation() where invoice_id = 'e7111111-1111-4111-8111-111111111402' and source_type = 'invoice_revenue'),
  'reconciled', 'factura vigente sigue conciliada'
);
select is(
  (select reconciliation_status from public.get_accounting_event_reconciliation() where invoice_id = 'e7111111-1111-4111-8111-111111111403' and source_type = 'invoice_revenue'),
  'amount_mismatch', 'factura cancelada con asiento aún vigente se marca como diferencia'
);
select is(
  (select expected_amount || '/' || posted_amount from public.get_accounting_event_reconciliation() where invoice_id = 'e7111111-1111-4111-8111-111111111403' and source_type = 'invoice_revenue'),
  '0/1180.00', 'lo esperado es 0 y el asiento vigente sigue en 1180'
);
select is(
  (select outbox_status from public.get_accounting_event_reconciliation() where invoice_id = 'e7111111-1111-4111-8111-111111111403' and source_type = 'invoice_revenue'),
  'failed', 'se muestra el reverso fallido, sin duplicar la fila'
);

reset role;
update public.accounting_periods set status = 'open' where dealer_id = 'e7111111-1111-4111-8111-111111111111';
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.process_accounting_event((select id from public.accounting_event_outbox where dealer_id = 'e7111111-1111-4111-8111-111111111111' and event_type = 'source_reversal' and source_type = 'invoice_revenue' and source_id = 'e7111111-1111-4111-8111-111111111403'));
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e7111111-1111-4111-8111-111111111112","role":"authenticated"}', true);
select is(
  (select count(*)::int from public.get_accounting_event_reconciliation() where invoice_id = 'e7111111-1111-4111-8111-111111111403' and source_type = 'invoice_revenue'),
  0, 'al completarse el reverso la factura sale de la conciliación'
);
reset role;
select is(
  (select status from public.journal_entries where source_type = 'invoice_revenue' and source_id = 'e7111111-1111-4111-8111-111111111403'),
  'reversed', 'el asiento original quedó reversado'
);

select * from finish();
rollback;
