-- =====================================================================
-- 39_itbis_retained_receipts.sql — ITBIS retenido por el cliente al cobrar.
-- Crédito del IT-1 (retenido por terceros) capturado en el recibo.
-- =====================================================================

alter table public.amortizations
  add column itbis_retained numeric(14, 2) not null default 0 check (itbis_retained >= 0);

comment on column public.amortizations.itbis_retained is 'ITBIS withheld by the customer when collecting this installment; claimed as a credit in IT-1 (period = paid_at).';
