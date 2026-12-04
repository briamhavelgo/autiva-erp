create extension if not exists pgtap with schema extensions;

-- Pagar una factura de proveedor desde una cuenta bancaria o una caja: movimiento enlazado, un solo
-- asiento con la cuenta contable del banco o de la caja, pago parcial, anulación y dólares.
begin;
select plan(43);

insert into public.dealers (id, name, slug, status) values
  ('b9a0a0a0-0000-4000-8000-000000000001', 'Pago banco A', 'pago-banco-a', 'active'),
  ('b9a0a0a0-0000-4000-8000-000000000002', 'Pago banco B', 'pago-banco-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'b9a0a0a0-0000-4000-8000-000000000010', 'authenticated', 'authenticated',
  'pago-banco@example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas pago banco"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'b9a0a0a0-0000-4000-8000-000000000001', role = 'finance'
where id = 'b9a0a0a0-0000-4000-8000-000000000010';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('b9a0a0a0-0000-4000-8000-000000000001', 1, 'active', 'Pago banco A', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type) values
  ('b9a0a0a0-0000-4000-8000-000000000101', 'b9a0a0a0-0000-4000-8000-000000000001', '2100', 'CxP', 'liability'),
  ('b9a0a0a0-0000-4000-8000-000000000102', 'b9a0a0a0-0000-4000-8000-000000000001', '1100', 'Banco genérico', 'asset'),
  ('b9a0a0a0-0000-4000-8000-000000000103', 'b9a0a0a0-0000-4000-8000-000000000001', '2400', 'Retenciones por pagar', 'liability'),
  ('b9a0a0a0-0000-4000-8000-000000000104', 'b9a0a0a0-0000-4000-8000-000000000001', '1101', 'Banco BHD', 'asset'),
  ('b9a0a0a0-0000-4000-8000-000000000105', 'b9a0a0a0-0000-4000-8000-000000000001', '1102', 'Caja principal', 'asset'),
  ('b9a0a0a0-0000-4000-8000-000000000106', 'b9a0a0a0-0000-4000-8000-000000000001', '1103', 'Banco USD', 'asset'),
  ('b9a0a0a0-0000-4000-8000-000000000107', 'b9a0a0a0-0000-4000-8000-000000000001', '1200', 'Inventario', 'asset'),
  ('b9a0a0a0-0000-4000-8000-000000000108', 'b9a0a0a0-0000-4000-8000-000000000001', '1300', 'ITBIS adelantado', 'asset');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('b9a0a0a0-0000-4000-8000-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

-- Sin regla `cash` para el pago a proveedor: la caja se acredita por su cuenta propia.
insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id) values
  ('b9a0a0a0-0000-4000-8000-000000000001', 'purchase_credit', 'inventory', 'b9a0a0a0-0000-4000-8000-000000000107'),
  ('b9a0a0a0-0000-4000-8000-000000000001', 'purchase_credit', 'tax_receivable', 'b9a0a0a0-0000-4000-8000-000000000108'),
  ('b9a0a0a0-0000-4000-8000-000000000001', 'purchase_credit', 'accounts_payable', 'b9a0a0a0-0000-4000-8000-000000000101'),
  ('b9a0a0a0-0000-4000-8000-000000000001', 'supplier_payment_withholding', 'accounts_payable', 'b9a0a0a0-0000-4000-8000-000000000101'),
  ('b9a0a0a0-0000-4000-8000-000000000001', 'supplier_payment_withholding', 'bank', 'b9a0a0a0-0000-4000-8000-000000000102'),
  ('b9a0a0a0-0000-4000-8000-000000000001', 'supplier_payment_withholding', 'withholding_payable', 'b9a0a0a0-0000-4000-8000-000000000103');

insert into public.bank_accounts (id, dealer_id, name, currency, balance, accounting_account_id, is_active) values
  ('b9a0a0a0-0000-4000-8000-000000000201', 'b9a0a0a0-0000-4000-8000-000000000001', 'BHD DOP', 'DOP', 10000, 'b9a0a0a0-0000-4000-8000-000000000104', true),
  ('b9a0a0a0-0000-4000-8000-000000000202', 'b9a0a0a0-0000-4000-8000-000000000001', 'BHD USD', 'USD', 5000, 'b9a0a0a0-0000-4000-8000-000000000106', true),
  ('b9a0a0a0-0000-4000-8000-000000000203', 'b9a0a0a0-0000-4000-8000-000000000002', 'Banco de otro dealer', 'DOP', 1000, null, true),
  ('b9a0a0a0-0000-4000-8000-000000000204', 'b9a0a0a0-0000-4000-8000-000000000001', 'Banco inactivo', 'DOP', 1000, null, false);

insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, open_at, accounting_account_id)
values ('b9a0a0a0-0000-4000-8000-000000000211', 'b9a0a0a0-0000-4000-8000-000000000001', 'Caja DOP', 'DOP', 1000, 1000, now(), 'b9a0a0a0-0000-4000-8000-000000000105');

