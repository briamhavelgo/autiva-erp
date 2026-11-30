create extension if not exists pgtap with schema extensions;

begin;
select plan(19);

insert into public.dealers (id, name, slug, status, plan) values
  ('e8011111-1111-4111-8111-111111111111', 'Consistencia A', 'consistencia-a', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'e8011111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'cs-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CS A Ventas"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e8011111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'cs-a-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CS A Gerente"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'e8011111-1111-4111-8111-111111111111', role = 'sales'   where id = 'e8011111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'e8011111-1111-4111-8111-111111111111', role = 'manager' where id = 'e8011111-1111-4111-8111-111111111120';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('e8011111-1111-4111-8111-111111111201', 'e8011111-1111-4111-8111-111111111111', 'Aliado Consistencia SRL', 'e1', 'h-cs-1');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('e8011111-1111-4111-8111-111111111301', 'e8011111-1111-4111-8111-111111111111', 'CS-1', 'CONSISTVIN0000001', 'Toyota', 'Corolla', 'available'),
  ('e8011111-1111-4111-8111-111111111302', 'e8011111-1111-4111-8111-111111111111', 'CS-2', 'CONSISTVIN0000002', 'Honda', 'Civic', 'consigned'),
  ('e8011111-1111-4111-8111-111111111303', 'e8011111-1111-4111-8111-111111111111', 'CS-3', 'CONSISTVIN0000003', 'Kia', 'Rio', 'available'),
  ('e8011111-1111-4111-8111-111111111304', 'e8011111-1111-4111-8111-111111111111', 'CS-4', 'CONSISTVIN0000004', 'Suzuki', 'Swift', 'consigned');

insert into public.consignments (id, dealer_id, vehicle_id, owner_name) values
  ('e8011111-1111-4111-8111-111111111902', 'e8011111-1111-4111-8111-111111111111', 'e8011111-1111-4111-8111-111111111302', 'Propietario Dos'),
  ('e8011111-1111-4111-8111-111111111904', 'e8011111-1111-4111-8111-111111111111', 'e8011111-1111-4111-8111-111111111304', 'Propietario Cuatro');

insert into public.allied_dealers (id, dealer_id, name, customer_id, is_active) values
  ('e8011111-1111-4111-8111-111111111401', 'e8011111-1111-4111-8111-111111111111', 'Aliado Consistencia', 'e8011111-1111-4111-8111-111111111201', true);

-- La validación documental de la venta tiene sus propias pruebas.
alter table public.sale_orders disable trigger sale_order_document_transitions;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'e8011111-1111-4111-8111-111111111110', true);

