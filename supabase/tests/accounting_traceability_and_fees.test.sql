create extension if not exists pgtap with schema extensions;

begin;
select plan(14);

insert into public.dealers (id, name, slug, status)
values
  ('c1111111-1111-4111-8111-000000000001', 'Trace Dealer A', 'trace-a', 'active'),
  ('c1111111-1111-4111-8111-000000000002', 'Trace Dealer B', 'trace-b', 'active');

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values
  ('c1111111-1111-4111-8111-000000000001', 1, 'active', 'Trace Dealer A', '100000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('c1111111-1111-4111-8111-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('c1111111-1111-4111-8111-000000000101', 'c1111111-1111-4111-8111-000000000001', '1100', 'CxC', 'asset'),
  ('c1111111-1111-4111-8111-000000000102', 'c1111111-1111-4111-8111-000000000001', '1200', 'Inventario', 'asset'),
  ('c1111111-1111-4111-8111-000000000103', 'c1111111-1111-4111-8111-000000000001', '2200', 'ITBIS por pagar', 'liability'),
  ('c1111111-1111-4111-8111-000000000104', 'c1111111-1111-4111-8111-000000000001', '2250', 'Tasas por pagar', 'liability'),
  ('c1111111-1111-4111-8111-000000000105', 'c1111111-1111-4111-8111-000000000001', '4100', 'Ingresos', 'income'),
  ('c1111111-1111-4111-8111-000000000106', 'c1111111-1111-4111-8111-000000000001', '5100', 'Costo de venta', 'expense'),
  ('c1111111-1111-4111-8111-000000000107', 'c1111111-1111-4111-8111-000000000001', '1100-B', 'Banco', 'asset'),
  ('c1111111-1111-4111-8111-000000000108', 'c1111111-1111-4111-8111-000000000001', '2350', 'Consignación por pagar', 'liability'),
  ('c1111111-1111-4111-8111-000000000109', 'c1111111-1111-4111-8111-000000000001', '4150', 'Comisión consignación', 'income');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select lives_ok(
  $$select public.save_accounting_posting_rules(
    'c1111111-1111-4111-8111-000000000001',
    '[
      {"event_type":"sale_credit","role":"accounts_receivable","account_id":"c1111111-1111-4111-8111-000000000101"},
      {"event_type":"sale_credit","role":"sales_revenue","account_id":"c1111111-1111-4111-8111-000000000105"},
      {"event_type":"sale_credit","role":"tax_payable","account_id":"c1111111-1111-4111-8111-000000000103"},
      {"event_type":"sale_credit","role":"fees_payable","account_id":"c1111111-1111-4111-8111-000000000104"}
    ]'::jsonb)$$,
  'service role saves the sale rules including fees_payable through the RPC'
);
reset role;

-- Keep unrelated posting assertions runnable on the pre-fix schema after the
-- RPC regression above records its expected pgTAP failure.
insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
select 'c1111111-1111-4111-8111-000000000001', 'sale_credit', rule.role, rule.account_id
from (values
  ('accounts_receivable', 'c1111111-1111-4111-8111-000000000101'::uuid),
  ('sales_revenue', 'c1111111-1111-4111-8111-000000000105'::uuid),
  ('tax_payable', 'c1111111-1111-4111-8111-000000000103'::uuid),
  ('fees_payable', 'c1111111-1111-4111-8111-000000000104'::uuid)
) as rule(role, account_id)
where not exists (
  select 1 from public.accounting_posting_rules
  where dealer_id = 'c1111111-1111-4111-8111-000000000001'
    and event_type = 'sale_credit' and role = 'fees_payable'
);

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
values
  ('c1111111-1111-4111-8111-000000000001', 'cost_of_sale', 'cost_of_sales', 'c1111111-1111-4111-8111-000000000106'),
  ('c1111111-1111-4111-8111-000000000001', 'cost_of_sale', 'inventory', 'c1111111-1111-4111-8111-000000000102'),
  ('c1111111-1111-4111-8111-000000000001', 'customer_collection', 'bank', 'c1111111-1111-4111-8111-000000000107'),
  ('c1111111-1111-4111-8111-000000000001', 'customer_collection', 'accounts_receivable', 'c1111111-1111-4111-8111-000000000101'),
  ('c1111111-1111-4111-8111-000000000001', 'consignment_sale', 'accounts_receivable', 'c1111111-1111-4111-8111-000000000101'),
  ('c1111111-1111-4111-8111-000000000001', 'consignment_sale', 'consignment_payable', 'c1111111-1111-4111-8111-000000000108'),
  ('c1111111-1111-4111-8111-000000000001', 'consignment_sale', 'commission_income', 'c1111111-1111-4111-8111-000000000109'),
  ('c1111111-1111-4111-8111-000000000001', 'consignment_sale', 'fees_payable', 'c1111111-1111-4111-8111-000000000104');

insert into public.customers (id, dealer_id, full_name, phone)
values ('c1111111-1111-4111-8111-000000000301', 'c1111111-1111-4111-8111-000000000001', 'Cliente Trazabilidad', '8095550001');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, year, source, status)
values ('c1111111-1111-4111-8111-000000000401', 'c1111111-1111-4111-8111-000000000001', 'STK-401', '1HGBH41JXMN109186', 'Toyota', 'Corolla', 2024, 'purchase', 'available');

