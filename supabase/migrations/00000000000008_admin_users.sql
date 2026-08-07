-- =====================================================================
-- 08_admin_users.sql — Creación y asignación de usuarios (superadmin).
-- Completa el panel /admin/users: crear cuentas, asignar rol y dealer.
-- auth.users sigue siendo solo accesible vía RPCs security definer.
-- =====================================================================

-- Un dealer solo puede tener un owner (aplica a todo el sistema, también
-- a updates directos del ERP vía profiles_update).
create unique index profiles_one_owner_idx on public.profiles (dealer_id)
  where role = 'owner';

-- ----------------------------- crear --------------------------------
-- Crea un usuario (o reclama un email existente sin dealer) y le asigna
-- dealer + rol. El dealer es requerido salvo para superadmins; 'owner'
-- siempre exige dealer y el dealer no debe tener owner aún.
create or replace function public.admin_create_user(
  p_email text,
  p_password text,
  p_full_name text default '',
  p_role text default 'viewer',
  p_dealer_id uuid default null,
  p_is_superadmin boolean default false
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(btrim(p_email));
  v_role public.user_role;
  v_uid uuid;
  v_meta jsonb;
begin
  if not public.is_superadmin() then raise exception 'superadmin required'; end if;
  if p_password is null or length(p_password) < 8 then raise exception 'password too short'; end if;
  if p_role not in ('owner', 'admin', 'manager', 'sales', 'finance', 'service', 'mechanic', 'viewer') then
    raise exception 'invalid role';
  end if;
  v_role := p_role::public.user_role;
  if p_dealer_id is null and not p_is_superadmin then raise exception 'dealer required'; end if;
  if v_role = 'owner' and p_dealer_id is null then raise exception 'owner requires a dealer'; end if;
  if p_dealer_id is not null and not exists (select 1 from public.dealers where id = p_dealer_id) then
    raise exception 'dealer not found';
  end if;
  if v_role = 'owner' and exists (
    select 1 from public.profiles where dealer_id = p_dealer_id and role = 'owner'
  ) then raise exception 'el dealer ya tiene un owner'; end if;

  select id into v_uid from auth.users where email = v_email;

  if v_uid is null then
    v_meta := '{"provider":"email","providers":["email"]}'::jsonb;
    if p_is_superadmin then v_meta := jsonb_set(v_meta, '{superadmin}', 'true'); end if;
    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      phone_change_token, email_change_token_current, reauthentication_token,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at
    )
    values (
      '00000000-0000-0000-0000-000000000000',
      gen_random_uuid(),
      'authenticated',
      'authenticated',
      v_email,
      extensions.crypt(p_password, extensions.gen_salt('bf')),
      now(),
      '', '', '', '', '', '', '',
      v_meta,
      jsonb_build_object('full_name', p_full_name),
      now(),
      now()
    )
    returning id into v_uid;
  else
    if exists (select 1 from public.profiles where id = v_uid and dealer_id is not null) then
      raise exception 'user already has a dealer';
    end if;
    if p_is_superadmin then
      update auth.users
      set raw_app_meta_data = jsonb_set(coalesce(raw_app_meta_data, '{}'::jsonb), '{superadmin}', 'true'),
          updated_at = now()
      where id = v_uid;
    end if;
  end if;

  update public.profiles
  set dealer_id = p_dealer_id, role = v_role,
      full_name = coalesce(nullif(p_full_name, ''), full_name)
  where id = v_uid;

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (p_dealer_id, null, 'create', 'users', v_uid::text,
    jsonb_build_object('role', v_role::text, 'dealer_id', p_dealer_id, 'superadmin', p_is_superadmin));

  return v_uid;
end;
$$;

-- ----------------------------- asignar ------------------------------
-- Asigna (o mueve/desasigna) el rol y dealer de un usuario existente.
-- p_dealer_id null desasigna y fuerza rol viewer.
create or replace function public.admin_assign_user(p_uid uuid, p_dealer_id uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_role public.user_role;
begin
  if not public.is_superadmin() then raise exception 'superadmin required'; end if;
  if p_role not in ('owner', 'admin', 'manager', 'sales', 'finance', 'service', 'mechanic', 'viewer') then
    raise exception 'invalid role';
  end if;
  v_role := p_role::public.user_role;
  if not exists (select 1 from public.profiles where id = p_uid) then raise exception 'user not found'; end if;
  if p_dealer_id is null and v_role = 'owner' then raise exception 'owner requires a dealer'; end if;
  if p_dealer_id is null then v_role := 'viewer'; end if;
  if p_dealer_id is not null and not exists (select 1 from public.dealers where id = p_dealer_id) then
    raise exception 'dealer not found';
  end if;
  if v_role = 'owner' and exists (
    select 1 from public.profiles where dealer_id = p_dealer_id and role = 'owner' and id <> p_uid
  ) then raise exception 'el dealer ya tiene un owner'; end if;

  update public.profiles set dealer_id = p_dealer_id, role = v_role where id = p_uid;

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (p_dealer_id, null, 'update', 'users', p_uid::text,
    jsonb_build_object('role', v_role::text, 'dealer_id', p_dealer_id));
end;
$$;

grant execute on function public.admin_create_user(text, text, text, text, uuid, boolean) to authenticated;
grant execute on function public.admin_assign_user(uuid, uuid, text) to authenticated;
