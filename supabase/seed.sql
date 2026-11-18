-- =====================================================================
-- seed.sql — Datos de desarrollo local: superadmin y concesionario demo.
-- Solo lo aplica `supabase db reset`. `supabase db push` (remoto) NO lo ejecuta.
-- =====================================================================

-- Usuario superadmin local (solo dev). Para habilitar otro, marca
-- app_metadata.superadmin = true y vuelve a iniciar sesión.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  '00000000-0000-0000-0000-000000000000',
  '11111111-1111-1111-1111-111111111111',
  'authenticated',
  'authenticated',
  'admin@autiva.io',
  extensions.crypt('Admin123!', extensions.gen_salt('bf')),
  now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"],"superadmin":true}',
  '{"full_name":"Super Admin"}',
  now(),
  now()
where not exists (select 1 from auth.users where email = 'admin@autiva.io');

insert into public.dealers (id, name, slug, legal_name, rnc, status, plan, settings)
values (
  'd0000000-0000-0000-0000-000000000001',
  'Concesionario Demo',
  'demo',
  'Concesionario Demo SRL',
  '131234567',
  'active',
  'starter',
  '{"currency":"DOP","ncf_authorized":true}'
);

insert into public.branches (dealer_id, name, address, is_main)
values ('d0000000-0000-0000-0000-000000000001', 'Sede Principal', 'Av. Winston Churchill #123', true);

insert into public.ncf_sequences (dealer_id, ncf_type, prefix, current) values
  ('d0000000-0000-0000-0000-000000000001', 'B01', 'B01', 0),
  ('d0000000-0000-0000-0000-000000000001', 'B02', 'B02', 0),
  ('d0000000-0000-0000-0000-000000000001', 'B14', 'B14', 0),
  ('d0000000-0000-0000-0000-000000000001', 'B15', 'B15', 0);

insert into public.vehicles (dealer_id, stock_no, vin, make, model, year, color, mileage, status, source, purchase_price, purchase_currency, list_price, list_currency) values
  ('d0000000-0000-0000-0000-000000000001', 'A-0001', '1HGCG1651WA029311', 'Honda', 'Civic', 2021, 'Blanco', 18500, 'available', 'auction_copart', 8500, 'USD', 1190000, 'DOP'),
  ('d0000000-0000-0000-0000-000000000001', 'A-0002', 'KMHDN45D14U047852', 'Hyundai', 'Tucson', 2020, 'Gris', 32000, 'available', 'purchase', 12500, 'USD', 1650000, 'DOP'),
  ('d0000000-0000-0000-0000-000000000001', 'A-0003', '3VWFE21C04M000011', 'Volkswagen', 'Golf', 2019, 'Negro', 41000, 'in_repair', 'purchase', 9800, 'USD', 1320000, 'DOP');

insert into public.vehicle_costs (dealer_id, vehicle_id, type, amount, currency, note) values
  ('d0000000-0000-0000-0000-000000000001', (select id from public.vehicles where stock_no = 'A-0001'), 'auction_fee', 450, 'USD', 'Fee Copart'),
  ('d0000000-0000-0000-0000-000000000001', (select id from public.vehicles where stock_no = 'A-0001'), 'transport', 35000, 'DOP', 'Flete a patio');

insert into public.customers (dealer_id, full_name, phone, email) values
  ('d0000000-0000-0000-0000-000000000001', 'Cliente de Prueba', '809-555-0101', 'cliente@example.com');

insert into public.leads (dealer_id, name, phone, email, source, stage, interest_make, interest_model, budget, amount) values
  ('d0000000-0000-0000-0000-000000000001', 'Juan Pérez', '809-555-0142', 'juan@example.com', 'web', 'proposal', 'Honda', 'Civic', 1200000, 1180000),
  ('d0000000-0000-0000-0000-000000000001', 'María Gómez', '829-555-0188', 'maria@example.com', 'walkin', 'negotiation', 'Hyundai', 'Tucson', 1700000, 1600000);

insert into public.demo_requests (full_name, email, phone, company, message) values
  ('Empresa Interesada', 'interesado@empresa.com', '809-555-0100', 'Autos del Este', 'Queremos probar el ERP');