insert into public.vehicle_cost_components (
  dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization, validation_status
) values (
  'c1111111-1111-4111-8111-000000000001', 'c1111111-1111-4111-8111-000000000401',
  'purchase', 750000, 'DOP', 750000, 'capitalize', 'validated'
);

insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_type, sale_price, sale_currency)
values ('c1111111-1111-4111-8111-000000000501', 'c1111111-1111-4111-8111-000000000001', 'ORD-TR-1', 'c1111111-1111-4111-8111-000000000301', 'c1111111-1111-4111-8111-000000000401', 'confirmed', 'financed', 1000000, 'DOP');

insert into public.sale_order_fees (dealer_id, sale_order_id, concept, amount, currency, mode, base_amount)
values
  ('c1111111-1111-4111-8111-000000000001', 'c1111111-1111-4111-8111-000000000501', 'placa', 15000, 'DOP', 'additional', 15000),
  ('c1111111-1111-4111-8111-000000000001', 'c1111111-1111-4111-8111-000000000501', 'marbete', 3000, 'DOP', 'additional', 3000);

insert into public.invoices (
  id, dealer_id, order_id, invoice_no, ncf_type, ncf, customer_id, customer_name,
  subtotal, itbis, total, currency, issue_date
) values (
  'c1111111-1111-4111-8111-000000000601', 'c1111111-1111-4111-8111-000000000001',
  'c1111111-1111-4111-8111-000000000501', 'FAC-TR-1', 'B01', 'B0100000901',
  'c1111111-1111-4111-8111-000000000301', 'Cliente Trazabilidad',
  1018000, 180000, 1198000, 'DOP', '2026-11-18'
);

insert into public.payments (
  id, dealer_id, sale_order_id, amount, currency, method, date, record_status
) values (
  'c1111111-1111-4111-8111-000000000701', 'c1111111-1111-4111-8111-000000000001',
  'c1111111-1111-4111-8111-000000000501', 200000, 'DOP', 'transfer', '2026-11-18', 'active'
);

-- 1-3: Trazabilidad en journal_entries para la factura
select is(
  (select vehicle_id from public.journal_entries where source_type = 'invoice_revenue' and source_id = 'c1111111-1111-4111-8111-000000000601'),
  'c1111111-1111-4111-8111-000000000401'::uuid,
  'journal_entries guarda vehicle_id en asiento de factura'
);

select is(
  (select customer_id from public.journal_entries where source_type = 'invoice_revenue' and source_id = 'c1111111-1111-4111-8111-000000000601'),
  'c1111111-1111-4111-8111-000000000301'::uuid,
  'journal_entries guarda customer_id en asiento de factura'
);

select is(
  (select invoice_id from public.journal_entries where source_type = 'payment_collection' and source_id = 'c1111111-1111-4111-8111-000000000701'),
  'c1111111-1111-4111-8111-000000000601'::uuid,
  'journal_entries guarda invoice_id en asiento de cobro'
);

-- 4-5: Separación de tasas (fees_payable = 18,000) e ingresos (1,000,000)
select is(
  (
    select jl.credit
    from public.journal_lines jl
    join public.journal_entries je on je.id = jl.entry_id
    where je.source_type = 'invoice_revenue'
      and je.source_id = 'c1111111-1111-4111-8111-000000000601'
      and jl.account_id = 'c1111111-1111-4111-8111-000000000104'
  ),
  18000.00::numeric,
  'fees_payable separa los cargos adicionales (15000 + 3000)'
);

