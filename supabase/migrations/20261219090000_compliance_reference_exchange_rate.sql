-- Tipo de cambio de referencia para evaluar el umbral de efectivo (Norma DGII 02-2018, art. 34).
--
-- El reporte de transacciones en efectivo se exige desde US$15,000 «o su equivalente en moneda nacional». Un pago en
-- pesos solo puede compararse con el umbral si se conoce el tipo de cambio. La venta o el cobro traen el suyo cuando
-- se registró; este valor cubre el resto. Es opcional: sin él, los pagos en pesos sin tipo de cambio se avisan aparte
-- en vez de adivinarse.
alter table public.dealer_compliance_settings
  add column if not exists reference_exchange_rate numeric(12, 4);

do $$
begin
  alter table public.dealer_compliance_settings
    add constraint dealer_compliance_settings_reference_rate_check
    check (reference_exchange_rate is null or (reference_exchange_rate > 0 and reference_exchange_rate <= 10000));
exception when duplicate_object then null;
end $$;

comment on column public.dealer_compliance_settings.reference_exchange_rate is
  'Pesos por dólar que se usa para convertir pagos en efectivo en pesos cuando no traen su propio tipo de cambio.';
