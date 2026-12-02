create extension if not exists pgtap with schema extensions;

begin;
select plan(16);

select has_table('public', 'sale_agreements', 'la tabla de acuerdos de venta existe');
select is(
  (select relrowsecurity from pg_class where oid = 'public.sale_agreements'::regclass),
  true, 'row level security está activo'
);

insert into public.dealers (id, name, slug, status, plan) values
  ('f5111111-1111-4111-8111-111111111111', 'Agreements A', 'agreements-a', 'active', 'pro'),
  ('f5222222-2222-4222-8222-222222222222', 'Agreements B', 'agreements-b', 'active', 'pro'),
  ('f5333333-3333-4333-8333-333333333333', 'Agreements C', 'agreements-c', 'active', 'starter');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f5111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'agr-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Agr A Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f5111111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'agr-a-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Agr A Viewer"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f5222222-2222-4222-8222-222222222210', 'authenticated', 'authenticated', 'agr-b-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Agr B Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f5333333-3333-4333-8333-333333333310', 'authenticated', 'authenticated', 'agr-c-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Agr C Sales"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f5111111-1111-4111-8111-111111111111', role = 'sales'  where id = 'f5111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'f5111111-1111-4111-8111-111111111111', role = 'viewer' where id = 'f5111111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'f5222222-2222-4222-8222-222222222222', role = 'sales'  where id = 'f5222222-2222-4222-8222-222222222210';
update public.profiles set dealer_id = 'f5333333-3333-4333-8333-333333333333', role = 'sales'  where id = 'f5333333-3333-4333-8333-333333333310';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('f5111111-1111-4111-8111-111111111201', 'f5111111-1111-4111-8111-111111111111', 'Cliente A', 'e1', 'h1'),
  ('f5222222-2222-4222-8222-222222222201', 'f5222222-2222-4222-8222-222222222222', 'Cliente B', 'e2', 'h2'),
  ('f5333333-3333-4333-8333-333333333301', 'f5333333-3333-4333-8333-333333333333', 'Cliente C', 'e3', 'h3');
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('f5111111-1111-4111-8111-111111111301', 'f5111111-1111-4111-8111-111111111111', 'AG-A1', 'AGREEVIN000000A01', 'Toyota', 'Corolla', 'available'),
  ('f5111111-1111-4111-8111-111111111302', 'f5111111-1111-4111-8111-111111111111', 'AG-A2', 'AGREEVIN000000A02', 'Honda', 'Civic', 'available'),
  ('f5222222-2222-4222-8222-222222222301', 'f5222222-2222-4222-8222-222222222222', 'AG-B1', 'AGREEVIN000000B01', 'Kia', 'Rio', 'available'),
  ('f5333333-3333-4333-8333-333333333302', 'f5333333-3333-4333-8333-333333333333', 'AG-C1', 'AGREEVIN000000C01', 'Mazda', '3', 'available');
insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total) values
  ('f5111111-1111-4111-8111-111111111401', 'f5111111-1111-4111-8111-111111111111', 'OV-AG-A1', 'f5111111-1111-4111-8111-111111111201', 'f5111111-1111-4111-8111-111111111301', 'confirmed', 100, 'DOP', 100, 0, 100),
  ('f5111111-1111-4111-8111-111111111402', 'f5111111-1111-4111-8111-111111111111', 'OV-AG-A2', 'f5111111-1111-4111-8111-111111111201', 'f5111111-1111-4111-8111-111111111302', 'confirmed', 100, 'DOP', 100, 0, 100),
  ('f5222222-2222-4222-8222-222222222401', 'f5222222-2222-4222-8222-222222222222', 'OV-AG-B1', 'f5222222-2222-4222-8222-222222222201', 'f5222222-2222-4222-8222-222222222301', 'confirmed', 100, 'DOP', 100, 0, 100),
  ('f5333333-3333-4333-8333-333333333401', 'f5333333-3333-4333-8333-333333333333', 'OV-AG-C1', 'f5333333-3333-4333-8333-333333333301', 'f5333333-3333-4333-8333-333333333302', 'confirmed', 100, 'DOP', 100, 0, 100);

update public.sale_orders
set status = 'cancelled'
where id = 'f5111111-1111-4111-8111-111111111402';

-- Vendedor del dealer A.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f5111111-1111-4111-8111-111111111110', true);

