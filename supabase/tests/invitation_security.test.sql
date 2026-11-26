create extension if not exists pgtap with schema extensions;

begin;
select plan(23);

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
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000105', 'authenticated', 'authenticated', 'inv-existing@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Invitation Existing"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000106', 'authenticated', 'authenticated', 'inv-precreated@example.test', 'original-hash', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"],"autiva_invite_pending":true}', '{"full_name":""}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000107', 'authenticated', 'authenticated', 'inv-super-invite@example.test', 'original-super-hash', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"],"autiva_invite_pending":true,"superadmin":true}', '{"full_name":""}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000108', 'authenticated', 'authenticated', 'inv-other-dealer@example.test', 'other-dealer-hash', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"],"autiva_invite_pending":true}', '{"full_name":""}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000109', 'authenticated', 'authenticated', 'inv-resend@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"],"autiva_invite_pending":true}', '{"full_name":""}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-0000000000a1', role = 'owner'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000102';
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-0000000000a1', role = 'viewer'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000103';
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-0000000000b1', role = 'owner'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000104';
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-0000000000b1'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000108';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_invitations (dealer_id, email, role, token, status, expires_at)
values
  ('dddddddd-dddd-4ddd-8ddd-0000000000a1', 'invite-new-a@example.test', 'viewer', 'invite-token-a', 'pending', now() + interval '7 days'),
  ('dddddddd-dddd-4ddd-8ddd-0000000000b1', 'invite-new-b@example.test', 'viewer', 'invite-token-b', 'pending', now() + interval '7 days'),
  ('dddddddd-dddd-4ddd-8ddd-0000000000a1', 'inv-precreated@example.test', 'sales', 'invite-token-precreated', 'pending', now() + interval '7 days'),
  ('dddddddd-dddd-4ddd-8ddd-0000000000a1', 'inv-super-invite@example.test', 'admin', 'invite-token-super', 'pending', now() + interval '7 days'),
  ('dddddddd-dddd-4ddd-8ddd-0000000000a1', 'inv-other-dealer@example.test', 'sales', 'invite-token-other-dealer', 'pending', now() + interval '7 days');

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
  4,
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
  5,
  'superadmin sees all invitations'
);

reset role;
insert into public.dealer_invitations (dealer_id, email, role, token, status, expires_at)
values
  ('dddddddd-dddd-4ddd-8ddd-0000000000a1', 'inv-resend@example.test', 'viewer', 'invite-token-resend', 'pending', now() + interval '7 days'),
  ('dddddddd-dddd-4ddd-8ddd-0000000000a1', 'invite-trigger@example.test', 'viewer', 'invite-token-trigger', 'pending', now() + interval '7 days');
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  'dddddddd-dddd-4ddd-8ddd-000000000110',
  'authenticated', 'authenticated', 'invite-trigger@example.test', '', null,
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":""}', now(), now()
);
select is(
  (select raw_app_meta_data ->> 'autiva_invite_pending' from auth.users where id = 'dddddddd-dddd-4ddd-8ddd-000000000110'),
  'true',
  'Auth insertion marks a matching pending invite before email delivery'
);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', 'dddddddd-dddd-4ddd-8ddd-000000000102', 'role', 'authenticated', 'app_metadata', json_build_object())::text,
  true
);
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000102', true);
select lives_ok(
  $$select public.dealer_resend_invitation((select id from public.dealer_invitations where token = 'invite-token-resend'))$$,
  'dealer can safely resend a still-pending invitation for a marked placeholder'
);
reset role;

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

-- Invitación legacy/forzada para un correo existente: falla incluso con la
-- sesión verificada de esa misma cuenta.
reset role;
insert into public.dealer_invitations (dealer_id, email, role, token, status, expires_at)
values ('dddddddd-dddd-4ddd-8ddd-0000000000a1', 'inv-existing@example.test', 'viewer', 'invite-token-existing', 'pending', now() + interval '7 days');

select set_config(
  'request.jwt.claims',
  json_build_object('sub', 'dddddddd-dddd-4ddd-8ddd-000000000105', 'role', 'authenticated', 'app_metadata', json_build_object())::text,
  true
);
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000105', true);

