-- 25_vehicle_import_taxes.sql
-- Add import tax breakdown and acquisition exchange rate columns to vehicles

ALTER TABLE public.vehicles
  ADD COLUMN IF NOT EXISTS cif_exchange_rate NUMERIC(10,4),
  ADD COLUMN IF NOT EXISTS placa_amount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS marbete_amount NUMERIC(12,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS co2_amount NUMERIC(12,2) DEFAULT 0;

COMMENT ON COLUMN public.vehicles.cif_exchange_rate IS 'Tasa de cambio USD->DOP del Banco Central al momento de la adquisición del vehículo';
COMMENT ON COLUMN public.vehicles.placa_amount IS 'Monto calculado para Primera Placa (17% del CIF en DOP)';
COMMENT ON COLUMN public.vehicles.marbete_amount IS 'Monto calculado para Marbete según antigüedad (DOP)';
COMMENT ON COLUMN public.vehicles.co2_amount IS 'Monto calculado para impuesto de emisiones CO2 (DOP)';
