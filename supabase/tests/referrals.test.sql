create extension if not exists pgtap with schema extensions;

begin;
select plan(44);

insert into public.dealers (id, name, slug, status, plan) values
  ('e6011111-1111-4111-8111-111111111111', 'Referidos A', 'referidos-a', 'active', 'pro'),
  ('e6022222-2222-4222-8222-222222222222', 'Referidos B', 'referidos-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'e6011111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'rf-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RF A Ventas"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e6011111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'rf-a-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RF A Gerente"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e6011111-1111-4111-8111-111111111130', 'authenticated', 'authenticated', 'rf-a-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RF A Lectura"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e6011111-1111-4111-8111-111111111140', 'authenticated', 'authenticated', 'rf-a-service@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RF A Servicio"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e6022222-2222-4222-8222-222222222210', 'authenticated', 'authenticated', 'rf-b-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RF B Ventas"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'e6011111-1111-4111-8111-111111111111', role = 'sales'   where id = 'e6011111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'e6011111-1111-4111-8111-111111111111', role = 'manager' where id = 'e6011111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'e6011111-1111-4111-8111-111111111111', role = 'viewer'  where id = 'e6011111-1111-4111-8111-111111111130';
update public.profiles set dealer_id = 'e6011111-1111-4111-8111-111111111111', role = 'service' where id = 'e6011111-1111-4111-8111-111111111140';
update public.profiles set dealer_id = 'e6022222-2222-4222-8222-222222222222', role = 'sales'   where id = 'e6022222-2222-4222-8222-222222222210';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('e6011111-1111-4111-8111-111111111201', 'e6011111-1111-4111-8111-111111111111', 'Cliente Que Refiere', 'e1', 'h-rf-1'),
  ('e6011111-1111-4111-8111-111111111202', 'e6011111-1111-4111-8111-111111111111', 'Cliente Referido', 'e2', 'h-rf-2'),
  ('e6011111-1111-4111-8111-111111111203', 'e6011111-1111-4111-8111-111111111111', 'Aliado Referente SRL', 'e3', 'h-rf-3'),
  ('e6022222-2222-4222-8222-222222222201', 'e6022222-2222-4222-8222-222222222222', 'Cliente B', 'e4', 'h-rf-4');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('e6011111-1111-4111-8111-111111111301', 'e6011111-1111-4111-8111-111111111111', 'RF-1', 'REFERIDOVIN000001', 'Toyota', 'Corolla', 'available'),
  ('e6011111-1111-4111-8111-111111111302', 'e6011111-1111-4111-8111-111111111111', 'RF-2', 'REFERIDOVIN000002', 'Honda', 'Civic', 'available'),
  ('e6011111-1111-4111-8111-111111111303', 'e6011111-1111-4111-8111-111111111111', 'RF-3', 'REFERIDOVIN000003', 'Kia', 'Rio', 'available'),
  ('e6022222-2222-4222-8222-222222222301', 'e6022222-2222-4222-8222-222222222222', 'RF-B1', 'REFERIDOVIN00B001', 'Mazda', '3', 'available');

insert into public.allied_dealers (id, dealer_id, name, customer_id, is_active) values
  ('e6011111-1111-4111-8111-111111111401', 'e6011111-1111-4111-8111-111111111111', 'Aliado Referente', 'e6011111-1111-4111-8111-111111111203', true),
  ('e6011111-1111-4111-8111-111111111402', 'e6011111-1111-4111-8111-111111111111', 'Aliado Referido', null, true);

insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total) values
  ('e6022222-2222-4222-8222-222222222501', 'e6022222-2222-4222-8222-222222222222', 'OV-RF-B1', 'e6022222-2222-4222-8222-222222222201', 'e6022222-2222-4222-8222-222222222301', 'draft', 100, 'DOP', 100, 0, 100);

-- La validación documental de la venta tiene sus propias pruebas; aquí solo interesa la relación referido–operación.
alter table public.sale_orders disable trigger sale_order_document_transitions;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'e6011111-1111-4111-8111-111111111110', true);

