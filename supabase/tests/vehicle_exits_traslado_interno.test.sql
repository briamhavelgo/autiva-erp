create extension if not exists pgtap with schema extensions;

begin;
select plan(22);

insert into public.dealers (id, name, slug)
values
  ('d2d2d2d2-0000-4000-8000-000000000001', 'Traslados A', 'traslados-a'),
  ('d2d2d2d2-0000-4000-8000-000000000002', 'Traslados B', 'traslados-b');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model)
values
  ('d2d2d2d2-0000-4000-8000-0000000000a1', 'd2d2d2d2-0000-4000-8000-000000000001', 'TRA-0001', 'TRASLADOS000001', 'Toyota', 'Corolla'),
  ('d2d2d2d2-0000-4000-8000-0000000000a2', 'd2d2d2d2-0000-4000-8000-000000000001', 'TRA-0002', 'TRASLADOS000002', 'Honda', 'Civic'),
  ('d2d2d2d2-0000-4000-8000-0000000000a3', 'd2d2d2d2-0000-4000-8000-000000000001', 'TRA-0003', 'TRASLADOS000003', 'Kia', 'Rio');

-- ----------------------------- columnas y RLS -------------------------------
select has_column('public', 'vehicle_exits', 'from_location', 'existe la ubicación de salida');
select has_column('public', 'vehicle_exits', 'to_location', 'existe el destino');
select has_column('public', 'vehicle_exits', 'handed_over_by', 'existe quién entrega');
select has_column('public', 'vehicle_exits', 'received_by', 'existe quién recibe');
select has_column('public', 'vehicle_exits', 'condition_out', 'existe la condición de salida');
select has_column('public', 'vehicle_exits', 'return_condition', 'existe la condición de regreso');
select has_column('public', 'vehicle_exits', 'return_received_by', 'existe quién recibió al regreso');

select ok(
  (select relrowsecurity from pg_class where oid = 'public.vehicle_exits'::regclass),
  'vehicle_exits sigue con RLS activa'
);
select ok(
  exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'vehicle_exits' and qual ilike '%dealer_id%'
  ),
  'vehicle_exits conserva una política por dealer_id'
);

-- ----------------------------- traslado interno -----------------------------
select lives_ok(
  $$insert into public.vehicle_exits (id, dealer_id, vehicle_id, reason, from_location, to_location, handed_over_by, received_by, condition_out, odometer_out, out_at)
    values ('d2d2d2d2-0000-4000-8000-00000000e001', 'd2d2d2d2-0000-4000-8000-000000000001', 'd2d2d2d2-0000-4000-8000-0000000000a1',
            'workshop', 'Patio principal', 'Taller El Rápido', 'Juan Pérez', 'Mecánico Luis', 'Rayón en la puerta derecha', 12000, now() - interval '2 hours')$$,
  'se registra un traslado a taller con ubicaciones, personas, condición y fecha manual'
);
select is(
  (select to_location from public.vehicle_exits where id = 'd2d2d2d2-0000-4000-8000-00000000e001'),
  'Taller El Rápido',
  'el destino queda guardado'
);

select throws_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason, from_location)
    values ('d2d2d2d2-0000-4000-8000-000000000001', 'd2d2d2d2-0000-4000-8000-0000000000a2', 'paint', 'Patio')$$,
  '23514',
  null,
  'taller, pintura y traslado interno exigen destino'
);
select throws_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason, to_location)
    values ('d2d2d2d2-0000-4000-8000-000000000001', 'd2d2d2d2-0000-4000-8000-0000000000a2', 'internal_transfer', '   ')$$,
  '23514',
  null,
  'el destino no puede ser solo espacios'
);
select lives_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason)
    values ('d2d2d2d2-0000-4000-8000-000000000001', 'd2d2d2d2-0000-4000-8000-0000000000a2', 'test_drive')$$,
  'los demás motivos siguen sin exigir destino'
);
select throws_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason, to_location)
    values ('d2d2d2d2-0000-4000-8000-000000000001', 'd2d2d2d2-0000-4000-8000-0000000000a3', 'external', repeat('x', 201))$$,
  '23514',
  null,
  'el destino no puede superar 200 caracteres'
);
select throws_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason, condition_out)
    values ('d2d2d2d2-0000-4000-8000-000000000001', 'd2d2d2d2-0000-4000-8000-0000000000a3', 'external', repeat('x', 1001))$$,
  '23514',
  null,
  'la condición no puede superar 1000 caracteres'
);

-- ----------------------------- fechas de salida -----------------------------
select throws_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason, out_at)
    values ('d2d2d2d2-0000-4000-8000-000000000001', 'd2d2d2d2-0000-4000-8000-0000000000a3', 'external', now() + interval '1 day')$$,
  'P0001',
  'La fecha de salida no puede estar en el futuro',
  'la fecha de salida no puede estar en el futuro'
);
select throws_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason, out_at, returned_at)
    values ('d2d2d2d2-0000-4000-8000-000000000001', 'd2d2d2d2-0000-4000-8000-0000000000a3', 'external', now() - interval '1 day', now() - interval '2 days')$$,
  'P0001',
  'La fecha de regreso no puede ser anterior a la de salida',
  'al insertar, el regreso no puede ser anterior a la salida'
);

-- ----------------------------- regreso --------------------------------------
select throws_ok(
  $$update public.vehicle_exits set returned_at = now() - interval '3 hours' where id = 'd2d2d2d2-0000-4000-8000-00000000e001'$$,
  'P0001',
  'La fecha de regreso no puede ser anterior a la de salida',
  'el regreso no puede ser anterior a la salida'
);
select throws_ok(
  $$update public.vehicle_exits set returned_at = now() + interval '1 day' where id = 'd2d2d2d2-0000-4000-8000-00000000e001'$$,
  'P0001',
  'La fecha de regreso no puede estar en el futuro',
  'el regreso no puede estar en el futuro'
);
select lives_ok(
  $$update public.vehicle_exits
    set returned_at = now() - interval '30 minutes', odometer_in = 12010,
        return_condition = 'Pintura retocada, sin rayón', return_received_by = 'Ana Gómez'
    where id = 'd2d2d2d2-0000-4000-8000-00000000e001'$$,
  'se registra el regreso con fecha manual, condición y quién lo recibió'
);
select is(
  (select return_received_by from public.vehicle_exits where id = 'd2d2d2d2-0000-4000-8000-00000000e001'),
  'Ana Gómez',
  'queda guardado quién recibió el vehículo'
);

select * from finish();
rollback;
