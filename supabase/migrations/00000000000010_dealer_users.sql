-- =====================================================================
-- 10_dealer_users.sql — Creación de usuarios desde el ERP (owner/admin).
-- El ERP gestiona su propio equipo: crear cuentas dentro de su dealer.
-- auth.users sigue siendo solo accesible vía RPCs security definer.
-- =====================================================================

-- Crea un usuario (o reclama un email existente sin dealer) dentro del
-- dealer del llamante. Requiere ser owner/admin del dealer.
create or replace function public.dealer_create_user(
  p_email text,
  p_password text,
  p_full_name text default '',
  p_role text default 'viewer'
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(btrim(p_email));
  v_role public.user_role;
  v_dealer uuid;
  v_uid uuid;
  v_meta jsonb;
begin
  -- Solo owner/admin del dealer pueden crear usuarios
  if not public.has_role(array['owner', 'admin']) then raise exception 'sin permisos'; end if;

  select dealer_id into v_dealer from public.profiles where id = auth.uid();
  if v_dealer is null then raise exception 'dealer required'; end if;

  if p_password is null or length(p_password) < 8 then raise exception 'la contraseña debe tener al menos 8 caracteres'; end if;
  if p_role not in ('owner', 'admin', 'manager', 'sales', 'finance', 'service', 'mechanic', 'viewer') then
    raise exception 'rol inválido';
  end if;
  v_role := p_role::public.user_role;

  -- Un dealer solo puede tener un owner
  if v_role = 'owner' and exists (
    select 1 from public.profiles where dealer_id = v_dealer and role = 'owner'
  ) then raise exception 'el dealer ya tiene un owner'; end if;

  select id into v_uid from auth.users where email = v_email;

  if v_uid is null then
    v_meta := '{"provider":"email","providers":["email"]}'::jsonb;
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
      raise exception 'el usuario ya pertenece a un concesionario';
    end if;
  end if;

  update public.profiles
  set dealer_id = v_dealer, role = v_role,
      full_name = coalesce(nullif(p_full_name, ''), full_name),
      is_active = true
  where id = v_uid;

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (v_dealer, auth.uid(), 'create', 'profile', v_uid::text,
    jsonb_build_object('role', v_role::text, 'email', v_email));

  return v_uid;
end;
$$;

grant execute on function public.dealer_create_user(text, text, text, text) to authenticated;

-- =====================================================================
-- El trigger enforce_profile_update_privileges (migración 09) bloqueaba
-- asignar dealer a un perfil recién creado (old.dealer_id = NULL).
-- Permitimos que owner/admin del dealer reclame usuarios sin dealer
-- (invitar a su equipo) o gestione los de su propio dealer.
-- =====================================================================
create or replace function public.check_profile_update_privileges()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Si no cambió ninguno de los campos sensibles, dejamos pasar
  if new.role = old.role and new.dealer_id is not distinct from old.dealer_id and new.is_active = old.is_active then
    return new;
  end if;

  -- Si cambió campos sensibles, debe ser superadmin o un owner/admin del dealer (y que no esté alterando a un usuario de otro dealer)
  if public.is_superadmin() then
    return new;
  end if;

  -- Owner/admin del dealer: puede reclutar usuarios sin dealer (reclama
  -- perfil nuevo con dealer_id NULL) y gestionar usuarios de su dealer.
  if public.has_role(array['owner', 'admin'])
     and (old.dealer_id is null or old.dealer_id = public.current_dealer_id())
     and new.dealer_id is not distinct from public.current_dealer_id() then
    return new;
  end if;

  raise exception 'No tienes permisos para cambiar el rol, dealer_id o estado de este usuario.';
end;
$$;