-- ---------------------------------------------------------------- registro
select lives_ok(
  $$insert into public.referrals (dealer_id, referrer_kind, referrer_customer_id, referrer_name, referred_kind, referred_name, referred_phone, referred_customer_id, responsible_id, notes)
    values ('e6011111-1111-4111-8111-111111111111', 'customer', 'e6011111-1111-4111-8111-111111111201', 'Nombre escrito', 'person', 'Persona Referida', '809-555-0101', 'e6011111-1111-4111-8111-111111111202', 'e6011111-1111-4111-8111-111111111120', 'Busca una jeepeta')$$,
  'ventas registra un referido de un cliente'
);
-- El id lo genera la base; se fija aquí solo para referirse a la fila en el resto de la prueba.
reset role;
update public.referrals set id = 'e6011111-1111-4111-8111-111111111701' where referred_name = 'Persona Referida';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e6011111-1111-4111-8111-111111111110', true);
select is(
  (select row(status, referrer_name, created_by, responsible_id)::text from public.referrals where referred_name = 'Persona Referida'),
  row('new', 'Cliente Que Refiere', 'e6011111-1111-4111-8111-111111111110'::uuid, 'e6011111-1111-4111-8111-111111111120'::uuid)::text,
  'el referido nace como nuevo, toma el nombre del cliente que refiere y guarda quién lo registró y el responsable'
);
select is(
  (select referral_date from public.referrals where referred_name = 'Persona Referida'),
  (now() at time zone 'America/Santo_Domingo')::date,
  'sin fecha indicada se usa la de hoy en Santo Domingo'
);
select lives_ok(
  $$insert into public.referrals (dealer_id, referral_date, referrer_kind, referrer_allied_dealer_id, referrer_name, referred_kind, referred_name, referred_allied_dealer_id)
    values ('e6011111-1111-4111-8111-111111111111', current_date - 3, 'allied_dealer', 'e6011111-1111-4111-8111-111111111401', 'x', 'dealer', 'Aliado Referido', 'e6011111-1111-4111-8111-111111111402')$$,
  'un dealer aliado refiere a otro dealer'
);
select is(
  (select referrer_name from public.referrals where referred_name = 'Aliado Referido'), 'Aliado Referente',
  'el nombre de quien refiere sale del dealer aliado vinculado'
);
select lives_ok(
  $$insert into public.referrals (dealer_id, referrer_kind, referrer_name, referrer_phone, referred_kind, referred_name)
    values ('e6011111-1111-4111-8111-111111111111', 'other', 'Vecino Conocido', '809-555-0102', 'person', 'Otra Persona')$$,
  'también refiere una persona que no es cliente ni dealer'
);

