create extension if not exists pgtap with schema extensions;

begin;
select plan(16);

insert into public.dealers (id, name, slug, status)
values ('e5555555-5555-4555-8555-000000000001', 'Eliminar usuarios', 'eliminar-usuarios', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, '', now(),
  '', '', '', '', '', '', '', u.meta::jsonb, '{}', now(), now()
from (values
  ('e5555555-5555-4555-8555-000000000010'::uuid, 'du-super@example.test',  '{"provider":"email","providers":["email"],"superadmin":true}'),
  ('e5555555-5555-4555-8555-000000000011'::uuid, 'du-owner@example.test',  '{"provider":"email","providers":["email"]}'),
  ('e5555555-5555-4555-8555-000000000012'::uuid, 'du-admin@example.test',  '{"provider":"email","providers":["email"]}'),
  ('e5555555-5555-4555-8555-000000000013'::uuid, 'du-sales@example.test',  '{"provider":"email","providers":["email"]}'),
  ('e5555555-5555-4555-8555-000000000014'::uuid, 'du-hist@example.test',   '{"provider":"email","providers":["email"]}'),
  ('e5555555-5555-4555-8555-000000000015'::uuid, 'du-super2@example.test', '{"provider":"email","providers":["email"],"superadmin":true}'),
  ('e5555555-5555-4555-8555-000000000016'::uuid, 'du-cost@example.test',   '{"provider":"email","providers":["email"]}')
) as u(id, email, meta);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles p set dealer_id = 'e5555555-5555-4555-8555-000000000001', role = v.role::public.user_role, is_active = true
from (values
  ('e5555555-5555-4555-8555-000000000011'::uuid, 'owner'),
  ('e5555555-5555-4555-8555-000000000012'::uuid, 'admin'),
  ('e5555555-5555-4555-8555-000000000013'::uuid, 'sales'),
  ('e5555555-5555-4555-8555-000000000014'::uuid, 'finance'),
  ('e5555555-5555-4555-8555-000000000016'::uuid, 'finance')
) as v(id, role)
where p.id = v.id;
select set_config('autiva.bypass_profile_trigger', 'false', true);

-- Historial: el usuario `hist` es aprobador de conceptos, y esa relación impide borrarlo.
insert into public.transaction_concept_approvers (dealer_id, profile_id, designated_by)
values ('e5555555-5555-4555-8555-000000000001', 'e5555555-5555-4555-8555-000000000014', 'e5555555-5555-4555-8555-000000000012');

-- Historial protegido por un trigger de inmutabilidad (no por una clave foránea RESTRICT): el usuario `cost` creó un
-- componente de costo validado; poner su autoría en NULL lo rechaza `guard_validated_cost_component`.
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, year, source, status)
values ('e5555555-5555-4555-8555-000000000021', 'e5555555-5555-4555-8555-000000000001',
        'STK-DU-1', '1HGBH41JXMN109137', 'Honda', 'Civic', 2023, 'dealer_purchase', 'available');
insert into public.vehicle_cost_components (
  id, dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization,
  validation_status, accounting_status, created_by
) values (
  'e5555555-5555-4555-8555-000000000031', 'e5555555-5555-4555-8555-000000000001',
  'e5555555-5555-4555-8555-000000000021', 'repair', 100, 'DOP', 100, 'capitalize',
  'validated', 'pending', 'e5555555-5555-4555-8555-000000000016'
);

-- ------------------------------ el dueño y el administrador no pueden borrar a nadie -----------------
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e5555555-5555-4555-8555-000000000011', true);
select throws_ok(
  $$select public.admin_delete_user('e5555555-5555-4555-8555-000000000013')$$,
  'P0001', 'superadmin required', 'el dueño no puede eliminar usuarios');
select throws_ok(
  $$delete from public.profiles where id = 'e5555555-5555-4555-8555-000000000013'$$,
  '42501', null, 'el dueño no borra perfiles directamente');

select set_config('request.jwt.claim.sub', 'e5555555-5555-4555-8555-000000000012', true);
select throws_ok(
  $$select public.admin_delete_user('e5555555-5555-4555-8555-000000000013')$$,
  'P0001', 'superadmin required', 'el administrador no puede eliminar usuarios');

select set_config('request.jwt.claim.sub', 'e5555555-5555-4555-8555-000000000013', true);
select throws_ok(
  $$select public.admin_delete_user('e5555555-5555-4555-8555-000000000013')$$,
  'P0001', 'superadmin required', 'nadie se elimina a sí mismo sin ser superadmin');

-- ------------------------------ el superadmin -------------------------------------------------------
select set_config('request.jwt.claim.sub', 'e5555555-5555-4555-8555-000000000010', true);
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"e5555555-5555-4555-8555-000000000010","app_metadata":{"superadmin":true}}', true);

select throws_ok(
  $$select public.admin_delete_user('e5555555-5555-4555-8555-000000000010')$$,
  'P0001', 'no puedes eliminar tu propia cuenta', 'el superadmin no se elimina a sí mismo');
select throws_ok(
  $$select public.admin_delete_user('e5555555-5555-4555-8555-000000000015')$$,
  'P0001', 'Quita primero el acceso de superadmin antes de eliminar al usuario', 'no se elimina a otro superadmin sin quitarle el acceso');
select throws_ok(
  $$select public.admin_delete_user('e5555555-5555-4555-8555-000000000011')$$,
  'P0001', 'El dealer debe conservar al menos un owner', 'no se elimina al último owner del dealer');
select throws_ok(
  $$select public.admin_delete_user('e5555555-5555-4555-8555-000000000099')$$,
  'P0001', 'user not found', 'un usuario inexistente da error');
select throws_ok(
  $$select public.admin_delete_user('e5555555-5555-4555-8555-000000000014')$$,
  'P0001', 'El usuario tiene historial registrado y no se puede eliminar. Desactívalo en su lugar.', 'un usuario con historial no se elimina');

select throws_ok(
  $$select public.admin_delete_user('e5555555-5555-4555-8555-000000000016')$$,
  'P0001', 'El usuario tiene historial registrado y no se puede eliminar. Desactívalo en su lugar.', 'un trigger de inmutabilidad también da el mensaje de desactivarlo');

select lives_ok(
  $$select public.admin_delete_user('e5555555-5555-4555-8555-000000000013')$$,
  'el superadmin elimina a un usuario sin historial');

reset role;
select is((select count(*)::int from auth.users where id = 'e5555555-5555-4555-8555-000000000013'), 0, 'el usuario ya no existe en auth');
select is((select count(*)::int from public.profiles where id = 'e5555555-5555-4555-8555-000000000013'), 0, 'ni su perfil');
select is(
  (select meta ->> 'email' from public.audit_logs where entity = 'users' and action = 'delete' and entity_id = 'e5555555-5555-4555-8555-000000000013'),
  'du-sales@example.test', 'la bitácora conserva el correo del usuario eliminado');

select is((select count(*)::int from auth.users where id = 'e5555555-5555-4555-8555-000000000016'), 1, 'el usuario protegido por el trigger sigue existiendo');
select is((select count(*)::int from public.audit_logs where entity = 'users' and action = 'delete' and entity_id = 'e5555555-5555-4555-8555-000000000016'), 0, 'el intento rechazado no deja fila de bitácora');

select * from finish();
rollback;