insert into public.suppliers (id, dealer_id, name)
values ('b9a0a0a0-0000-4000-8000-000000000301', 'b9a0a0a0-0000-4000-8000-000000000001', 'Proveedor pago banco');

insert into public.payables (id, dealer_id, supplier_id, description, amount, currency, status) values
  ('b9a0a0a0-0000-4000-8000-000000000401', 'b9a0a0a0-0000-4000-8000-000000000001', 'b9a0a0a0-0000-4000-8000-000000000301', 'Con factura 606', 1000, 'DOP', 'open'),
  ('b9a0a0a0-0000-4000-8000-000000000402', 'b9a0a0a0-0000-4000-8000-000000000001', 'b9a0a0a0-0000-4000-8000-000000000301', 'Sin factura 606', 1000, 'DOP', 'open'),
  ('b9a0a0a0-0000-4000-8000-000000000403', 'b9a0a0a0-0000-4000-8000-000000000001', 'b9a0a0a0-0000-4000-8000-000000000301', 'En dólares', 500, 'USD', 'open'),
  ('b9a0a0a0-0000-4000-8000-000000000404', 'b9a0a0a0-0000-4000-8000-000000000001', 'b9a0a0a0-0000-4000-8000-000000000301', 'Validaciones', 200, 'DOP', 'open');

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_goods, source_file_path,
  source_mime, currency, exchange_rate, default_payment_form, created_by
) values (
  'b9a0a0a0-0000-4000-8000-000000000501', 'b9a0a0a0-0000-4000-8000-000000000001',
  'b9a0a0a0-0000-4000-8000-000000000301', 'Proveedor pago banco', 1, 'enc-pago-banco', 'hash-pago-banco',
  'B0100000801', '2026-11-01', 2, 1000,
  'b9a0a0a0-0000-4000-8000-000000000001/606/pago-banco.pdf', 'application/pdf', 'DOP', 1, 4,
  'b9a0a0a0-0000-4000-8000-000000000010'
);

-- Líneas contables de cada pago (asiento original y su reverso), tanto si lo generó el pago como el evento fiscal.
create temp view lineas as
select src.payment_id, j.id as entry_id, j.status, j.reversal_of, l.account_id, l.debit, l.credit, l.base_debit
from (
  select p.id as payment_id, p.id as source_id, 'payment_supplier'::text as source_type from public.payments p
  union all
  select e.payment_id, e.id, 'supplier_tax_payment'::text from public.supplier_tax_document_payments e where e.payment_id is not null
) src
join public.journal_entries j
  on j.dealer_id = 'b9a0a0a0-0000-4000-8000-000000000001'
 and j.source_id = src.source_id
 and (j.source_type = src.source_type or j.source_type = src.source_type || ':reversal')
join public.journal_lines l on l.entry_id = j.id and l.dealer_id = j.dealer_id;

