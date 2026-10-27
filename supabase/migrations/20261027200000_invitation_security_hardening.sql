-- =====================================================================
-- 20261027200000_invitation_security_hardening.sql
--
-- Cierra H-01/H-02 del pentest local 2026-10-27:
--   - los tokens de invitación solo los leen owner/admin (o superadmin);
--   - las invitaciones aplican únicamente a correos sin cuenta;
--   - se revocan las invitaciones pendientes existentes.
--
-- Decisión de producto: no se admiten invitaciones para usuarios que ya
-- tienen cuenta. Esos casos se resuelven con login o recuperación de
-- contraseña, nunca con un token que cambie la clave.
-- =====================================================================

-- 1) RLS: tokens de invitación solo para owner/admin del dealer.
drop policy if exists dealer_invitations_select on public.dealer_invitations;

create policy dealer_invitations_select on public.dealer_invitations
for select to authenticated
using (
  (public.has_role(array['owner', 'admin']) and dealer_id = public.current_dealer_id())
  or public.is_superadmin()
);

-- 2) Revocar invitaciones pendientes: sus tokens pudieron quedar expuestos.
update public.dealer_invitations
set status = 'revoked',
    updated_at = now()
where status = 'pending';

-- 3) dealer_invite_user: solo correos nuevos.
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

  -- Las invitaciones solo crean cuentas nuevas. Un correo existente se
  -- gestiona con login/recuperación, nunca con un token que cambie su clave.
  if exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'Este correo ya tiene una cuenta. Las invitaciones son solo para cuentas nuevas.';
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

-- 4) accept_dealer_invitation: solo crea cuentas nuevas.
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

  -- Una invitación nunca debe resetear la clave de una cuenta existente.
  if exists (select 1 from auth.users where lower(email) = lower(v_inv.email)) then
    raise exception 'Este correo ya tiene una cuenta. Inicia sesión o usa recuperación de contraseña.';
  end if;

  -- Bypass de triggers de perfil durante la configuración atómica
  perform set_config('autiva.bypass_profile_trigger', 'true', true);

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

-- 5) dealer_resend_invitation: no reenviar invitaciones de correos existentes.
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

  if exists (select 1 from auth.users where lower(email) = lower(v_inv.email)) then
    raise exception 'Este correo ya tiene una cuenta. Las invitaciones son solo para cuentas nuevas.';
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

-- 6) admin_provision_dealer: el owner también debe ser un correo nuevo.
create or replace function public.admin_provision_dealer(
  p_email text,
  p_name text,
  p_slug text,
  p_plan text default 'starter'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := btrim(coalesce(p_name, ''));
  v_slug text := lower(regexp_replace(coalesce(p_slug, ''), '[^a-z0-9-]', '', 'g'));
  v_plan text := coalesce(p_plan, 'starter');
  v_dealer_id uuid;
  v_inv_id uuid;
  v_token text;
  v_expires_at timestamptz := now() + interval '7 days';
begin
  if not public.is_superadmin() then
    raise exception 'superadmin required';
  end if;
  if v_email = '' or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'email inválido';
  end if;
  if length(v_name) < 3 then
    raise exception 'nombre del concesionario requerido';
  end if;
  if v_slug = '' then
    raise exception 'slug requerido';
  end if;
  if v_plan not in ('starter', 'pro') then
    raise exception 'plan inválido';
  end if;

  if exists (select 1 from auth.users where lower(email) = v_email) then
    raise exception 'Este correo ya tiene una cuenta; usa un correo nuevo para el owner.';
  end if;

  insert into public.dealers (name, slug, status, plan)
  values (v_name, v_slug, 'active', v_plan)
  returning id into v_dealer_id;

  insert into public.branches (dealer_id, name, is_main)
  values (v_dealer_id, 'Sede Principal', true);

  insert into public.ncf_sequences (dealer_id, ncf_type, prefix) values
    (v_dealer_id, 'B01', 'B01'),
    (v_dealer_id, 'B02', 'B02'),
    (v_dealer_id, 'B14', 'B14'),
    (v_dealer_id, 'B15', 'B15');

  v_token := encode(extensions.gen_random_bytes(32), 'hex');

  insert into public.dealer_invitations (dealer_id, email, role, token, invited_by, status, expires_at)
  values (v_dealer_id, v_email, 'owner', v_token, auth.uid(), 'pending', v_expires_at)
  returning id into v_inv_id;

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    v_dealer_id,
    auth.uid(),
    'invite',
    'dealer_invitation',
    v_inv_id::text,
    jsonb_build_object('email', v_email, 'role', 'owner', 'expires_at', v_expires_at, 'provisioned', true)
  );

  return jsonb_build_object(
    'dealer_id', v_dealer_id,
    'dealer_name', v_name,
    'invitation_id', v_inv_id,
    'token', v_token,
    'email', v_email,
    'expires_at', v_expires_at
  );
end;
$$;
