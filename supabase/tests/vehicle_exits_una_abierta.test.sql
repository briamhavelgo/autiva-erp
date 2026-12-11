create extension if not exists pgtap with schema extensions;

begin;
select plan(6);

insert into public.dealers (id, name, slug)
values
  ('b6b6b6b6-0000-4000-8000-000000000001', 'Salidas A', 'salidas-a'),
  ('b6b6b6b6-0000-4000-8000-000000000002', 'Salidas B', 'salidas-b');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model)
values
  ('b6b6b6b6-0000-4000-8000-0000000000a1', 'b6b6b6b6-0000-4000-8000-000000000001', 'SAL-0001', 'SALIDAS00000001', 'Toyota', 'Corolla'),
  ('b6b6b6b6-0000-4000-8000-0000000000b1', 'b6b6b6b6-0000-4000-8000-000000000002', 'SAL-0002', 'SALIDAS00000002', 'Honda', 'Civic');

select lives_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason) values ('b6b6b6b6-0000-4000-8000-000000000001', 'b6b6b6b6-0000-4000-8000-0000000000a1', 'test_drive')$$,
  'se puede abrir la primera salida de un vehículo'
);

select throws_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason) values ('b6b6b6b6-0000-4000-8000-000000000001', 'b6b6b6b6-0000-4000-8000-0000000000a1', 'delivery')$$,
  'P0001',
  'El vehículo ya tiene una salida abierta. Márcala como devuelta antes de registrar otra.',
  'no se puede abrir una segunda salida mientras hay una abierta'
);

select lives_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason, out_at, returned_at) values ('b6b6b6b6-0000-4000-8000-000000000001', 'b6b6b6b6-0000-4000-8000-0000000000a1', 'test_drive', now() - interval '3 days', now() - interval '3 days' + interval '1 hour')$$,
  'una salida histórica ya devuelta se puede registrar aunque haya otra abierta'
);

update public.vehicle_exits set returned_at = now()
where vehicle_id = 'b6b6b6b6-0000-4000-8000-0000000000a1' and returned_at is null;

select lives_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason) values ('b6b6b6b6-0000-4000-8000-000000000001', 'b6b6b6b6-0000-4000-8000-0000000000a1', 'delivery')$$,
  'después de devolver, se puede abrir otra salida'
);

select throws_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason) values ('b6b6b6b6-0000-4000-8000-000000000001', 'b6b6b6b6-0000-4000-8000-0000000000b1', 'test_drive')$$,
  'P0001',
  'El vehículo no pertenece a este concesionario',
  'no se puede abrir una salida de un vehículo de otro concesionario'
);

select throws_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason) values ('b6b6b6b6-0000-4000-8000-000000000001', gen_random_uuid(), 'test_drive')$$,
  'P0001',
  'El vehículo no pertenece a este concesionario',
  'un vehículo inexistente se rechaza'
);

select * from finish();
rollback;