select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ---------------------------------------------------------------------
-- A. Transferencia con factura 606, retenciones y cuenta bancaria
-- ---------------------------------------------------------------------
select is(
  public.record_supplier_payable_payment(
    'b9a0a0a0-0000-4000-8000-000000000001', 'b9a0a0a0-0000-4000-8000-000000000010',
    'b9a0a0a0-0000-4000-8000-000000000601', 'b9a0a0a0-0000-4000-8000-000000000401',
    500, '2026-11-20', 'transfer', 'Primer pago', 'b9a0a0a0-0000-4000-8000-000000000501',
    2::smallint, 1::numeric, 90::numeric, 1::smallint, 10::numeric,
    null::uuid, 'b9a0a0a0-0000-4000-8000-000000000201', 'TRF-001'
  ),
  'b9a0a0a0-0000-4000-8000-000000000601'::uuid,
  'el pago por transferencia se registra'
);
select isnt((select transaction_id from public.payments where id = 'b9a0a0a0-0000-4000-8000-000000000601'), null::uuid, 'el pago queda enlazado a su movimiento');
select is((select reference from public.payments where id = 'b9a0a0a0-0000-4000-8000-000000000601'), 'TRF-001', 'el pago guarda el número de la transferencia');
select is((select balance from public.bank_accounts where id = 'b9a0a0a0-0000-4000-8000-000000000201'), 9500.00::numeric, 'el saldo del banco baja por el pago');
select is(
  (select t.origin_type || '/' || t.category || '/' || t.type || '/' || t.amount::text || '/' || t.reference
   from public.transactions t join public.payments p on p.transaction_id = t.id
   where p.id = 'b9a0a0a0-0000-4000-8000-000000000601' and t.bank_account_id = 'b9a0a0a0-0000-4000-8000-000000000201'),
  'automatic/Pagos/expense/500.00/TRF-001',
  'el movimiento del banco es automático, de egreso, por el monto pagado y con su referencia'
);
select is((select count(distinct entry_id) from lineas where payment_id = 'b9a0a0a0-0000-4000-8000-000000000601' and reversal_of is null), 1::bigint, 'el pago deja un solo asiento');
select is(
  (select coalesce(sum(credit), 0) from lineas where payment_id = 'b9a0a0a0-0000-4000-8000-000000000601' and account_id = 'b9a0a0a0-0000-4000-8000-000000000104'),
  500.00::numeric,
  'el asiento acredita la cuenta contable del banco elegido'
);
select is(
  (select count(*) from lineas where payment_id = 'b9a0a0a0-0000-4000-8000-000000000601' and account_id = 'b9a0a0a0-0000-4000-8000-000000000102'),
  0::bigint,
  'y no la cuenta genérica de banco del dealer'
);
select is(
  (select coalesce(sum(debit), 0) from lineas where payment_id = 'b9a0a0a0-0000-4000-8000-000000000601' and account_id = 'b9a0a0a0-0000-4000-8000-000000000101'),
  600.00::numeric,
  'cuentas por pagar se debita por el pago más las retenciones'
);
select is(
  (select coalesce(sum(credit), 0) from lineas where payment_id = 'b9a0a0a0-0000-4000-8000-000000000601' and account_id = 'b9a0a0a0-0000-4000-8000-000000000103'),
  100.00::numeric,
  'retenciones por pagar se acredita por las retenciones'
);
select is(
  (select count(*) from public.journal_entries where source_type = 'manual_transaction' and source_id = (select transaction_id from public.payments where id = 'b9a0a0a0-0000-4000-8000-000000000601')),
  0::bigint,
  'el movimiento del pago no genera un asiento propio'
);
select is((select status::text from public.payables where id = 'b9a0a0a0-0000-4000-8000-000000000401'), 'open', 'con un pago parcial la cuenta por pagar sigue abierta');
select is(
  public.record_supplier_payable_payment(
    'b9a0a0a0-0000-4000-8000-000000000001', 'b9a0a0a0-0000-4000-8000-000000000010',
    'b9a0a0a0-0000-4000-8000-000000000601', 'b9a0a0a0-0000-4000-8000-000000000401',
    500, '2026-11-20', 'transfer', 'Primer pago', 'b9a0a0a0-0000-4000-8000-000000000501',
    2::smallint, 1::numeric, 90::numeric, 1::smallint, 10::numeric,
    null::uuid, 'b9a0a0a0-0000-4000-8000-000000000201', 'TRF-001'
  ),
  'b9a0a0a0-0000-4000-8000-000000000601'::uuid,
  'repetir el mismo pago devuelve el existente'
);
select is((select balance from public.bank_accounts where id = 'b9a0a0a0-0000-4000-8000-000000000201'), 9500.00::numeric, 'y no vuelve a mover el banco');