select throws_ok(
  $$select public.accept_dealer_invitation('invite-token-existing', 'Existing User', 'Password123!', null)$$,
  'P0001',
  'Este correo ya tiene una cuenta. Inicia sesión o usa recuperación de contraseña.',
  'accept_dealer_invitation rejects existing accounts'
);

select set_config('request.jwt.claims', '{}', true);
select set_config('request.jwt.claim.sub', '', true);
select throws_ok(
  $$select public.accept_dealer_invitation('invite-token-precreated', 'Precreated User', 'ChangedPassword123!', null)$$,
  'P0001',
  'Se requiere una sesión verificada del correo invitado.',
  'accept_dealer_invitation rejects a precreated account without a verified session'
);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', 'dddddddd-dddd-4ddd-8ddd-000000000105', 'role', 'authenticated', 'app_metadata', json_build_object())::text,
  true
);
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000105', true);
select throws_ok(
  $$select public.accept_dealer_invitation('invite-token-precreated', 'Precreated User', 'ChangedPassword123!', null)$$,
  'P0001',
  'La sesión no corresponde al correo invitado.',
  'accept_dealer_invitation rejects a different authenticated account'
);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', 'dddddddd-dddd-4ddd-8ddd-000000000106', 'role', 'authenticated', 'app_metadata', json_build_object())::text,
  true
);
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000106', true);
select lives_ok(
  $$select public.accept_dealer_invitation('invite-token-precreated', 'Precreated User', 'ChangedPassword123!', null)$$,
  'verified invitee can accept a precreated account'
);
select is(
  (select encrypted_password from auth.users where id = 'dddddddd-dddd-4ddd-8ddd-000000000106'),
  'original-hash',
  'accepting a precreated account does not change its password in SQL'
);
select is(
  (select role::text from public.profiles where id = 'dddddddd-dddd-4ddd-8ddd-000000000106'),
  'sales',
  'verified precreated account receives the invited ERP role'
);
select is(
  (select (raw_app_meta_data ? 'autiva_invite_pending')::text from auth.users where id = 'dddddddd-dddd-4ddd-8ddd-000000000106'),
  'false',
  'acceptance clears the trusted pending marker'
);
reset role;
insert into public.dealer_invitations (dealer_id, email, role, token, status, expires_at)
values ('dddddddd-dddd-4ddd-8ddd-0000000000b1', 'inv-precreated@example.test', 'admin', 'invite-token-precreated-other', 'pending', now() + interval '7 days');
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', 'dddddddd-dddd-4ddd-8ddd-000000000106', 'role', 'authenticated', 'app_metadata', json_build_object())::text,
  true
);
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000106', true);
select throws_ok(
  $$select public.accept_dealer_invitation('invite-token-precreated-other', 'Precreated User', 'ChangedPassword123!', null)$$,
  'P0001',
  'Este correo ya tiene una cuenta. Inicia sesión o usa recuperación de contraseña.',
  'same invitee cannot be linked to a second dealer after the first redemption'
);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', 'dddddddd-dddd-4ddd-8ddd-000000000107', 'role', 'authenticated', 'app_metadata', json_build_object('superadmin', true))::text,
  true
);
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000107', true);
select throws_ok(
  $$select public.accept_dealer_invitation('invite-token-super', 'Super Admin', 'ChangedPassword123!', null)$$,
  'P0001',
  'Las cuentas SuperAdmin no pueden aceptar invitaciones de concesionario.',
  'accept_dealer_invitation rejects superadmin accounts even with a pending marker'
);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', 'dddddddd-dddd-4ddd-8ddd-000000000108', 'role', 'authenticated', 'app_metadata', json_build_object())::text,
  true
);
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000108', true);
select throws_ok(
  $$select public.accept_dealer_invitation('invite-token-other-dealer', 'Other Dealer', 'ChangedPassword123!', null)$$,
  'P0001',
  'Este correo ya tiene una cuenta. Inicia sesión o usa recuperación de contraseña.',
  'accept_dealer_invitation rejects a precreated account already linked to another dealer'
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
