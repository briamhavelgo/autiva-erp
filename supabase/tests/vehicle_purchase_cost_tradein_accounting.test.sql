create extension if not exists pgtap with schema extensions;

begin;
select plan(16);

insert into public.dealers (id, name, slug, status)
values ('c3600000-0000-4000-8000-000000000001', 'C36 Dealer', 'c36-dealer', 'active');

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('c3600000-0000-4000-8000-000000000001', 1, 'active', 'C36 Dealer', '000000036', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'c3600000-0000-4000-8000-000000000011',
  'authenticated', 'authenticated', 'c36-fin@example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"C36 Fin"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c3600000-0000-4000-8000-000000000001', role = 'finance'
where id = 'c3600000-0000-4000-8000-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.accounting_accounts (id, dealer_id, code, name, type) values
  ('c3600000-0000-4000-8000-000000000101', 'c3600000-0000-4000-8000-000000000001', '1100', 'CxC', 'asset'),
  ('c3600000-0000-4000-8000-000000000102', 'c3600000-0000-4000-8000-000000000001', '1200', 'Inventario', 'asset'),
  ('c3600000-0000-4000-8000-000000000103', 'c3600000-0000-4000-8000-000000000001', '2100', 'CxP', 'liability'),
  ('c3600000-0000-4000-8000-000000000104', 'c3600000-0000-4000-8000-000000000001', '2200', 'ITBIS por pagar', 'liability'),
  ('c3600000-0000-4000-8000-000000000105', 'c3600000-0000-4000-8000-000000000001', '4100', 'Ingresos', 'income'),
  ('c3600000-0000-4000-8000-000000000106', 'c3600000-0000-4000-8000-000000000001', '5100', 'Costo de venta', 'expense'),
  ('c3600000-0000-4000-8000-000000000107', 'c3600000-0000-4000-8000-000000000001', '1300', 'ITBIS adelantado', 'asset'),
  ('c3600000-0000-4000-8000-000000000108', 'c3600000-0000-4000-8000-000000000001', '1100-C', 'Caja', 'asset');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('c3600000-0000-4000-8000-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id) values
  ('c3600000-0000-4000-8000-000000000001', 'sale_credit', 'accounts_receivable', 'c3600000-0000-4000-8000-000000000101'),
  ('c3600000-0000-4000-8000-000000000001', 'sale_credit', 'sales_revenue', 'c3600000-0000-4000-8000-000000000105'),
  ('c3600000-0000-4000-8000-000000000001', 'sale_credit', 'tax_payable', 'c3600000-0000-4000-8000-000000000104'),
  ('c3600000-0000-4000-8000-000000000001', 'cost_of_sale', 'cost_of_sales', 'c3600000-0000-4000-8000-000000000106'),
  ('c3600000-0000-4000-8000-000000000001', 'cost_of_sale', 'inventory', 'c3600000-0000-4000-8000-000000000102'),
  ('c3600000-0000-4000-8000-000000000001', 'purchase_credit', 'inventory', 'c3600000-0000-4000-8000-000000000102'),
  ('c3600000-0000-4000-8000-000000000001', 'purchase_credit', 'tax_receivable', 'c3600000-0000-4000-8000-000000000107'),
  ('c3600000-0000-4000-8000-000000000001', 'purchase_credit', 'accounts_payable', 'c3600000-0000-4000-8000-000000000103'),
  ('c3600000-0000-4000-8000-000000000001', 'vehicle_cost_capitalized', 'inventory', 'c3600000-0000-4000-8000-000000000102'),
  ('c3600000-0000-4000-8000-000000000001', 'vehicle_cost_capitalized', 'accounts_payable', 'c3600000-0000-4000-8000-000000000103'),
  ('c3600000-0000-4000-8000-000000000001', 'vehicle_cost_capitalized', 'cash', 'c3600000-0000-4000-8000-000000000108'),
  ('c3600000-0000-4000-8000-000000000001', 'vehicle_cost_expensed', 'cost_of_sales', 'c3600000-0000-4000-8000-000000000106'),
  ('c3600000-0000-4000-8000-000000000001', 'vehicle_cost_expensed', 'accounts_payable', 'c3600000-0000-4000-8000-000000000103'),
  ('c3600000-0000-4000-8000-000000000001', 'vehicle_cost_expensed', 'cash', 'c3600000-0000-4000-8000-000000000108'),
  ('c3600000-0000-4000-8000-000000000001', 'trade_in_received', 'inventory', 'c3600000-0000-4000-8000-000000000102'),
  ('c3600000-0000-4000-8000-000000000001', 'trade_in_received', 'accounts_receivable', 'c3600000-0000-4000-8000-000000000101');

insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, open_at, accounting_account_id)
values ('c3600000-0000-4000-8000-000000000201', 'c3600000-0000-4000-8000-000000000001', 'Caja C36', 'DOP', 500000, 500000, now(), 'c3600000-0000-4000-8000-000000000108');

insert into public.suppliers (id, dealer_id, name)
values ('c3600000-0000-4000-8000-000000000301', 'c3600000-0000-4000-8000-000000000001', 'Dealer Proveedor C36');

insert into public.customers (id, dealer_id, full_name)
values ('c3600000-0000-4000-8000-000000000302', 'c3600000-0000-4000-8000-000000000001', 'Cliente C36');

-- Vehículo 1: compra con OC + 606 + costos capitalizados + venta en USD (sin doble FX)
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, year, source, status)
values ('c3600000-0000-4000-8000-000000000401', 'c3600000-0000-4000-8000-000000000001', 'STK-C36-1', '1HGBH41JXMN109136', 'Toyota', 'Corolla', 2023, 'dealer_purchase', 'available');

