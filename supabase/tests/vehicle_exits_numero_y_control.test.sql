create extension if not exists pgtap with schema extensions;

begin;
select plan(12);

insert into public.dealers (id, name, slug)
values
  ('c7c7c7c7-0000-4000-8000-000000000001', 'Conduces A', 'conduces-a'),
  ('c7c7c7c7-0000-4000-8000-000000000002', 'Conduces B', 'conduces-b');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model)
values
  ('c7c7c7c7-0000-4000-8000-0000000000a1', 'c7c7c7c7-0000-4000-8000-000000000001', 'CON-0001', 'CONDUCES0000001', 'Toyota', 'Corolla'),
  ('c7c7c7c7-0000-4000-8000-0000000000a2', 'c7c7c7c7-0000-4000-8000-000000000001', 'CON-0002', 'CONDUCES0000002', 'Honda', 'Civic'),
  ('c7c7c7c7-0000-4000-8000-0000000000b1', 'c7c7c7c7-0000-4000-8000-000000000002', 'CON-0003', 'CONDUCES0000003', 'Kia', 'Rio');

-- Numeración por concesionario y año.
insert into public.vehicle_exits (id, dealer_id, vehicle_id, reason, odometer_out, fuel_out)
values ('c7c7c7c7-0000-4000-8000-00000000e001', 'c7c7c7c7-0000-4000-8000-000000000001', 'c7c7c7c7-0000-4000-8000-0000000000a1', 'test_drive', 1000, 'half');
insert into public.vehicle_exits (id, dealer_id, vehicle_id, reason)
values ('c7c7c7c7-0000-4000-8000-00000000e002', 'c7c7c7c7-0000-4000-8000-000000000001', 'c7c7c7c7-0000-4000-8000-0000000000a2', 'delivery');
insert into public.vehicle_exits (id, dealer_id, vehicle_id, reason)
values ('c7c7c7c7-0000-4000-8000-00000000e003', 'c7c7c7c7-0000-4000-8000-000000000002', 'c7c7c7c7-0000-4000-8000-0000000000b1', 'test_drive');

select is(
  (select conduce_no from public.vehicle_exits where id = 'c7c7c7c7-0000-4000-8000-00000000e001'),
  'CD-' || extract(year from (now() at time zone 'America/Santo_Domingo'))::int || '-0001',
  'el primer conduce del concesionario recibe el 0001'
);
select is(
  (select conduce_no from public.vehicle_exits where id = 'c7c7c7c7-0000-4000-8000-00000000e002'),
  'CD-' || extract(year from (now() at time zone 'America/Santo_Domingo'))::int || '-0002',
  'el siguiente recibe el 0002'
);
select is(
  (select conduce_no from public.vehicle_exits where id = 'c7c7c7c7-0000-4000-8000-00000000e003'),
  'CD-' || extract(year from (now() at time zone 'America/Santo_Domingo'))::int || '-0001',
  'otro concesionario empieza en 0001'
);
select throws_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, conduce_no) values ('c7c7c7c7-0000-4000-8000-000000000001', 'c7c7c7c7-0000-4000-8000-0000000000a1', 'CD-X-0001')$$,
  'P0001',
  'El vehículo ya tiene una salida abierta. Márcala como devuelta antes de registrar otra.',
  'la regla de una salida abierta sigue vigente con el número manual'
);

-- Datos que no se pueden cambiar.
select throws_ok(
  $$update public.vehicle_exits set conduce_no = 'CD-9999-0001' where id = 'c7c7c7c7-0000-4000-8000-00000000e001'$$,
  'P0001',
  'El concesionario, el vehículo, el número y la fecha de salida del conduce no se pueden cambiar',
  'el número del conduce no se puede cambiar'
);
select throws_ok(
  $$update public.vehicle_exits set vehicle_id = 'c7c7c7c7-0000-4000-8000-0000000000a2' where id = 'c7c7c7c7-0000-4000-8000-00000000e001'$$,
  'P0001',
  'El concesionario, el vehículo, el número y la fecha de salida del conduce no se pueden cambiar',
  'el vehículo del conduce no se puede cambiar'
);

-- Retorno.
select throws_ok(
  $$update public.vehicle_exits set returned_at = now(), odometer_in = 900 where id = 'c7c7c7c7-0000-4000-8000-00000000e001'$$,
  'P0001',
  'El kilometraje de regreso no puede ser menor que el de salida',
  'el kilometraje de regreso no puede ser menor al de salida'
);
select lives_ok(
  $$update public.vehicle_exits set returned_at = now(), odometer_in = 1040, fuel_in = 'quarter', return_notes = 'Sin novedad' where id = 'c7c7c7c7-0000-4000-8000-00000000e001'$$,
  'se puede registrar el retorno con kilometraje, combustible y notas'
);
select throws_ok(
  $$update public.vehicle_exits set returned_at = now() + interval '1 hour' where id = 'c7c7c7c7-0000-4000-8000-00000000e001'$$,
  'P0001',
  'El conduce ya fue devuelto',
  'una vez devuelto, la fecha de retorno no cambia'
);

-- Anulación.
select throws_ok(
  $$update public.vehicle_exits set voided_at = now() where id = 'c7c7c7c7-0000-4000-8000-00000000e002'$$,
  '23514',
  null,
  'no se puede anular sin motivo'
);
update public.vehicle_exits set voided_at = now(), void_reason = 'Registrado por error'
where id = 'c7c7c7c7-0000-4000-8000-00000000e002';
select lives_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason) values ('c7c7c7c7-0000-4000-8000-000000000001', 'c7c7c7c7-0000-4000-8000-0000000000a2', 'test_drive')$$,
  'una salida abierta anulada no impide abrir otra'
);
select throws_ok(
  $$update public.vehicle_exits set notes = 'tarde' where id = 'c7c7c7c7-0000-4000-8000-00000000e002'$$,
  'P0001',
  'El conduce está anulado y no se puede modificar',
  'un conduce anulado no se modifica'
);

select * from finish();
rollback;
