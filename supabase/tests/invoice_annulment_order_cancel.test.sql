create extension if not exists pgtap with schema extensions;

begin;
select plan(12);

-- Anular un NCF cancela la factura y luego la orden de venta. La guarda de integridad solo debe dejar
-- pasar esa cancelación cuando todas las facturas de la orden ya están anuladas.

insert into public.dealers (id, name, slug, status)
values ('c6111111-1111-4111-8111-111111111111', 'Invoice Annulment Dealer', 'invoice-annulment-dealer', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  'c6111111-1111-4111-8111-111111111110',
  'authenticated', 'authenticated', 'invoice-annulment-manager@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Invoice Annulment Manager"}', now(), now()
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'c6111111-1111-4111-8111-111111111111', role = 'manager'
where id = 'c6111111-1111-4111-8111-111111111110';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name)
values ('c6111111-1111-4111-8111-111111111201', 'c6111111-1111-4111-8111-111111111111', 'Cliente de anulación');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status, source, list_price, list_currency) values
  ('c6111111-1111-4111-8111-111111111301', 'c6111111-1111-4111-8111-111111111111', 'AN-001', 'ANNULVIN00000001', 'Toyota', 'Corolla', 'available', 'purchase', 1000000, 'DOP'),
  ('c6111111-1111-4111-8111-111111111302', 'c6111111-1111-4111-8111-111111111111', 'AN-002', 'ANNULVIN00000002', 'Honda', 'Civic', 'available', 'purchase', 900000, 'DOP');

-- Orden A: facturada con una factura emitida. Orden B: marcada facturada pero sin ninguna factura.
insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status) values
  ('c6111111-1111-4111-8111-111111111401', 'c6111111-1111-4111-8111-111111111111', 'OV-AN-01', 'c6111111-1111-4111-8111-111111111201', 'c6111111-1111-4111-8111-111111111301', 'confirmed'),
  ('c6111111-1111-4111-8111-111111111402', 'c6111111-1111-4111-8111-111111111111', 'OV-AN-02', 'c6111111-1111-4111-8111-111111111201', 'c6111111-1111-4111-8111-111111111302', 'confirmed');

insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name, order_id)
values ('c6111111-1111-4111-8111-111111111501', 'c6111111-1111-4111-8111-111111111111', 'INV-AN-01', 'B02', 'B0200000901', 'Cliente de anulación', 'c6111111-1111-4111-8111-111111111401');

-- La emisión real marca la orden como facturada tras pasar los documentos obligatorios; aquí se simula
-- sin disparar el resto de las reglas, que ya tienen sus propias pruebas.
set local session_replication_role = replica;
update public.sale_orders set status = 'invoiced' where id in ('c6111111-1111-4111-8111-111111111401', 'c6111111-1111-4111-8111-111111111402');
set local session_replication_role = origin;
update public.vehicles set status = 'sold' where id in ('c6111111-1111-4111-8111-111111111301', 'c6111111-1111-4111-8111-111111111302');

select throws_ok(
  $$update public.sale_orders set status = 'cancelled' where id = 'c6111111-1111-4111-8111-111111111401'$$,
  '23514', 'Una venta con factura emitida no se puede cancelar cambiando su estado.',
  'una orden con factura emitida no se cancela cambiando el estado a mano'
);
select throws_ok(
  $$update public.sale_orders set status = 'cancelled' where id = 'c6111111-1111-4111-8111-111111111402'$$,
  '23514', 'Una venta con factura emitida no se puede cancelar cambiando su estado.',
  'una orden facturada sin factura tampoco se cancela a mano'
);
select is(
  (select status::text from public.sale_orders where id = 'c6111111-1111-4111-8111-111111111401'),
  'invoiced',
  'tras el intento bloqueado la orden sigue facturada'
);

-- Anulación del NCF por el flujo oficial.
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select lives_ok(
  $$select public.cancel_invoice_transaction(
    'c6111111-1111-4111-8111-111111111111',
    'c6111111-1111-4111-8111-111111111501',
    'c6111111-1111-4111-8111-111111111110',
    4::smallint,
    'Cliente desistió de la compra'
  )$$,
  'anular el NCF cancela la factura y la orden sin chocar con la guarda'
);
reset role;
select set_config('request.jwt.claims', '', true);

select is(
  (select status from public.invoices where id = 'c6111111-1111-4111-8111-111111111501'),
  'cancelled',
  'la factura queda anulada'
);
select is(
  (select cancellation_type::int from public.invoices where id = 'c6111111-1111-4111-8111-111111111501'),
  4,
  'la anulación guarda el motivo oficial para el 608'
);
select is(
  (select status::text from public.sale_orders where id = 'c6111111-1111-4111-8111-111111111401'),
  'cancelled',
  'la orden queda cancelada'
);
select is(
  (select status::text from public.vehicles where id = 'c6111111-1111-4111-8111-111111111301'),
  'available',
  'el vehículo vuelve al inventario'
);

-- Una orden ya cancelada con su factura anulada no se reactiva, y la otra orden sigue protegida.
select throws_ok(
  $$update public.sale_orders set status = 'cancelled' where id = 'c6111111-1111-4111-8111-111111111402'$$,
  '23514', 'Una venta con factura emitida no se puede cancelar cambiando su estado.',
  'la orden sin factura sigue bloqueada después de la anulación de la otra'
);

-- Una factura nueva emitida sobre la misma orden vuelve a bloquear la cancelación manual.
update public.sale_orders set status = 'draft' where id = 'c6111111-1111-4111-8111-111111111401';
select is(
  (select status::text from public.sale_orders where id = 'c6111111-1111-4111-8111-111111111401'),
  'draft',
  'la orden cancelada puede reabrirse como borrador'
);
insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name, order_id)
values ('c6111111-1111-4111-8111-111111111502', 'c6111111-1111-4111-8111-111111111111', 'INV-AN-02', 'B02', 'B0200000902', 'Cliente de anulación', 'c6111111-1111-4111-8111-111111111401');
select throws_ok(
  $$update public.sale_orders set status = 'cancelled' where id = 'c6111111-1111-4111-8111-111111111401'$$,
  '23514', 'Una venta con factura emitida no se puede cancelar cambiando su estado.',
  'con una factura emitida nueva la cancelación manual vuelve a bloquearse'
);
select ok(
  not has_function_privilege('authenticated', 'public.guard_sale_order_vehicle_integrity()', 'execute'),
  'la función de guarda no es ejecutable por usuarios autenticados'
);

select * from finish();
rollback;
