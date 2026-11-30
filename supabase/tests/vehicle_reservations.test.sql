create extension if not exists pgtap with schema extensions;

begin;
select plan(62);

insert into public.dealers (id, name, slug, status, plan) values
  ('e5011111-1111-4111-8111-111111111111', 'Reservas A', 'reservas-a', 'active', 'pro'),
  ('e5022222-2222-4222-8222-222222222222', 'Reservas B', 'reservas-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'e5011111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'rv-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RV A Ventas"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e5011111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'rv-a-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RV A Gerente"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e5011111-1111-4111-8111-111111111130', 'authenticated', 'authenticated', 'rv-a-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RV A Lectura"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e5011111-1111-4111-8111-111111111140', 'authenticated', 'authenticated', 'rv-a-service@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RV A Servicio"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e5022222-2222-4222-8222-222222222210', 'authenticated', 'authenticated', 'rv-b-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RV B Ventas"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'e5011111-1111-4111-8111-111111111111', role = 'sales'   where id = 'e5011111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'e5011111-1111-4111-8111-111111111111', role = 'manager' where id = 'e5011111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'e5011111-1111-4111-8111-111111111111', role = 'viewer'  where id = 'e5011111-1111-4111-8111-111111111130';
update public.profiles set dealer_id = 'e5011111-1111-4111-8111-111111111111', role = 'service' where id = 'e5011111-1111-4111-8111-111111111140';
update public.profiles set dealer_id = 'e5022222-2222-4222-8222-222222222222', role = 'sales'   where id = 'e5022222-2222-4222-8222-222222222210';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('e5011111-1111-4111-8111-111111111201', 'e5011111-1111-4111-8111-111111111111', 'Aliado Uno SRL', 'e1', 'h-rv-1'),
  ('e5011111-1111-4111-8111-111111111202', 'e5011111-1111-4111-8111-111111111111', 'Otro Cliente', 'e2', 'h-rv-2'),
  ('e5022222-2222-4222-8222-222222222201', 'e5022222-2222-4222-8222-222222222222', 'Cliente B', 'e3', 'h-rv-3');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('e5011111-1111-4111-8111-111111111301', 'e5011111-1111-4111-8111-111111111111', 'RV-1', 'RESERVAVIN0000001', 'Toyota', 'Corolla', 'available'),
  ('e5011111-1111-4111-8111-111111111302', 'e5011111-1111-4111-8111-111111111111', 'RV-2', 'RESERVAVIN0000002', 'Honda', 'Civic', 'in_stock'),
  ('e5011111-1111-4111-8111-111111111303', 'e5011111-1111-4111-8111-111111111111', 'RV-3', 'RESERVAVIN0000003', 'Kia', 'Rio', 'sold'),
  ('e5011111-1111-4111-8111-111111111304', 'e5011111-1111-4111-8111-111111111111', 'RV-4', 'RESERVAVIN0000004', 'Mazda', '3', 'available'),
  ('e5011111-1111-4111-8111-111111111305', 'e5011111-1111-4111-8111-111111111111', 'RV-5', 'RESERVAVIN0000005', 'Nissan', 'Sentra', 'available'),
  ('e5011111-1111-4111-8111-111111111306', 'e5011111-1111-4111-8111-111111111111', 'RV-6', 'RESERVAVIN0000006', 'Hyundai', 'Elantra', 'available'),
  ('e5011111-1111-4111-8111-111111111307', 'e5011111-1111-4111-8111-111111111111', 'RV-7', 'RESERVAVIN0000007', 'Suzuki', 'Swift', 'consigned');

insert into public.allied_dealers (id, dealer_id, name, customer_id, is_active) values
  ('e5011111-1111-4111-8111-111111111401', 'e5011111-1111-4111-8111-111111111111', 'Aliado Uno', 'e5011111-1111-4111-8111-111111111201', true),
  ('e5011111-1111-4111-8111-111111111402', 'e5011111-1111-4111-8111-111111111111', 'Aliado Sin Cliente', null, true),
  ('e5011111-1111-4111-8111-111111111403', 'e5011111-1111-4111-8111-111111111111', 'Aliado Inactivo', null, false);

-- La validación documental de la venta tiene sus propias pruebas; aquí solo interesa la relación reserva–venta.
alter table public.sale_orders disable trigger sale_order_document_transitions;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'e5011111-1111-4111-8111-111111111110', true);

