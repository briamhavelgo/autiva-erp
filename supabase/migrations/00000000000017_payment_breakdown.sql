-- 17_payment_breakdown.sql
-- Datos de trazabilidad para pagos tradicionales.

alter table public.sale_orders
  add column bank_origin_destination text;

alter table public.invoices
  add column bank_origin_destination text;
