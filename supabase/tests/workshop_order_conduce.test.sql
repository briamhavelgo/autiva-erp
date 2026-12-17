create extension if not exists pgtap with schema extensions;

begin;
select plan(18);

insert into public.dealers (id, name, slug)
values
  ('f3f3f3f3-0000-4000-8000-000000000001', 'Traslado Taller A', 'traslado-taller-a'),
  ('f3f3f3f3-0000-4000-8000-000000000002', 'Traslado Taller B', 'traslado-taller-b');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model)
values
  ('f3f3f3f3-0000-4000-8000-0000000000a1', 'f3f3f3f3-0000-4000-8000-000000000001', 'TT-0001', 'TRASLADOT0000001', 'Toyota', 'Corolla'),
  ('f3f3f3f3-0000-4000-8000-0000000000a2', 'f3f3f3f3-0000-4000-8000-000000000001', 'TT-0002', 'TRASLADOT0000002', 'Honda', 'Civic'),
  ('f3f3f3f3-0000-4000-8000-0000000000a3', 'f3f3f3f3-0000-4000-8000-000000000002', 'TT-0003', 'TRASLADOT0000003', 'Kia', 'Rio');

insert into public.workshops (id, dealer_id, name, kind, is_active)
values
  ('f3f3f3f3-0000-4000-8000-0000000000c1', 'f3f3f3f3-0000-4000-8000-000000000001', 'Mecánica Uno', 'external', true),
  ('f3f3f3f3-0000-4000-8000-0000000000c2', 'f3f3f3f3-0000-4000-8000-000000000001', 'Pintura Dos', 'external', true),
  ('f3f3f3f3-0000-4000-8000-0000000000c3', 'f3f3f3f3-0000-4000-8000-000000000001', 'Taller cerrado', 'own', false),
  ('f3f3f3f3-0000-4000-8000-0000000000c4', 'f3f3f3f3-0000-4000-8000-000000000002', 'Taller de B', 'external', true);

-- ----------------------------- orden de reparación ---------------------------
select has_column('public', 'repair_orders', 'vehicle_status_before', 'la orden guarda el estado previo del vehículo');
select throws_ok(
  $$insert into public.repair_orders (dealer_id, vehicle_id, ro_no, vehicle_status_before)
    values ('f3f3f3f3-0000-4000-8000-000000000001', 'f3f3f3f3-0000-4000-8000-0000000000a1', 'RO-TT-1', 'inventado')$$,
  '23514',
  null,
  'el estado previo solo admite estados de vehículo válidos'
);

-- ----------------------------- traslado entre talleres -----------------------
insert into public.vehicle_exits (id, dealer_id, vehicle_id, reason, workshop_id, to_location, received_by, odometer_out, out_at)
values ('f3f3f3f3-0000-4000-8000-00000000e001', 'f3f3f3f3-0000-4000-8000-000000000001', 'f3f3f3f3-0000-4000-8000-0000000000a1',
        'workshop', 'f3f3f3f3-0000-4000-8000-0000000000c1', 'Mecánica Uno', 'Jefe de taller', 12000, now() - interval '2 hours');
insert into public.vehicle_exits (id, dealer_id, vehicle_id, reason)
values ('f3f3f3f3-0000-4000-8000-00000000e002', 'f3f3f3f3-0000-4000-8000-000000000001', 'f3f3f3f3-0000-4000-8000-0000000000a2', 'test_drive');
insert into public.vehicle_exits (id, dealer_id, vehicle_id, reason, workshop_id, to_location)
values ('f3f3f3f3-0000-4000-8000-00000000e003', 'f3f3f3f3-0000-4000-8000-000000000002', 'f3f3f3f3-0000-4000-8000-0000000000a3',
        'workshop', 'f3f3f3f3-0000-4000-8000-0000000000c4', 'Taller de B');