-- ---------------------------------------------------------------- dealers aliados
select lives_ok(
  $$insert into public.allied_dealers (dealer_id, name, contact_name, phone, customer_id)
    values ('e5011111-1111-4111-8111-111111111111', 'Aliado Nuevo', 'Contacto', '809-555-0100', 'e5011111-1111-4111-8111-111111111202')$$,
  'ventas registra un dealer aliado vinculado a un cliente'
);
select is(
  (select created_by from public.allied_dealers where name = 'Aliado Nuevo'), 'e5011111-1111-4111-8111-111111111110'::uuid,
  'el dealer aliado guarda quién lo registró'
);
select lives_ok(
  $$update public.allied_dealers set customer_id = null, notes = 'Sin cliente todavía' where name = 'Aliado Nuevo'$$,
  'ventas edita un dealer aliado'
);
select throws_ok(
  $$insert into public.allied_dealers (dealer_id, name) values ('e5011111-1111-4111-8111-111111111111', '  aliado UNO ')$$,
  '23505', null, 'no se repite el nombre de un dealer aliado'
);
select throws_ok(
  $$insert into public.allied_dealers (dealer_id, name, customer_id)
    values ('e5011111-1111-4111-8111-111111111111', 'Aliado Ajeno', 'e5022222-2222-4222-8222-222222222201')$$,
  '23503', null, 'el cliente vinculado debe ser del mismo concesionario'
);
select set_config('request.jwt.claim.sub', 'e5011111-1111-4111-8111-111111111130', true);
select throws_ok(
  $$insert into public.allied_dealers (dealer_id, name) values ('e5011111-1111-4111-8111-111111111111', 'Aliado de lectura')$$,
  '42501', null, 'solo lectura no registra dealers aliados'
);
select is((select count(*)::int from public.allied_dealers), 4, 'solo lectura consulta los dealers aliados');
select set_config('request.jwt.claim.sub', 'e5011111-1111-4111-8111-111111111140', true);
select is((select count(*)::int from public.allied_dealers), 0, 'servicio no ve los dealers aliados');
select set_config('request.jwt.claim.sub', 'e5022222-2222-4222-8222-222222222210', true);
select is((select count(*)::int from public.allied_dealers), 0, 'otro concesionario no ve los dealers aliados');

