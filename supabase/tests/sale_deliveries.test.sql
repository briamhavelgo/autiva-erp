create extension if not exists pgtap with schema extensions;

begin;
select plan(24);

insert into public.dealers (id, name, slug, status, plan) values
  ('f8111111-1111-4111-8111-111111111111', 'Entregas A', 'entregas-a', 'active', 'pro'),
  ('f8222222-2222-4222-8222-222222222222', 'Entregas B', 'entregas-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f8111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'dl-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"DL A Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f8111111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'dl-a-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"DL A Manager"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f8111111-1111-4111-8111-111111111140', 'authenticated', 'authenticated', 'dl-a-manager2@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"DL A Manager 2"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f8111111-1111-4111-8111-111111111130', 'authenticated', 'authenticated', 'dl-a-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"DL A Viewer"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f8222222-2222-4222-8222-222222222210', 'authenticated', 'authenticated', 'dl-b-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"DL B Sales"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f8111111-1111-4111-8111-111111111111', role = 'sales'   where id = 'f8111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'f8111111-1111-4111-8111-111111111111', role = 'admin'   where id = 'f8111111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'f8111111-1111-4111-8111-111111111111', role = 'manager' where id = 'f8111111-1111-4111-8111-111111111140';
update public.profiles set dealer_id = 'f8111111-1111-4111-8111-111111111111', role = 'viewer'  where id = 'f8111111-1111-4111-8111-111111111130';
update public.profiles set dealer_id = 'f8222222-2222-4222-8222-222222222222', role = 'sales'   where id = 'f8222222-2222-4222-8222-222222222210';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('f8111111-1111-4111-8111-111111111201', 'f8111111-1111-4111-8111-111111111111', 'Cliente A', 'e1', 'h1'),
  ('f8222222-2222-4222-8222-222222222201', 'f8222222-2222-4222-8222-222222222222', 'Cliente B', 'e2', 'h2');
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('f8111111-1111-4111-8111-111111111301', 'f8111111-1111-4111-8111-111111111111', 'DL-A1', 'DELIVVIN00000A001', 'Toyota', 'Corolla', 'available'),
  ('f8111111-1111-4111-8111-111111111302', 'f8111111-1111-4111-8111-111111111111', 'DL-A2', 'DELIVVIN00000A002', 'Kia', 'Rio', 'available'),
  ('f8222222-2222-4222-8222-222222222301', 'f8222222-2222-4222-8222-222222222222', 'DL-B1', 'DELIVVIN00000B001', 'Honda', 'Fit', 'available');
insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total) values
  ('f8111111-1111-4111-8111-111111111401', 'f8111111-1111-4111-8111-111111111111', 'OV-DL-A1', 'f8111111-1111-4111-8111-111111111201', 'f8111111-1111-4111-8111-111111111301', 'draft', 100, 'DOP', 100, 0, 100),
  ('f8111111-1111-4111-8111-111111111402', 'f8111111-1111-4111-8111-111111111111', 'OV-DL-A2', 'f8111111-1111-4111-8111-111111111201', 'f8111111-1111-4111-8111-111111111302', 'draft', 100, 'DOP', 100, 0, 100),
  ('f8222222-2222-4222-8222-222222222401', 'f8222222-2222-4222-8222-222222222222', 'OV-DL-B1', 'f8222222-2222-4222-8222-222222222201', 'f8222222-2222-4222-8222-222222222301', 'draft', 100, 'DOP', 100, 0, 100);

-- La validación documental y de factura de la venta tiene sus propias pruebas; aquí solo se prepara el estado.
set local session_replication_role = replica;
update public.sale_orders set status = 'invoiced' where id in ('f8111111-1111-4111-8111-111111111401', 'f8222222-2222-4222-8222-222222222401');
set local session_replication_role = origin;
alter table public.sale_orders disable trigger sale_order_document_transitions;

insert into public.invoices (id, dealer_id, invoice_no, order_id, ncf_type, ncf, customer_id, customer_name, total, currency) values
  ('f8111111-1111-4111-8111-111111111501', 'f8111111-1111-4111-8111-111111111111', 'INV-DL-A1', 'f8111111-1111-4111-8111-111111111401', 'B02', 'B0200088001', 'f8111111-1111-4111-8111-111111111201', 'Cliente A', 100, 'DOP');

