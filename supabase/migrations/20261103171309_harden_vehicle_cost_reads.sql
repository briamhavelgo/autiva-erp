-- Keep cost data out of the authenticated Data API; ERP reads it server-side after its role checks.
revoke select on table public.vehicle_costs from anon, authenticated;
grant select on table public.vehicle_costs to service_role;

revoke select on table public.vehicles from anon, authenticated;
grant select (
  id,
  dealer_id,
  branch_id,
  stock_no,
  vin,
  make,
  model,
  year,
  color,
  mileage,
  engine,
  transmission,
  status,
  source,
  lot_number,
  co2_g_km,
  list_price,
  list_currency,
  acquired_at,
  arrived_at,
  location,
  description,
  created_at,
  updated_at,
  photos
) on table public.vehicles to authenticated;
grant select on table public.vehicles to service_role;