-- ---------------------------------------------------------------- crear la reserva
select throws_ok(
  $$select public.create_vehicle_reservation('e5011111-1111-4111-8111-111111111301', 'e5011111-1111-4111-8111-111111111401', 'e5022222-2222-4222-8222-222222222210', current_date + 10, null)$$,
  '23503', 'El vehículo no existe para este concesionario', 'otro concesionario no reserva una unidad ajena'
);
select set_config('request.jwt.claim.sub', 'e5011111-1111-4111-8111-111111111130', true);
select throws_ok(
  $$select public.create_vehicle_reservation('e5011111-1111-4111-8111-111111111301', 'e5011111-1111-4111-8111-111111111401', 'e5011111-1111-4111-8111-111111111110', current_date + 10, null)$$,
  '42501', 'No tienes permiso para reservar vehículos', 'solo lectura no reserva'
);
select set_config('request.jwt.claim.sub', 'e5011111-1111-4111-8111-111111111110', true);
select throws_ok(
  $$select public.create_vehicle_reservation('e5011111-1111-4111-8111-111111111301', 'e5011111-1111-4111-8111-111111111401', 'e5011111-1111-4111-8111-111111111110', current_date - 2, null)$$,
  '23514', 'La fecha de vencimiento no puede estar en el pasado', 'el vencimiento no puede estar en el pasado'
);
select throws_ok(
  $$select public.create_vehicle_reservation('e5011111-1111-4111-8111-111111111301', 'e5011111-1111-4111-8111-111111111403', 'e5011111-1111-4111-8111-111111111110', current_date + 10, null)$$,
  '23503', 'El dealer aliado no existe o está inactivo', 'no se reserva para un dealer aliado inactivo'
);
select throws_ok(
  $$select public.create_vehicle_reservation('e5011111-1111-4111-8111-111111111301', 'e5011111-1111-4111-8111-111111111401', 'e5011111-1111-4111-8111-111111111140', current_date + 10, null)$$,
  '42501', null, 'el responsable debe ser de ventas o gerencia'
);
select throws_ok(
  $$select public.create_vehicle_reservation('e5011111-1111-4111-8111-111111111303', 'e5011111-1111-4111-8111-111111111401', 'e5011111-1111-4111-8111-111111111110', current_date + 10, null)$$,
  '23514', 'El vehículo no está disponible para reservar', 'una unidad vendida no se reserva'
);
select lives_ok(
  $$select public.create_vehicle_reservation('e5011111-1111-4111-8111-111111111301', 'e5011111-1111-4111-8111-111111111401', 'e5011111-1111-4111-8111-111111111120', current_date + 10, '  Depósito recibido por el aliado  ')$$,
  'ventas reserva una unidad disponible para un dealer aliado'
);
select is(
  (select row(status, responsible_id, previous_vehicle_status, notes, created_by)::text from public.vehicle_reservations where vehicle_id = 'e5011111-1111-4111-8111-111111111301'),
  row('active', 'e5011111-1111-4111-8111-111111111120'::uuid, 'available', 'Depósito recibido por el aliado', 'e5011111-1111-4111-8111-111111111110'::uuid)::text,
  'la reserva guarda estado, responsable, estado anterior de la unidad, notas y quién la registró'
);
select is(
  (select reserved_on from public.vehicle_reservations where vehicle_id = 'e5011111-1111-4111-8111-111111111301'),
  (now() at time zone 'America/Santo_Domingo')::date,
  'la fecha de la reserva la fija la base'
);
select is(
  (select status::text from public.vehicles where id = 'e5011111-1111-4111-8111-111111111301'), 'reserved', 'la unidad queda reservada'
);
select throws_like(
  $$select public.create_vehicle_reservation('e5011111-1111-4111-8111-111111111301', 'e5011111-1111-4111-8111-111111111402', 'e5011111-1111-4111-8111-111111111110', current_date + 10, null)$$,
  'La unidad ya está reservada para Aliado Uno hasta el %', 'una unidad con reserva activa no se reserva otra vez'
);
select throws_ok(
  $$insert into public.vehicle_reservations (dealer_id, vehicle_id, allied_dealer_id, reserved_on, expires_on, previous_vehicle_status)
    values ('e5011111-1111-4111-8111-111111111111', 'e5011111-1111-4111-8111-111111111304', 'e5011111-1111-4111-8111-111111111401', current_date, current_date + 5, 'available')$$,
  '42501', null, 'las reservas no se insertan directo en la tabla'
);
select throws_ok(
  $$update public.vehicle_reservations set status = 'cancelled' where vehicle_id = 'e5011111-1111-4111-8111-111111111301'$$,
  '42501', null, 'las reservas no se modifican directo en la tabla'
);

-- ---------------------------------------------------------------- la reserva bloquea la venta a otro destinatario
select throws_like(
  $$insert into public.sale_orders (dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total)
    values ('e5011111-1111-4111-8111-111111111111', 'OV-RV-1', 'e5011111-1111-4111-8111-111111111202', 'e5011111-1111-4111-8111-111111111301', 'draft', 100, 'DOP', 100, 0, 100)$$,
  'La unidad está reservada para Aliado Uno hasta el %; solo se le puede vender a ese dealer.',
  'una unidad reservada no se le vende a otro destinatario'
);
update public.vehicles set status = 'available' where id = 'e5011111-1111-4111-8111-111111111301';
select is(
  (select status::text from public.vehicles where id = 'e5011111-1111-4111-8111-111111111301'), 'reserved',
  'la unidad no vuelve a disponible mientras la reserva sigue vigente'
);
select lives_ok(
  $$insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total)
    values ('e5011111-1111-4111-8111-111111111501', 'e5011111-1111-4111-8111-111111111111', 'OV-RV-2', 'e5011111-1111-4111-8111-111111111201', 'e5011111-1111-4111-8111-111111111301', 'draft', 100, 'DOP', 100, 0, 100)$$,
  'la unidad reservada sí se le vende al dealer que la reservó'
);
select is(
  (select sale_order_id from public.vehicle_reservations where vehicle_id = 'e5011111-1111-4111-8111-111111111301'),
  'e5011111-1111-4111-8111-111111111501'::uuid, 'la reserva queda vinculada a la orden abierta'
);
select throws_like(
  $$update public.sale_orders set customer_id = 'e5011111-1111-4111-8111-111111111202' where id = 'e5011111-1111-4111-8111-111111111501'$$,
  'La unidad está reservada para Aliado Uno hasta el %', 'la orden no se cambia a otro cliente mientras la unidad está reservada'
);

