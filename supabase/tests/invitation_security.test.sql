create extension if not exists pgtap with schema extensions;

begin;
select plan(12);

insert into public.dealers (id, name, slug, status)
values
  ('dddddddd-dddd-4ddd-8ddd-0000000000a1', 'Invitation Security A', 'invitation-security-a', 'active'),
  ('dddddddd-dddd-4ddd-8ddd-0000000000b1', 'Invitation Security B', 'invitation-security-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000101', 'authenticated', 'authenticated', 'inv-super@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"],"superadmin":true}', '{"full_name":"Invitation Super"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000102', 'authenticated', 'authenticated', 'inv-owner-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Invitation Owner A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000103', 'authenticated', 'authenticated', 'inv-viewer-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Invitation Viewer A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000104', 'authenticated', 'authenticated', 'inv-owner-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Invitation Owner B"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000105', 'authenticated', 'authenticated', 'inv-existing@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Invitation Existing"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-0000000000a1', role = 'owner'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000102';
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-0000000000a1', role = 'viewer'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000103';
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-0000000000b1', role = 'owner'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000104';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_invitations (dealer_id, email, role, token, status, expires_at)
values
  ('dddddddd-dddd-4ddd-8ddd-0000000000a1', 'invite-new-a@example.test', 'viewer', 'invite-token-a', 'pending', now() + interval '7 days'),
  ('dddddddd-dddd-4ddd-8ddd-0000000000b1', 'invite-new-b@example.test', 'viewer', 'invite-token-b', 'pending', now() + interval '7 days');

select ok(
  (select relrowsecurity from pg_class where oid = 'public.dealer_invitations'::regclass),
  'dealer_invitations has RLS'
);

-- Viewer A: no debe ver invitaciones ni tokens.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', 'dddddddd-dddd-4ddd-8ddd-000000000103', 'role', 'authenticated', 'app_metadata', json_build_object())::text,
  true
);
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000103', true);

select is(
  (select count(*)::int from public.dealer_invitations),
  0,
  'viewer cannot read dealer invitations'
);
select is(
  (select count(*)::int from public.dealer_invitations where token = 'invite-token-a'),
  0,
  'viewer cannot read invitation tokens'
);

-- Owner A: solo las de su dealer.
select set_config(
  'request.jwt.claims',
  json_build_object('sub', 'dddddddd-dddd-4ddd-8ddd-000000000102', 'role', 'authenticated', 'app_metadata', json_build_object())::text,
  true
);
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000102', true);

select is(
  (select count(*)::int from public.dealer_invitations),
  1,
  'owner sees its dealer invitation'
);
select is(
  (select count(*)::int from public.dealer_invitations where dealer_id = 'dddddddd-dddd-4ddd-8ddd-0000000000b1'),
  0,
  'owner cannot see another dealer invitation'
);

-- SuperAdmin: ve todas.
select set_config(
  'request.jwt.claims',
  json_build_object('sub', 'dddddddd-dddd-4ddd-8ddd-000000000101', 'role', 'authenticated', 'app_metadata', json_build_object('superadmin', true))::text,
  true
);
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000101', true);

select is(
  (select count(*)::int from public.dealer_invitations),
  2,
  'superadmin sees all invitations'
);

-- Owner A no puede invitar a un correo que ya existe.
select set_config(
  'request.jwt.claims',
  json_build_object('sub', 'dddddddd-dddd-4ddd-8ddd-000000000102', 'role', 'authenticated', 'app_metadata', json_build_object())::text,
  true
);
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000102', true);

select throws_ok(
  $$select public.dealer_invite_user('inv-existing@example.test', 'viewer')$$,
  'P0001',
  'Este correo ya tiene una cuenta. Las invitaciones son solo para cuentas nuevas.',
  'dealer_invite_user rejects existing accounts'
);

-- SuperAdmin tampoco puede provisionar un dealer con un owner existente.
select set_config(
  'request.jwt.claims',
  json_build_object('sub', 'dddddddd-dddd-4ddd-8ddd-000000000101', 'role', 'authenticated', 'app_metadata', json_build_object('superadmin', true))::text,
  true
);
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000101', true);

select throws_ok(
  $$select public.admin_provision_dealer('inv-existing@example.test', 'Existing Tenant', 'existing-tenant', 'starter')$$,
  'P0001',
  'Este correo ya tiene una cuenta; usa un correo nuevo para el owner.',
  'admin_provision_dealer rejects existing owner accounts'
);

-- Invitación legacy/forzada para un correo existente: la aceptación debe fallar.
reset role;
insert into public.dealer_invitations (dealer_id, email, role, token, status, expires_at)
values ('dddddddd-dddd-4ddd-8ddd-0000000000a1', 'inv-existing@example.test', 'viewer', 'invite-token-existing', 'pending', now() + interval '7 days');

select throws_ok(
  $$select public.accept_dealer_invitation('invite-token-existing', 'Existing User', 'Password123!', null)$$,
  'P0001',
  'Este correo ya tiene una cuenta. Inicia sesión o usa recuperación de contraseña.',
  'accept_dealer_invitation rejects existing accounts'
);

-- Un correo nuevo sí puede aceptar.
select lives_ok(
  $$select public.accept_dealer_invitation('invite-token-a', 'New User A', 'Password123!', '8095550000')$$,
  'accept_dealer_invitation creates a new account'
);

reset role;

select is(
  (
    select p.role::text
    from public.profiles p
    join auth.users u on u.id = p.id
    where u.email = 'invite-new-a@example.test'
  ),
  'viewer',
  'new account receives the invited role'
);
select is(
  (
    select p.dealer_id
    from public.profiles p
    join auth.users u on u.id = p.id
    where u.email = 'invite-new-a@example.test'
  ),
  'dddddddd-dddd-4ddd-8ddd-0000000000a1'::uuid,
  'new account receives the invited dealer'
);

select * from finish();
rollback;
