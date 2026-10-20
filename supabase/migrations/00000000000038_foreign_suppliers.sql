-- =====================================================================
-- 38_foreign_suppliers.sql — Puente Finanzas → 609.
-- Marca proveedores no residentes (con país ISO numérico del 609) y
-- enlaza cada registro 609 con el pago de Finanzas que lo origina.
-- =====================================================================

alter table public.suppliers
  add column is_foreign boolean not null default false,
  add column country_code text;

alter table public.suppliers
  add constraint suppliers_country_code_check
    check (country_code is null or country_code ~ '^\d{3}$'),
  add constraint suppliers_country_foreign_check
    check (country_code is null or is_foreign);

-- La FK compuesta depende de `payments_id_dealer_unique`, creada en una
-- migración con timestamp posterior. Se agrega en 20261019120100 para que
-- `db reset` funcione en orden.
alter table public.foreign_service_payments
  add column payment_id uuid;

create unique index foreign_service_payments_payment_unique_idx
  on public.foreign_service_payments (payment_id)
  where payment_id is not null;

comment on column public.suppliers.is_foreign is 'Non-resident provider; payments to it are reported in DGII format 609.';
comment on column public.suppliers.country_code is 'Three-digit ISO country code used by DGII format 609.';
comment on column public.foreign_service_payments.payment_id is 'Finance payment that originated this 609 entry (one 609 per payment).';