-- ---------------------------------------------------------------------
-- B. Segundo pago parcial, con cheque: la factura termina pagada
-- ---------------------------------------------------------------------
select public.record_supplier_payable_payment(
  'b9a0a0a0-0000-4000-8000-000000000001', 'b9a0a0a0-0000-4000-8000-000000000010',
  'b9a0a0a0-0000-4000-8000-000000000602', 'b9a0a0a0-0000-4000-8000-000000000401',
  400, '2026-11-25', 'check', 'Segundo pago', 'b9a0a0a0-0000-4000-8000-000000000501',
  2::smallint, 1::numeric, 0::numeric, null::smallint, 0::numeric,
  null::uuid, 'b9a0a0a0-0000-4000-8000-000000000201', 'CHQ-1001'
);
select is((select status::text from public.payables where id = 'b9a0a0a0-0000-4000-8000-000000000401'), 'paid', 'dos pagos parciales que suman el total dejan la cuenta pagada');
select is((select balance from public.bank_accounts where id = 'b9a0a0a0-0000-4000-8000-000000000201'), 9100.00::numeric, 'el cheque también baja el saldo del banco');

-- ---------------------------------------------------------------------
-- C. Anular el primer pago: el dinero vuelve y el asiento se reversa
-- ---------------------------------------------------------------------
select public.void_supplier_payable_payment(
  'b9a0a0a0-0000-4000-8000-000000000001', 'b9a0a0a0-0000-4000-8000-000000000010',
  'b9a0a0a0-0000-4000-8000-000000000601', 'Transferencia equivocada'
);
select is((select record_status from public.payments where id = 'b9a0a0a0-0000-4000-8000-000000000601'), 'voided', 'el pago queda anulado');
select is(
  (select t.record_status from public.transactions t join public.payments p on p.transaction_id = t.id where p.id = 'b9a0a0a0-0000-4000-8000-000000000601'),
  'voided',
  'el movimiento del pago queda anulado'
);
select is((select balance from public.bank_accounts where id = 'b9a0a0a0-0000-4000-8000-000000000201'), 9600.00::numeric, 'el dinero vuelve al banco');
select is((select status::text from public.payables where id = 'b9a0a0a0-0000-4000-8000-000000000401'), 'open', 'la cuenta por pagar recupera el saldo');
select is(
  (select coalesce(sum(debit) - sum(credit), 0) from lineas where payment_id = 'b9a0a0a0-0000-4000-8000-000000000601' and account_id = 'b9a0a0a0-0000-4000-8000-000000000101'),
  0.00::numeric,
  'cuentas por pagar queda como estaba'
);
select is(
  (select coalesce(sum(debit) - sum(credit), 0) from lineas where payment_id = 'b9a0a0a0-0000-4000-8000-000000000601' and account_id = 'b9a0a0a0-0000-4000-8000-000000000104'),
  0.00::numeric,
  'y el banco contable también'
);