-- ---------------------------------------------------------------- consignación con reserva vigente
select lives_ok(
  $$select public.create_vehicle_reservation('e8011111-1111-4111-8111-111111111302', 'e8011111-1111-4111-8111-111111111401', 'e8011111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date + 5, null)$$,
  'se reserva una unidad consignada'
);
select set_config('request.jwt.claim.sub', 'e8011111-1111-4111-8111-111111111120', true);
select throws_ok(
  $$update public.consignments set status = 'returned' where id = 'e8011111-1111-4111-8111-111111111902'$$,
  '23514',
  'La unidad está reservada para Aliado Consistencia hasta el '
    || to_char((now() at time zone 'America/Santo_Domingo')::date + 5, 'DD/MM/YYYY')
    || '; cancela la reserva antes de devolver el vehículo.',
  'una consignación con reserva vigente no se devuelve al propietario'
);
select is(
  (select row(
    (select status::text from public.consignments where id = 'e8011111-1111-4111-8111-111111111902'),
    (select status::text from public.vehicles where id = 'e8011111-1111-4111-8111-111111111302'),
    (select status from public.vehicle_reservations where vehicle_id = 'e8011111-1111-4111-8111-111111111302')
  )::text),
  row('in', 'consigned', 'active')::text,
  'tras el rechazo la consignación, la unidad y la reserva siguen igual'
);
select lives_ok(
  $$select public.cancel_vehicle_reservation((select id from public.vehicle_reservations where vehicle_id = 'e8011111-1111-4111-8111-111111111302'), 'El aliado desistió')$$,
  'se cancela la reserva de la unidad consignada'
);
select lives_ok(
  $$update public.consignments set status = 'returned' where id = 'e8011111-1111-4111-8111-111111111902'$$,
  'sin reserva vigente la consignación se devuelve'
);
select is(
  (select status::text from public.vehicles where id = 'e8011111-1111-4111-8111-111111111302'), 'returned',
  'la unidad devuelta queda como devuelta'
);

-- Una reserva con el plazo vencido no bloquea la devolución: se cierra en ese momento.
reset role;
insert into public.vehicle_reservations (dealer_id, vehicle_id, allied_dealer_id, responsible_id, reserved_on, expires_on, previous_vehicle_status)
values (
  'e8011111-1111-4111-8111-111111111111', 'e8011111-1111-4111-8111-111111111304', 'e8011111-1111-4111-8111-111111111401',
  'e8011111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date - 10,
  (now() at time zone 'America/Santo_Domingo')::date - 1, 'consigned'
);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e8011111-1111-4111-8111-111111111120', true);
select lives_ok(
  $$update public.consignments set status = 'returned' where id = 'e8011111-1111-4111-8111-111111111904'$$,
  'una reserva con el plazo vencido no impide devolver la consignación'
);
select is(
  (select status from public.vehicle_reservations where vehicle_id = 'e8011111-1111-4111-8111-111111111304'), 'expired',
  'la reserva vencida queda cerrada al devolver la unidad'
);

-- ---------------------------------------------------------------- el referido sigue a su reserva
select set_config('request.jwt.claim.sub', 'e8011111-1111-4111-8111-111111111110', true);
select lives_ok(
  $$select public.create_vehicle_reservation('e8011111-1111-4111-8111-111111111301', 'e8011111-1111-4111-8111-111111111401', 'e8011111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date + 5, null)$$,
  'el dealer aliado reserva una unidad'
);
insert into public.referrals (dealer_id, referrer_kind, referrer_name, referred_kind, referred_name, responsible_id, reservation_id)
values (
  'e8011111-1111-4111-8111-111111111111', 'other', 'Quien Refiere', 'person', 'Referido Uno', 'e8011111-1111-4111-8111-111111111110',
  (select id from public.vehicle_reservations where vehicle_id = 'e8011111-1111-4111-8111-111111111301' and status = 'active')
);
select is(
  (select status from public.referrals where referred_name = 'Referido Uno'), 'reserved',
  'el referido con reserva vigente queda Con reserva'
);
select lives_ok(
  $$select public.cancel_vehicle_reservation((select id from public.vehicle_reservations where vehicle_id = 'e8011111-1111-4111-8111-111111111301' and status = 'active'), 'El aliado desistió')$$,
  'se cancela la reserva del referido'
);
select is(
  (select row(status, reservation_id)::text from public.referrals where referred_name = 'Referido Uno'),
  row('contacted', null::uuid)::text,
  'al cancelarse la reserva el referido vuelve a seguimiento y deja de contarla'
);
select throws_ok(
  $$update public.referrals set reservation_id = (select id from public.vehicle_reservations where vehicle_id = 'e8011111-1111-4111-8111-111111111301' and status = 'cancelled')
    where referred_name = 'Referido Uno'$$,
  '23514', 'No se puede vincular una reserva cancelada o vencida', 'no se vincula una reserva cancelada'
);

-- La reserva vence: el referido también la suelta.
select lives_ok(
  $$select public.create_vehicle_reservation('e8011111-1111-4111-8111-111111111303', 'e8011111-1111-4111-8111-111111111401', 'e8011111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date + 5, null)$$,
  'el dealer aliado reserva otra unidad'
);
update public.referrals
set reservation_id = (select id from public.vehicle_reservations where vehicle_id = 'e8011111-1111-4111-8111-111111111303' and status = 'active')
where referred_name = 'Referido Uno';
reset role;
update public.vehicle_reservations
set reserved_on = (now() at time zone 'America/Santo_Domingo')::date - 10, expires_on = (now() at time zone 'America/Santo_Domingo')::date - 1
where vehicle_id = 'e8011111-1111-4111-8111-111111111303' and status = 'active';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'e8011111-1111-4111-8111-111111111110', true);
select is(
  (select public.expire_vehicle_reservations()), 1, 'el cierre de vencidas procesa la reserva'
);
select is(
  (select row(status, reservation_id)::text from public.referrals where referred_name = 'Referido Uno'),
  row('contacted', null::uuid)::text,
  'al vencer la reserva el referido vuelve a seguimiento y deja de contarla'
);

-- Con una venta vigente, cancelar la reserva no le quita la venta al referido.
select lives_ok(
  $$select public.create_vehicle_reservation('e8011111-1111-4111-8111-111111111301', 'e8011111-1111-4111-8111-111111111401', 'e8011111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date + 5, null)$$,
  'la unidad liberada se vuelve a reservar'
);
insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total)
values ('e8011111-1111-4111-8111-111111111501', 'e8011111-1111-4111-8111-111111111111', 'OV-CS-1', 'e8011111-1111-4111-8111-111111111201', 'e8011111-1111-4111-8111-111111111301', 'draft', 100, 'DOP', 100, 0, 100);
update public.referrals
set reservation_id = (select id from public.vehicle_reservations where vehicle_id = 'e8011111-1111-4111-8111-111111111301' and status = 'active'),
    sale_order_id = 'e8011111-1111-4111-8111-111111111501'
where referred_name = 'Referido Uno';
select public.cancel_vehicle_reservation((select id from public.vehicle_reservations where vehicle_id = 'e8011111-1111-4111-8111-111111111301' and status = 'active'), 'Se vende sin reserva');
select is(
  (select row(status, reservation_id, sale_order_id)::text from public.referrals where referred_name = 'Referido Uno'),
  row('sold', null::uuid, 'e8011111-1111-4111-8111-111111111501'::uuid)::text,
  'con una venta vigente el referido sigue Con venta aunque su reserva se cancele'
);

-- ---------------------------------------------------------------- funciones internas
select ok(
  not has_function_privilege('authenticated', 'public.prevent_consignment_return_with_reservation()', 'execute')
  and not has_function_privilege('authenticated', 'public.release_referral_from_closed_reservation()', 'execute')
  and not has_function_privilege('anon', 'public.prevent_consignment_return_with_reservation()', 'execute')
  and not has_function_privilege('anon', 'public.release_referral_from_closed_reservation()', 'execute'),
  'las funciones de trigger nuevas no son ejecutables por los usuarios'
);

select * from finish();
rollback;
