-- UI/functional audit hardening: preserve bank-account semantics and prevent
-- administrators from leaving a dealer or the platform without a manager.

alter table public.bank_accounts
  add column if not exists holder_name text;

comment on column public.bank_accounts.holder_name is
  'Persona o empresa titular de la cuenta bancaria.';

create or replace function public.check_profile_update_privileges()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('autiva.bypass_profile_trigger', true) = 'true' then
    return new;
  end if;

  if new.id = auth.uid()
     and (
       new.role is distinct from old.role
       or new.dealer_id is distinct from old.dealer_id
       or new.is_active is distinct from old.is_active
     ) then
    raise exception 'No puedes cambiar tu propio rol, concesionario o estado.'
      using errcode = '42501';
  end if;

  if new.role = old.role
     and new.dealer_id is not distinct from old.dealer_id
     and new.is_active = old.is_active then
    return new;
  end if;

  if public.is_superadmin() then
    return new;
  end if;

  if (old.role = 'owner' or new.role = 'owner')
     and not (old.dealer_id is null and new.role = 'owner') then
    raise exception 'Solo superadmin puede transferir o retirar el rol owner.'
      using errcode = '42501';
  end if;

  if public.has_role(array['owner', 'admin'])
     and (old.dealer_id is null or old.dealer_id = public.current_dealer_id())
     and new.dealer_id is not distinct from public.current_dealer_id() then
    return new;
  end if;

  raise exception 'No tienes permisos para cambiar el rol, dealer_id o estado de este usuario.';
end;
$$;

create or replace function public.admin_set_user_active(p_uid uuid, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_target public.profiles%rowtype;
  v_superadmins integer;
  v_active_owners integer;
begin
  if not public.is_superadmin() then raise exception 'superadmin required'; end if;
  if p_uid = auth.uid() then raise exception 'no puedes desactivar tu propia cuenta'; end if;

  select * into v_target from public.profiles where id = p_uid for update;
  if v_target is null then raise exception 'user not found'; end if;

  if not p_active and v_target.is_active then
    select count(*) into v_superadmins
    from auth.users u
    join public.profiles p on p.id = u.id
    where coalesce((u.raw_app_meta_data ->> 'superadmin')::boolean, false)
      and p.is_active;
    if coalesce((select (u.raw_app_meta_data ->> 'superadmin')::boolean from auth.users u where u.id = p_uid), false)
       and v_superadmins <= 1 then
      raise exception 'No puedes desactivar al último superadmin activo';
    end if;

    select count(*) into v_active_owners
    from public.profiles
    where dealer_id = v_target.dealer_id and role = 'owner' and is_active;
    if v_target.role = 'owner' and v_target.dealer_id is not null and v_active_owners <= 1 then
      raise exception 'El dealer debe conservar al menos un owner activo';
    end if;
  end if;

  update public.profiles set is_active = p_active where id = p_uid;
  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (v_target.dealer_id, null, 'status_change', 'users', p_uid::text, jsonb_build_object('is_active', p_active));
end;
$$;

create or replace function public.admin_toggle_superadmin(p_uid uuid, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_meta jsonb;
  v_dealer uuid;
  v_is_superadmin boolean;
  v_superadmins integer;
begin
  if not public.is_superadmin() then raise exception 'superadmin required'; end if;
  if p_uid = auth.uid() then raise exception 'no puedes cambiar tu propio acceso'; end if;
  if not exists (select 1 from auth.users where id = p_uid) then raise exception 'user not found'; end if;

  select coalesce((raw_app_meta_data ->> 'superadmin')::boolean, false), raw_app_meta_data
    into v_is_superadmin, v_meta
  from auth.users where id = p_uid for update;
  if not p_active and v_is_superadmin then
    select count(*) into v_superadmins
    from auth.users
    where coalesce((raw_app_meta_data ->> 'superadmin')::boolean, false);
    if v_superadmins <= 1 then raise exception 'No puedes quitar al último superadmin'; end if;
  end if;

  v_meta := jsonb_set(coalesce(v_meta, '{}'::jsonb), '{superadmin}', to_jsonb(p_active));
  update auth.users set raw_app_meta_data = v_meta, updated_at = now() where id = p_uid;
  select dealer_id into v_dealer from public.profiles where id = p_uid;
  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (v_dealer, null, 'status_change', 'users', p_uid::text, jsonb_build_object('superadmin', p_active));
end;
$$;

create or replace function public.admin_assign_user(p_uid uuid, p_dealer_id uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_role public.user_role;
  v_old public.profiles%rowtype;
begin
  if not public.is_superadmin() then raise exception 'superadmin required'; end if;
  if p_uid = auth.uid() then raise exception 'No puedes reasignar tu propia cuenta'; end if;
  if p_role not in ('owner', 'admin', 'manager', 'sales', 'finance', 'service', 'mechanic', 'viewer') then raise exception 'invalid role'; end if;
  v_role := p_role::public.user_role;
  select * into v_old from public.profiles where id = p_uid for update;
  if v_old is null then raise exception 'user not found'; end if;
  if p_dealer_id is null and v_role = 'owner' then raise exception 'owner requires a dealer'; end if;
  if p_dealer_id is null then v_role := 'viewer'; end if;
  if p_dealer_id is not null and not exists (select 1 from public.dealers where id = p_dealer_id) then
    raise exception 'dealer not found';
  end if;
  if v_role = 'owner' and exists (
    select 1 from public.profiles where dealer_id = p_dealer_id and role = 'owner' and id <> p_uid
  ) then raise exception 'el dealer ya tiene un owner'; end if;
  if v_old.role = 'owner' and (v_role <> 'owner' or p_dealer_id is distinct from v_old.dealer_id)
     and v_old.dealer_id is not null
     and not exists (select 1 from public.profiles where dealer_id = v_old.dealer_id and role = 'owner' and is_active and id <> p_uid) then
    raise exception 'El dealer debe conservar al menos un owner activo';
  end if;

  update public.profiles set dealer_id = p_dealer_id, role = v_role where id = p_uid;
  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (p_dealer_id, null, 'update', 'users', p_uid::text, jsonb_build_object('role', v_role::text, 'dealer_id', p_dealer_id));
end;
$$;

grant execute on function public.admin_set_user_active(uuid, boolean) to authenticated;
grant execute on function public.admin_toggle_superadmin(uuid, boolean) to authenticated;
grant execute on function public.admin_assign_user(uuid, uuid, text) to authenticated;