-- Una reserva con venta abierta no vence aunque pase el plazo.
reset role;
update public.vehicle_reservations set reserved_on = current_date - 20, expires_on = current_date - 5
where vehicle_id = 'e5011111-1111-4111-8111-111111111301';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e5011111-1111-4111-8111-111111111110', true);
select is(public.expire_vehicle_reservations(), 0, 'una reserva con venta abierta no vence');

-- Cancelar una venta es de gerencia.
select set_config('request.jwt.claim.sub', 'e5011111-1111-4111-8111-111111111120', true);
select lives_ok(
  $$update public.sale_orders set status = 'cancelled' where id = 'e5011111-1111-4111-8111-111111111501'$$,
  'la orden abierta se cancela'
);
select set_config('request.jwt.claim.sub', 'e5011111-1111-4111-8111-111111111110', true);
select is(
  (select row(status, sale_order_id)::text from public.vehicle_reservations where vehicle_id = 'e5011111-1111-4111-8111-111111111301'),
  row('active', null::uuid)::text, 'al cancelar la orden la reserva sigue activa y sin orden'
);
select is(public.expire_vehicle_reservations(), 1, 'la reserva vencida se cierra al procesar los vencimientos');
select is(
  (select row(status, status_reason, closed_at is not null)::text from public.vehicle_reservations where vehicle_id = 'e5011111-1111-4111-8111-111111111301'),
  row('expired', 'Venció el plazo de la reserva', true)::text, 'la reserva vencida queda con su motivo y fecha de cierre'
);
select is(
  (select status::text from public.vehicles where id = 'e5011111-1111-4111-8111-111111111301'), 'available',
  'al vencer, la unidad sin vender vuelve a estar disponible'
);

-- ---------------------------------------------------------------- venta al dealer reservado y conservación del historial
select lives_ok(
  $$select public.create_vehicle_reservation('e5011111-1111-4111-8111-111111111301', 'e5011111-1111-4111-8111-111111111401', 'e5011111-1111-4111-8111-111111111110', current_date + 10, null)$$,
  'la unidad liberada se reserva de nuevo'
);
select lives_ok(
  $$insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total)
    values ('e5011111-1111-4111-8111-111111111502', 'e5011111-1111-4111-8111-111111111111', 'OV-RV-3', 'e5011111-1111-4111-8111-111111111201', 'e5011111-1111-4111-8111-111111111301', 'confirmed', 100, 'DOP', 100, 0, 100)$$,
  'se abre la venta al dealer reservado'
);
reset role;
insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name, order_id)
values ('e5011111-1111-4111-8111-111111111601', 'e5011111-1111-4111-8111-111111111111', 'INV-RV-01', 'B02', 'B0200009501', 'Aliado Uno SRL', 'e5011111-1111-4111-8111-111111111502');
update public.sale_orders set status = 'invoiced' where id = 'e5011111-1111-4111-8111-111111111502';
update public.vehicles set status = 'sold' where id = 'e5011111-1111-4111-8111-111111111301';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e5011111-1111-4111-8111-111111111110', true);
select is(
  (select row(status, sale_order_id, closed_at is not null)::text from public.vehicle_reservations
   where vehicle_id = 'e5011111-1111-4111-8111-111111111301' and status <> 'expired'),
  row('sold', 'e5011111-1111-4111-8111-111111111502'::uuid, true)::text,
  'al facturar la venta la reserva queda vendida y vinculada a la orden'
);
select is(
  (select count(*)::int from public.vehicle_reservations where vehicle_id = 'e5011111-1111-4111-8111-111111111301'), 2,
  'el historial conserva la reserva vencida y la vendida'
);
select throws_ok(
  $$select public.cancel_vehicle_reservation((select id from public.vehicle_reservations where status = 'sold'), 'Ya no aplica')$$,
  '23514', 'Solo se puede cancelar una reserva activa', 'una reserva vendida no se cancela'
);

