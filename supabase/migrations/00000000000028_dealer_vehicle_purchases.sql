-- -----------------------------------------------------------------------------
-- 28_dealer_vehicle_purchases.sql
-- Track vehicles bought from another dealer and the source invoice.
-- -----------------------------------------------------------------------------

alter table public.suppliers
  add column if not exists is_dealer boolean not null default false;

alter table public.vehicles
  add column if not exists supplier_id uuid references public.suppliers on delete set null,
  add column if not exists dealer_invoice_no text,
  add column if not exists placa_currency currency not null default 'DOP',
  add column if not exists co2_currency currency not null default 'DOP';

alter table public.purchase_orders
  add column if not exists dealer_invoice_no text;

create index if not exists vehicles_supplier_idx on public.vehicles (supplier_id);

comment on column public.vehicles.supplier_id is 'Dealer proveedor cuando source = dealer_purchase';
comment on column public.vehicles.dealer_invoice_no is 'NCF o número de factura del dealer proveedor';
comment on column public.vehicles.placa_currency is 'Moneda del monto manual de Primera Placa';
comment on column public.vehicles.co2_currency is 'Moneda del monto manual de emisiones CO2';
comment on column public.purchase_orders.dealer_invoice_no is 'NCF o número de factura del dealer proveedor';