insert into public.purchase_orders (id, dealer_id, po_no, supplier_id, subtotal, itbis, total, currency)
values ('c3600000-0000-4000-8000-000000000411', 'c3600000-0000-4000-8000-000000000001', 'PO-C36-1', 'c3600000-0000-4000-8000-000000000301', 1000000, 180000, 1180000, 'DOP');

insert into public.purchase_order_items (dealer_id, purchase_order_id, vehicle_id, description, amount, itbis, currency)
values ('c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000411', 'c3600000-0000-4000-8000-000000000401', 'Compra unidad', 1000000, 180000, 'DOP');

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, purchase_order_id, supplier_name, supplier_document_type,
  supplier_document_enc, supplier_document_hash, ncf, source_file_path, source_mime,
  issue_date, expense_type, currency, exchange_rate, amount_goods, itbis_facturado
) values (
  'c3600000-0000-4000-8000-000000000421', 'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000301', 'c3600000-0000-4000-8000-000000000411',
  'Dealer Proveedor C36', 1, 'enc-c36', 'hash-c36', 'B0100000936',
  'c36/606/po.pdf', 'application/pdf', '2026-11-15', 1, 'DOP', 1, 1000000, 180000
);

select is(
  (select status from public.journal_entries where source_type = 'supplier_tax_document' and source_id = 'c3600000-0000-4000-8000-000000000421'),
  'posted',
  '1) 606 vinculada a orden de compra contabiliza asiento posted'
);

select is(
  (select vehicle_id from public.journal_entries where source_type = 'supplier_tax_document' and source_id = 'c3600000-0000-4000-8000-000000000421'),
  'c3600000-0000-4000-8000-000000000401'::uuid,
  '2) asiento de 606 vinculada a OC hereda vehicle_id desde purchase_order_items'
);