-- Vendedor del dealer A.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f8111111-1111-4111-8111-111111111110', true);

select throws_ok(
  $$insert into public.sale_deliveries (dealer_id, sale_order_id, delivered_at, odometer_km, received_by, vehicle_condition, keys_count, documents_delivered)
    values ('f8111111-1111-4111-8111-111111111111', 'f8111111-1111-4111-8111-111111111402', now(), 10, 'Cliente A', 'Sin rayones', 2, 'Matrícula')$$,
  '23514', 'La entrega se registra sobre una venta facturada', 'no se registra la entrega de una venta sin facturar'
);
select throws_ok(
  $$insert into public.sale_deliveries (dealer_id, sale_order_id, delivered_at, odometer_km, received_by, vehicle_condition, keys_count, documents_delivered)
    values ('f8111111-1111-4111-8111-111111111111', 'f8111111-1111-4111-8111-111111111401', now() + interval '2 days', 10, 'Cliente A', 'Sin rayones', 2, 'Matrícula')$$,
  '23514', 'La fecha y hora de entrega no pueden ser futuras', 'la fecha de entrega no puede ser futura'
);
select throws_ok(
  $$insert into public.sale_deliveries (dealer_id, sale_order_id, delivered_at, odometer_km, received_by, vehicle_condition, keys_count, documents_delivered)
    values ('f8111111-1111-4111-8111-111111111111', 'f8111111-1111-4111-8111-111111111401', now(), -5, 'Cliente A', 'Sin rayones', 2, 'Matrícula')$$,
  '23514', null, 'el kilometraje no puede ser negativo'
);
select throws_ok(
  $$insert into public.sale_deliveries (dealer_id, sale_order_id, delivered_at, odometer_km, received_by, vehicle_condition, keys_count, documents_delivered)
    values ('f8111111-1111-4111-8111-111111111111', 'f8111111-1111-4111-8111-111111111401', now(), 10, '   ', 'Sin rayones', 2, 'Matrícula')$$,
  '23514', null, 'quién recibe es obligatorio'
);
select lives_ok(
  $$insert into public.sale_deliveries (dealer_id, sale_order_id, delivered_at, odometer_km, received_by, vehicle_condition, accessories, keys_count, documents_delivered, pending_commitments)
    values ('f8111111-1111-4111-8111-111111111111', 'f8111111-1111-4111-8111-111111111401', now() - interval '1 hour', 45210, 'Cliente A', 'Rayón leve en el parachoques trasero', 'Gato y triángulo', 2, 'Matrícula y copia de la factura', 'Segunda llave pendiente')$$,
  'ventas prepara el registro de la entrega de una venta facturada'
);
select throws_ok(
  $$insert into public.sale_deliveries (dealer_id, sale_order_id, delivered_at, odometer_km, received_by, vehicle_condition, keys_count, documents_delivered)
    values ('f8111111-1111-4111-8111-111111111111', 'f8111111-1111-4111-8111-111111111401', now(), 10, 'Cliente A', 'Sin rayones', 2, 'Matrícula')$$,
  '23505', null, 'una venta tiene una sola entrega'
);
select lives_ok(
  $$update public.sale_deliveries set odometer_km = 45215 where sale_order_id = 'f8111111-1111-4111-8111-111111111401'$$,
  'ventas corrige el registro mientras no esté autorizado'
);
select throws_ok(
  $$update public.sale_deliveries set authorized_by = 'f8111111-1111-4111-8111-111111111110', authorized_at = now() where sale_order_id = 'f8111111-1111-4111-8111-111111111401'$$,
  '42501', null, 'ventas no puede escribir la autorización directamente'
);
select throws_ok(
  $$select public.authorize_sale_delivery('f8111111-1111-4111-8111-111111111401')$$,
  '42501', 'Solo el dueño o el administrador pueden autorizar la entrega', 'ventas no autoriza la entrega'
);
select throws_ok(
  $$update public.sale_orders set status = 'delivered' where id = 'f8111111-1111-4111-8111-111111111401'$$,
  null, null, 'ventas no marca la venta como entregada sin autorización'
);