-- ---------------------------------------------------------------------
-- D. Pago en efectivo sin factura 606, desde una caja
-- ---------------------------------------------------------------------
select is(
  public.record_supplier_payable_payment(
    'b9a0a0a0-0000-4000-8000-000000000001', 'b9a0a0a0-0000-4000-8000-000000000010',
    'b9a0a0a0-0000-4000-8000-000000000603', 'b9a0a0a0-0000-4000-8000-000000000402',
    300, '2026-11-21', 'cash', 'Pago en efectivo', null,
    null::smallint, null::numeric, 0::numeric, null::smallint, 0::numeric,
    'b9a0a0a0-0000-4000-8000-000000000211'
  ),
  'b9a0a0a0-0000-4000-8000-000000000603'::uuid,
  'el pago en efectivo sin factura 606 se registra'
);
select is((select balance from public.cash_boxes where id = 'b9a0a0a0-0000-4000-8000-000000000211'), 700.00::numeric, 'la caja baja por el pago');
select is((select count(distinct entry_id) from lineas where payment_id = 'b9a0a0a0-0000-4000-8000-000000000603' and reversal_of is null), 1::bigint, 'deja un solo asiento');
select is(
  (select coalesce(sum(credit), 0) from lineas where payment_id = 'b9a0a0a0-0000-4000-8000-000000000603' and account_id = 'b9a0a0a0-0000-4000-8000-000000000105'),
  300.00::numeric,
  'acredita la cuenta contable de la caja aunque el dealer no tenga regla de caja'
);
select is(
  (select coalesce(sum(debit), 0) from lineas where payment_id = 'b9a0a0a0-0000-4000-8000-000000000603' and account_id = 'b9a0a0a0-0000-4000-8000-000000000101'),
  300.00::numeric,
  'y debita cuentas por pagar por el monto pagado'
);
select lives_ok(
  $$select public.void_supplier_payable_payment('b9a0a0a0-0000-4000-8000-000000000001', 'b9a0a0a0-0000-4000-8000-000000000010', 'b9a0a0a0-0000-4000-8000-000000000603', 'Pago sin factura anulado')$$,
  'un pago sin factura 606 se puede anular'
);
select is((select balance from public.cash_boxes where id = 'b9a0a0a0-0000-4000-8000-000000000211'), 1000.00::numeric, 'anular un pago en efectivo devuelve el dinero a la caja');
select is((select status::text from public.payables where id = 'b9a0a0a0-0000-4000-8000-000000000402'), 'open', 'la cuenta por pagar vuelve a tener su saldo');
select is((select count(distinct entry_id) from lineas where payment_id = 'b9a0a0a0-0000-4000-8000-000000000603' and status = 'reversed'), 1::bigint, 'el asiento del pago queda reversado');

-- ---------------------------------------------------------------------
-- E. Validaciones
-- ---------------------------------------------------------------------
select throws_ok(
  $$select public.record_supplier_payable_payment('b9a0a0a0-0000-4000-8000-000000000001', 'b9a0a0a0-0000-4000-8000-000000000010', 'b9a0a0a0-0000-4000-8000-000000000604', 'b9a0a0a0-0000-4000-8000-000000000402', 1500, '2026-11-22', 'cash', null, null, null::smallint, null::numeric, 0::numeric, null::smallint, 0::numeric, 'b9a0a0a0-0000-4000-8000-000000000211')$$,
  '23514', null, 'una caja no se sobregira'
);
select throws_ok(
  $$select public.record_supplier_payable_payment('b9a0a0a0-0000-4000-8000-000000000001', 'b9a0a0a0-0000-4000-8000-000000000010', 'b9a0a0a0-0000-4000-8000-000000000605', 'b9a0a0a0-0000-4000-8000-000000000404', 50, '2026-11-22', 'transfer', null, null, null::smallint, null::numeric, 0::numeric, null::smallint, 0::numeric, null::uuid, 'b9a0a0a0-0000-4000-8000-000000000203')$$,
  'P0002', null, 'la cuenta bancaria debe ser del dealer'
);
select throws_ok(
  $$select public.record_supplier_payable_payment('b9a0a0a0-0000-4000-8000-000000000001', 'b9a0a0a0-0000-4000-8000-000000000010', 'b9a0a0a0-0000-4000-8000-000000000606', 'b9a0a0a0-0000-4000-8000-000000000404', 50, '2026-11-22', 'transfer', null, null, null::smallint, null::numeric, 0::numeric, null::smallint, 0::numeric, null::uuid, 'b9a0a0a0-0000-4000-8000-000000000202')$$,
  '23514', null, 'la moneda de la cuenta bancaria debe coincidir con la de la deuda'
);
select throws_ok(
  $$select public.record_supplier_payable_payment('b9a0a0a0-0000-4000-8000-000000000001', 'b9a0a0a0-0000-4000-8000-000000000010', 'b9a0a0a0-0000-4000-8000-000000000607', 'b9a0a0a0-0000-4000-8000-000000000404', 50, '2026-11-22', 'cash', null, null, null::smallint, null::numeric, 0::numeric, null::smallint, 0::numeric, null::uuid, 'b9a0a0a0-0000-4000-8000-000000000201')$$,
  '23514', null, 'el efectivo no sale de una cuenta bancaria'
);
select throws_ok(
  $$select public.record_supplier_payable_payment('b9a0a0a0-0000-4000-8000-000000000001', 'b9a0a0a0-0000-4000-8000-000000000010', 'b9a0a0a0-0000-4000-8000-000000000608', 'b9a0a0a0-0000-4000-8000-000000000404', 50, '2026-11-22', 'transfer', null, null, null::smallint, null::numeric, 0::numeric, null::smallint, 0::numeric, null::uuid, 'b9a0a0a0-0000-4000-8000-000000000204')$$,
  '23514', null, 'una cuenta bancaria inactiva no se usa'
);
select throws_ok(
  $$select public.record_supplier_payable_payment('b9a0a0a0-0000-4000-8000-000000000001', 'b9a0a0a0-0000-4000-8000-000000000010', 'b9a0a0a0-0000-4000-8000-000000000609', 'b9a0a0a0-0000-4000-8000-000000000403', 100, '2026-11-22', 'transfer', null, null, null::smallint, null::numeric, 0::numeric, null::smallint, 0::numeric, null::uuid, 'b9a0a0a0-0000-4000-8000-000000000202')$$,
  '22023', 'Indica la tasa de cambio del pago en dólares', 'un pago en dólares sin factura 606 exige su tasa'
);