-- ---------------------------------------------------------------- consistencia
select throws_ok(
  $$insert into public.referrals (dealer_id, referrer_kind, referrer_name, referred_kind, referred_name)
    values ('e6011111-1111-4111-8111-111111111111', 'customer', 'Sin vínculo', 'person', 'Alguien')$$,
  '23514', null, 'si refiere un cliente hay que indicar cuál'
);
select throws_ok(
  $$insert into public.referrals (dealer_id, referrer_kind, referrer_customer_id, referrer_name, referred_kind, referred_name)
    values ('e6011111-1111-4111-8111-111111111111', 'other', 'e6011111-1111-4111-8111-111111111201', 'Mezclado', 'person', 'Alguien')$$,
  '23514', null, 'otra persona no lleva cliente vinculado'
);
select throws_ok(
  $$insert into public.referrals (dealer_id, referrer_kind, referrer_customer_id, referrer_name, referred_kind, referred_name)
    values ('e6011111-1111-4111-8111-111111111111', 'customer', 'e6022222-2222-4222-8222-222222222201', 'Ajeno', 'person', 'Alguien')$$,
  '23503', null, 'el cliente que refiere debe ser del mismo concesionario'
);
select throws_ok(
  $$insert into public.referrals (dealer_id, referrer_kind, referrer_customer_id, referrer_name, referred_kind, referred_name, referred_customer_id)
    values ('e6011111-1111-4111-8111-111111111111', 'customer', 'e6011111-1111-4111-8111-111111111201', 'x', 'person', 'El mismo', 'e6011111-1111-4111-8111-111111111201')$$,
  '23514', null, 'nadie se refiere a sí mismo'
);
select throws_ok(
  $$insert into public.referrals (dealer_id, referrer_kind, referrer_name, referred_kind, referred_name, referred_allied_dealer_id)
    values ('e6011111-1111-4111-8111-111111111111', 'other', 'Vecino', 'person', 'Persona con dealer', 'e6011111-1111-4111-8111-111111111402')$$,
  '23514', null, 'una persona referida no lleva dealer aliado vinculado'
);
select throws_ok(
  $$insert into public.referrals (dealer_id, referral_date, referrer_kind, referrer_name, referred_kind, referred_name)
    values ('e6011111-1111-4111-8111-111111111111', current_date + 3, 'other', 'Vecino', 'person', 'Del futuro')$$,
  '23514', 'La fecha del referido no puede estar en el futuro', 'la fecha del referido no puede estar en el futuro'
);
select throws_ok(
  $$insert into public.referrals (dealer_id, referrer_kind, referrer_name, referred_kind, referred_name, responsible_id)
    values ('e6011111-1111-4111-8111-111111111111', 'other', 'Vecino', 'person', 'Con responsable de servicio', 'e6011111-1111-4111-8111-111111111140')$$,
  '42501', null, 'el responsable debe ser de ventas o gerencia'
);
select throws_ok(
  $$insert into public.referrals (dealer_id, referrer_kind, referrer_name, referred_kind, referred_name, status)
    values ('e6011111-1111-4111-8111-111111111111', 'other', 'Vecino', 'person', 'Vendido a mano', 'sold')$$,
  '23514', 'El estado Con venta se asigna al vincular la reserva o la venta', 'el estado Con venta no se pone a mano'
);
select throws_ok(
  $$update public.referrals set status = 'reserved' where id = 'e6011111-1111-4111-8111-111111111701'$$,
  '23514', 'El estado Con reserva se asigna al vincular la reserva o la venta', 'el estado Con reserva no se pone a mano'
);

-- ---------------------------------------------------------------- seguimiento y descarte
select lives_ok(
  $$update public.referrals set status = 'contacted' where id = 'e6011111-1111-4111-8111-111111111701'$$,
  'el referido pasa a seguimiento'
);
select throws_ok(
  $$update public.referrals set status = 'discarded' where id = 'e6011111-1111-4111-8111-111111111701'$$,
  '23514', null, 'descartar exige un motivo'
);
select lives_ok(
  $$update public.referrals set status = 'discarded', status_reason = 'No le interesa por ahora' where id = 'e6011111-1111-4111-8111-111111111701'$$,
  'el referido se descarta con motivo'
);
update public.referrals set status = 'contacted' where id = 'e6011111-1111-4111-8111-111111111701';
select is(
  (select row(status, status_reason)::text from public.referrals where id = 'e6011111-1111-4111-8111-111111111701'),
  row('contacted', null::text)::text, 'al reactivarlo se limpia el motivo del descarte'
);
select throws_ok(
  $$delete from public.referrals where id = 'e6011111-1111-4111-8111-111111111701'$$,
  '42501', null, 'los referidos no se borran'
);

