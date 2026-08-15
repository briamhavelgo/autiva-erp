-- -----------------------------------------------------------------------------
-- 27_vehicle_costs_source.sql
-- Add source_type and source_id to public.vehicle_costs for automated cost tracking
-- -----------------------------------------------------------------------------

alter table public.vehicle_costs
  add column if not exists source_type text not null default 'manual',
  add column if not exists source_id uuid;

create index if not exists vehicle_costs_source_idx
  on public.vehicle_costs (vehicle_id, source_type, source_id);
