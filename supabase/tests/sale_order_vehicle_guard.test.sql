create extension if not exists pgtap with schema extensions;

begin;
select plan(14);

insert into public.dealers (id, name, slug, status, legal_name, issuer_document_type, issuer_document, address, phone, email) values
  ('f1111111-1111-4111-8111-111111111111', 'Guard Dealer A', 'guard-dealer-a', 'active', 'Guard A SRL', 'rnc', '132000005', 'Av. Guard 1', '8095550000', 'guard@example.test');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'f1111111-1111-4111-8111-111111111110',
  'authenticated', 'authenticated', 'guard-sales@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Guard Seller"}', now(), now()
), (
  '00000000-0000-0000-0000-000000000000', 'f1111111-1111-4111-8111-111111111120',
  'authenticated', 'authenticated', 'guard-manager@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Guard Manager"}', now(), now()
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f1111111-1111-4111-8111-111111111111', role = 'sales'
where id = 'f1111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'f1111111-1111-4111-8111-111111111111', role = 'manager'
where id = 'f1111111-1111-4111-8111-111111111120';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash)
values ('f1111111-1111-4111-8111-111111111201', 'f1111111-1111-4111-8111-111111111111', 'Cliente Guard', 'enc', 'hash');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('f1111111-1111-4111-8111-111111111301', 'f1111111-1111-4111-8111-111111111111', 'GD-1', 'GUARDVIN000000001', 'Toyota', 'Corolla', 'available'),
  ('f1111111-1111-4111-8111-111111111302', 'f1111111-1111-4111-8111-111111111111', 'GD-2', 'GUARDVIN000000002', 'Honda', 'Civic', 'sold'),
  ('f1111111-1111-4111-8111-111111111303', 'f1111111-1111-4111-8111-111111111111', 'GD-3', 'GUARDVIN000000003', 'Kia', 'Rio', 'in_repair'),
  ('f1111111-1111-4111-8111-111111111304', 'f1111111-1111-4111-8111-111111111111', 'GD-4', 'GUARDVIN000000004', 'Mazda', '3', 'available');

insert into public.ncf_sequences (dealer_id, ncf_type, prefix, current)
values ('f1111111-1111-4111-8111-111111111111', 'B02', 'B02', 0);

insert into public.sale_document_policies (id, dealer_id, modality, version)
values ('f1111111-1111-4111-8111-111111111401', 'f1111111-1111-4111-8111-111111111111', 'bank_cash', 1);
insert into public.sale_document_policy_requirements (dealer_id, policy_id, stage, document_code)
values
  ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-111111111401', 'before_confirm', 'test_confirm'),
  ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-111111111401', 'before_invoice', 'test_invoice'),
  ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-111111111401', 'before_delivery', 'test_delivery');
select public.approve_sale_document_policy('f1111111-1111-4111-8111-111111111401', 'f1111111-1111-4111-8111-111111111110', 'Aprobador sintético', 'test://sale-order-guard');
select public.activate_sale_document_policy('f1111111-1111-4111-8111-111111111401', 'f1111111-1111-4111-8111-111111111110');

-- Orden abierta válida (como postgres, igual que las pruebas existentes).
select lives_ok(
  $$insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total, sale_type, sale_date, due_date)
    values ('f1111111-1111-4111-8111-111111111501', 'f1111111-1111-4111-8111-111111111111', 'OV-G-1', 'f1111111-1111-4111-8111-111111111201', 'f1111111-1111-4111-8111-111111111301', 'draft', 100, 'DOP', 100, 0, 100, 'cash', '2026-11-12', '2026-11-12')$$,
  'una orden abierta sobre una unidad disponible se acepta'
);
with inserted as (
  insert into public.documents (dealer_id, sale_order_id, name, sale_document_code, review_status)
  values
    ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-111111111501', 'Synthetic test document', 'test_confirm', 'accepted'),
    ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-111111111501', 'Synthetic test document', 'test_invoice', 'accepted'),
    ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-111111111501', 'Synthetic test document', 'test_delivery', 'accepted')
  returning id, dealer_id, sale_order_id, sale_document_code
)
insert into public.sale_document_compliance (dealer_id, sale_order_id, document_code, status, review_status, signed_document_id)
select dealer_id, sale_order_id, sale_document_code, 'accepted', 'accepted', id from inserted;

-- Ahora, como el usuario de ventas por la vía directa (RLS).
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"f1111111-1111-4111-8111-111111111110"}', true);
select set_config('request.jwt.claim.sub', 'f1111111-1111-4111-8111-111111111110', true);
set local role authenticated;

select throws_ok(
  $$insert into public.sale_orders (dealer_id, order_no, status)
    values ('f1111111-1111-4111-8111-111111111111', 'OV-G-D1', 'invoiced')$$,
  '23514', 'Las órdenes nuevas deben iniciar en borrador o confirmada',
  'ventas no puede insertar una orden directamente facturada'
);
select throws_ok(
  $$insert into public.sale_orders (dealer_id, order_no, status)
    values ('f1111111-1111-4111-8111-111111111111', 'OV-G-D2', 'delivered')$$,
  '23514', 'Las órdenes nuevas deben iniciar en borrador o confirmada',
  'ventas no puede insertar una orden directamente entregada'
);

