create extension if not exists pgtap with schema extensions;

begin;
select plan(21);

insert into public.dealers (id, name, slug)
values
  ('f1f1f1f1-0000-4000-8000-000000000001', 'Talleres A', 'talleres-a'),
  ('f1f1f1f1-0000-4000-8000-000000000002', 'Talleres B', 'talleres-b');

insert into public.branches (id, dealer_id, name)
values
  ('f1f1f1f1-0000-4000-8000-0000000000b1', 'f1f1f1f1-0000-4000-8000-000000000001', 'Sucursal A'),
  ('f1f1f1f1-0000-4000-8000-0000000000b2', 'f1f1f1f1-0000-4000-8000-000000000002', 'Sucursal B');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model)
values
  ('f1f1f1f1-0000-4000-8000-0000000000a1', 'f1f1f1f1-0000-4000-8000-000000000001', 'TAL-0001', 'TALLERES0000001', 'Toyota', 'Corolla'),
  ('f1f1f1f1-0000-4000-8000-0000000000a2', 'f1f1f1f1-0000-4000-8000-000000000001', 'TAL-0002', 'TALLERES0000002', 'Honda', 'Civic'),
  ('f1f1f1f1-0000-4000-8000-0000000000a3', 'f1f1f1f1-0000-4000-8000-000000000001', 'TAL-0003', 'TALLERES0000003', 'Kia', 'Rio');

-- ----------------------------- estructura y RLS ------------------------------
select has_table('public', 'workshops', 'existe el catálogo de talleres');
select has_column('public', 'vehicle_exits', 'workshop_id', 'el conduce guarda el taller');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.workshops'::regclass),
  'workshops tiene RLS activa'
);

-- ----------------------------- reglas de datos -------------------------------
insert into public.workshops (id, dealer_id, name, kind, branch_id)
values
  ('f1f1f1f1-0000-4000-8000-0000000000c1', 'f1f1f1f1-0000-4000-8000-000000000001', 'Taller El Rápido', 'external', null),
  ('f1f1f1f1-0000-4000-8000-0000000000c2', 'f1f1f1f1-0000-4000-8000-000000000001', 'Taller propio', 'own', 'f1f1f1f1-0000-4000-8000-0000000000b1'),
  ('f1f1f1f1-0000-4000-8000-0000000000c3', 'f1f1f1f1-0000-4000-8000-000000000002', 'Taller de B', 'external', null);

select throws_ok(
  $$insert into public.workshops (dealer_id, name) values ('f1f1f1f1-0000-4000-8000-000000000001', '  taller el rápido ')$$,
  '23514',
  null,
  'el nombre no admite espacios sobrantes'
);
select throws_ok(
  $$insert into public.workshops (dealer_id, name) values ('f1f1f1f1-0000-4000-8000-000000000001', 'TALLER PROPIO')$$,
  '23505',
  null,
  'no se repite el nombre dentro del dealer sin importar mayúsculas'
);
select lives_ok(
  $$insert into public.workshops (dealer_id, name) values ('f1f1f1f1-0000-4000-8000-000000000002', 'Taller El Rápido')$$,
  'otro dealer sí puede usar el mismo nombre'
);
select throws_ok(
  $$insert into public.workshops (dealer_id, name, kind) values ('f1f1f1f1-0000-4000-8000-000000000001', 'Otro', 'mixto')$$,
  '23514',
  null,
  'el tipo solo puede ser propio o externo'
);
select throws_ok(
  $$insert into public.workshops (dealer_id, name, branch_id)
    values ('f1f1f1f1-0000-4000-8000-000000000001', 'Con sucursal ajena', 'f1f1f1f1-0000-4000-8000-0000000000b2')$$,
  '23503',
  null,
  'la sucursal debe ser del mismo dealer'
);
select throws_ok(
  $$update public.workshops set dealer_id = 'f1f1f1f1-0000-4000-8000-000000000002'
    where id = 'f1f1f1f1-0000-4000-8000-0000000000c1'$$,
  null,
  'El concesionario del taller no se puede cambiar',
  'un taller no cambia de dealer'
);

