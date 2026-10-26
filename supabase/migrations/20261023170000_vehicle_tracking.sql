-- -----------------------------------------------------------------------------
-- Trazabilidad del vehículo: fechas de CIF/llegada y etapas del ciclo
-- (adquisición → tránsito → aduana → tasas → llegada → inspección → listo).
-- Una fila por etapa y vehículo: la etapa se registra o se corrige, no se
-- duplica. Los montos viven en vehicle_costs y el evento apunta a su fila.
-- -----------------------------------------------------------------------------

alter table public.vehicles
  add column if not exists cif_issued_at date,
  add column if not exists arrived_at date;

comment on column public.vehicles.cif_issued_at is
  'Fecha de emisión del CIF; base de la consulta de la tasa del Banco Central.';
comment on column public.vehicles.arrived_at is
  'Fecha de llegada física del vehículo al dealer.';
comment on column public.vehicles.cif_exchange_rate is
  'Tasa de cambio USD->DOP del Banco Central a la fecha de emisión del CIF.';

-- Importaciones existentes: la tasa se consultó con acquired_at, así que esa
-- fecha es la mejor aproximación disponible para la emisión del CIF.
update public.vehicles
set cif_issued_at = acquired_at
where cif_usd is not null
  and cif_issued_at is null
  and acquired_at is not null;

create type public.vehicle_tracking_stage as enum (
  'acquisition',
  'shipping',
  'customs',
  'taxes_paid',
  'arrival',
  'inspection',
  'ready_for_sale'
);

create table public.vehicle_tracking_events (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  vehicle_id uuid not null references public.vehicles on delete cascade,
  stage public.vehicle_tracking_stage not null,
  occurred_at date not null,
  reference text,
  notes text,
  cost_id uuid references public.vehicle_costs on delete set null,
  created_by uuid references auth.users on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  unique (vehicle_id, stage)
);

create index vehicle_tracking_events_dealer_idx
  on public.vehicle_tracking_events (dealer_id, occurred_at desc);
create index vehicle_tracking_events_vehicle_idx
  on public.vehicle_tracking_events (vehicle_id, occurred_at);

comment on table public.vehicle_tracking_events is
  'Etapas del ciclo de vida del vehículo, desde la adquisición hasta que queda listo para la venta.';

alter table public.vehicle_tracking_events enable row level security;

revoke all on public.vehicle_tracking_events from anon, authenticated;
grant select, insert, update, delete on public.vehicle_tracking_events to authenticated;
grant all on public.vehicle_tracking_events to service_role;

create policy vehicle_tracking_events_select on public.vehicle_tracking_events
  for select to authenticated
  using ((dealer_id = public.current_dealer_id()) or public.is_superadmin());

create policy vehicle_tracking_events_insert on public.vehicle_tracking_events
  for insert to authenticated
  with check (
    (dealer_id = public.current_dealer_id() and not public.has_role(array['viewer']))
    or public.is_superadmin()
  );

create policy vehicle_tracking_events_update on public.vehicle_tracking_events
  for update to authenticated
  using (
    (dealer_id = public.current_dealer_id() and not public.has_role(array['viewer']))
    or public.is_superadmin()
  )
  with check (
    (dealer_id = public.current_dealer_id() and not public.has_role(array['viewer']))
    or public.is_superadmin()
  );

create policy vehicle_tracking_events_delete on public.vehicle_tracking_events
  for delete to authenticated
  using (
    (dealer_id = public.current_dealer_id() and not public.has_role(array['viewer']))
    or public.is_superadmin()
  );