select throws_ok(
  $$insert into public.sale_orders (dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total)
    values ('f1111111-1111-4111-8111-111111111111', 'OV-G-2', 'f1111111-1111-4111-8111-111111111201', 'f1111111-1111-4111-8111-111111111301', 'confirmed', 1, 'DOP', 1, 0, 1)$$,
  '23514', 'El vehículo ya tiene una orden de venta abierta',
  'ventas no puede abrir una segunda orden sobre la misma unidad'
);
select throws_ok(
  $$insert into public.sale_orders (dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total)
    values ('f1111111-1111-4111-8111-111111111111', 'OV-G-3', 'f1111111-1111-4111-8111-111111111201', 'f1111111-1111-4111-8111-111111111302', 'confirmed', 1, 'DOP', 1, 0, 1)$$,
  '23514', 'El vehículo no está disponible para venta',
  'ventas no puede abrir una orden sobre una unidad vendida'
);
select throws_ok(
  $$insert into public.sale_orders (dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total)
    values ('f1111111-1111-4111-8111-111111111111', 'OV-G-4', 'f1111111-1111-4111-8111-111111111201', 'f1111111-1111-4111-8111-111111111303', 'draft', 1, 'DOP', 1, 0, 1)$$,
  '23514', 'El vehículo no está disponible para venta',
  'ventas no puede abrir una orden sobre una unidad en taller'
);
select lives_ok(
  $$insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total)
    values ('f1111111-1111-4111-8111-111111111502', 'f1111111-1111-4111-8111-111111111111', 'OV-G-5', 'f1111111-1111-4111-8111-111111111201', 'f1111111-1111-4111-8111-111111111304', 'draft', 1, 'DOP', 1, 0, 1)$$,
  'ventas sigue pudiendo abrir una orden sobre otra unidad disponible'
);

-- Una orden cancelada libera la unidad para una nueva orden.
select set_config('autiva.agreement_cascade', 'on', true);
select throws_ok(
  $$update public.sale_orders set status = 'cancelled' where id = 'f1111111-1111-4111-8111-111111111502'$$,
  '42501', null, 'ventas no cancela directamente aunque intente activar el GUC'
);
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"f1111111-1111-4111-8111-111111111120"}', true);
select set_config('request.jwt.claim.sub', 'f1111111-1111-4111-8111-111111111120', true);
select lives_ok(
  $$select public.cancel_sale_order_with_agreements('f1111111-1111-4111-8111-111111111502', 'Prueba de liberación de unidad')$$,
  'gerencia cancela la orden mediante el RPC autorizado'
);
reset role;
select lives_ok(
  $$insert into public.sale_orders (dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total)
    values ('f1111111-1111-4111-8111-111111111111', 'OV-G-6', 'f1111111-1111-4111-8111-111111111201', 'f1111111-1111-4111-8111-111111111304', 'draft', 1, 'DOP', 1, 0, 1)$$,
  'tras cancelar la orden la unidad se puede volver a ofrecer'
);

-- Pasar de borrador a confirmada no cuenta como una segunda orden.
select lives_ok(
  $$update public.sale_orders set status = 'confirmed' where id = 'f1111111-1111-4111-8111-111111111501'$$,
  'confirmar la propia orden abierta no se bloquea a sí misma'
);

-- Facturación sobre una unidad que ya se vendió por otra orden.
update public.vehicles set status = 'sold' where id = 'f1111111-1111-4111-8111-111111111301';
select throws_ok(
  $$update public.sale_orders set status = 'invoiced' where id = 'f1111111-1111-4111-8111-111111111501'$$,
  '23514', null,
  'no se factura una orden cuya unidad ya está vendida'
);

-- Flujo normal: la unidad reservada por su propia orden sí se factura.
update public.vehicles set status = 'reserved' where id = 'f1111111-1111-4111-8111-111111111301';
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(
  (public.emit_invoice_transaction(
    'f1111111-1111-4111-8111-111111111501',
    'f1111111-1111-4111-8111-111111111111',
    jsonb_build_object('customer_name', 'Cliente Guard', 'ncf_type', 'B02', 'lines', jsonb_build_array(jsonb_build_object(
      'description', 'Vehículo', 'qty', 1, 'unit_price', 100, 'amount', 100, 'itbis', 0, 'itbis_rate', 0, 'is_exempt', false)))
  )->>'ncf'),
  'B0200000001',
  'la emisión normal de una unidad reservada por su propia orden sigue funcionando'
);

-- La función de trigger no se expone como RPC.
reset role;
select ok(
  not has_function_privilege('authenticated', 'public.guard_sale_order_vehicle()', 'execute'),
  'la función del trigger no es ejecutable por usuarios autenticados'
);

select * from finish();
rollback;