-- Solo lectura y otro dealer.
select set_config('request.jwt.claim.sub', 'f8111111-1111-4111-8111-111111111130', true);
select is((select count(*) from public.sale_deliveries), 1::bigint, 'solo lectura ve la entrega');
select throws_ok(
  $$insert into public.sale_deliveries (dealer_id, sale_order_id, delivered_at, odometer_km, received_by, vehicle_condition, keys_count, documents_delivered)
    values ('f8111111-1111-4111-8111-111111111111', 'f8111111-1111-4111-8111-111111111401', now(), 10, 'Cliente A', 'Sin rayones', 2, 'Matrícula')$$,
  '42501', null, 'solo lectura no registra entregas'
);
select throws_ok(
  $$select public.authorize_sale_delivery('f8111111-1111-4111-8111-111111111401')$$,
  '42501', 'Solo el dueño o el administrador pueden autorizar la entrega', 'solo lectura no autoriza'
);
select set_config('request.jwt.claim.sub', 'f8222222-2222-4222-8222-222222222210', true);
select is((select count(*) from public.sale_deliveries), 0::bigint, 'otro dealer no ve la entrega');
select throws_ok(
  $$insert into public.sale_deliveries (dealer_id, sale_order_id, delivered_at, odometer_km, received_by, vehicle_condition, keys_count, documents_delivered)
    values ('f8222222-2222-4222-8222-222222222222', 'f8111111-1111-4111-8111-111111111401', now(), 10, 'X', 'X', 1, 'X')$$,
  '23503', null, 'no se registra la entrega de una venta de otro dealer'
);

-- El rol gerente tampoco autoriza: lo hace el administrador.
select set_config('request.jwt.claim.sub', 'f8111111-1111-4111-8111-111111111140', true);
select throws_ok(
  $$select public.authorize_sale_delivery('f8111111-1111-4111-8111-111111111401')$$,
  '42501', 'Solo el dueño o el administrador pueden autorizar la entrega', 'el gerente no autoriza la entrega'
);

-- El administrador autoriza.
select set_config('request.jwt.claim.sub', 'f8111111-1111-4111-8111-111111111120', true);
select throws_ok(
  $$select public.authorize_sale_delivery('f8111111-1111-4111-8111-111111111402')$$,
  '23514', 'Registra primero los datos de la entrega', 'no se autoriza una entrega sin datos'
);
select lives_ok(
  $$select public.authorize_sale_delivery('f8111111-1111-4111-8111-111111111401')$$,
  'el administrador autoriza la entrega'
);
select is(
  (select status::text from public.sale_orders where id = 'f8111111-1111-4111-8111-111111111401'),
  'delivered', 'al autorizar la venta queda entregada'
);
select is(
  (select authorized_by from public.sale_deliveries where sale_order_id = 'f8111111-1111-4111-8111-111111111401'),
  'f8111111-1111-4111-8111-111111111120'::uuid, 'la entrega guarda quién la autorizó'
);
select is(
  (select delivery_date from public.sale_orders where id = 'f8111111-1111-4111-8111-111111111401'),
  (select (delivered_at at time zone 'America/Santo_Domingo')::date from public.sale_deliveries where sale_order_id = 'f8111111-1111-4111-8111-111111111401'),
  'la fecha de entrega de la venta sale del registro'
);
select throws_ok(
  $$select public.authorize_sale_delivery('f8111111-1111-4111-8111-111111111401')$$,
  '23514', 'La entrega ya fue autorizada', 'una entrega no se autoriza dos veces'
);
select throws_ok(
  $$update public.sale_deliveries set odometer_km = 1 where sale_order_id = 'f8111111-1111-4111-8111-111111111401'$$,
  '42501', 'La entrega ya fue autorizada y no se puede modificar', 'una entrega autorizada no se modifica'
);
select is(
  (select odometer_km from public.sale_deliveries where sale_order_id = 'f8111111-1111-4111-8111-111111111401'),
  45215, 'el kilometraje entregado queda guardado'
);

reset role;
select * from finish();
rollback;
