create extension if not exists pgtap with schema extensions;

begin;
select plan(12);

insert into public.dealers (id, name, slug, status, plan) values
  ('f9111111-1111-4111-8111-111111111111', 'Conduce Venta A', 'conduce-venta-a', 'active', 'pro'),
  ('f9222222-2222-4222-8222-222222222222', 'Conduce Venta B', 'conduce-venta-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f9111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'cv-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CV A Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f9111111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'cv-a-admin@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CV A Admin"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f9111111-1111-4111-8111-111111111111', role = 'sales' where id = 'f9111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'f9111111-1111-4111-8111-111111111111', role = 'admin' where id = 'f9111111-1111-4111-8111-111111111120';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('f9111111-1111-4111-8111-111111111201', 'f9111111-1111-4111-8111-111111111111', 'Cliente A', 'e1', 'h1'),
  ('f9222222-2222-4222-8222-222222222201', 'f9222222-2222-4222-8222-222222222222', 'Cliente B', 'e2', 'h2');
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('f9111111-1111-4111-8111-111111111301', 'f9111111-1111-4111-8111-111111111111', 'CV-A1', 'CVENTAVIN0000A001', 'Toyota', 'Corolla', 'available'),
  ('f9111111-1111-4111-8111-111111111302', 'f9111111-1111-4111-8111-111111111111', 'CV-A2', 'CVENTAVIN0000A002', 'Kia', 'Rio', 'available'),
  ('f9222222-2222-4222-8222-222222222301', 'f9222222-2222-4222-8222-222222222222', 'CV-B1', 'CVENTAVIN0000B001', 'Honda', 'Fit', 'available');
insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total) values
  ('f9111111-1111-4111-8111-111111111401', 'f9111111-1111-4111-8111-111111111111', 'OV-CV-A1', 'f9111111-1111-4111-8111-111111111201', 'f9111111-1111-4111-8111-111111111301', 'draft', 100, 'DOP', 100, 0, 100),
  ('f9111111-1111-4111-8111-111111111402', 'f9111111-1111-4111-8111-111111111111', 'OV-CV-A2', 'f9111111-1111-4111-8111-111111111201', 'f9111111-1111-4111-8111-111111111302', 'draft', 100, 'DOP', 100, 0, 100),
  ('f9222222-2222-4222-8222-222222222401', 'f9222222-2222-4222-8222-222222222222', 'OV-CV-B1', 'f9222222-2222-4222-8222-222222222201', 'f9222222-2222-4222-8222-222222222301', 'draft', 100, 'DOP', 100, 0, 100);

-- La validación documental y de factura de la venta tiene sus propias pruebas; aquí solo se prepara el estado.
set local session_replication_role = replica;
update public.sale_orders set status = 'invoiced' where id = 'f9111111-1111-4111-8111-111111111401';
set local session_replication_role = origin;
alter table public.sale_orders disable trigger sale_order_document_transitions;

insert into public.invoices (id, dealer_id, invoice_no, order_id, ncf_type, ncf, customer_id, customer_name, total, currency) values
  ('f9111111-1111-4111-8111-111111111501', 'f9111111-1111-4111-8111-111111111111', 'INV-CV-A1', 'f9111111-1111-4111-8111-111111111401', 'B02', 'B0200099001', 'f9111111-1111-4111-8111-111111111201', 'Cliente A', 100, 'DOP');

-- Un conduce de entrega enlazado a la venta, y otro conduce abierto que no tiene que ver con ella.
select lives_ok(
  $$insert into public.vehicle_exits (id, dealer_id, vehicle_id, reason, sale_order_id, odometer_out)
    values ('f9111111-1111-4111-8111-1111111110e1', 'f9111111-1111-4111-8111-111111111111', 'f9111111-1111-4111-8111-111111111301', 'delivery', 'f9111111-1111-4111-8111-111111111401', 40000)$$,
  'se puede crear el conduce de entrega de una venta'
);
insert into public.vehicle_exits (id, dealer_id, vehicle_id, reason, odometer_out)
values ('f9111111-1111-4111-8111-1111111110e2', 'f9111111-1111-4111-8111-111111111111', 'f9111111-1111-4111-8111-111111111302', 'test_drive', 100);