-- Componentes de costo del vehículo 1:
-- comp A: compra ya en 606 (1,000,000) -> already_posted (sin duplicar asiento)
-- comp B: flete capitalizable por caja (50,000) -> posted + transacción + debita caja
-- comp C: reparación capitalizable por CxP (30,000) -> posted
insert into public.vehicle_cost_components (id, dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization, validation_status)
values
  ('c3600000-0000-4000-8000-000000000501', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000401', 'purchase', 1000000, 'DOP', 1000000, 'capitalize', 'pending'),
  ('c3600000-0000-4000-8000-000000000502', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000401', 'freight', 50000, 'DOP', 50000, 'capitalize', 'pending'),
  ('c3600000-0000-4000-8000-000000000503', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000401', 'repair', 30000, 'DOP', 30000, 'capitalize', 'pending');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.validate_vehicle_cost_component(
  'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000011',
  'c3600000-0000-4000-8000-000000000501',
  'c3600000-0000-4000-8000-000000000401',
  'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000421', true
);
select public.validate_vehicle_cost_component(
  'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000011',
  'c3600000-0000-4000-8000-000000000502',
  'c3600000-0000-4000-8000-000000000401',
  'cash', 'c3600000-0000-4000-8000-000000000201', null, null, false
);
select public.validate_vehicle_cost_component(
  'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000011',
  'c3600000-0000-4000-8000-000000000503',
  'c3600000-0000-4000-8000-000000000401',
  'accounts_payable', null, null, null, false
);

select is(
  (select accounting_status from public.vehicle_cost_components where id = 'c3600000-0000-4000-8000-000000000501'),
  'already_posted',
  '3) componente marcado ya en 606 queda already_posted sin duplicar asiento'
);

select is(
  (select accounting_status from public.vehicle_cost_components where id = 'c3600000-0000-4000-8000-000000000502'),
  'posted',
  '4) componente pagado en caja queda posted'
);

select is(
  (select balance from public.cash_boxes where id = 'c3600000-0000-4000-8000-000000000201'),
  450000.00::numeric,
  '5) validar costo por caja crea transacción automática y debita saldo de caja'
);

select is(
  (select variance_dop from public.get_vehicle_inventory_gl_reconciliation('c3600000-0000-4000-8000-000000000001') where vehicle_id = 'c3600000-0000-4000-8000-000000000401'),
  0.00::numeric,
  '6) conciliación VIN vs GL da diferencia 0 cuando compra 606 + costos validados coinciden (1,080,000)'
);

-- Venta en USD (tasa 60): el COGS debe quedar en base_debit = 1,080,000.00 DOP (NO 1,080,000 * 60)
insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, sale_type, sale_currency, exchange_rate, status)
values ('c3600000-0000-4000-8000-000000000601', 'c3600000-0000-4000-8000-000000000001', 'SO-C36-USD', 'c3600000-0000-4000-8000-000000000302', 'c3600000-0000-4000-8000-000000000401', 'financed', 'USD', 60, 'confirmed');

insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name, order_id, customer_id, issue_date, subtotal, itbis, total, currency, status)
values ('c3600000-0000-4000-8000-000000000611', 'c3600000-0000-4000-8000-000000000001', 'FAC-C36-USD', 'B01', 'B0100001936', 'Cliente C36', 'c3600000-0000-4000-8000-000000000601', 'c3600000-0000-4000-8000-000000000302', '2026-11-20', 20000, 3600, 23600, 'USD', 'emitted');


select is(
  (select coalesce(sum(l.base_debit), 0)
   from public.journal_entries e
   join public.journal_lines l on l.entry_id = e.id and l.dealer_id = e.dealer_id
   where e.dealer_id = 'c3600000-0000-4000-8000-000000000001'
     and e.source_type = 'invoice_cost' and e.source_id = 'c3600000-0000-4000-8000-000000000611'),
  1080000.00::numeric,
  '7) COGS en venta USD se contabiliza en DOP sin doble multiplicación por tasa'
);

-- Costo tardío validado después de la venta: genera ajuste COGS y mantiene varianza 0 cuando vehículo está sold
update public.vehicles set status = 'sold' where id = 'c3600000-0000-4000-8000-000000000401';
insert into public.vehicle_cost_components (id, dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization, validation_status)
values ('c3600000-0000-4000-8000-000000000504', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000401', 'transport', 10000, 'DOP', 10000, 'capitalize', 'pending');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.validate_vehicle_cost_component(
  'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000011',
  'c3600000-0000-4000-8000-000000000504',
  'c3600000-0000-4000-8000-000000000401',
  'accounts_payable', null, null, null, false
);


select is(
  (select status from public.journal_entries where source_type = 'vehicle_cost_cogs_adjustment' and source_id = 'c3600000-0000-4000-8000-000000000504'),
  'posted',
  '8) costo tardío capitalizado tras la venta genera ajuste COGS automático'
);

select is(
  (select variance_dop from public.get_vehicle_inventory_gl_reconciliation('c3600000-0000-4000-8000-000000000001') where vehicle_id = 'c3600000-0000-4000-8000-000000000401'),
  0.00::numeric,
  '9) vehículo vendido con ajuste COGS mantiene saldo GL inventario 0 y diferencia 0'
);

-- Permuta recibida en nueva orden y factura: asiento trade_in_received + purchase component + reverso al anular factura
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, year, source, status)
values
  ('c3600000-0000-4000-8000-000000000701', 'c3600000-0000-4000-8000-000000000001', 'STK-C36-SALE', '1HGBH41JXMN109701', 'Honda', 'CR-V', 2024, 'dealer_purchase', 'available'),
  ('c3600000-0000-4000-8000-000000000702', 'c3600000-0000-4000-8000-000000000001', 'STK-C36-TI', '1HGBH41JXMN109702', 'Kia', 'Sportage', 2020, 'trade_in', 'available');

