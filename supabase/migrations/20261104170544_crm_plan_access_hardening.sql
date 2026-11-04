create or replace function public.has_crm_access()
returns boolean
language sql
stable
set search_path = ''
as $$
  select (select public.is_superadmin())
    or exists (
      select 1
      from public.dealers d
      where d.id = (select public.current_dealer_id())
        and d.plan = 'pro'
    );
$$;

revoke all on function public.has_crm_access() from public, anon, authenticated, service_role;
grant execute on function public.has_crm_access() to authenticated;

-- Keep existing tenant/role policies as grants; these restrictive policies add the live plan gate.
create policy crm_pro_plan_access on public.leads as restrictive for all to authenticated
  using ((select public.has_crm_access()))
  with check ((select public.has_crm_access()));

create policy crm_pro_plan_access on public.lead_activities as restrictive for all to authenticated
  using ((select public.has_crm_access()))
  with check ((select public.has_crm_access()));

create policy crm_pro_plan_access on public.lead_followups as restrictive for all to authenticated
  using ((select public.has_crm_access()))
  with check ((select public.has_crm_access()));

create policy crm_pro_plan_access on public.lead_vehicle_quotes as restrictive for all to authenticated
  using ((select public.has_crm_access()))
  with check ((select public.has_crm_access()));

create policy dealer_lead_stages_insert_pro on public.dealer_lead_stages as restrictive for insert to authenticated
  with check ((select public.has_crm_access()));

create policy dealer_lead_stages_update_pro on public.dealer_lead_stages as restrictive for update to authenticated
  using ((select public.has_crm_access()))
  with check ((select public.has_crm_access()));

create policy dealer_lead_stages_delete_pro on public.dealer_lead_stages as restrictive for delete to authenticated
  using ((select public.has_crm_access()));

create or replace view public.crm_available_vehicles
with (security_invoker = true)
as
select
  id,
  dealer_id,
  stock_no,
  vin,
  make,
  model,
  year,
  color,
  mileage,
  engine,
  transmission,
  list_price,
  list_currency,
  location,
  description,
  photos
from public.vehicles
where status = 'available'
  and (
    (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
    or (select public.is_superadmin())
  )
  and (select public.has_crm_access());
