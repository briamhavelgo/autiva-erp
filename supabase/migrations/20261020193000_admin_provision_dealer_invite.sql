-- =====================================================================
-- 20261020193000_admin_provision_dealer_invite.sql
-- Provisiona un dealer desde el panel SuperAdmin y crea una invitación
-- de owner (sin contraseña). El owner configura su cuenta en /accept-invite.
-- =====================================================================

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
  v_existing_dealer uuid;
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

  select p.dealer_id into v_existing_dealer
  from auth.users u
  left join public.profiles p on p.id = u.id
  where lower(u.email) = v_email
  limit 1;

  if v_existing_dealer is not null then
    raise exception 'Este correo ya pertenece a un concesionario';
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

grant execute on function public.admin_provision_dealer(text, text, text, text) to authenticated;

-- Al aceptar una invitación, confirmar también el email del usuario que ya
-- existía (p. ej. creado por auth.admin.inviteUserByEmail o por el enlace
-- copiado desde el panel). El token de invitación es la prueba de acceso.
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

    -- Actualizar contraseña, confirmar email y metadata en auth.users
    update auth.users
    set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
        email_confirmed_at = coalesce(email_confirmed_at, now()),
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
