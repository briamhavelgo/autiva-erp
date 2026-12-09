create extension if not exists pgtap with schema extensions;

begin;
select plan(16);

insert into public.dealers (id, name, slug, status)
values ('c4300000-0000-4000-8000-000000000001', 'Card 43 Dealer', 'card-43-dealer', 'active');

insert into public.dealer_accounting_profiles (
  dealer_id, version, status, legal_name, document_number,
  framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference
) values (
  'c4300000-0000-4000-8000-000000000001', 1, 'active', 'Card 43 Dealer', '101999999',
  'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test'
);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'c4300000-0000-4000-8000-000000000010',
  'authenticated', 'authenticated', 'fin43@example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas 43"}', now(), now()
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c4300000-0000-4000-8000-000000000001', role = 'finance'
where id = 'c4300000-0000-4000-8000-000000000010';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('c4300000-0000-4000-8000-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.accounting_accounts (id, dealer_id, code, name, type) values
  ('c4300000-0000-4000-8000-000000000101', 'c4300000-0000-4000-8000-000000000001', '1101', 'Caja Principal', 'asset'),
  ('c4300000-0000-4000-8000-000000000102', 'c4300000-0000-4000-8000-000000000001', '1102', 'Caja Reversa', 'asset'),
  ('c4300000-0000-4000-8000-000000000103', 'c4300000-0000-4000-8000-000000000001', '1110', 'Banco USD', 'asset'),
  ('c4300000-0000-4000-8000-000000000104', 'c4300000-0000-4000-8000-000000000001', '2150', 'Consignaciones por pagar', 'liability'),
  ('c4300000-0000-4000-8000-000000000105', 'c4300000-0000-4000-8000-000000000001', '6100', 'Gasto comisiones', 'expense'),
  ('c4300000-0000-4000-8000-000000000106', 'c4300000-0000-4000-8000-000000000001', '2300', 'Comisiones por pagar', 'liability');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id) values
  ('c4300000-0000-4000-8000-000000000001', 'consignment_settlement_payment', 'consignment_payable', 'c4300000-0000-4000-8000-000000000104'),
  ('c4300000-0000-4000-8000-000000000001', 'consignment_settlement_payment', 'cash', 'c4300000-0000-4000-8000-000000000101'),
  ('c4300000-0000-4000-8000-000000000001', 'consignment_settlement_payment', 'bank', 'c4300000-0000-4000-8000-000000000103'),
  ('c4300000-0000-4000-8000-000000000001', 'commission_accrued', 'commission_expense', 'c4300000-0000-4000-8000-000000000105'),
  ('c4300000-0000-4000-8000-000000000001', 'commission_accrued', 'commission_payable', 'c4300000-0000-4000-8000-000000000106'),
  ('c4300000-0000-4000-8000-000000000001', 'commission_paid', 'commission_payable', 'c4300000-0000-4000-8000-000000000106'),
  ('c4300000-0000-4000-8000-000000000001', 'commission_paid', 'cash', 'c4300000-0000-4000-8000-000000000101'),
  ('c4300000-0000-4000-8000-000000000001', 'commission_paid', 'bank', 'c4300000-0000-4000-8000-000000000103');

insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, open_at, accounting_account_id) values
  ('c4300000-0000-4000-8000-000000000201', 'c4300000-0000-4000-8000-000000000001', 'Caja Principal', 'DOP', 500000, 500000, now(), 'c4300000-0000-4000-8000-000000000101'),
  ('c4300000-0000-4000-8000-000000000202', 'c4300000-0000-4000-8000-000000000001', 'Caja Reversa', 'DOP', 10000, 10000, now(), 'c4300000-0000-4000-8000-000000000102');

insert into public.bank_accounts (id, dealer_id, name, currency, balance, accounting_account_id) values
  ('c4300000-0000-4000-8000-000000000203', 'c4300000-0000-4000-8000-000000000001', 'Banco USD', 'USD', 50000, 'c4300000-0000-4000-8000-000000000103');

insert into public.customers (id, dealer_id, full_name)
values ('c4300000-0000-4000-8000-000000000301', 'c4300000-0000-4000-8000-000000000001', 'Cliente 43');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status, source, list_price, list_currency) values
  ('c4300000-0000-4000-8000-000000000401', 'c4300000-0000-4000-8000-000000000001', 'C43-1', 'CARD43VIN00000001', 'Honda', 'CR-V', 'sold', 'consignment', 1000000, 'DOP'),
  ('c4300000-0000-4000-8000-000000000402', 'c4300000-0000-4000-8000-000000000001', 'C43-2', 'CARD43VIN00000002', 'Kia', 'Sorento', 'sold', 'consignment', 20000, 'USD');

insert into public.consignments (id, dealer_id, vehicle_id, owner_name, commission_rate) values
  ('c4300000-0000-4000-8000-000000000501', 'c4300000-0000-4000-8000-000000000001', 'c4300000-0000-4000-8000-000000000401', 'Dueño DOP', 10),
  ('c4300000-0000-4000-8000-000000000502', 'c4300000-0000-4000-8000-000000000001', 'c4300000-0000-4000-8000-000000000402', 'Dueño USD', 10);

insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, sale_price, sale_currency, exchange_rate, total, status) values
  ('c4300000-0000-4000-8000-000000000601', 'c4300000-0000-4000-8000-000000000001', 'OV-43-DOP', 'c4300000-0000-4000-8000-000000000301', 'c4300000-0000-4000-8000-000000000401', 1000000, 'DOP', 1, 1000000, 'confirmed'),
  ('c4300000-0000-4000-8000-000000000602', 'c4300000-0000-4000-8000-000000000001', 'OV-43-USD', 'c4300000-0000-4000-8000-000000000301', 'c4300000-0000-4000-8000-000000000402', 20000, 'USD', 60, 20000, 'confirmed');

insert into public.consignment_settlements (id, dealer_id, consignment_id, sale_order_id, vehicle_id, sale_amount, commission_rate, commission_amount, owner_amount, currency, status) values
  ('c4300000-0000-4000-8000-000000000701', 'c4300000-0000-4000-8000-000000000001', 'c4300000-0000-4000-8000-000000000501', 'c4300000-0000-4000-8000-000000000601', 'c4300000-0000-4000-8000-000000000401', 1000000, 10, 100000, 900000, 'DOP', 'open'),
  ('c4300000-0000-4000-8000-000000000702', 'c4300000-0000-4000-8000-000000000001', 'c4300000-0000-4000-8000-000000000502', 'c4300000-0000-4000-8000-000000000602', 'c4300000-0000-4000-8000-000000000402', 20000, 10, 2000, 18000, 'USD', 'open');

insert into public.invoices (id, dealer_id, order_id, invoice_no, ncf_type, ncf, customer_name, subtotal, itbis, total, currency, issue_date, status)
values ('c4300000-0000-4000-8000-000000000750', 'c4300000-0000-4000-8000-000000000001', 'c4300000-0000-4000-8000-000000000601', 'FAC-43-1', 'B02', 'B0200000043', 'Cliente 43', 1000000, 0, 1000000, 'DOP', '2026-11-10', 'issued');

set local role service_role;

-- 1. Bloqueo por saldo insuficiente en caja al pagar consignación
select throws_ok(
  $$select public.pay_consignment_settlement(
    'c4300000-0000-4000-8000-000000000001', 'c4300000-0000-4000-8000-000000000010',
    'c4300000-0000-4000-8000-000000000801', 'c4300000-0000-4000-8000-000000000701',
    600000, (now() at time zone 'America/Santo_Domingo')::date, 'cash',
    'c4300000-0000-4000-8000-000000000201', null, 'Exceso caja'
  )$$,
  '23514', null, 'no permite pagar en efectivo por encima del saldo de la caja'
);

-- 2. Pago en efectivo DOP contabiliza Dr consignment_payable / Cr caja específica
select lives_ok(
  $$select public.pay_consignment_settlement(
    'c4300000-0000-4000-8000-000000000001', 'c4300000-0000-4000-8000-000000000010',
    'c4300000-0000-4000-8000-000000000802', 'c4300000-0000-4000-8000-000000000701',
    100000, (now() at time zone 'America/Santo_Domingo')::date, 'cash',
    'c4300000-0000-4000-8000-000000000201', null, 'Abono caja'
  )$$,
  'pago de consignación en efectivo contabiliza'
);
reset role;

select is(
  (select count(*)::int from public.journal_entries where dealer_id = 'c4300000-0000-4000-8000-000000000001' and source_type = 'consignment_settlement_payment' and source_id = 'c4300000-0000-4000-8000-000000000802' and status = 'posted'),
  1,
  'pago al propietario genera asiento contable posted'
);

select is(
  (select l.credit from public.journal_lines l join public.journal_entries e on e.id = l.entry_id where e.source_id = 'c4300000-0000-4000-8000-000000000802' and l.account_id = 'c4300000-0000-4000-8000-000000000101'),
  100000.00::numeric,
  'asiento acredita la cuenta contable específica de la caja'
);

-- 3. Pago USD por banco requiere tasa y convierte base DOP
set local role service_role;
select throws_ok(
  $$select public.pay_consignment_settlement(
    'c4300000-0000-4000-8000-000000000001', 'c4300000-0000-4000-8000-000000000010',
    'c4300000-0000-4000-8000-000000000803', 'c4300000-0000-4000-8000-000000000702',
    5000, (now() at time zone 'America/Santo_Domingo')::date, 'transfer',
    null, 'c4300000-0000-4000-8000-000000000203', 'Sin tasa', null
  )$$,
  '22023', null, 'pago de consignación en USD exige tasa DOP por USD'
);