select lives_ok(
  $$select * from public.transfer_vehicle_between_workshops(
      'f3f3f3f3-0000-4000-8000-000000000001', 'f3f3f3f3-0000-4000-8000-00000000e001',
      'f3f3f3f3-0000-4000-8000-0000000000c2', now(), 'Luis Pintor', 'Va a pintura')$$,
  'se traslada un vehículo de un taller a otro'
);
select isnt(
  (select returned_at from public.vehicle_exits where id = 'f3f3f3f3-0000-4000-8000-00000000e001'),
  null,
  'el conduce del primer taller queda devuelto'
);
select is(
  (select return_received_by from public.vehicle_exits where id = 'f3f3f3f3-0000-4000-8000-00000000e001'),
  'Luis Pintor',
  'queda anotado quién lo recibió'
);
select is(
  (select count(*)::int from public.vehicle_exits
   where vehicle_id = 'f3f3f3f3-0000-4000-8000-0000000000a1' and returned_at is null and voided_at is null
     and workshop_id = 'f3f3f3f3-0000-4000-8000-0000000000c2'),
  1,
  'queda un conduce abierto hacia el taller destino'
);
select is(
  (select count(*)::int from public.vehicle_exits
   where vehicle_id = 'f3f3f3f3-0000-4000-8000-0000000000a1' and returned_at is null and voided_at is null),
  1,
  'el vehículo no tiene más de un conduce abierto'
);
select is(
  (select from_location || ' > ' || to_location || ' > ' || coalesce(handed_over_by, '') || ' > ' || coalesce(notes, '')
   from public.vehicle_exits
   where vehicle_id = 'f3f3f3f3-0000-4000-8000-0000000000a1' and returned_at is null and voided_at is null),
  'Mecánica Uno > Pintura Dos > Jefe de taller > Va a pintura',
  'el conduce nuevo parte del taller anterior y lleva las notas'
);

-- ----------------------------- rechazos --------------------------------------
select throws_ok(
  $$select * from public.transfer_vehicle_between_workshops('f3f3f3f3-0000-4000-8000-000000000001',
      (select id from public.vehicle_exits where vehicle_id = 'f3f3f3f3-0000-4000-8000-0000000000a1' and returned_at is null),
      'f3f3f3f3-0000-4000-8000-0000000000c2')$$,
  null,
  'El vehículo ya está en ese taller',
  'no se traslada al mismo taller'
);
select throws_ok(
  $$select * from public.transfer_vehicle_between_workshops('f3f3f3f3-0000-4000-8000-000000000001',
      (select id from public.vehicle_exits where vehicle_id = 'f3f3f3f3-0000-4000-8000-0000000000a1' and returned_at is null),
      'f3f3f3f3-0000-4000-8000-0000000000c3')$$,
  null,
  'El taller no está activo',
  'no se traslada a un taller inactivo'
);
select throws_ok(
  $$select * from public.transfer_vehicle_between_workshops('f3f3f3f3-0000-4000-8000-000000000001',
      (select id from public.vehicle_exits where vehicle_id = 'f3f3f3f3-0000-4000-8000-0000000000a1' and returned_at is null),
      'f3f3f3f3-0000-4000-8000-0000000000c4')$$,
  null,
  'Taller no encontrado',
  'no se traslada a un taller de otro dealer'
);
select throws_ok(
  $$select * from public.transfer_vehicle_between_workshops('f3f3f3f3-0000-4000-8000-000000000001',
      'f3f3f3f3-0000-4000-8000-00000000e003', 'f3f3f3f3-0000-4000-8000-0000000000c1')$$,
  null,
  'El conduce no existe o no es de un taller',
  'no se traslada un conduce de otro dealer'
);
select throws_ok(
  $$select * from public.transfer_vehicle_between_workshops('f3f3f3f3-0000-4000-8000-000000000001',
      'f3f3f3f3-0000-4000-8000-00000000e002', 'f3f3f3f3-0000-4000-8000-0000000000c1')$$,
  null,
  'El conduce no existe o no es de un taller',
  'no se traslada una prueba de manejo'
);
select throws_ok(
  $$select * from public.transfer_vehicle_between_workshops('f3f3f3f3-0000-4000-8000-000000000001',
      'f3f3f3f3-0000-4000-8000-00000000e001', 'f3f3f3f3-0000-4000-8000-0000000000c1')$$,
  null,
  'El conduce ya fue devuelto o está anulado',
  'no se traslada un conduce que ya regresó'
);
select is(
  (select returned_at from public.vehicle_exits where id = 'f3f3f3f3-0000-4000-8000-00000000e002'),
  null,
  'un traslado rechazado no cierra ningún conduce'
);

-- ----------------------------- permisos --------------------------------------
select ok(
  not has_function_privilege('anon', 'public.transfer_vehicle_between_workshops(uuid,uuid,uuid,timestamptz,text,text)', 'EXECUTE'),
  'anon no ejecuta el traslado'
);
select ok(
  not has_function_privilege('authenticated', 'public.transfer_vehicle_between_workshops(uuid,uuid,uuid,timestamptz,text,text)', 'EXECUTE'),
  'un usuario autenticado no ejecuta el traslado directamente'
);
select ok(
  has_function_privilege('service_role', 'public.transfer_vehicle_between_workshops(uuid,uuid,uuid,timestamptz,text,text)', 'EXECUTE'),
  'el servidor (service_role) sí ejecuta el traslado'
);

select * from finish();
rollback;