-- Reglas.
select throws_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason, sale_order_id, returned_at)
    values ('f9111111-1111-4111-8111-111111111111', 'f9111111-1111-4111-8111-111111111301', 'delivery', 'f9111111-1111-4111-8111-111111111401', now())$$,
  '23505', null,
  'una venta no puede tener dos conduces de entrega vigentes'
);
select throws_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason, sale_order_id, returned_at)
    values ('f9111111-1111-4111-8111-111111111111', 'f9111111-1111-4111-8111-111111111301', 'test_drive', 'f9111111-1111-4111-8111-111111111401', now())$$,
  '23514', null,
  'solo un conduce de entrega se enlaza a una venta'
);
select throws_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason, sale_order_id, returned_at)
    values ('f9111111-1111-4111-8111-111111111111', 'f9111111-1111-4111-8111-111111111301', 'delivery', 'f9111111-1111-4111-8111-111111111402', now())$$,
  'P0001', 'El vehículo del conduce no es el de la venta',
  'el vehículo del conduce debe ser el de la venta'
);
select throws_ok(
  $$insert into public.vehicle_exits (dealer_id, vehicle_id, reason, sale_order_id, returned_at)
    values ('f9111111-1111-4111-8111-111111111111', 'f9111111-1111-4111-8111-111111111301', 'delivery', 'f9222222-2222-4222-8222-222222222401', now())$$,
  'P0001', 'El vehículo del conduce no es el de la venta',
  'no se enlaza la venta de otro concesionario'
);
select throws_ok(
  $$update public.vehicle_exits set sale_order_id = null where id = 'f9111111-1111-4111-8111-1111111110e1'$$,
  'P0001', 'El concesionario, el vehículo, el número y la fecha de salida del conduce no se pueden cambiar',
  'la venta enlazada no se puede quitar'
);

-- La entrega la prepara ventas y la autoriza el administrador.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f9111111-1111-4111-8111-111111111110', true);
select lives_ok(
  $$insert into public.sale_deliveries (dealer_id, sale_order_id, delivered_at, odometer_km, received_by, vehicle_condition, accessories, keys_count, documents_delivered)
    values ('f9111111-1111-4111-8111-111111111111', 'f9111111-1111-4111-8111-111111111401', now() - interval '1 hour', 45210, 'Cliente A', 'Sin novedad', 'Gato y triángulo', 2, 'Matrícula')$$,
  'ventas prepara el registro de la entrega'
);
select set_config('request.jwt.claim.sub', 'f9111111-1111-4111-8111-111111111120', true);
select lives_ok(
  $$select public.authorize_sale_delivery('f9111111-1111-4111-8111-111111111401')$$,
  'el administrador autoriza la entrega'
);
reset role;

select isnt(
  (select returned_at from public.vehicle_exits where id = 'f9111111-1111-4111-8111-1111111110e1'),
  null,
  'autorizar la entrega cierra el conduce de la venta'
);
select is(
  (select odometer_in from public.vehicle_exits where id = 'f9111111-1111-4111-8111-1111111110e1'),
  45210,
  'el conduce queda con el kilometraje real de la entrega'
);
select is(
  (select return_notes from public.vehicle_exits where id = 'f9111111-1111-4111-8111-1111111110e1'),
  'Entregado al cliente (venta OV-CV-A1)',
  'el conduce queda anotado como entregado al cliente'
);
select is(
  (select returned_at from public.vehicle_exits where id = 'f9111111-1111-4111-8111-1111111110e2'),
  null,
  'otro conduce abierto del dealer no se toca'
);

select * from finish();
rollback;
