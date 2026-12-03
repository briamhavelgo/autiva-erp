create extension if not exists pgtap with schema extensions;

-- Quién puede crear y editar proveedores: propietario, administración, gerencia, ventas y finanzas.
begin;
select plan(13);

insert into public.dealers (id, name, slug, status) values
  ('e9511111-1111-4111-8111-111111111111', 'Proveedores A', 'proveedores-a', 'active'),
  ('e9522222-2222-4222-8222-222222222222', 'Proveedores B', 'proveedores-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'e9511111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'prov-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Prov Gerente"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e9511111-1111-4111-8111-111111111130', 'authenticated', 'authenticated', 'prov-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Prov Ventas"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e9511111-1111-4111-8111-111111111140', 'authenticated', 'authenticated', 'prov-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Prov Finanzas"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e9511111-1111-4111-8111-111111111150', 'authenticated', 'authenticated', 'prov-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Prov Lectura"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e9522222-2222-4222-8222-222222222210', 'authenticated', 'authenticated', 'prov-finance-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Prov Finanzas B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'e9511111-1111-4111-8111-111111111111', role = 'manager' where id = 'e9511111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'e9511111-1111-4111-8111-111111111111', role = 'sales'   where id = 'e9511111-1111-4111-8111-111111111130';
update public.profiles set dealer_id = 'e9511111-1111-4111-8111-111111111111', role = 'finance' where id = 'e9511111-1111-4111-8111-111111111140';
update public.profiles set dealer_id = 'e9511111-1111-4111-8111-111111111111', role = 'viewer'  where id = 'e9511111-1111-4111-8111-111111111150';
update public.profiles set dealer_id = 'e9522222-2222-4222-8222-222222222222', role = 'finance' where id = 'e9522222-2222-4222-8222-222222222210';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.suppliers (id, dealer_id, name, rnc) values
  ('e9511111-1111-4111-8111-111111111901', 'e9511111-1111-4111-8111-111111111111', 'Proveedor Existente', '131000001'),
  ('e9522222-2222-4222-8222-222222222901', 'e9522222-2222-4222-8222-222222222222', 'Proveedor De Otro Dealer', '131000002');

set local role authenticated;

-- ------------------------------------------------------------------ finanzas
select set_config('request.jwt.claim.sub', 'e9511111-1111-4111-8111-111111111140', true);
select lives_ok(
  $$insert into public.suppliers (dealer_id, name, rnc) values ('e9511111-1111-4111-8111-111111111111', 'Proveedor De Finanzas', '131000003')$$,
  'finanzas crea un proveedor'
);
select lives_ok(
  $$update public.suppliers set phone = '809-555-0100' where id = 'e9511111-1111-4111-8111-111111111901'$$,
  'finanzas edita un proveedor'
);
select is(
  (select phone from public.suppliers where id = 'e9511111-1111-4111-8111-111111111901'),
  '809-555-0100',
  'la edición de finanzas queda guardada'
);
select throws_ok(
  $$insert into public.suppliers (dealer_id, name) values ('e9522222-2222-4222-8222-222222222222', 'Proveedor En Otro Dealer')$$,
  '42501', null, 'finanzas no crea proveedores en otro dealer'
);
delete from public.suppliers where id = 'e9511111-1111-4111-8111-111111111901';
select is(
  (select count(*) from public.suppliers where id = 'e9511111-1111-4111-8111-111111111901'),
  1::bigint,
  'finanzas no elimina proveedores'
);

-- ------------------------------------------------------------------ ventas
select set_config('request.jwt.claim.sub', 'e9511111-1111-4111-8111-111111111130', true);
select lives_ok(
  $$insert into public.suppliers (dealer_id, name) values ('e9511111-1111-4111-8111-111111111111', 'Proveedor De Ventas')$$,
  'ventas sigue creando proveedores'
);

-- ------------------------------------------------------------------ gerencia
select set_config('request.jwt.claim.sub', 'e9511111-1111-4111-8111-111111111120', true);
select lives_ok(
  $$insert into public.suppliers (dealer_id, name) values ('e9511111-1111-4111-8111-111111111111', 'Proveedor De Gerencia')$$,
  'gerencia sigue creando proveedores'
);

-- ------------------------------------------------------------------ solo lectura
select set_config('request.jwt.claim.sub', 'e9511111-1111-4111-8111-111111111150', true);
select throws_ok(
  $$insert into public.suppliers (dealer_id, name) values ('e9511111-1111-4111-8111-111111111111', 'Proveedor De Lectura')$$,
  '42501', null, 'solo lectura no crea proveedores'
);
update public.suppliers set name = 'Editado Por Lectura' where id = 'e9511111-1111-4111-8111-111111111901';
select is(
  (select name from public.suppliers where id = 'e9511111-1111-4111-8111-111111111901'),
  'Proveedor Existente',
  'solo lectura no edita proveedores'
);

-- ------------------------------------------------------------------ finanzas de otro dealer
select set_config('request.jwt.claim.sub', 'e9522222-2222-4222-8222-222222222210', true);
update public.suppliers set name = 'Editado Por Otro Dealer' where id = 'e9511111-1111-4111-8111-111111111901';
select is(
  (select count(*) from public.suppliers where name = 'Editado Por Otro Dealer'),
  0::bigint,
  'finanzas de otro dealer no edita proveedores ajenos'
);
select is(
  (select count(*) from public.suppliers where id = 'e9511111-1111-4111-8111-111111111901'),
  0::bigint,
  'finanzas de otro dealer no ve proveedores ajenos'
);
select lives_ok(
  $$update public.suppliers set phone = '809-555-0200' where id = 'e9522222-2222-4222-8222-222222222901'$$,
  'finanzas edita los proveedores de su propio dealer'
);
select is(
  (select phone from public.suppliers where id = 'e9522222-2222-4222-8222-222222222901'),
  '809-555-0200',
  'la edición en su propio dealer queda guardada'
);

select * from finish();
rollback;