select results_eq(
  $$insert into public.sale_agreements (dealer_id, sale_order_id, agreement_type, description, conditions, assigned_to, committed_date, idempotency_key)
    values ('f5111111-1111-4111-8111-111111111111', 'f5111111-1111-4111-8111-111111111401', 'gift', 'Kit de emergencia', 'Se entrega con el vehículo', 'f5111111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date, 'f5111111-1111-4111-8111-111111111901')
    returning status$$,
  array['pending']::text[], 'un vendedor registra un acuerdo pendiente sobre una venta de su dealer'
);
select is(
  (select customer_id::text || '/' || vehicle_id::text from public.sale_agreements where idempotency_key = 'f5111111-1111-4111-8111-111111111901'),
  'f5111111-1111-4111-8111-111111111201/f5111111-1111-4111-8111-111111111301',
  'el cliente y el vehículo se copian de la venta'
);
select throws_ok(
  $$insert into public.sale_agreements (dealer_id, sale_order_id, agreement_type, description, assigned_to, committed_date, idempotency_key)
    values ('f5111111-1111-4111-8111-111111111111', 'f5111111-1111-4111-8111-111111111401', 'gift', 'Kit de emergencia', 'f5111111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date, 'f5111111-1111-4111-8111-111111111901')$$,
  '23505', null, 'reenviar el mismo formulario no duplica el acuerdo'
);
select throws_ok(
  $$insert into public.sale_agreements (dealer_id, sale_order_id, agreement_type, description, assigned_to, committed_date, idempotency_key)
    values ('f5111111-1111-4111-8111-111111111111', 'f5111111-1111-4111-8111-111111111402', 'review', 'Revisión gratis', 'f5111111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date, 'f5111111-1111-4111-8111-111111111902')$$,
  '23514', null, 'no se registran acuerdos sobre una venta cancelada'
);
select throws_ok(
  $$insert into public.sale_agreements (dealer_id, sale_order_id, agreement_type, description, assigned_to, committed_date, idempotency_key)
    values ('f5111111-1111-4111-8111-111111111111', 'f5222222-2222-4222-8222-222222222401', 'benefit', 'Descuento', 'f5111111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date, 'f5111111-1111-4111-8111-111111111903')$$,
  '23503', null, 'no se registran acuerdos sobre una venta de otro dealer'
);
select throws_ok(
  $$insert into public.sale_agreements (dealer_id, sale_order_id, agreement_type, description, assigned_to, committed_date, idempotency_key)
    values ('f5111111-1111-4111-8111-111111111111', 'f5111111-1111-4111-8111-111111111401', 'benefit', 'Descuento', 'f5222222-2222-4222-8222-222222222210', (now() at time zone 'America/Santo_Domingo')::date, 'f5111111-1111-4111-8111-111111111904')$$,
  '42501', null, 'el responsable debe ser del mismo dealer'
);
select lives_ok(
  $$update public.sale_agreements set description = 'Kit de emergencia y triángulo' where idempotency_key = 'f5111111-1111-4111-8111-111111111901'$$,
  'un vendedor edita un acuerdo pendiente'
);
select is(
  (select updated_by from public.sale_agreements where idempotency_key = 'f5111111-1111-4111-8111-111111111901'),
  'f5111111-1111-4111-8111-111111111110'::uuid, 'la edición queda atribuida a quien la hizo'
);
select throws_ok(
  $$update public.sale_agreements set sale_order_id = 'f5111111-1111-4111-8111-111111111402' where idempotency_key = 'f5111111-1111-4111-8111-111111111901'$$,
  '42501', null, 'el acuerdo no se puede mover a otra venta'
);
select throws_ok(
  $$update public.sale_agreements set status = 'fulfilled' where idempotency_key = 'f5111111-1111-4111-8111-111111111901'$$,
  '23514', null, 'cumplir un acuerdo sin la fecha real se rechaza (el cierre completo se prueba en crm_agreement_followthrough)'
);
select throws_ok(
  $$delete from public.sale_agreements where idempotency_key = 'f5111111-1111-4111-8111-111111111901'$$,
  '42501', null, 'los acuerdos no se borran'
);

-- Usuario de solo lectura, otro dealer y plan starter.
select set_config('request.jwt.claim.sub', 'f5111111-1111-4111-8111-111111111120', true);
select throws_ok(
  $$insert into public.sale_agreements (dealer_id, sale_order_id, agreement_type, description, assigned_to, committed_date, idempotency_key)
    values ('f5111111-1111-4111-8111-111111111111', 'f5111111-1111-4111-8111-111111111401', 'gift', 'Intento', 'f5111111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date, 'f5111111-1111-4111-8111-111111111905')$$,
  '42501', null, 'el rol de solo lectura no registra acuerdos'
);
select set_config('request.jwt.claim.sub', 'f5222222-2222-4222-8222-222222222210', true);
select is(
  (select count(*) from public.sale_agreements where dealer_id = 'f5111111-1111-4111-8111-111111111111'),
  0::bigint, 'otro dealer no ve los acuerdos'
);
select set_config('request.jwt.claim.sub', 'f5333333-3333-4333-8333-333333333310', true);
select throws_ok(
  $$insert into public.sale_agreements (dealer_id, sale_order_id, agreement_type, description, assigned_to, committed_date, idempotency_key)
    values ('f5333333-3333-4333-8333-333333333333', 'f5333333-3333-4333-8333-333333333401', 'gift', 'Intento', 'f5333333-3333-4333-8333-333333333310', (now() at time zone 'America/Santo_Domingo')::date, 'f5333333-3333-4333-8333-333333333906')$$,
  '42501', null, 'el plan starter no accede a acuerdos del CRM'
);

select * from finish();
rollback;
