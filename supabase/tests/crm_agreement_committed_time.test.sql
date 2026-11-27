create extension if not exists pgtap with schema extensions;

begin;
select plan(11);

insert into public.dealers (id, name, slug, status, plan) values
  ('f8111111-1111-4111-8111-111111111111', 'Hora A', 'hora-a', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f8111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'hora-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Hora Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f8111111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'hora-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Hora Manager"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f8111111-1111-4111-8111-111111111140', 'authenticated', 'authenticated', 'hora-sales2@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Hora Sales 2"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f8111111-1111-4111-8111-111111111111', role = 'sales'   where id = 'f8111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'f8111111-1111-4111-8111-111111111111', role = 'manager' where id = 'f8111111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'f8111111-1111-4111-8111-111111111111', role = 'sales'   where id = 'f8111111-1111-4111-8111-111111111140';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('f8111111-1111-4111-8111-111111111201', 'f8111111-1111-4111-8111-111111111111', 'Cliente Hora', 'e1', 'h1');
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('f8111111-1111-4111-8111-111111111301', 'f8111111-1111-4111-8111-111111111111', 'HORA-1', 'HORAVIN00000A0001', 'Toyota', 'Corolla', 'available');
insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total) values
  ('f8111111-1111-4111-8111-111111111401', 'f8111111-1111-4111-8111-111111111111', 'OV-HORA-1', 'f8111111-1111-4111-8111-111111111201', 'f8111111-1111-4111-8111-111111111301', 'confirmed', 100, 'DOP', 100, 0, 100);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f8111111-1111-4111-8111-111111111110', true);

select lives_ok(
  $$insert into public.sale_agreements (dealer_id, sale_order_id, agreement_type, description, assigned_to, committed_date, committed_time, idempotency_key)
    values ('f8111111-1111-4111-8111-111111111111', 'f8111111-1111-4111-8111-111111111401', 'review', 'Revisión con cita', 'f8111111-1111-4111-8111-111111111110', '2099-12-01', '10:30', 'f8111111-1111-4111-8111-111111111801')$$,
  'se registra un acuerdo con hora'
);
select is(
  (select committed_time::text from public.sale_agreements where id = (select id from public.sale_agreements where idempotency_key = 'f8111111-1111-4111-8111-111111111801')),
  '10:30:00', 'la hora queda guardada'
);
select lives_ok(
  $$insert into public.sale_agreements (dealer_id, sale_order_id, agreement_type, description, assigned_to, committed_date, idempotency_key)
    values ('f8111111-1111-4111-8111-111111111111', 'f8111111-1111-4111-8111-111111111401', 'gift', 'Regalo sin hora', 'f8111111-1111-4111-8111-111111111110', '2099-12-01', 'f8111111-1111-4111-8111-111111111802')$$,
  'se registra un acuerdo sin hora: la hora es opcional'
);
select is(
  (select committed_time from public.sale_agreements where id = (select id from public.sale_agreements where idempotency_key = 'f8111111-1111-4111-8111-111111111802')),
  null::time, 'un acuerdo sin hora la guarda vacía'
);

-- Cambiar solo la hora no es reprogramar: no pide motivo y queda como edición en el historial.
select lives_ok(
  $$update public.sale_agreements set committed_time = '11:00' where id = (select id from public.sale_agreements where idempotency_key = 'f8111111-1111-4111-8111-111111111801')$$,
  'el responsable cambia la hora sin cambiar la fecha ni dar motivo'
);
select is(
  (select count(*)::int from public.sale_agreement_events
   where agreement_id = (select id from public.sale_agreements where idempotency_key = 'f8111111-1111-4111-8111-111111111801') and event_type = 'edited'
     and meta->'changes'->'committed_time'->>'from' = '10:30:00'
     and meta->'changes'->'committed_time'->>'to' = '11:00:00'),
  1, 'el cambio de hora queda en el historial con la hora anterior y la nueva'
);
select is(
  (select count(*)::int from public.sale_agreement_events
   where agreement_id = (select id from public.sale_agreements where idempotency_key = 'f8111111-1111-4111-8111-111111111801') and event_type = 'rescheduled'),
  0, 'cambiar solo la hora no cuenta como reprogramación'
);

-- Otro vendedor no la cambia.
select set_config('request.jwt.claim.sub', 'f8111111-1111-4111-8111-111111111140', true);
select throws_ok(
  $$update public.sale_agreements set committed_time = '15:00' where id = (select id from public.sale_agreements where idempotency_key = 'f8111111-1111-4111-8111-111111111801')$$,
  '42501', 'Solo el responsable, quien registró el acuerdo o la gerencia pueden modificarlo', 'un vendedor ajeno no cambia la hora'
);

-- Un acuerdo cerrado no cambia su hora.
select set_config('request.jwt.claim.sub', 'f8111111-1111-4111-8111-111111111120', true);
select throws_ok(
  $$update public.sale_agreements
    set status = 'cancelled', status_reason = 'Renunció', committed_time = '16:00'
    where id = (select id from public.sale_agreements where idempotency_key = 'f8111111-1111-4111-8111-111111111802')$$,
  '42501', 'Un acuerdo cumplido o cancelado no se puede editar', 'no se cambia la hora al cerrar el acuerdo en la misma sentencia'
);
select lives_ok(
  $$update public.sale_agreements set status = 'fulfilled', fulfilled_on = (now() at time zone 'America/Santo_Domingo')::date
    where id = (select id from public.sale_agreements where idempotency_key = 'f8111111-1111-4111-8111-111111111801')$$,
  'la gerencia cumple el acuerdo'
);
select throws_ok(
  $$update public.sale_agreements set committed_time = '16:00' where id = (select id from public.sale_agreements where idempotency_key = 'f8111111-1111-4111-8111-111111111801')$$,
  '42501', 'Un acuerdo cumplido o cancelado no se puede editar', 'un acuerdo cumplido no cambia su hora'
);

select * from finish();
rollback;
