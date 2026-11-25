-- Set this server-owned marker inside the Auth insert transaction, before
-- inviteUserByEmail can send an email or return a precreated user.
create or replace function public.mark_dealer_invitation_pending()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(new.raw_app_meta_data ->> 'superadmin', 'false') <> 'true'
    and exists (
      select 1
      from public.dealer_invitations invitation
      where lower(invitation.email) = lower(new.email)
        and invitation.status = 'pending'
        and invitation.expires_at > now()
    )
  then
    new.raw_app_meta_data :=
      coalesce(new.raw_app_meta_data, '{}'::jsonb)
      || jsonb_build_object('autiva_invite_pending', true);
  end if;

  return new;
end;
$$;

revoke all on function public.mark_dealer_invitation_pending() from public, anon, authenticated;
drop trigger if exists mark_dealer_invitation_pending on auth.users;
create trigger mark_dealer_invitation_pending
before insert on auth.users
for each row execute function public.mark_dealer_invitation_pending();

-- Recover pending invitations created before the trigger existed, but only
-- for Auth-issued invites that still have an untouched placeholder profile.
update auth.users u
set raw_app_meta_data =
  coalesce(u.raw_app_meta_data, '{}'::jsonb)
  || jsonb_build_object('autiva_invite_pending', true)
where u.invited_at is not null
  and u.raw_app_meta_data ->> 'superadmin' is distinct from 'true'
  and exists (
    select 1
    from public.dealer_invitations invitation
    join public.profiles profile on profile.id = u.id
    where lower(invitation.email) = lower(u.email)
      and invitation.status = 'pending'
      and invitation.expires_at > now()
      and profile.dealer_id is null
      and profile.role = 'viewer'
      and profile.full_name = ''
  );

-- A resend is safe only for the untouched, server-marked placeholder account.
create or replace function public.dealer_resend_invitation(p_invitation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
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

  select dealer_id into v_dealer
  from public.profiles
  where id = auth.uid();
  if v_dealer is null and not public.is_superadmin() then
    raise exception 'Se requiere un concesionario activo';
  end if;

  select * into v_inv
  from public.dealer_invitations
  where id = p_invitation_id
    and (dealer_id = v_dealer or public.is_superadmin())
  for update;

  if v_inv is null then
    raise exception 'Invitación no encontrada';
  end if;

  if v_inv.status = 'accepted' then
    raise exception 'Esta invitación ya fue aceptada';
  end if;

  if exists (
    select 1
    from auth.users u
    where lower(u.email) = lower(v_inv.email)
      and not (
        u.raw_app_meta_data ->> 'autiva_invite_pending' = 'true'
        and coalesce(u.raw_app_meta_data ->> 'superadmin', 'false') <> 'true'
        and exists (
          select 1 from public.profiles p
          where p.id = u.id
            and p.dealer_id is null
            and p.role = 'viewer'
            and p.full_name = ''
        )
      )
  ) then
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

grant execute on function public.dealer_resend_invitation(uuid) to authenticated;

-- Existing Auth users can only be linked when they are the invited,
-- email-verified account created by our server-side invite flow.
create or replace function public.accept_dealer_invitation(
  p_token text,
  p_full_name text,
  p_password text,
  p_phone text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv record;
  v_clean_token text := btrim(p_token);
  v_clean_name text := btrim(p_full_name);
  v_clean_phone text := btrim(coalesce(p_phone, ''));
  v_uid uuid;
  v_meta jsonb;
  v_app_meta jsonb;
  v_email_confirmed_at timestamptz;
  v_profile public.profiles%rowtype;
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
  where token = v_clean_token
  for update;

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

  perform set_config('autiva.bypass_profile_trigger', 'true', true);

  select u.id, u.raw_app_meta_data, u.email_confirmed_at
    into v_uid, v_app_meta, v_email_confirmed_at
  from auth.users u
  where lower(u.email) = lower(v_inv.email);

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
  else
    if auth.uid() is null then
      raise exception 'Se requiere una sesión verificada del correo invitado.';
    end if;

    if auth.uid() <> v_uid then
      raise exception 'La sesión no corresponde al correo invitado.';
    end if;

    if v_app_meta ->> 'superadmin' = 'true' then
      raise exception 'Las cuentas SuperAdmin no pueden aceptar invitaciones de concesionario.';
    end if;

    if v_email_confirmed_at is null
      or v_app_meta ->> 'autiva_invite_pending' is distinct from 'true'
    then
      raise exception 'Este correo ya tiene una cuenta. Inicia sesión o usa recuperación de contraseña.';
    end if;

    select * into v_profile
    from public.profiles
    where id = v_uid
    for update;

    if not found
      or v_profile.dealer_id is not null
      or v_profile.role <> 'viewer'
      or v_profile.full_name <> ''
    then
      raise exception 'Este correo ya tiene una cuenta. Inicia sesión o usa recuperación de contraseña.';
    end if;
  end if;

  update public.profiles
  set dealer_id = v_inv.dealer_id,
      role = v_inv.role,
      full_name = v_clean_name,
      phone = nullif(v_clean_phone, ''),
      is_active = true
  where id = v_uid;

  update auth.users
  set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) - 'autiva_invite_pending'
  where id = v_uid;

  update public.dealer_invitations
  set status = 'accepted',
      accepted_at = now(),
      updated_at = now()
  where id = v_inv.id;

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

grant execute on function public.accept_dealer_invitation(text, text, text, text) to anon, authenticated;