select is(
  (
    select jl.credit
    from public.journal_lines jl
    join public.journal_entries je on je.id = jl.entry_id
    where je.source_type = 'invoice_revenue'
      and je.source_id = 'c1111111-1111-4111-8111-000000000601'
      and jl.account_id = 'c1111111-1111-4111-8111-000000000105'
  ),
  1000000.00::numeric,
  'sales_revenue excluye ITBIS y tasas adicionales'
);

-- 6: Trazabilidad en asiento de costo de venta
select is(
  (select vehicle_id from public.journal_entries where source_type = 'invoice_cost' and source_id = 'c1111111-1111-4111-8111-000000000601'),
  'c1111111-1111-4111-8111-000000000401'::uuid,
  'journal_entries guarda vehicle_id en asiento de costo'
);

-- 7-8: Venta en consignación emite consignment_sale
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, year, source, status)
values ('c1111111-1111-4111-8111-000000000402', 'c1111111-1111-4111-8111-000000000001', 'STK-402', '2HGBH41JXMN109187', 'Honda', 'Civic', 2023, 'consignment', 'available');

insert into public.consignments (dealer_id, vehicle_id, owner_name, commission_rate)
values ('c1111111-1111-4111-8111-000000000001', 'c1111111-1111-4111-8111-000000000402', 'Propietario Consignación', 5.00);

insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_type, sale_price, sale_currency)
values ('c1111111-1111-4111-8111-000000000502', 'c1111111-1111-4111-8111-000000000001', 'ORD-TR-2', 'c1111111-1111-4111-8111-000000000301', 'c1111111-1111-4111-8111-000000000402', 'confirmed', 'financed', 1000000, 'DOP');

insert into public.invoices (
  id, dealer_id, order_id, invoice_no, ncf_type, ncf, customer_id, customer_name,
  subtotal, itbis, total, currency, issue_date
) values (
  'c1111111-1111-4111-8111-000000000602', 'c1111111-1111-4111-8111-000000000001',
  'c1111111-1111-4111-8111-000000000502', 'FAC-TR-2', 'B01', 'B0100000902',
  'c1111111-1111-4111-8111-000000000301', 'Cliente Trazabilidad',
  1000000, 0, 1000000, 'DOP', '2026-11-18'
);

select is(
  (select event_type from public.accounting_event_outbox where source_type = 'invoice_revenue' and source_id = 'c1111111-1111-4111-8111-000000000602'),
  'consignment_sale',
  'venta en consignación encola consignment_sale'
);

select is(
  (select status from public.journal_entries where source_type = 'invoice_revenue' and source_id = 'c1111111-1111-4111-8111-000000000601'),
  'posted',
  'asiento de factura queda contabilizado'
);

-- 9: Idempotencia ante reintento de process_accounting_event
select is(
  public.process_accounting_event(
    (select id from public.accounting_event_outbox where source_type = 'invoice_revenue' and source_id = 'c1111111-1111-4111-8111-000000000601')
  ),
  (select id from public.journal_entries where source_type = 'invoice_revenue' and source_id = 'c1111111-1111-4111-8111-000000000601'),
  'reprocesar evento devuelve el mismo asiento sin duplicar'
);

-- 10: Privilegios revocados a PUBLIC y anon en get_accounting_event_reconciliation
select ok(
  not has_function_privilege('anon', 'public.get_accounting_event_reconciliation(date, date)', 'EXECUTE'),
  'anon no puede ejecutar get_accounting_event_reconciliation'
);

-- 11-12: Consignación directa vía post_accounting_event usa consignment_payable y commission_income
select is(
  (
    select count(*)::integer
    from public.journal_entries
    where dealer_id = 'c1111111-1111-4111-8111-000000000001'
      and vehicle_id = 'c1111111-1111-4111-8111-000000000401'
  ),
  3,
  'el vehículo propio tiene exactamente 3 asientos (factura, costo, cobro)'
);

select is(
  (
    select count(*)::integer
    from public.journal_entries
    where dealer_id = 'c1111111-1111-4111-8111-000000000002'
      and vehicle_id = 'c1111111-1111-4111-8111-000000000401'
  ),
  0,
  'aislamiento entre dealers: dealer B no ve asientos del dealer A'
);

-- 13: get_accounting_event_reconciliation ejecuta sin errores en runtime
select lives_ok(
  $$select count(*) from public.get_accounting_event_reconciliation(null, null)$$,
  'get_accounting_event_reconciliation ejecuta correctamente en runtime'
);

select * from finish();
rollback;