-- ---------------------------------------------------------------------
-- F. Pago en dólares: el asiento usa la tasa del pago
-- ---------------------------------------------------------------------
select is(
  public.record_supplier_payable_payment(
    'b9a0a0a0-0000-4000-8000-000000000001', 'b9a0a0a0-0000-4000-8000-000000000010',
    'b9a0a0a0-0000-4000-8000-000000000610', 'b9a0a0a0-0000-4000-8000-000000000403',
    100, '2026-11-23', 'transfer', 'Pago en dólares', null,
    null::smallint, 58.5::numeric, 0::numeric, null::smallint, 0::numeric,
    null::uuid, 'b9a0a0a0-0000-4000-8000-000000000202', 'USD-1'
  ),
  'b9a0a0a0-0000-4000-8000-000000000610'::uuid,
  'el pago en dólares con su tasa se registra'
);
select is((select exchange_rate from public.payments where id = 'b9a0a0a0-0000-4000-8000-000000000610'), 58.500000::numeric, 'el pago guarda su tasa');
select is(
  (select coalesce(sum(base_debit), 0) from lineas where payment_id = 'b9a0a0a0-0000-4000-8000-000000000610' and account_id = 'b9a0a0a0-0000-4000-8000-000000000101'),
  5850.00::numeric,
  'el asiento convierte a pesos con la tasa del pago (100 x 58.5)'
);
select is((select balance from public.bank_accounts where id = 'b9a0a0a0-0000-4000-8000-000000000202'), 4900.00::numeric, 'el banco en dólares baja por el pago');

-- ---------------------------------------------------------------------
-- G. Un pago bancario sin elegir cuenta sigue permitido en la base (la pantalla lo exige)
-- ---------------------------------------------------------------------
select is(
  public.record_supplier_payable_payment(
    'b9a0a0a0-0000-4000-8000-000000000001', 'b9a0a0a0-0000-4000-8000-000000000010',
    'b9a0a0a0-0000-4000-8000-000000000611', 'b9a0a0a0-0000-4000-8000-000000000404',
    50, '2026-11-24', 'transfer', 'Sin cuenta', null,
    null::smallint, null::numeric, 0::numeric, null::smallint, 0::numeric
  ),
  'b9a0a0a0-0000-4000-8000-000000000611'::uuid,
  'una llamada anterior, sin cuenta bancaria, sigue funcionando'
);
select is((select transaction_id from public.payments where id = 'b9a0a0a0-0000-4000-8000-000000000611'), null::uuid, 'y no crea movimiento');

select * from finish();
rollback;
