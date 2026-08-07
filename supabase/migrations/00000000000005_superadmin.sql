-- =====================================================================
-- 05_superadmin.sql — Superadmin (landing) + aprovisionamiento de demos.
-- =====================================================================

-- Usuario superadmin local (solo dev). Para habilitar otro, marca
-- app_metadata.superadmin = true y vuelve a iniciar sesión.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  '00000000-0000-0000-0000-000000000000',
  '11111111-1111-1111-1111-111111111111',
  'authenticated',
  'authenticated',
  'admin@eltanque.io',
  extensions.crypt('Admin123!', extensions.gen_salt('bf')),
  now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"],"superadmin":true}',
  '{"full_name":"Super Admin"}',
  now(),
  now()
where not exists (select 1 from auth.users where email = 'admin@eltanque.io');

-- Aprovisiona un concesionario demo completo para un usuario (crea la cuenta
-- si no existe). Solo superadmin. security definer: el trigger de auth.users
-- ya crea el profile; aquí se asigna dealer + rol owner + sede + NCF.
create or replace function public.provision_demo(p_email text, p_password text, p_name text, p_slug text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(btrim(p_email));
  v_uid uuid;
  v_dealer_id uuid;
begin
  if not public.is_superadmin() then
    raise exception 'superadmin required';
  end if;
  if p_password is null or length(p_password) < 8 then
    raise exception 'password too short';
  end if;

  select id into v_uid from auth.users where email = v_email;
  if v_uid is null then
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
      '{"provider":"email","providers":["email"]}',
      '{}',
      now(),
      now()
    )
    returning id into v_uid;
  end if;

  if exists (select 1 from public.profiles where id = v_uid and dealer_id is not null) then
    raise exception 'user already has a dealer';
  end if;

  insert into public.dealers (name, slug, status, plan)
  values (p_name, lower(regexp_replace(p_slug, '[^a-z0-9-]', '', 'g')), 'active', 'starter')
  returning id into v_dealer_id;

  update public.profiles
  set dealer_id = v_dealer_id, role = 'owner'
  where id = v_uid;

  insert into public.branches (dealer_id, name, is_main) values (v_dealer_id, 'Sede Principal', true);

  insert into public.ncf_sequences (dealer_id, ncf_type, prefix) values
    (v_dealer_id, 'B01', 'B01'),
    (v_dealer_id, 'B02', 'B02'),
    (v_dealer_id, 'B14', 'B14'),
    (v_dealer_id, 'B15', 'B15');

  return v_dealer_id;
end;
$$;

grant execute on function public.provision_demo(text, text, text, text) to authenticated;
