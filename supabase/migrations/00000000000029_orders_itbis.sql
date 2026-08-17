-- -----------------------------------------------------------------------------
-- 29_orders_itbis.sql
-- Persistencia de ITBIS y Subtotal en órdenes de compra y venta.
-- -----------------------------------------------------------------------------

alter table public.purchase_orders
  add column if not exists subtotal numeric(14,2) not null default 0,
  add column if not exists itbis numeric(14,2) not null default 0;

alter table public.purchase_order_items
  add column if not exists itbis numeric(14,2) not null default 0;

alter table public.sale_orders
  add column if not exists subtotal numeric(14,2) not null default 0,
  add column if not exists itbis numeric(14,2) not null default 0,
  add column if not exists total numeric(14,2) not null default 0;

-- Backfill para órdenes de venta existentes
update public.sale_orders
set
  itbis = round((sale_price / 1.18) * 0.18, 2),
  subtotal = round((sale_price / 1.18) + placa_amount + marbete_amount + co2_amount, 2),
  total = round(sale_price + placa_amount + marbete_amount + co2_amount, 2)
where total = 0 and sale_price > 0;

-- Backfill para órdenes de compra existentes
update public.purchase_orders
set
  itbis = case when dealer_invoice_no is not null then round((total / 1.18) * 0.18, 2) else 0 end,
  subtotal = total - (case when dealer_invoice_no is not null then round((total / 1.18) * 0.18, 2) else 0 end)
where subtotal = 0 and total > 0;

comment on column public.purchase_orders.subtotal is 'Subtotal sin ITBIS o base neta de la orden de compra';
comment on column public.purchase_orders.itbis is 'ITBIS crédito fiscal de la orden de compra';
comment on column public.purchase_order_items.itbis is 'ITBIS por línea de orden de compra';
comment on column public.sale_orders.subtotal is 'Subtotal de la orden de venta (Vehículo sin ITBIS + Tasas DGII)';
comment on column public.sale_orders.itbis is 'ITBIS débito fiscal (18%) de la orden de venta';
comment on column public.sale_orders.total is 'Monto total facturable de la orden de venta (Subtotal + ITBIS)';
