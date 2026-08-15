-- =====================================================================
-- 25_dealer_invitations.sql — Sistema de invitaciones de usuarios y onboarding
-- =====================================================================

-- 1. Tabla de invitaciones por concesionario
create table if not exists public.dealer_invitations (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers(id) on delete cascade,
  email text not null,
  role public.user_role not null default 'viewer',
  token text not null unique,
  invited_by uuid references public.profiles(id) on delete set null,
  status text not null check (status in ('pending', 'accepted', 'revoked', 'expired')) default 'pending',
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists dealer_invitations_dealer_status_idx on public.dealer_invitations (dealer_id, status);
create index if not exists dealer_invitations_token_idx on public.dealer_invitations (token);
create index if not exists dealer_invitations_email_idx on public.dealer_invitations (email);

-- 2. Habilitar RLS
alter table public.dealer_invitations enable row level security;

create policy dealer_invitations_select on public.dealer_invitations
  for select using (
    dealer_id = public.current_dealer_id() or public.is_superadmin()
  );

create policy dealer_invitations_insert on public.dealer_invitations
  for insert with check (
    (public.has_role(array['owner', 'admin']) and dealer_id = public.current_dealer_id())
    or public.is_superadmin()
  );

create policy dealer_invitations_update on public.dealer_invitations
  for update using (
    (public.has_role(array['owner', 'admin']) and dealer_id = public.current_dealer_id())
    or public.is_superadmin()
  );

create policy dealer_invitations_delete on public.dealer_invitations
  for delete using (
    (public.has_role(array['owner', 'admin']) and dealer_id = public.current_dealer_id())
    or public.is_superadmin()
  );

-- 3. RPC pública para consultar detalles de invitación por token (Onboarding)
create or replace function public.get_invitation_details(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv record;
  v_dealer record;
  v_clean_token text := btrim(p_token);
begin
  if v_clean_token is null or v_clean_token = '' then
    return jsonb_build_object('valid', false, 'error_code', 'NOT_FOUND');
  end if;

  select * into v_inv
  from public.dealer_invitations
  where token = v_clean_token;

  if v_inv is null then
    return jsonb_build_object('valid', false, 'error_code', 'NOT_FOUND');
  end if;

  if v_inv.status = 'revoked' then
    return jsonb_build_object('valid', false, 'error_code', 'REVOKED');
  end if;

  if v_inv.status = 'accepted' then
    return jsonb_build_object('valid', false, 'error_code', 'ALREADY_ACCEPTED');
  end if;

  if now() > v_inv.expires_at or v_inv.status = 'expired' then
    return jsonb_build_object('valid', false, 'error_code', 'EXPIRED');
  end if;

  select name, logo_url into v_dealer
  from public.dealers
  where id = v_inv.dealer_id;

  return jsonb_build_object(
    'valid', true,
    'id', v_inv.id,
    'email', v_inv.email,
    'role', v_inv.role::text,
    'dealer_name', coalesce(v_dealer.name, 'Concesionario'),
    'dealer_logo', v_dealer.logo_url,
    'expires_at', v_inv.expires_at
  );
end;
$$;

-- 4. RPC para crear o renovar invitación (ERP)
create or replace function public.dealer_invite_user(
  p_email text,
  p_role text default 'viewer'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dealer uuid;
  v_email text := lower(btrim(p_email));
  v_role public.user_role;
  v_existing_uid uuid;
  v_existing_profile record;
  v_token text;
  v_inv_id uuid;
  v_expires_at timestamptz := now() + interval '7 days';
begin
  if not public.has_role(array['owner', 'admin']) and not public.is_superadmin() then
    raise exception 'No tienes permisos para invitar usuarios';
  end if;

  select dealer_id into v_dealer from public.profiles where id = auth.uid();
  if v_dealer is null and not public.is_superadmin() then
    raise exception 'Se requiere un concesionario activo';
  end if;

  if p_role not in ('owner', 'admin', 'manager', 'sales', 'finance', 'service', 'mechanic', 'viewer') then
    raise exception 'Rol inválido';
  end if;
  v_role := p_role::public.user_role;

  -- Regla: un dealer solo puede tener un owner
  if v_role = 'owner' and exists (
    select 1 from public.profiles where dealer_id = v_dealer and role = 'owner'
  ) then
    raise exception 'El concesionario ya cuenta con un propietario (Owner)';
  end if;

  -- Comprobar si el usuario ya existe en auth / profiles
  select id into v_existing_uid from auth.users where email = v_email;
  if v_existing_uid is not null then
    select * into v_existing_profile from public.profiles where id = v_existing_uid;
    if v_existing_profile.dealer_id is not null then
      if v_existing_profile.dealer_id = v_dealer then
        raise exception 'Este usuario ya es miembro de tu concesionario';
      else
        raise exception 'Este correo ya pertenece a otro concesionario';
      end if;
    end if;
  end if;

  -- Generar token criptoseguro
  v_token := encode(extensions.gen_random_bytes(32), 'hex');

  -- Si ya hay una invitación pendiente para este email en este dealer, renovarla
  select id into v_inv_id
  from public.dealer_invitations
  where dealer_id = v_dealer and lower(email) = v_email and status = 'pending';

  if v_inv_id is not null then
    update public.dealer_invitations
    set token = v_token,
        role = v_role,
        invited_by = auth.uid(),
        expires_at = v_expires_at,
        updated_at = now()
    where id = v_inv_id;
  else
    insert into public.dealer_invitations (
      dealer_id, email, role, token, invited_by, status, expires_at
    )
    values (
      v_dealer, v_email, v_role, v_token, auth.uid(), 'pending', v_expires_at
    )
    returning id into v_inv_id;
  end if;

  -- Registrar en auditoría
  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    v_dealer,
    auth.uid(),
    'invite',
    'dealer_invitation',
    v_inv_id::text,
    jsonb_build_object('email', v_email, 'role', v_role::text, 'expires_at', v_expires_at)
  );

  return jsonb_build_object(
    'id', v_inv_id,
    'token', v_token,
    'email', v_email,
    'role', v_role::text,
    'expires_at', v_expires_at
  );
end;
$$;

-- 5. RPC para reenviar / renovar invitación
create or replace function public.dealer_resend_invitation(p_invitation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dealer uuid;
  v_token text;
  v_expires_at timestamptz := now() + interval '7 days';
  v_inv record;
begin
  if not public.has_role(array['owner', 'admin']) and not public.is_superadmin() then
    raise exception 'No tienes permisos para gestionar invitaciones';
  end if;

  select dealer_id into v_dealer from public.profiles where id = auth.uid();
  if v_dealer is null and not public.is_superadmin() then
    raise exception 'Se requiere un concesionario activo';
  end if;

  select * into v_inv
  from public.dealer_invitations
  where id = p_invitation_id and (dealer_id = v_dealer or public.is_superadmin());

  if v_inv is null then
    raise exception 'Invitación no encontrada';
  end if;

  if v_inv.status = 'accepted' then
    raise exception 'Esta invitación ya fue aceptada';
  end if;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');

  update public.dealer_invitations
  set token = v_token,
      status = 'pending',
      expires_at = v_expires_at,
      updated_at = now()
  where id = p_invitation_id;

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    v_inv.dealer_id,
    auth.uid(),
    'resend_invite',
    'dealer_invitation',
    p_invitation_id::text,
    jsonb_build_object('email', v_inv.email, 'expires_at', v_expires_at)
  );

  return jsonb_build_object(
    'id', p_invitation_id,
    'token', v_token,
    'email', v_inv.email,
    'role', v_inv.role::text,
    'expires_at', v_expires_at
  );
end;
$$;

-- 6. RPC para revocar invitación
create or replace function public.dealer_revoke_invitation(p_invitation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dealer uuid;
  v_inv record;
begin
  if not public.has_role(array['owner', 'admin']) and not public.is_superadmin() then
    raise exception 'No tienes permisos para gestionar invitaciones';
  end if;

  select dealer_id into v_dealer from public.profiles where id = auth.uid();
  if v_dealer is null and not public.is_superadmin() then
    raise exception 'Se requiere un concesionario activo';
  end if;

  select * into v_inv
  from public.dealer_invitations
  where id = p_invitation_id and (dealer_id = v_dealer or public.is_superadmin());

  if v_inv is null then
    raise exception 'Invitación no encontrada';
  end if;

  if v_inv.status = 'accepted' then
    raise exception 'No se puede revocar una invitación que ya fue aceptada';
  end if;

  update public.dealer_invitations
  set status = 'revoked',
      updated_at = now()
  where id = p_invitation_id;

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    v_inv.dealer_id,
    auth.uid(),
    'revoke_invite',
    'dealer_invitation',
    p_invitation_id::text,
    jsonb_build_object('email', v_inv.email)
  );

  return jsonb_build_object('success', true);
end;
$$;

-- 7. RPC para aceptar invitación y configurar cuenta (Onboarding)
create or replace function public.accept_dealer_invitation(
  p_token text,
  p_full_name text,
  p_password text,
  p_phone text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv record;
  v_clean_token text := btrim(p_token);
  v_clean_name text := btrim(p_full_name);
  v_clean_phone text := btrim(coalesce(p_phone, ''));
  v_uid uuid;
  v_meta jsonb;
begin
  if v_clean_token is null or v_clean_token = '' then
    raise exception 'Token de invitación requerido';
  end if;

  if v_clean_name is null or length(v_clean_name) < 2 then
    raise exception 'El nombre completo debe tener al menos 2 caracteres';
  end if;

  if p_password is null or length(p_password) < 8 then
    raise exception 'La contraseña debe tener al menos 8 caracteres';
  end if;

  select * into v_inv
  from public.dealer_invitations
  where token = v_clean_token;

  if v_inv is null then
    raise exception 'Invitación no válida o no encontrada';
  end if;

  if v_inv.status = 'revoked' then
    raise exception 'Esta invitación fue revocada por el administrador';
  end if;

  if v_inv.status = 'accepted' then
    raise exception 'Esta invitación ya fue completada previamente';
  end if;

  if now() > v_inv.expires_at or v_inv.status = 'expired' then
    raise exception 'Esta invitación ha expirado';
  end if;

  -- Bypass de triggers de perfil durante la configuración atómica
  perform set_config('autiva.bypass_profile_trigger', 'true', true);

  -- Comprobar si el usuario existe en auth.users
  select id into v_uid from auth.users where email = lower(v_inv.email);

  if v_uid is null then
    v_meta := '{"provider":"email","providers":["email"]}'::jsonb;
    v_uid := gen_random_uuid();

    insert into auth.users (
      instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      confirmation_token, recovery_token, email_change_token_new, email_change,
      phone_change_token, email_change_token_current, reauthentication_token,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at
    )
    values (
      '00000000-0000-0000-0000-000000000000',
      v_uid,
      'authenticated',
      'authenticated',
      lower(v_inv.email),
      extensions.crypt(p_password, extensions.gen_salt('bf')),
      now(),
      '', '', '', '', '', '', '',
      v_meta,
      jsonb_build_object('full_name', v_clean_name, 'phone', nullif(v_clean_phone, '')),
      now(),
      now()
    );

    -- Actualizar el perfil creado automáticamente por el trigger on_auth_user_created
    update public.profiles
    set dealer_id = v_inv.dealer_id,
        role = v_inv.role,
        full_name = v_clean_name,
        phone = nullif(v_clean_phone, ''),
        is_active = true
    where id = v_uid;

  else
    -- Usuario ya existe: verificar que no pertenezca a otro dealer
    if exists (
      select 1 from public.profiles
      where id = v_uid and dealer_id is not null and dealer_id != v_inv.dealer_id
    ) then
      raise exception 'El usuario ya pertenece a otro concesionario';
    end if;

    -- Actualizar contraseña y metadata en auth.users
    update auth.users
    set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
        raw_user_meta_data = raw_user_meta_data || jsonb_build_object('full_name', v_clean_name, 'phone', nullif(v_clean_phone, '')),
        updated_at = now()
    where id = v_uid;

    -- Actualizar perfil
    update public.profiles
    set dealer_id = v_inv.dealer_id,
        role = v_inv.role,
        full_name = v_clean_name,
        phone = nullif(v_clean_phone, ''),
        is_active = true
    where id = v_uid;
  end if;

  -- Marcar invitación como aceptada
  update public.dealer_invitations
  set status = 'accepted',
      accepted_at = now(),
      updated_at = now()
  where id = v_inv.id;

  -- Registrar en auditoría
  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    v_inv.dealer_id,
    v_uid,
    'accept_invite',
    'profile',
    v_uid::text,
    jsonb_build_object('email', v_inv.email, 'role', v_inv.role::text, 'invitation_id', v_inv.id::text)
  );

  return jsonb_build_object(
    'success', true,
    'email', v_inv.email,
    'user_id', v_uid
  );
end;
$$;

-- 8. Permisos de ejecución
grant select, insert, update, delete on public.dealer_invitations to authenticated;
grant execute on function public.get_invitation_details(text) to anon, authenticated;
grant execute on function public.dealer_invite_user(text, text) to authenticated;
grant execute on function public.dealer_resend_invitation(uuid) to authenticated;
grant execute on function public.dealer_revoke_invitation(uuid) to authenticated;
grant execute on function public.accept_dealer_invitation(text, text, text, text) to anon, authenticated;