-- ---------------------------------------------------------------- permisos
select set_config('request.jwt.claim.sub', 'e6011111-1111-4111-8111-111111111130', true);
select is((select count(*)::int from public.referrals), 3, 'solo lectura consulta los referidos');
select throws_ok(
  $$insert into public.referrals (dealer_id, referrer_kind, referrer_name, referred_kind, referred_name)
    values ('e6011111-1111-4111-8111-111111111111', 'other', 'Vecino', 'person', 'De lectura')$$,
  '42501', null, 'solo lectura no registra referidos'
);
update public.referrals set notes = 'cambio de lectura' where id = 'e6011111-1111-4111-8111-111111111701';
select set_config('request.jwt.claim.sub', 'e6011111-1111-4111-8111-111111111140', true);
select is((select count(*)::int from public.referrals), 0, 'servicio no ve los referidos');
select set_config('request.jwt.claim.sub', 'e6022222-2222-4222-8222-222222222210', true);
select is((select count(*)::int from public.referrals), 0, 'otro concesionario no ve los referidos');
select throws_ok(
  $$insert into public.referrals (dealer_id, referrer_kind, referrer_name, referred_kind, referred_name)
    values ('e6011111-1111-4111-8111-111111111111', 'other', 'Vecino', 'person', 'En dealer ajeno')$$,
  '42501', null, 'no se registran referidos en otro concesionario'
);
select set_config('request.jwt.claim.sub', 'e6011111-1111-4111-8111-111111111110', true);
select is(
  (select notes from public.referrals where id = 'e6011111-1111-4111-8111-111111111701'), 'Busca una jeepeta',
  'solo lectura no modifica referidos'
);

-- ---------------------------------------------------------------- vínculo con la reserva
select lives_ok(
  $$select public.create_vehicle_reservation('e6011111-1111-4111-8111-111111111301', 'e6011111-1111-4111-8111-111111111401', 'e6011111-1111-4111-8111-111111111110', current_date + 10, null)$$,
  'el dealer aliado reserva una unidad'
);
select lives_ok(
  $$update public.referrals set reservation_id = (select id from public.vehicle_reservations where vehicle_id = 'e6011111-1111-4111-8111-111111111301')
    where id = 'e6011111-1111-4111-8111-111111111701'$$,
  'el referido se relaciona con la reserva'
);
select is(
  (select status from public.referrals where id = 'e6011111-1111-4111-8111-111111111701'), 'reserved',
  'al vincular la reserva el referido queda Con reserva'
);
select throws_ok(
  $$update public.referrals set reservation_id = (select id from public.vehicle_reservations where vehicle_id = 'e6011111-1111-4111-8111-111111111301')
    where referred_name = 'Otra Persona'$$,
  '23505', null, 'una reserva cuenta para un solo referido'
);
select throws_ok(
  $$update public.referrals set status = 'discarded', status_reason = 'Ya no quiere' where id = 'e6011111-1111-4111-8111-111111111701'$$,
  '23514', 'Quita la reserva o la venta vinculada antes de descartar el referido', 'un referido con operación vinculada no se descarta'
);

-- ---------------------------------------------------------------- la reserva termina en venta
select lives_ok(
  $$insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total)
    values ('e6011111-1111-4111-8111-111111111501', 'e6011111-1111-4111-8111-111111111111', 'OV-RF-1', 'e6011111-1111-4111-8111-111111111203', 'e6011111-1111-4111-8111-111111111301', 'confirmed', 100, 'DOP', 100, 0, 100)$$,
  'se abre la venta al dealer que reservó'
);
select is(
  (select status from public.referrals where id = 'e6011111-1111-4111-8111-111111111701'), 'reserved',
  'con la venta abierta el referido sigue Con reserva'
);
reset role;
insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name, order_id)
values ('e6011111-1111-4111-8111-111111111601', 'e6011111-1111-4111-8111-111111111111', 'INV-RF-01', 'B02', 'B0200009601', 'Aliado Referente SRL', 'e6011111-1111-4111-8111-111111111501');
update public.sale_orders set status = 'invoiced' where id = 'e6011111-1111-4111-8111-111111111501';
update public.vehicles set status = 'sold' where id = 'e6011111-1111-4111-8111-111111111301';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e6011111-1111-4111-8111-111111111110', true);
select is(
  (select row(status, sale_order_id)::text from public.referrals where id = 'e6011111-1111-4111-8111-111111111701'),
  row('sold', 'e6011111-1111-4111-8111-111111111501'::uuid)::text,
  'cuando la reserva termina en venta, el referido queda Con venta y vinculado a esa orden'
);
select throws_ok(
  $$update public.referrals set sale_order_id = 'e6011111-1111-4111-8111-111111111501' where referred_name = 'Otra Persona'$$,
  '23505', null, 'una venta cuenta para un solo referido'
);