-- =====================================================================
-- Datos de prueba contables (#21, #22 y #23) para Concesionario Demo
-- =====================================================================

insert into public.dealer_accounting_profiles (
  dealer_id, version, status, legal_name, document_number,
  framework_code, framework_name, effective_from, approved_at,
  approver_name, approver_function, evidence_reference
) values (
  'd0000000-0000-0000-0000-000000000001', 1, 'active',
  'Concesionario Demo SRL', '131234567',
  'niif_pymes', 'NIIF para las PYMES', '2026-01-01', now(),
  'Contador Demo', 'Contador', 'seed-local-dev'
);

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status) values
  ('d0000000-0000-0000-0000-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.accounting_accounts (id, dealer_id, code, name, type, parent_id, is_postable) values
  ('d0000000-0000-0000-0001-000000001000', 'd0000000-0000-0000-0000-000000000001', '1000', 'Activos', 'asset', null, false),
  ('d0000000-0000-0000-0001-000000002000', 'd0000000-0000-0000-0000-000000000001', '2000', 'Pasivos', 'liability', null, false),
  ('d0000000-0000-0000-0001-000000004000', 'd0000000-0000-0000-0000-000000000001', '4000', 'Ingresos', 'income', null, false),
  ('d0000000-0000-0000-0001-000000005000', 'd0000000-0000-0000-0000-000000000001', '5000', 'Costos y Gastos', 'expense', null, false),
  ('d0000000-0000-0000-0001-000000001101', 'd0000000-0000-0000-0000-000000000001', '1101', 'Caja General', 'asset', 'd0000000-0000-0000-0001-000000001000', true),
  ('d0000000-0000-0000-0001-000000001102', 'd0000000-0000-0000-0000-000000000001', '1102', 'Bancos DOP', 'asset', 'd0000000-0000-0000-0001-000000001000', true),
  ('d0000000-0000-0000-0001-000000001201', 'd0000000-0000-0000-0000-000000000001', '1201', 'Cuentas por Cobrar Clientes', 'asset', 'd0000000-0000-0000-0001-000000001000', true),
  ('d0000000-0000-0000-0001-000000001301', 'd0000000-0000-0000-0000-000000000001', '1301', 'Inventario de Vehículos', 'asset', 'd0000000-0000-0000-0001-000000001000', true),
  ('d0000000-0000-0000-0001-000000001401', 'd0000000-0000-0000-0000-000000000001', '1401', 'ITBIS Adelantado', 'asset', 'd0000000-0000-0000-0001-000000001000', true),
  ('d0000000-0000-0000-0001-000000002101', 'd0000000-0000-0000-0000-000000000001', '2101', 'Cuentas por Pagar Proveedores', 'liability', 'd0000000-0000-0000-0001-000000002000', true),
  ('d0000000-0000-0000-0001-000000002201', 'd0000000-0000-0000-0000-000000000001', '2201', 'ITBIS por Pagar', 'liability', 'd0000000-0000-0000-0001-000000002000', true),
  ('d0000000-0000-0000-0001-000000002202', 'd0000000-0000-0000-0000-000000000001', '2202', 'Tasas y Cargos por Pagar (Placa/Marbete/CO2)', 'liability', 'd0000000-0000-0000-0001-000000002000', true),
  ('d0000000-0000-0000-0001-000000002301', 'd0000000-0000-0000-0000-000000000001', '2301', 'Por Pagar a Consignantes', 'liability', 'd0000000-0000-0000-0001-000000002000', true),
  ('d0000000-0000-0000-0001-000000002401', 'd0000000-0000-0000-0000-000000000001', '2401', 'Retenciones por Pagar', 'liability', 'd0000000-0000-0000-0001-000000002000', true),
  ('d0000000-0000-0000-0001-000000004101', 'd0000000-0000-0000-0000-000000000001', '4101', 'Ingresos por Venta de Vehículos', 'income', 'd0000000-0000-0000-0001-000000004000', true),
  ('d0000000-0000-0000-0001-000000004102', 'd0000000-0000-0000-0000-000000000001', '4102', 'Ingresos por Comisiones de Consignación', 'income', 'd0000000-0000-0000-0001-000000004000', true),
  ('d0000000-0000-0000-0001-000000005101', 'd0000000-0000-0000-0000-000000000001', '5101', 'Costo de Venta de Vehículos', 'expense', 'd0000000-0000-0000-0001-000000005000', true);

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id) values
  ('d0000000-0000-0000-0000-000000000001', 'sale_credit', 'accounts_receivable', 'd0000000-0000-0000-0001-000000001201'),
  ('d0000000-0000-0000-0000-000000000001', 'sale_credit', 'sales_revenue', 'd0000000-0000-0000-0001-000000004101'),
  ('d0000000-0000-0000-0000-000000000001', 'sale_credit', 'tax_payable', 'd0000000-0000-0000-0001-000000002201'),
  ('d0000000-0000-0000-0000-000000000001', 'sale_credit', 'fees_payable', 'd0000000-0000-0000-0001-000000002202'),
  ('d0000000-0000-0000-0000-000000000001', 'sale_cash', 'cash', 'd0000000-0000-0000-0001-000000001101'),
  ('d0000000-0000-0000-0000-000000000001', 'sale_cash', 'bank', 'd0000000-0000-0000-0001-000000001102'),
  ('d0000000-0000-0000-0000-000000000001', 'sale_cash', 'sales_revenue', 'd0000000-0000-0000-0001-000000004101'),
  ('d0000000-0000-0000-0000-000000000001', 'sale_cash', 'tax_payable', 'd0000000-0000-0000-0001-000000002201'),
  ('d0000000-0000-0000-0000-000000000001', 'sale_cash', 'fees_payable', 'd0000000-0000-0000-0001-000000002202'),
  ('d0000000-0000-0000-0000-000000000001', 'cost_of_sale', 'cost_of_sales', 'd0000000-0000-0000-0001-000000005101'),
  ('d0000000-0000-0000-0000-000000000001', 'cost_of_sale', 'inventory', 'd0000000-0000-0000-0001-000000001301'),
  ('d0000000-0000-0000-0000-000000000001', 'customer_collection', 'cash', 'd0000000-0000-0000-0001-000000001101'),
  ('d0000000-0000-0000-0000-000000000001', 'customer_collection', 'bank', 'd0000000-0000-0000-0001-000000001102'),
  ('d0000000-0000-0000-0000-000000000001', 'customer_collection', 'tax_receivable', 'd0000000-0000-0000-0001-000000001401'),
  ('d0000000-0000-0000-0000-000000000001', 'customer_collection', 'accounts_receivable', 'd0000000-0000-0000-0001-000000001201'),
  ('d0000000-0000-0000-0000-000000000001', 'consignment_sale', 'accounts_receivable', 'd0000000-0000-0000-0001-000000001201'),
  ('d0000000-0000-0000-0000-000000000001', 'consignment_sale', 'consignment_payable', 'd0000000-0000-0000-0001-000000002301'),
  ('d0000000-0000-0000-0000-000000000001', 'consignment_sale', 'commission_income', 'd0000000-0000-0000-0001-000000004102'),
  ('d0000000-0000-0000-0000-000000000001', 'consignment_sale', 'tax_payable', 'd0000000-0000-0000-0001-000000002201'),
  ('d0000000-0000-0000-0000-000000000001', 'consignment_sale', 'fees_payable', 'd0000000-0000-0000-0001-000000002202'),
  ('d0000000-0000-0000-0000-000000000001', 'purchase_credit', 'inventory', 'd0000000-0000-0000-0001-000000001301'),
  ('d0000000-0000-0000-0000-000000000001', 'purchase_credit', 'tax_receivable', 'd0000000-0000-0000-0001-000000001401'),
  ('d0000000-0000-0000-0000-000000000001', 'purchase_credit', 'accounts_payable', 'd0000000-0000-0000-0001-000000002101'),
  ('d0000000-0000-0000-0000-000000000001', 'supplier_payment_withholding', 'accounts_payable', 'd0000000-0000-0000-0001-000000002101'),
  ('d0000000-0000-0000-0000-000000000001', 'supplier_payment_withholding', 'bank', 'd0000000-0000-0000-0001-000000001102'),
  ('d0000000-0000-0000-0000-000000000001', 'supplier_payment_withholding', 'withholding_payable', 'd0000000-0000-0000-0001-000000002401');

