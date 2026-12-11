create extension if not exists pgtap with schema extensions;

begin;
select plan(8);

insert into public.dealers (id, name, slug)
values
  ('a5a5a5a5-0000-4000-8000-000000000001', 'Stock Auto A', 'stock-auto-a'),
  ('a5a5a5a5-0000-4000-8000-000000000002', 'Stock Auto B', 'stock-auto-b');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  'a5a5a5a5-0000-4000-8000-0000000000a1',
  'authenticated', 'authenticated', 'stock-auto-owner@example.test', '',
  now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Stock Auto Owner"}', now(), now()
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'a5a5a5a5-0000-4000-8000-000000000001', role = 'owner'
where id = 'a5a5a5a5-0000-4000-8000-0000000000a1';
select set_config('autiva.bypass_profile_trigger', 'false', true);

-- Un vehículo con número escrito a mano que choca con el primer número del contador.
insert into public.vehicles (dealer_id, stock_no, vin, make, model)
values (
  'a5a5a5a5-0000-4000-8000-000000000001',
  'STK-' || extract(year from (now() at time zone 'America/Santo_Domingo'))::int || '-0001',
  'STOCKAUTO0000001', 'Toyota', 'Corolla'
);

-- Sin número: el trigger lo asigna y salta el que ya estaba ocupado.
insert into public.vehicles (dealer_id, vin, make, model)
values ('a5a5a5a5-0000-4000-8000-000000000001', 'STOCKAUTO0000002', 'Honda', 'Civic');
insert into public.vehicles (dealer_id, stock_no, vin, make, model)
values ('a5a5a5a5-0000-4000-8000-000000000001', '   ', 'STOCKAUTO0000003', 'Kia', 'Rio');

select is(
  (select stock_no from public.vehicles where vin = 'STOCKAUTO0000002'),
  'STK-' || extract(year from (now() at time zone 'America/Santo_Domingo'))::int || '-0002',
  'el trigger asigna el siguiente número libre'
);
select is(
  (select stock_no from public.vehicles where vin = 'STOCKAUTO0000003'),
  'STK-' || extract(year from (now() at time zone 'America/Santo_Domingo'))::int || '-0003',
  'un número en blanco también se reemplaza'
);
select is(
  (select stock_no from public.vehicles where vin = 'STOCKAUTO0000001'),
  'STK-' || extract(year from (now() at time zone 'America/Santo_Domingo'))::int || '-0001',
  'un número escrito a mano se respeta'
);

-- Cada concesionario lleva su propia cuenta.
insert into public.vehicles (dealer_id, vin, make, model)
values ('a5a5a5a5-0000-4000-8000-000000000002', 'STOCKAUTO0000004', 'Ford', 'Focus');
select is(
  (select stock_no from public.vehicles where vin = 'STOCKAUTO0000004'),
  'STK-' || extract(year from (now() at time zone 'America/Santo_Domingo'))::int || '-0001',
  'otro concesionario empieza en 0001'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', 'a5a5a5a5-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text,
  true
);

select is(
  public.next_vehicle_stock_no('a5a5a5a5-0000-4000-8000-000000000001'),
  'STK-' || extract(year from (now() at time zone 'America/Santo_Domingo'))::int || '-0004',
  'el RPC entrega el siguiente número de su concesionario'
);
select throws_ok(
  $$select public.next_vehicle_stock_no('a5a5a5a5-0000-4000-8000-000000000002')$$,
  'P0001',
  'forbidden',
  'no puede pedir números de otro concesionario'
);
select throws_ok(
  $$select public.generate_vehicle_stock_no('a5a5a5a5-0000-4000-8000-000000000001')$$,
  '42501',
  null,
  'la función interna no se expone a usuarios'
);
select lives_ok(
  $$insert into public.vehicles (dealer_id, vin, make, model) values ('a5a5a5a5-0000-4000-8000-000000000001', 'STOCKAUTO0000005', 'Mazda', 'CX-5')$$,
  'un usuario autenticado puede dar de alta un vehículo sin número'
);

select * from finish();
rollback;