-- Venta facturada que luego se anula: la reserva deja de contar como vendida y conserva el vínculo.
reset role;
set local session_replication_role = replica;
update public.invoices set status = 'cancelled', cancelled_at = now(), cancellation_type = 1 where id = 'e5011111-1111-4111-8111-111111111601';
set local session_replication_role = origin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e5011111-1111-4111-8111-111111111120', true);
update public.sale_orders set status = 'cancelled' where id = 'e5011111-1111-4111-8111-111111111502';
select set_config('request.jwt.claim.sub', 'e5011111-1111-4111-8111-111111111110', true);
select is(
  (select row(status, status_reason)::text from public.vehicle_reservations where sale_order_id = 'e5011111-1111-4111-8111-111111111502'),
  row('cancelled', 'La venta fue anulada')::text, 'si la venta facturada se anula, la reserva deja de contar como vendida'
);

-- ---------------------------------------------------------------- dealer aliado sin cliente, cancelación y liberación
select lives_ok(
  $$select public.create_vehicle_reservation('e5011111-1111-4111-8111-111111111302', 'e5011111-1111-4111-8111-111111111402', 'e5011111-1111-4111-8111-111111111110', current_date, null)$$,
  'se reserva una unidad en stock con vencimiento hoy'
);
select throws_like(
  $$insert into public.sale_orders (dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total)
    values ('e5011111-1111-4111-8111-111111111111', 'OV-RV-4', 'e5011111-1111-4111-8111-111111111202', 'e5011111-1111-4111-8111-111111111302', 'draft', 100, 'DOP', 100, 0, 100)$$,
  '%Vincula ese dealer a un cliente para poder venderle la unidad.',
  'sin cliente vinculado al dealer aliado no se vende la unidad reservada'
);
select throws_ok(
  $$select public.cancel_vehicle_reservation((select id from public.vehicle_reservations where vehicle_id = 'e5011111-1111-4111-8111-111111111302'), '  ')$$,
  '23514', 'Indica el motivo de la cancelación', 'cancelar una reserva exige motivo'
);
select set_config('request.jwt.claim.sub', 'e5011111-1111-4111-8111-111111111130', true);
select throws_ok(
  $$select public.cancel_vehicle_reservation((select id from public.vehicle_reservations where vehicle_id = 'e5011111-1111-4111-8111-111111111302'), 'El aliado desistió')$$,
  '42501', 'No tienes permiso para cancelar reservas', 'solo lectura no cancela reservas'
);
select set_config('request.jwt.claim.sub', 'e5011111-1111-4111-8111-111111111120', true);
select lives_ok(
  $$select public.cancel_vehicle_reservation((select id from public.vehicle_reservations where vehicle_id = 'e5011111-1111-4111-8111-111111111302'), 'El aliado desistió')$$,
  'gerencia cancela la reserva con motivo'
);
select is(
  (select row(status, status_reason, closed_by)::text from public.vehicle_reservations where vehicle_id = 'e5011111-1111-4111-8111-111111111302'),
  row('cancelled', 'El aliado desistió', 'e5011111-1111-4111-8111-111111111120'::uuid)::text,
  'la cancelación guarda motivo y quién la hizo'
);
select is(
  (select status::text from public.vehicles where id = 'e5011111-1111-4111-8111-111111111302'), 'in_stock',
  'al cancelar, la unidad vuelve a su estado anterior'
);
select set_config('request.jwt.claim.sub', 'e5011111-1111-4111-8111-111111111110', true);
select lives_ok(
  $$insert into public.sale_orders (dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total)
    values ('e5011111-1111-4111-8111-111111111111', 'OV-RV-5', 'e5011111-1111-4111-8111-111111111202', 'e5011111-1111-4111-8111-111111111302', 'draft', 100, 'DOP', 100, 0, 100)$$,
  'la unidad liberada se le vende a cualquier cliente'
);

