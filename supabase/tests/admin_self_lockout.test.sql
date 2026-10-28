create extension if not exists pgtap with schema extensions;

begin;
select plan(8);

insert into public.dealers (id, name, slug, status)
values ('dddddddd-dddd-4ddd-8ddd-000000000001', 'Governance Dealer', 'governance-dealer', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000010', 'authenticated', 'authenticated', 'governance-admin@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"],"superadmin":true}', '{"full_name":"Governance Admin"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000011', 'authenticated', 'authenticated', 'governance-owner@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Governance Owner"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-000000000001', role = 'owner'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000010', true);

select throws_ok(
  $$update public.profiles set role = 'admin' where id = 'dddddddd-dddd-4ddd-8ddd-000000000010'$$,
  '42501', null, 'el usuario no puede cambiarse su propio rol'
);
select throws_ok(
  $$update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-000000000001' where id = 'dddddddd-dddd-4ddd-8ddd-000000000010'$$,
  '42501', null, 'el usuario no puede asignarse su propio dealer'
);
select throws_ok(
  $$update public.profiles set is_active = false where id = 'dddddddd-dddd-4ddd-8ddd-000000000010'$$,
  '42501', null, 'el usuario no puede desactivarse a sí mismo'
);
select throws_ok(
  $$select public.admin_set_user_active('dddddddd-dddd-4ddd-8ddd-000000000010', false)$$,
  'P0001', null, 'admin_set_user_active no permite desactivar al actor'
);
select throws_ok(
  $$select public.admin_toggle_superadmin('dddddddd-dddd-4ddd-8ddd-000000000010', false)$$,
  'P0001', null, 'admin_toggle_superadmin no permite cambiar al actor'
);
select throws_ok(
  $$select public.admin_assign_user('dddddddd-dddd-4ddd-8ddd-000000000010', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'admin')$$,
  'P0001', null, 'admin_assign_user no permite reasignar al actor'
);
select throws_ok(
  $$select public.admin_set_user_active('dddddddd-dddd-4ddd-8ddd-000000000011', false)$$,
  'P0001', null, 'un dealer conserva un owner activo'
);
select throws_ok(
  $$select public.admin_assign_user('dddddddd-dddd-4ddd-8ddd-000000000011', null, 'viewer')$$,
  'P0001', null, 'un dealer no pierde su último owner'
);

select * from finish();
rollback;
