-- CRM notifications extend inbox access only for operational CRM roles on a live Pro plan.
create policy notifications_crm_access_select
  on public.notifications as permissive for select to authenticated
  using (
    app = 'crm'
    and dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
    and (select public.has_crm_access())
  );

-- Keep the existing owner-only ERP policy while preventing it from bypassing the CRM plan/role gate.
create policy notifications_crm_access_select_guard
  on public.notifications as restrictive for select to authenticated
  using (
    app <> 'crm'
    or (
      dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
      and (select public.has_crm_access())
    )
  );

create policy notifications_crm_access_update
  on public.notifications as permissive for update to authenticated
  using (
    app = 'crm'
    and dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
    and (select public.has_crm_access())
  )
  with check (
    app = 'crm'
    and dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
    and (select public.has_crm_access())
  );

create policy notifications_crm_access_update_guard
  on public.notifications as restrictive for update to authenticated
  using (
    app <> 'crm'
    or (
      dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
      and (select public.has_crm_access())
    )
  )
  with check (
    app <> 'crm'
    or (
      dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
      and (select public.has_crm_access())
    )
  );
