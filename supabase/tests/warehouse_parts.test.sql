create extension if not exists pgtap with schema extensions;

begin;
select plan(59);

insert into public.dealers (id, name, slug, status, plan) values
  ('e7011111-1111-4111-8111-111111111111', 'Almacen A', 'almacen-a', 'active', 'pro'),
  ('e7022222-2222-4222-8222-222222222222', 'Almacen B', 'almacen-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'e7011111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'wh-a-service@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"WH A Servicio"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e7011111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'wh-a-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"WH A Gerente"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e7011111-1111-4111-8111-111111111130', 'authenticated', 'authenticated', 'wh-a-mechanic@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"WH A Mecanico"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e7011111-1111-4111-8111-111111111140', 'authenticated', 'authenticated', 'wh-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"WH A Ventas"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e7022222-2222-4222-8222-222222222210', 'authenticated', 'authenticated', 'wh-b-service@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"WH B Servicio"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'e7011111-1111-4111-8111-111111111111', role = 'service'  where id = 'e7011111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'e7011111-1111-4111-8111-111111111111', role = 'manager'  where id = 'e7011111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'e7011111-1111-4111-8111-111111111111', role = 'mechanic' where id = 'e7011111-1111-4111-8111-111111111130';
update public.profiles set dealer_id = 'e7011111-1111-4111-8111-111111111111', role = 'sales'    where id = 'e7011111-1111-4111-8111-111111111140';
update public.profiles set dealer_id = 'e7022222-2222-4222-8222-222222222222', role = 'service'  where id = 'e7022222-2222-4222-8222-222222222210';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('e7011111-1111-4111-8111-111111111301', 'e7011111-1111-4111-8111-111111111111', 'WH-1', 'ALMACENVIN0000001', 'Toyota', 'Corolla', 'available'),
  ('e7011111-1111-4111-8111-111111111302', 'e7011111-1111-4111-8111-111111111111', 'WH-2', 'ALMACENVIN0000002', 'Honda', 'Civic', 'available');

insert into public.warehouses (id, dealer_id, name, is_active) values
  ('e7011111-1111-4111-8111-111111111801', 'e7011111-1111-4111-8111-111111111111', 'Almacén Principal', true),
  ('e7011111-1111-4111-8111-111111111802', 'e7011111-1111-4111-8111-111111111111', 'Almacén Cerrado', false),
  ('e7022222-2222-4222-8222-222222222801', 'e7022222-2222-4222-8222-222222222222', 'Almacén B', true);

set local role authenticated;

-- ---------------------------------------------------------------- almacenes
select set_config('request.jwt.claim.sub', 'e7011111-1111-4111-8111-111111111120', true);
select lives_ok(
  $$insert into public.warehouses (dealer_id, name, location) values ('e7011111-1111-4111-8111-111111111111', 'Almacén Norte', 'Nave 2')$$,
  'gerencia crea un almacén'
);
select throws_ok(
  $$insert into public.warehouses (dealer_id, name) values ('e7011111-1111-4111-8111-111111111111', '  almacén PRINCIPAL ')$$,
  '23505', null, 'no se repite el nombre de un almacén'
);
select set_config('request.jwt.claim.sub', 'e7011111-1111-4111-8111-111111111110', true);
select throws_ok(
  $$insert into public.warehouses (dealer_id, name) values ('e7011111-1111-4111-8111-111111111111', 'Almacén de servicio')$$,
  '42501', null, 'servicio no crea almacenes'
);
select is((select count(*)::int from public.warehouses), 3, 'servicio consulta los almacenes de su concesionario');

-- ---------------------------------------------------------------- alta de piezas
select throws_ok(
  $$select public.register_warehouse_part('e7011111-1111-4111-8111-111111111801', 'individual', 'Faro delantero izquierdo', 'FD-01', '  ', 1, null)$$,
  '23514', 'Toda pieza individual requiere el chasis (VIN) del vehículo', 'una pieza individual sin chasis se rechaza'
);
select throws_ok(
  $$select public.register_warehouse_part('e7011111-1111-4111-8111-111111111801', 'individual', 'Faro delantero izquierdo', 'FD-01', 'ALMACENVIN0000001', 2, null)$$,
  '23514', 'Una pieza individual se registra con una sola unidad', 'una pieza individual lleva una sola unidad'
);
select throws_ok(
  $$select public.register_warehouse_part('e7011111-1111-4111-8111-111111111801', 'individual', 'Faro delantero izquierdo', 'FD-01', 'VIN*MALO', 1, null)$$,
  '23514', 'El VIN solo admite letras, números y guiones (5 a 32 caracteres)', 'el chasis debe tener formato válido'
);
select throws_ok(
  $$select public.register_warehouse_part('e7011111-1111-4111-8111-111111111802', 'group', 'Tornillos', null, null, 10, null)$$,
  '23503', 'El almacén no existe o está inactivo', 'no se registran piezas en un almacén inactivo'
);
select throws_ok(
  $$select public.register_warehouse_part('e7022222-2222-4222-8222-222222222801', 'group', 'Tornillos', null, null, 10, null)$$,
  '23503', 'El almacén no existe o está inactivo', 'no se registran piezas en el almacén de otro concesionario'
);
select throws_ok(
  $$select public.register_warehouse_part('e7011111-1111-4111-8111-111111111801', 'group', 'Tornillos', null, null, 0, null)$$,
  '23514', 'La cantidad debe ser mayor que cero', 'un grupo se registra con al menos una unidad'
);
select lives_ok(
  $$select public.register_warehouse_part('e7011111-1111-4111-8111-111111111801', 'individual', 'Faro delantero izquierdo', 'FD-01', ' almacenvin 0000001 ', 1, 'Vino en el contenedor')$$,
  'servicio registra una pieza individual con su chasis'
);
select is(
  (select row(kind, assigned_vin, assigned_vehicle_id, quantity_on_hand, created_by)::text from public.warehouse_parts where name = 'Faro delantero izquierdo'),
  row('individual', 'ALMACENVIN0000001', 'e7011111-1111-4111-8111-111111111301'::uuid, 1, 'e7011111-1111-4111-8111-111111111110'::uuid)::text,
  'la pieza guarda el chasis normalizado, la unidad del inventario con ese VIN, la existencia y quién la registró'
);
select is(
  (select row(m.movement_type, m.quantity, m.balance_after, m.original_vin, m.performed_by)::text
   from public.warehouse_part_movements m join public.warehouse_parts p on p.id = m.part_id where p.name = 'Faro delantero izquierdo'),
  row('entry', 1, 1, 'ALMACENVIN0000001', 'e7011111-1111-4111-8111-111111111110'::uuid)::text,
  'el alta deja su movimiento de entrada con usuario'
);
select lives_ok(
  $$select public.register_warehouse_part('e7011111-1111-4111-8111-111111111801', 'group', 'Clips de parachoques', null, null, 10, null)$$,
  'un grupo se registra sin vehículo asignado'
);
select lives_ok(
  $$select public.register_warehouse_part('e7011111-1111-4111-8111-111111111801', 'group', 'Juego de gomas', 'JG-4', 'ALMACENVIN0000002', 4, null)$$,
  'un grupo se registra asignado a un vehículo'
);
select lives_ok(
  $$select public.register_warehouse_part('e7011111-1111-4111-8111-111111111801', 'individual', 'Motor de arranque', null, 'CHASIS-FUERA-01', 1, null)$$,
  'el chasis no tiene que estar en el inventario'
);
select is(
  (select assigned_vehicle_id from public.warehouse_parts where name = 'Motor de arranque'), null::uuid,
  'un chasis fuera del inventario queda sin unidad vinculada'
);

-- ---------------------------------------------------------------- las existencias no se tocan directo
select throws_ok(
  $$insert into public.warehouse_parts (dealer_id, warehouse_id, kind, name, quantity_on_hand)
    values ('e7011111-1111-4111-8111-111111111111', 'e7011111-1111-4111-8111-111111111801', 'group', 'Directo', 5)$$,
  '42501', null, 'las piezas no se insertan directo en la tabla'
);
select throws_ok(
  $$update public.warehouse_parts set quantity_on_hand = 99 where name = 'Clips de parachoques'$$,
  '42501', null, 'la existencia no se edita directo'
);
select throws_ok(
  $$update public.warehouse_parts set assigned_vin = null where name = 'Faro delantero izquierdo'$$,
  '42501', null, 'el chasis no se edita directo'
);
select lives_ok(
  $$update public.warehouse_parts set name = 'Clips de parachoques (caja)', notes = 'Caja azul' where name = 'Clips de parachoques'$$,
  'servicio corrige la descripción de una pieza'
);
select throws_ok(
  $$insert into public.warehouse_part_movements (dealer_id, part_id, warehouse_id, movement_type, quantity, balance_after)
    select dealer_id, id, warehouse_id, 'exit', 1, 0 from public.warehouse_parts where name = 'Faro delantero izquierdo'$$,
  '42501', null, 'los movimientos no se insertan directo'
);
select throws_ok(
  $$update public.warehouse_part_movements set reason = 'cambiado'$$,
  '42501', null, 'los movimientos no se modifican'
);
select throws_ok(
  $$delete from public.warehouse_part_movements$$,
  '42501', null, 'los movimientos no se borran'
);

-- ---------------------------------------------------------------- salida de un grupo sin vehículo
select lives_ok(
  $$select public.register_warehouse_part_exit((select id from public.warehouse_parts where name = 'Clips de parachoques (caja)'), 3, null, null, 'Para el taller')$$,
  'un grupo sin vehículo asignado sale sin chasis'
);
select is(
  (select quantity_on_hand from public.warehouse_parts where name = 'Clips de parachoques (caja)'), 7,
  'la salida descuenta la existencia'
);
select is(
  (select row(m.quantity, m.balance_after, m.original_vin, m.destination_vin, m.vin_differs, m.notes, m.performed_by, m.performed_at is not null)::text
   from public.warehouse_part_movements m join public.warehouse_parts p on p.id = m.part_id
   where p.name = 'Clips de parachoques (caja)' and m.movement_type = 'exit'),
  row(3, 7, null::text, null::text, false, 'Para el taller', 'e7011111-1111-4111-8111-111111111110'::uuid, true)::text,
  'la salida guarda cantidad, saldo, usuario y fecha'
);
select throws_ok(
  $$select public.register_warehouse_part_exit((select id from public.warehouse_parts where name = 'Clips de parachoques (caja)'), 8, null, null, null)$$,
  '23514', 'No hay existencia suficiente: quedan 7 en el almacén', 'no sale más de lo que hay'
);
select throws_ok(
  $$select public.register_warehouse_part_exit((select id from public.warehouse_parts where name = 'Clips de parachoques (caja)'), 0, null, null, null)$$,
  '23514', 'La cantidad debe ser mayor que cero', 'la cantidad de la salida debe ser positiva'
);
select throws_ok(
  $$select public.register_warehouse_part_exit((select id from public.warehouse_parts where name = 'Clips de parachoques (caja)'), 1, 'VIN MALO!', null, null)$$,
  '23514', 'El VIN solo admite letras, números y guiones (5 a 32 caracteres)', 'el VIN de destino debe tener formato válido'
);
select is(
  (select row(p.quantity_on_hand, (select count(*)::int from public.warehouse_part_movements m where m.part_id = p.id))::text
   from public.warehouse_parts p where p.name = 'Clips de parachoques (caja)'),
  row(7, 2)::text,
  'las salidas rechazadas del grupo no descuentan existencia ni dejan movimiento'
);
select lives_ok(
  $$select public.register_warehouse_part_exit((select id from public.warehouse_parts where name = 'Clips de parachoques (caja)'), 2, 'almacenvin0000002', null, null)$$,
  'un grupo sin vehículo también puede salir indicando el chasis de destino'
);
select is(
  (select row(m.destination_vin, m.destination_vehicle_id, m.vin_differs)::text
   from public.warehouse_part_movements m join public.warehouse_parts p on p.id = m.part_id
   where p.name = 'Clips de parachoques (caja)' and m.balance_after = 5),
  row('ALMACENVIN0000002', 'e7011111-1111-4111-8111-111111111302'::uuid, false)::text,
  'el destino indicado queda guardado con su unidad del inventario'
);

-- ---------------------------------------------------------------- salida de una pieza asignada
select throws_ok(
  $$select public.register_warehouse_part_exit((select id from public.warehouse_parts where name = 'Faro delantero izquierdo'), 1, null, null, null)$$,
  '23514', 'Digita el VIN del vehículo de destino: la pieza está asignada a un vehículo', 'una pieza asignada no sale sin digitar el VIN'
);
select throws_ok(
  $$select public.register_warehouse_part_exit((select id from public.warehouse_parts where name = 'Faro delantero izquierdo'), 1, 'ALMACENVIN0000002', '  ', null)$$,
  '23514', 'Indica el motivo: el VIN de destino (ALMACENVIN0000002) no coincide con el asignado (ALMACENVIN0000001)',
  'si el VIN de destino difiere del asignado se exige un motivo'
);
select throws_ok(
  $$select public.register_warehouse_part_exit((select id from public.warehouse_parts where name = 'Faro delantero izquierdo'), 1, 'ALMACENVIN0000002', 'no', null)$$,
  '23514', null, 'un motivo de dos letras no basta'
);
select is(
  (select row(p.quantity_on_hand, (select count(*)::int from public.warehouse_part_movements m where m.part_id = p.id))::text
   from public.warehouse_parts p where p.name = 'Faro delantero izquierdo'),
  row(1, 1)::text,
  'las salidas rechazadas de la pieza asignada no descuentan existencia ni dejan movimiento'
);
select lives_ok(
  $$select public.register_warehouse_part_exit((select id from public.warehouse_parts where name = 'Faro delantero izquierdo'), 1, 'almacenvin0000002', 'El faro del otro vehículo llegó roto', null)$$,
  'con motivo, la pieza sale hacia un vehículo distinto del asignado'
);
select is(
  (select row(m.original_vin, m.destination_vin, m.destination_vehicle_id, m.vin_differs, m.reason, m.performed_by, m.balance_after)::text
   from public.warehouse_part_movements m join public.warehouse_parts p on p.id = m.part_id
   where p.name = 'Faro delantero izquierdo' and m.movement_type = 'exit'),
  row('ALMACENVIN0000001', 'ALMACENVIN0000002', 'e7011111-1111-4111-8111-111111111302'::uuid, true, 'El faro del otro vehículo llegó roto', 'e7011111-1111-4111-8111-111111111110'::uuid, 0)::text,
  'la salida guarda VIN original, VIN de destino, motivo, usuario y saldo'
);
select throws_ok(
  $$select public.register_warehouse_part_exit((select id from public.warehouse_parts where name = 'Faro delantero izquierdo'), 1, 'ALMACENVIN0000001', null, null)$$,
  '23514', 'No hay existencia suficiente: quedan 0 en el almacén', 'una pieza sin existencia no vuelve a salir'
);
select lives_ok(
  $$select public.register_warehouse_part_exit((select id from public.warehouse_parts where name = 'Juego de gomas'), 2, ' almacenvin0000002 ', null, null)$$,
  'un grupo asignado sale sin motivo cuando el VIN digitado coincide'
);
select is(
  (select row(m.original_vin, m.destination_vin, m.vin_differs, m.reason, m.balance_after)::text
   from public.warehouse_part_movements m join public.warehouse_parts p on p.id = m.part_id
   where p.name = 'Juego de gomas' and m.movement_type = 'exit'),
  row('ALMACENVIN0000002', 'ALMACENVIN0000002', false, null::text, 2)::text,
  'cuando el VIN coincide el movimiento no marca diferencia'
);
select throws_ok(
  $$select public.register_warehouse_part_exit((select id from public.warehouse_parts where name = 'Juego de gomas'), 1, null, 'Sin VIN a mano', null)$$,
  '23514', 'Digita el VIN del vehículo de destino: la pieza está asignada a un vehículo', 'un grupo asignado tampoco sale sin VIN'
);

-- ---------------------------------------------------------------- entradas
select lives_ok(
  $$select public.register_warehouse_part_entry((select id from public.warehouse_parts where name = 'Clips de parachoques (caja)'), 20, 'Compra local')$$,
  'se registra una entrada de existencias'
);
select is(
  (select quantity_on_hand from public.warehouse_parts where name = 'Clips de parachoques (caja)'), 25, 'la entrada suma a la existencia'
);
select lives_ok(
  $$select public.register_warehouse_part_entry((select id from public.warehouse_parts where name = 'Faro delantero izquierdo'), 1, 'Devuelto por el taller')$$,
  'una pieza individual sin existencia puede volver a entrar'
);
select throws_ok(
  $$select public.register_warehouse_part_entry((select id from public.warehouse_parts where name = 'Faro delantero izquierdo'), 1, null)$$,
  '23514', 'Una pieza individual solo puede tener una unidad en existencia', 'una pieza individual no pasa de una unidad'
);

-- ---------------------------------------------------------------- asignar y cambiar el chasis
select lives_ok(
  $$select public.reassign_warehouse_part_vin((select id from public.warehouse_parts where name = 'Clips de parachoques (caja)'), 'ALMACENVIN0000001', null)$$,
  'servicio asigna por primera vez un grupo a un vehículo'
);
select throws_ok(
  $$select public.reassign_warehouse_part_vin((select id from public.warehouse_parts where name = 'Clips de parachoques (caja)'), 'ALMACENVIN0000002', 'Se equivocaron de vehículo')$$,
  '42501', 'Solo owner, admin o gerente puede cambiar un chasis ya asignado', 'servicio no cambia un chasis ya asignado'
);
select set_config('request.jwt.claim.sub', 'e7011111-1111-4111-8111-111111111120', true);
select throws_ok(
  $$select public.reassign_warehouse_part_vin((select id from public.warehouse_parts where name = 'Clips de parachoques (caja)'), 'ALMACENVIN0000002', null)$$,
  '23514', 'Indica el motivo del cambio de chasis', 'cambiar el chasis exige un motivo'
);
select throws_ok(
  $$select public.reassign_warehouse_part_vin((select id from public.warehouse_parts where name = 'Faro delantero izquierdo'), null, 'Ya no aplica')$$,
  '23514', 'Toda pieza individual requiere el chasis (VIN) del vehículo', 'a una pieza individual no se le quita el chasis'
);
select lives_ok(
  $$select public.reassign_warehouse_part_vin((select id from public.warehouse_parts where name = 'Clips de parachoques (caja)'), 'ALMACENVIN0000002', 'Se registró con el vehículo equivocado')$$,
  'gerencia cambia el chasis asignado con motivo'
);
select is(
  (select row(p.assigned_vin, p.assigned_vehicle_id, m.original_vin, m.destination_vin, m.vin_differs, m.reason, m.quantity, m.balance_after)::text
   from public.warehouse_parts p join public.warehouse_part_movements m on m.part_id = p.id
   where p.name = 'Clips de parachoques (caja)' and m.movement_type = 'reassignment' and m.vin_differs),
  row('ALMACENVIN0000002', 'e7011111-1111-4111-8111-111111111302'::uuid, 'ALMACENVIN0000001', 'ALMACENVIN0000002', true, 'Se registró con el vehículo equivocado', 0, 25)::text,
  'el cambio de chasis queda en el historial con el VIN anterior, el nuevo y el motivo, sin tocar la existencia'
);

-- ---------------------------------------------------------------- permisos
select set_config('request.jwt.claim.sub', 'e7011111-1111-4111-8111-111111111130', true);
select is((select count(*)::int from public.warehouse_parts), 4, 'el mecánico consulta las existencias');
select throws_ok(
  $$select public.register_warehouse_part_exit((select id from public.warehouse_parts where name = 'Clips de parachoques (caja)'), 1, 'ALMACENVIN0000002', null, null)$$,
  '42501', 'No tienes permiso para registrar salidas del almacén', 'el mecánico no registra salidas'
);
select set_config('request.jwt.claim.sub', 'e7011111-1111-4111-8111-111111111140', true);
select is(
  (select count(*)::int from public.warehouse_parts) + (select count(*)::int from public.warehouse_part_movements) + (select count(*)::int from public.warehouses), 0,
  'ventas no ve el almacén'
);
select set_config('request.jwt.claim.sub', 'e7022222-2222-4222-8222-222222222210', true);
select is(
  (select count(*)::int from public.warehouse_parts) + (select count(*)::int from public.warehouse_part_movements), 0,
  'otro concesionario no ve piezas ni movimientos'
);
reset role;
select set_config('autiva.test_part_id', (select id::text from public.warehouse_parts where name = 'Clips de parachoques (caja)'), true);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e7022222-2222-4222-8222-222222222210', true);
select throws_ok(
  $$select public.register_warehouse_part_exit(current_setting('autiva.test_part_id')::uuid, 1, null, null, null)$$,
  'P0002', 'La pieza no existe', 'otro concesionario no saca piezas ajenas'
);

-- ---------------------------------------------------------------- funciones
reset role;
select ok(
  not has_function_privilege('authenticated', 'public.normalize_part_vin(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.checked_part_vin(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.part_vehicle_id(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.register_warehouse_part_exit(uuid, integer, text, text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.register_warehouse_part_exit(uuid, integer, text, text, text)', 'execute'),
  'las funciones internas no son ejecutables por los usuarios y los RPC no están abiertos a anónimos'
);

select * from finish();
rollback;
