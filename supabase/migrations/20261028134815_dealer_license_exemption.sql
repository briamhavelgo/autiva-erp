-- =====================================================================
-- Dealer license exemption (SuperAdmin only)
--
-- A dealer can be marked as exempt from the license fee without changing
-- its plan or status. The flag is managed exclusively through the admin
-- RPC; the existing owner/admin update policy must not allow self-exemption.
-- =====================================================================

alter table public.dealers
  add column if not exists license_exempt boolean not null default false;

comment on column public.dealers.license_exempt is
  'Superadmin-only: dealer is exempt from the license fee regardless of plan.';

create or replace function public.dealers_plan_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_superadmin()
     and (
       new.plan is distinct from old.plan
       or new.status is distinct from old.status
       or new.license_exempt is distinct from old.license_exempt
     ) then
    raise exception 'solo el superadmin puede cambiar plan, estado o exención de licencia'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Replace the four-argument RPC. The trailing default keeps calls that only
-- send plan/status/name working; those calls preserve the current exemption.
drop function if exists public.admin_update_dealer(uuid, text, text, text);

create or replace function public.admin_update_dealer(
  p_dealer_id uuid,
  p_plan text default null,
  p_status text default null,
  p_name text default null,
  p_license_exempt boolean default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old public.dealers%rowtype;
  v_plan text;
  v_status public.dealer_status;
  v_name text;
  v_license_exempt boolean;
begin
  if not public.is_superadmin() then raise exception 'superadmin required'; end if;
  if p_plan is not null and p_plan not in ('starter', 'pro') then raise exception 'invalid plan'; end if;
  if p_status is not null and p_status not in ('trial', 'active', 'suspended') then raise exception 'invalid status'; end if;

  select * into v_old from public.dealers where id = p_dealer_id;
  if v_old is null then raise exception 'dealer not found'; end if;

  v_plan := coalesce(p_plan, v_old.plan);
  v_status := coalesce(p_status::public.dealer_status, v_old.status);
  v_name := coalesce(p_name, v_old.name);
  v_license_exempt := coalesce(p_license_exempt, v_old.license_exempt);

  if v_plan = v_old.plan
     and v_status = v_old.status
     and v_name = v_old.name
     and v_license_exempt = v_old.license_exempt then
    return;
  end if;

  update public.dealers
  set plan = v_plan,
      status = v_status,
      name = v_name,
      license_exempt = v_license_exempt
  where id = p_dealer_id;

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    p_dealer_id,
    null,
    'status_change',
    'dealers',
    p_dealer_id::text,
    jsonb_build_object(
      'plan_old', v_old.plan, 'plan_new', v_plan,
      'status_old', v_old.status::text, 'status_new', v_status::text,
      'name_old', v_old.name, 'name_new', v_name,
      'license_exempt_old', v_old.license_exempt,
      'license_exempt_new', v_license_exempt
    )
  );
end;
$$;

revoke execute on function public.admin_update_dealer(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.admin_update_dealer(uuid, text, text, text, boolean) to authenticated;