-- ---------------------------------------------------------------- vencimiento al intentar vender y extensión
select lives_ok(
  $$select public.create_vehicle_reservation('e5011111-1111-4111-8111-111111111304', 'e5011111-1111-4111-8111-111111111401', 'e5011111-1111-4111-8111-111111111110', current_date + 3, null)$$,
  'se reserva otra unidad'
);
select throws_ok(
  $$select public.extend_vehicle_reservation((select id from public.vehicle_reservations where vehicle_id = 'e5011111-1111-4111-8111-111111111304'), current_date - 2)$$,
  '23514', 'La fecha de vencimiento no puede estar en el pasado', 'el nuevo vencimiento no puede estar en el pasado'
);
select lives_ok(
  $$select public.extend_vehicle_reservation((select id from public.vehicle_reservations where vehicle_id = 'e5011111-1111-4111-8111-111111111304'), current_date + 30)$$,
  'ventas extiende el vencimiento de una reserva activa'
);
select is(
  (select expires_on from public.vehicle_reservations where vehicle_id = 'e5011111-1111-4111-8111-111111111304'), current_date + 30,
  'el nuevo vencimiento queda guardado'
);
reset role;
update public.vehicle_reservations set reserved_on = current_date - 20, expires_on = current_date - 5
where vehicle_id = 'e5011111-1111-4111-8111-111111111304';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e5011111-1111-4111-8111-111111111110', true);
select lives_ok(
  $$insert into public.sale_orders (dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total)
    values ('e5011111-1111-4111-8111-111111111111', 'OV-RV-6', 'e5011111-1111-4111-8111-111111111202', 'e5011111-1111-4111-8111-111111111304', 'draft', 100, 'DOP', 100, 0, 100)$$,
  'una reserva vencida ya no bloquea la venta a otro cliente'
);
select is(
  (select status from public.vehicle_reservations where vehicle_id = 'e5011111-1111-4111-8111-111111111304'), 'expired',
  'la reserva vencida se cierra al intentar vender la unidad'
);
select throws_ok(
  $$select public.extend_vehicle_reservation((select id from public.vehicle_reservations where vehicle_id = 'e5011111-1111-4111-8111-111111111304'), current_date + 30)$$,
  '23514', 'Solo se puede cambiar el vencimiento de una reserva activa', 'una reserva vencida no se extiende'
);

-- ---------------------------------------------------------------- unidad consignada
select lives_ok(
  $$select public.create_vehicle_reservation('e5011111-1111-4111-8111-111111111307', 'e5011111-1111-4111-8111-111111111401', 'e5011111-1111-4111-8111-111111111110', current_date + 3, null)$$,
  'una unidad consignada se puede reservar'
);
select is(
  (select status::text from public.vehicles where id = 'e5011111-1111-4111-8111-111111111307'), 'consigned',
  'la unidad consignada conserva su estado al reservarla'
);

-- ---------------------------------------------------------------- comprobante del depósito
select lives_ok(
  $$insert into public.vehicle_reservation_attachments (dealer_id, reservation_id, file_path, file_name, content_type, size_bytes, description)
    select r.dealer_id, r.id, r.dealer_id::text || '/' || r.id::text || '/deposito.pdf', 'deposito.pdf', 'application/pdf', 1024, 'Depósito al aliado'
    from public.vehicle_reservations r where r.vehicle_id = 'e5011111-1111-4111-8111-111111111307'$$,
  'ventas adjunta el comprobante del depósito'
);
select is(
  (select status from public.vehicle_reservations where vehicle_id = 'e5011111-1111-4111-8111-111111111307'), 'active',
  'adjuntar el comprobante no cambia el estado de la reserva'
);
select throws_ok(
  $$insert into public.vehicle_reservation_attachments (dealer_id, reservation_id, file_path, file_name, content_type, size_bytes)
    select r.dealer_id, r.id, 'otra-carpeta/deposito.pdf', 'deposito.pdf', 'application/pdf', 1024
    from public.vehicle_reservations r where r.vehicle_id = 'e5011111-1111-4111-8111-111111111307'$$,
  '23514', 'La ruta del archivo no corresponde a la reserva', 'el comprobante debe guardarse en la carpeta de su reserva'
);
select set_config('request.jwt.claim.sub', 'e5011111-1111-4111-8111-111111111130', true);
select is(
  (select row((select count(*) from public.vehicle_reservations), (select count(*) from public.vehicle_reservation_attachments))::text),
  row(5::bigint, 1::bigint)::text, 'solo lectura consulta reservas y comprobantes'
);
select set_config('request.jwt.claim.sub', 'e5011111-1111-4111-8111-111111111140', true);
select is(
  (select row((select count(*) from public.vehicle_reservations), (select count(*) from public.vehicle_reservation_attachments))::text),
  row(0::bigint, 0::bigint)::text, 'servicio no ve reservas ni comprobantes'
);
select set_config('request.jwt.claim.sub', 'e5022222-2222-4222-8222-222222222210', true);
select is(
  (select row((select count(*) from public.vehicle_reservations), (select count(*) from public.vehicle_reservation_attachments))::text),
  row(0::bigint, 0::bigint)::text, 'otro concesionario no ve reservas ni comprobantes'
);

select * from finish();
rollback;