-- Operación de prueba (orden + tasas + costo + factura + cobro) para ver asientos trazables y conciliación en /accounting
insert into public.vehicle_cost_components (
  dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization, validation_status
) values (
  'd0000000-0000-0000-0000-000000000001',
  (select id from public.vehicles where dealer_id = 'd0000000-0000-0000-0000-000000000001' and stock_no = 'A-0002'),
  'purchase', 1100000, 'DOP', 1100000, 'capitalize', 'validated'
);

insert into public.sale_orders (
  id, dealer_id, order_no, customer_id, vehicle_id, status, sale_type, sale_price, sale_currency, down_payment, financed_amount
) values (
  'd0000000-0000-0000-0002-000000000001',
  'd0000000-0000-0000-0000-000000000001',
  'ORD-DEMO-001',
  (select id from public.customers where dealer_id = 'd0000000-0000-0000-0000-000000000001' limit 1),
  (select id from public.vehicles where dealer_id = 'd0000000-0000-0000-0000-000000000001' and stock_no = 'A-0002'),
  'confirmed', 'financed', 1650000, 'DOP', 350000, 1300000
);

insert into public.sale_order_fees (dealer_id, sale_order_id, concept, amount, currency, mode, base_amount) values
  ('d0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0002-000000000001', 'placa', 18000, 'DOP', 'additional', 18000),
  ('d0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0002-000000000001', 'marbete', 3000, 'DOP', 'additional', 3000);

insert into public.invoices (
  id, dealer_id, order_id, invoice_no, ncf_type, ncf, customer_id, customer_name,
  subtotal, itbis, total, currency, issue_date
) values (
  'd0000000-0000-0000-0003-000000000001',
  'd0000000-0000-0000-0000-000000000001',
  'd0000000-0000-0000-0002-000000000001',
  'FAC-DEMO-001', 'B02', 'B0200000001',
  (select id from public.customers where dealer_id = 'd0000000-0000-0000-0000-000000000001' limit 1),
  'Cliente de Prueba',
  1671000, 0, 1671000, 'DOP', '2026-11-18'
);

insert into public.payments (
  id, dealer_id, sale_order_id, amount, currency, method, date, record_status
) values (
  'd0000000-0000-0000-0004-000000000001',
  'd0000000-0000-0000-0000-000000000001',
  'd0000000-0000-0000-0002-000000000001',
  350000, 'DOP', 'transfer', '2026-11-18', 'active'
);