insert into public.purchase_orders (id, dealer_id, po_no, status, currency)
values ('c3600000-0000-4000-8000-000000000711', 'c3600000-0000-4000-8000-000000000001', 'PO-C36-TI', 'received', 'DOP');

insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, sale_type, sale_currency, exchange_rate, status)
values ('c3600000-0000-4000-8000-000000000721', 'c3600000-0000-4000-8000-000000000001', 'SO-C36-TI', 'c3600000-0000-4000-8000-000000000302', 'c3600000-0000-4000-8000-000000000701', 'financed', 'DOP', 1, 'confirmed');

insert into public.sale_trade_ins (
  id, dealer_id, sale_order_id, vehicle_id, purchase_order_id, owner_id,
  agreed_value, applied_amount, currency, acquisition_doc_ref, status
) values (
  'c3600000-0000-4000-8000-000000000731', 'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000721', 'c3600000-0000-4000-8000-000000000702',
  'c3600000-0000-4000-8000-000000000711', 'c3600000-0000-4000-8000-000000000302',
  400000, 400000, 'DOP', 'ACTA-TI-001', 'active'
);

insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name, order_id, customer_id, issue_date, subtotal, itbis, total, currency, status)
values ('c3600000-0000-4000-8000-000000000741', 'c3600000-0000-4000-8000-000000000001', 'FAC-C36-TI', 'B01', 'B0100002936', 'Cliente C36', 'c3600000-0000-4000-8000-000000000721', 'c3600000-0000-4000-8000-000000000302', '2026-11-22', 1000000, 180000, 1180000, 'DOP', 'emitted');

select is(
  (select status from public.journal_entries where source_type = 'trade_in_received' and source_id = 'c3600000-0000-4000-8000-000000000731' and reversal_of is null),
  'posted',
  '10) facturar orden con permuta contabiliza trade_in_received'
);

select is(
  (select count(*) from public.vehicle_cost_components where vehicle_id = 'c3600000-0000-4000-8000-000000000702' and concept = 'purchase' and validation_status = 'validated' and base_amount = 400000),
  1::bigint,
  '11) permuta crea componente purchase validado en el vehículo recibido'
);

select is(
  (select variance_dop from public.get_vehicle_inventory_gl_reconciliation('c3600000-0000-4000-8000-000000000001') where vehicle_id = 'c3600000-0000-4000-8000-000000000702'),
  0.00::numeric,
  '12) vehículo recibido en permuta concilia con saldo GL inventario (400,000)'
);

-- Anular factura reversa asiento de permuta
update public.invoices set status = 'cancelled', cancelled_at = now(), cancellation_type = 1 where id = 'c3600000-0000-4000-8000-000000000741';

select is(
  (select status from public.journal_entries where source_type = 'trade_in_received' and source_id = 'c3600000-0000-4000-8000-000000000731' and reversal_of is null),
  'reversed',
  '13) anular la factura reversa el asiento de permuta'
);


-- Usuario authenticated puede consultar get_vehicle_inventory_gl_reconciliation de su dealer
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c3600000-0000-4000-8000-000000000011","role":"authenticated"}', true);

select is(
  (select count(*) >= 1 from public.get_vehicle_inventory_gl_reconciliation('c3600000-0000-4000-8000-000000000001')),
  true,
  '15) usuario finance del dealer puede consultar conciliación VIN vs GL'
);

-- Validación RLS: otro dealer es rechazado
select throws_ok(
  $$select * from public.get_vehicle_inventory_gl_reconciliation('00000000-0000-4000-8000-000000000099')$$,
  '42501',
  null,
  '16) rechaza conciliación VIN vs GL de otro concesionario'
);

-- Usuario authenticated no puede ejecutar validate_vehicle_cost_component directamente
select throws_ok(
  $$select public.validate_vehicle_cost_component('c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011', 'c3600000-0000-4000-8000-000000000501', 'c3600000-0000-4000-8000-000000000401')$$,
  '42501',
  null,
  '17) authenticated no puede ejecutar validate_vehicle_cost_component'
);

reset role;

select * from finish();
rollback;