-- La venta facturada se anula: la reserva queda cancelada y el referido deja de contar venta y reserva.
reset role;
set local session_replication_role = replica;
update public.invoices set status = 'cancelled', cancelled_at = now(), cancellation_type = 1 where id = 'e6011111-1111-4111-8111-111111111601';
set local session_replication_role = origin;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e6011111-1111-4111-8111-111111111120', true);
update public.sale_orders set status = 'cancelled' where id = 'e6011111-1111-4111-8111-111111111501';
select set_config('request.jwt.claim.sub', 'e6011111-1111-4111-8111-111111111110', true);
select is(
  (select row(status, sale_order_id, reservation_id is not null)::text from public.referrals where id = 'e6011111-1111-4111-8111-111111111701'),
  row('contacted', null::uuid, false)::text,
  'si la venta se anula, la reserva queda cancelada y el referido vuelve a seguimiento sin operación vinculada'
);
select throws_ok(
  $$update public.referrals set reservation_id = (select id from public.vehicle_reservations where vehicle_id = 'e6011111-1111-4111-8111-111111111301')
    where id = 'e6011111-1111-4111-8111-111111111701'$$,
  '23514', 'No se puede vincular una reserva cancelada o vencida', 'no se vincula una reserva cancelada'
);
select is(
  (select status from public.referrals where id = 'e6011111-1111-4111-8111-111111111701'), 'contacted',
  'tras el rechazo el referido sigue en seguimiento'
);

-- ---------------------------------------------------------------- vínculo directo con la venta
select lives_ok(
  $$insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total)
    values ('e6011111-1111-4111-8111-111111111502', 'e6011111-1111-4111-8111-111111111111', 'OV-RF-2', 'e6011111-1111-4111-8111-111111111202', 'e6011111-1111-4111-8111-111111111302', 'draft', 100, 'DOP', 100, 0, 100)$$,
  'el cliente referido compra una unidad'
);
update public.referrals set sale_order_id = 'e6011111-1111-4111-8111-111111111502' where id = 'e6011111-1111-4111-8111-111111111701';
select is(
  (select status from public.referrals where id = 'e6011111-1111-4111-8111-111111111701'), 'sold',
  'al vincular la venta el referido queda Con venta'
);
select throws_ok(
  $$update public.referrals set sale_order_id = 'e6022222-2222-4222-8222-222222222501' where referred_name = 'Otra Persona'$$,
  '23503', null, 'no se vincula una venta de otro concesionario'
);
select set_config('request.jwt.claim.sub', 'e6011111-1111-4111-8111-111111111120', true);
update public.sale_orders set status = 'cancelled' where id = 'e6011111-1111-4111-8111-111111111502';
select set_config('request.jwt.claim.sub', 'e6011111-1111-4111-8111-111111111110', true);
select is(
  (select row(status, sale_order_id)::text from public.referrals where id = 'e6011111-1111-4111-8111-111111111701'),
  row('contacted', null::uuid)::text,
  'si la venta se cancela, el referido se desvincula y vuelve a seguimiento'
);
select throws_ok(
  $$update public.referrals set sale_order_id = 'e6011111-1111-4111-8111-111111111502' where id = 'e6011111-1111-4111-8111-111111111701'$$,
  '23514', 'No se puede vincular una venta cancelada', 'no se vincula una venta cancelada'
);

-- ---------------------------------------------------------------- funciones internas
select ok(
  not has_function_privilege('authenticated', 'public.enforce_referral()', 'execute')
  and not has_function_privilege('authenticated', 'public.sync_referral_with_reservation()', 'execute')
  and not has_function_privilege('authenticated', 'public.sync_referral_with_order()', 'execute'),
  'las funciones de trigger de referidos no son ejecutables por los usuarios'
);

select * from finish();
rollback;
