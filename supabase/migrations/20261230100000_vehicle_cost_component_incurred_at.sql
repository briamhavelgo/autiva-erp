-- Add incurred_at (fecha en que se incurrió el costo) to vehicle_cost_components.
-- Existing rows fall back to the registration date (UTC) as the best available approximation.

alter table public.vehicle_cost_components
  add column if not exists incurred_at date;

-- Validated components are immutable by trigger; backfill the new column is a data migration.
alter table public.vehicle_cost_components
  disable trigger vehicle_cost_components_validated_immutable;

update public.vehicle_cost_components
   set incurred_at = (created_at at time zone 'UTC')::date
 where incurred_at is null;

alter table public.vehicle_cost_components
  enable trigger vehicle_cost_components_validated_immutable;

alter table public.vehicle_cost_components
  alter column incurred_at set default current_date,
  alter column incurred_at set not null;