select lives_ok(
  $$select public.pay_consignment_settlement(
    'c4300000-0000-4000-8000-000000000001', 'c4300000-0000-4000-8000-000000000010',
    'c4300000-0000-4000-8000-000000000803', 'c4300000-0000-4000-8000-000000000702',
    5000, (now() at time zone 'America/Santo_Domingo')::date, 'transfer',
    null, 'c4300000-0000-4000-8000-000000000203', 'Pago USD', 60
  )$$,
  'pago USD en banco contabiliza con tasa'
);
reset role;

select is(
  (select l.base_debit from public.journal_lines l join public.journal_entries e on e.id = l.entry_id where e.source_id = 'c4300000-0000-4000-8000-000000000803' and l.account_id = 'c4300000-0000-4000-8000-000000000104'),
  300000.00::numeric,
  'asiento USD convierte monto a DOP según la tasa'
);

-- 4. Anulación con caja original cerrada y otra caja de reversa reclasifica cuentas contables
update public.cash_boxes set closed_at = now() where id = 'c4300000-0000-4000-8000-000000000201';
set local role service_role;
select lives_ok(
  $$select public.void_consignment_settlement_payment(
    'c4300000-0000-4000-8000-000000000001', 'c4300000-0000-4000-8000-000000000010',
    'c4300000-0000-4000-8000-000000000802', 'Devolución de transferencia', 'c4300000-0000-4000-8000-000000000202'
  )$$,
  'anulación en otra caja reversa asiento y reclasifica'
);
reset role;

select is(
  (select count(*)::int from public.journal_entries where dealer_id = 'c4300000-0000-4000-8000-000000000001' and reversal_of = (select id from public.journal_entries where source_type = 'consignment_settlement_payment' and source_id = 'c4300000-0000-4000-8000-000000000802' and reversal_of is null)),
  1,
  'anulación genera asiento de reversa'
);

select is(
  (select sum(l.base_debit - l.base_credit) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id where e.dealer_id = 'c4300000-0000-4000-8000-000000000001' and l.account_id = 'c4300000-0000-4000-8000-000000000102'),
  100000.00::numeric,
  'cuenta contable de la caja de reversa refleja el ingreso compensatorio'
);

-- 5. Comisiones: devengo USD toma tasa y trazabilidad de la orden
insert into public.commissions (id, dealer_id, sale_order_id, salesperson_id, rate, amount, currency, status)
values
  ('c4300000-0000-4000-8000-000000000901', 'c4300000-0000-4000-8000-000000000001', 'c4300000-0000-4000-8000-000000000601', 'c4300000-0000-4000-8000-000000000010', 5, 5000, 'DOP', 'pending'),
  ('c4300000-0000-4000-8000-000000000902', 'c4300000-0000-4000-8000-000000000001', 'c4300000-0000-4000-8000-000000000602', 'c4300000-0000-4000-8000-000000000010', 5, 100, 'USD', 'pending');

select is(
  (select l.base_debit from public.journal_lines l join public.journal_entries e on e.id = l.entry_id where e.source_type = 'commission_accrued' and e.source_id = 'c4300000-0000-4000-8000-000000000902' and l.debit > 0),
  6000.00::numeric,
  'comisión devengada en USD usa la tasa de la orden de venta'
);

select is(
  (select vehicle_id::text from public.journal_entries where source_type = 'commission_accrued' and source_id = 'c4300000-0000-4000-8000-000000000902'),
  'c4300000-0000-4000-8000-000000000402',
  'comisión devengada conserva trazabilidad del vehículo'
);

-- 6. Pagar comisión bloquea anular la última factura; anular pago y repagar funciona sin colisión
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select lives_ok(
  $$select public.pay_commission(
    'c4300000-0000-4000-8000-000000000001', 'c4300000-0000-4000-8000-000000000010',
    'c4300000-0000-4000-8000-000000000901', (now() at time zone 'America/Santo_Domingo')::date,
    'cash', 'c4300000-0000-4000-8000-000000000202', null, null, 'REC-43', 'Pago 1'
  )$$,
  'pay_commission paga y contabiliza en caja'
);

select throws_ok(
  $$select public.cancel_invoice_transaction('c4300000-0000-4000-8000-000000000001', 'c4300000-0000-4000-8000-000000000750', 'c4300000-0000-4000-8000-000000000010', 1::smallint, 'Error')$$,
  '23514', null, 'no permite anular la última factura mientras la comisión está pagada'
);

select lives_ok(
  $$select public.void_commission_payment(
    'c4300000-0000-4000-8000-000000000001', 'c4300000-0000-4000-8000-000000000010',
    'c4300000-0000-4000-8000-000000000901', 'Cheque rechazado', null
  )$$,
  'void_commission_payment reversa pago y asiento'
);

select lives_ok(
  $$select public.pay_commission(
    'c4300000-0000-4000-8000-000000000001', 'c4300000-0000-4000-8000-000000000010',
    'c4300000-0000-4000-8000-000000000901', (now() at time zone 'America/Santo_Domingo')::date,
    'cash', 'c4300000-0000-4000-8000-000000000202', null, null, 'REC-44', 'Repago'
  )$$,
  'se puede volver a pagar la comisión tras anular el pago anterior'
);
reset role;

select * from finish();
rollback;