-- ----------------------------- vínculo con el conduce ------------------------
select lives_ok(
  $$insert into public.vehicle_exits (id, dealer_id, vehicle_id, reason, to_location, workshop_id)
    values ('f1f1f1f1-0000-4000-8000-00000000e001', 'f1f1f1f1-0000-4000-8000-000000000001', 'f1f1f1f1-0000-4000-8000-0000000000a1',
            'workshop', 'Taller El Rápido', 'f1f1f1f1-0000-4000-8000-0000000000c1')$$,
  'un conduce de taller guarda el taller del catálogo'
);
select is(
  (select workshop_id from public.vehicle_exits where id = 'f1f1f1f1-0000-4000-8000-00000000e001'),
  'f1f1f1f1-0000-4000-8000-0000000000c1'::uuid,
  'el taller queda ligado al conduce'
);
select throws_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason, workshop_id)
    values ('f1f1f1f1-0000-4000-8000-000000000001', 'f1f1f1f1-0000-4000-8000-0000000000a2', 'test_drive', 'f1f1f1f1-0000-4000-8000-0000000000c1')$$,
  '23514',
  null,
  'el taller solo aplica a motivo taller o pintura'
);
select throws_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason, to_location, workshop_id)
    values ('f1f1f1f1-0000-4000-8000-000000000001', 'f1f1f1f1-0000-4000-8000-0000000000a2', 'paint', 'Taller de B', 'f1f1f1f1-0000-4000-8000-0000000000c3')$$,
  null,
  'El taller no está activo',
  'un conduce no puede usar el taller de otro dealer'
);
select throws_ok(
  $$update public.vehicle_exits set workshop_id = 'f1f1f1f1-0000-4000-8000-0000000000c2'
    where id = 'f1f1f1f1-0000-4000-8000-00000000e001'$$,
  null,
  'El taller del conduce no se puede cambiar',
  'el taller de un conduce ya registrado no se cambia'
);
select throws_ok(
  $$update public.workshops set is_active = false where id = 'f1f1f1f1-0000-4000-8000-0000000000c1'$$,
  null,
  'El taller tiene vehículos adentro. Registra su regreso antes de desactivarlo.',
  'no se desactiva un taller con vehículos adentro'
);
select throws_ok(
  $$delete from public.workshops where id = 'f1f1f1f1-0000-4000-8000-0000000000c1'$$,
  '23503',
  null,
  'un taller con historial no se puede borrar'
);

update public.vehicle_exits set returned_at = now() where id = 'f1f1f1f1-0000-4000-8000-00000000e001';
select lives_ok(
  $$update public.workshops set is_active = false where id = 'f1f1f1f1-0000-4000-8000-0000000000c1'$$,
  'tras el regreso el taller sí se desactiva'
);
select throws_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason, to_location, workshop_id)
    values ('f1f1f1f1-0000-4000-8000-000000000001', 'f1f1f1f1-0000-4000-8000-0000000000a3', 'workshop', 'Taller El Rápido', 'f1f1f1f1-0000-4000-8000-0000000000c1')$$,
  null,
  'El taller no está activo',
  'una salida nueva no puede ir a un taller inactivo'
);

-- ----------------------------- roles y aislamiento ---------------------------
reset role;
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f1f1f1f1-0000-4000-8000-000000000901', 'authenticated', 'authenticated',
   'talleres-servicio@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Servicio A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f1f1f1f1-0000-4000-8000-000000000902', 'authenticated', 'authenticated',
   'talleres-ventas@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Ventas A"}', now(), now());
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f1f1f1f1-0000-4000-8000-000000000001', role = 'service'
where id = 'f1f1f1f1-0000-4000-8000-000000000901';
update public.profiles set dealer_id = 'f1f1f1f1-0000-4000-8000-000000000001', role = 'sales'
where id = 'f1f1f1f1-0000-4000-8000-000000000902';
select set_config('autiva.bypass_profile_trigger', 'false', true);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f1f1f1f1-0000-4000-8000-000000000901","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'f1f1f1f1-0000-4000-8000-000000000901', true);
select is(
  (select count(*) from public.workshops),
  2::bigint,
  'servicio ve solo los 2 talleres de su dealer, no los del otro'
);
select lives_ok(
  $$insert into public.workshops (dealer_id, name) values ('f1f1f1f1-0000-4000-8000-000000000001', 'Taller creado por servicio')$$,
  'el rol servicio puede crear talleres'
);

select set_config('request.jwt.claims', '{"sub":"f1f1f1f1-0000-4000-8000-000000000902","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'f1f1f1f1-0000-4000-8000-000000000902', true);
select throws_ok(
  $$insert into public.workshops (dealer_id, name) values ('f1f1f1f1-0000-4000-8000-000000000001', 'Taller de ventas')$$,
  '42501',
  null,
  'el rol ventas no puede crear talleres'
);

select * from finish();
rollback;
