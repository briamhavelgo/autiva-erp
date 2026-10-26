-- Índices para las FKs que participan en joins, filtros y chequeos de borrado.
-- Deja fuera actores (created_by/voided_by) y columnas de reporting poco consultadas
-- para no sumar costo de escritura sin beneficio medible.

-- RLS / dealer_id en tablas hijas sin índice de cobertura.
create index if not exists amortizations_dealer_idx on public.amortizations (dealer_id);
create index if not exists invoice_lines_dealer_idx on public.invoice_lines (dealer_id);
create index if not exists purchase_order_items_dealer_idx on public.purchase_order_items (dealer_id);
create index if not exists repair_order_items_dealer_idx on public.repair_order_items (dealer_id);
create index if not exists repair_order_mechanics_dealer_idx on public.repair_order_mechanics (dealer_id);
create index if not exists sale_contracts_dealer_idx on public.sale_contracts (dealer_id);
create index if not exists vehicle_costs_dealer_idx on public.vehicle_costs (dealer_id);
create index if not exists vehicle_exits_dealer_idx on public.vehicle_exits (dealer_id);

-- Ventas y facturación.
create index if not exists invoices_customer_idx on public.invoices (customer_id);
create index if not exists invoices_order_idx on public.invoices (order_id);
create index if not exists invoices_branch_idx on public.invoices (branch_id);
create index if not exists sale_orders_customer_idx on public.sale_orders (customer_id);
create index if not exists sale_orders_vehicle_idx on public.sale_orders (vehicle_id);
create index if not exists sale_orders_salesperson_idx on public.sale_orders (salesperson_id);
create index if not exists sale_orders_lead_idx on public.sale_orders (lead_id);
create index if not exists sale_orders_branch_idx on public.sale_orders (branch_id);

-- Finanzas y comisiones.
create index if not exists payments_receivable_idx on public.payments (receivable_id);
create index if not exists payments_payable_idx on public.payments (payable_id);
create index if not exists payments_bank_account_idx on public.payments (bank_account_id);
create index if not exists receivables_customer_idx on public.receivables (customer_id);
create index if not exists receivables_sale_order_idx on public.receivables (sale_order_id);
create index if not exists commissions_sale_order_idx on public.commissions (sale_order_id);
create index if not exists commissions_salesperson_idx on public.commissions (salesperson_id);
create index if not exists payables_supplier_idx on public.payables (supplier_id);
create index if not exists purchase_orders_supplier_idx on public.purchase_orders (supplier_id);
create index if not exists transactions_bank_account_idx on public.transactions (bank_account_id);
create index if not exists transactions_cost_center_idx on public.transactions (cost_center_id);

-- Taller, CRM y reclamaciones.
create index if not exists repair_orders_vehicle_idx on public.repair_orders (vehicle_id);
create index if not exists repair_orders_branch_idx on public.repair_orders (branch_id);
create index if not exists repair_order_mechanics_mechanic_idx on public.repair_order_mechanics (mechanic_id);
create index if not exists leads_assigned_to_idx on public.leads (assigned_to);
create index if not exists leads_branch_idx on public.leads (branch_id);
create index if not exists post_sale_claims_sale_order_idx on public.post_sale_claims (sale_order_id);

-- Catálogos y sedes.
create index if not exists customers_branch_idx on public.customers (branch_id);
create index if not exists vehicles_branch_idx on public.vehicles (branch_id);
create index if not exists profiles_branch_idx on public.profiles (branch_id);
create index if not exists cash_boxes_branch_idx on public.cash_boxes (branch_id);
create index if not exists purchase_order_items_vehicle_idx on public.purchase_order_items (vehicle_id);
create index if not exists auctions_vehicle_idx on public.auctions (vehicle_id);
