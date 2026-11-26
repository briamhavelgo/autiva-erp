create extension if not exists pgtap with schema extensions;

begin;
select plan(25);

insert into public.dealers (id, name, slug, status) values
  ('c5111111-1111-4111-8111-111111111111', 'Consignment Sale Dealer A', 'consignment-sale-dealer-a', 'active'),
  ('c5222222-2222-4222-8222-222222222222', 'Consignment Sale Dealer B', 'consignment-sale-dealer-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  'c5111111-1111-4111-8111-111111111110',
  'authenticated', 'authenticated', 'consignment-sale-sales@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Consignment Sale Seller"}', now(), now()
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'c5111111-1111-4111-8111-111111111111', role = 'sales'
where id = 'c5111111-1111-4111-8111-111111111110';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.sale_document_policies (id, dealer_id, modality, version)
values ('c5111111-1111-4111-8111-111111111405', 'c5111111-1111-4111-8111-111111111111', 'bank', 1);
insert into public.sale_document_policy_requirements (dealer_id, policy_id, stage, document_code)
values
  ('c5111111-1111-4111-8111-111111111111', 'c5111111-1111-4111-8111-111111111405', 'before_confirm', 'test_confirm'),
  ('c5111111-1111-4111-8111-111111111111', 'c5111111-1111-4111-8111-111111111405', 'before_invoice', 'test_invoice'),
  ('c5111111-1111-4111-8111-111111111111', 'c5111111-1111-4111-8111-111111111405', 'before_delivery', 'test_delivery');
select public.approve_sale_document_policy('c5111111-1111-4111-8111-111111111405', 'c5111111-1111-4111-8111-111111111110', 'Aprobador sintético', 'test://consignment-sale');
select public.activate_sale_document_policy('c5111111-1111-4111-8111-111111111405', 'c5111111-1111-4111-8111-111111111110');

insert into public.customers (id, dealer_id, full_name)
values ('c5111111-1111-4111-8111-111111111201', 'c5111111-1111-4111-8111-111111111111', 'Comprador de prueba');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status, source, list_price, list_currency) values
  -- A: consignado con consignación vigente.
  ('c5111111-1111-4111-8111-111111111301', 'c5111111-1111-4111-8111-111111111111', 'CS-001', 'CONSIGNSALEVIN0001', 'Toyota', 'Corolla', 'available', 'consignment', 1000000, 'DOP'),
  -- A: propio.
  ('c5111111-1111-4111-8111-111111111302', 'c5111111-1111-4111-8111-111111111111', 'CS-002', 'CONSIGNSALEVIN0002', 'Honda', 'Civic', 'available', 'purchase', 900000, 'DOP'),
  -- A: marcado consignado sin consignación registrada.
  ('c5111111-1111-4111-8111-111111111303', 'c5111111-1111-4111-8111-111111111111', 'CS-003', 'CONSIGNSALEVIN0003', 'Kia', 'Rio', 'consigned', 'consignment', 700000, 'DOP'),
  -- B: consignado en otro dealer.
  ('c5222222-2222-4222-8222-222222222301', 'c5222222-2222-4222-8222-222222222222', 'CS-B01', 'CONSIGNSALEVINB001', 'Hyundai', 'Elantra', 'available', 'consignment', 800000, 'DOP');

insert into public.consignments (id, dealer_id, vehicle_id, owner_name) values
  ('c5111111-1111-4111-8111-111111111401', 'c5111111-1111-4111-8111-111111111111', 'c5111111-1111-4111-8111-111111111301', 'Propietario A'),
  ('c5222222-2222-4222-8222-222222222401', 'c5222222-2222-4222-8222-222222222222', 'c5222222-2222-4222-8222-222222222301', 'Propietario B');

select is(
  (select status::text from public.vehicles where id = 'c5111111-1111-4111-8111-111111111301'),
  'consigned',
  'el vehículo recibido queda consignado antes de la venta'
);

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.sub', 'c5111111-1111-4111-8111-111111111110', true);
set local role service_role;

-- Venta de la unidad consignada.
select lives_ok(
  $$select public.create_sale_order_with_initial_payment(
    'c5111111-1111-4111-8111-111111111111',
    'c5111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-CONS-01","customer_id":"c5111111-1111-4111-8111-111111111201","vehicle_id":"c5111111-1111-4111-8111-111111111301","sale_price":1000000,"sale_currency":"DOP","subtotal":847457.63,"itbis":152542.37,"total":1000000,"down_payment":0,"financed_amount":1000000,"sale_type":"financed"}'::jsonb,
    null, null, null, null
  )$$,
  'un vehículo consignado con consignación vigente se puede vender'
);

reset role;
select is(
  (select status::text from public.vehicles where id = 'c5111111-1111-4111-8111-111111111301'),
  'reserved',
  'la orden reserva la unidad consignada'
);
select is(
  (select status::text from public.consignments where id = 'c5111111-1111-4111-8111-111111111401'),
  'in',
  'la consignación sigue vigente mientras la orden está abierta: la propiedad no cambia'
);

-- Doble intento.
set local role service_role;
select throws_ok(
  $$select public.create_sale_order_with_initial_payment(
    'c5111111-1111-4111-8111-111111111111',
    'c5111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-CONS-02","customer_id":"c5111111-1111-4111-8111-111111111201","vehicle_id":"c5111111-1111-4111-8111-111111111301","sale_price":1000000,"sale_currency":"DOP","subtotal":847457.63,"itbis":152542.37,"total":1000000,"down_payment":0,"financed_amount":1000000,"sale_type":"financed"}'::jsonb,
    null, null, null, null
  )$$,
  '23514', 'El vehículo ya tiene una orden de venta abierta',
  'un segundo intento de venta sobre la misma unidad se rechaza'
);
reset role;
select is(
  (select count(*) from public.sale_orders where vehicle_id = 'c5111111-1111-4111-8111-111111111301'),
  1::bigint,
  'el intento rechazado no deja una segunda orden'
);

select throws_ok(
  $$update public.consignments set status = 'returned' where id = 'c5111111-1111-4111-8111-111111111401'$$,
  '23514', null,
  'no se devuelve al propietario una unidad con orden abierta'
);

-- Cancelación: la unidad vuelve a consignación, no a inventario propio.
set local role service_role;
select lives_ok(
  $$select public.cancel_sale_order_with_initial_payment(
    'c5111111-1111-4111-8111-111111111111',
    'c5111111-1111-4111-8111-111111111110',
    (select id from public.sale_orders where order_no = 'OV-CONS-01' and dealer_id = 'c5111111-1111-4111-8111-111111111111')
  )$$,
  'la orden de una unidad consignada se puede cancelar'
);
reset role;
select is(
  (select status::text from public.vehicles where id = 'c5111111-1111-4111-8111-111111111301'),
  'consigned',
  'al cancelar, la unidad vuelve a consignada y no a disponible'
);
select is(
  (select status::text from public.consignments where id = 'c5111111-1111-4111-8111-111111111401'),
  'in',
  'al cancelar, la consignación sigue vigente'
);

-- Nueva orden y facturación (simulada: la emisión marca orden y vehículo).
set local role service_role;
select lives_ok(
  $$select public.create_sale_order_with_initial_payment(
    'c5111111-1111-4111-8111-111111111111',
    'c5111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-CONS-03","customer_id":"c5111111-1111-4111-8111-111111111201","vehicle_id":"c5111111-1111-4111-8111-111111111301","sale_price":1000000,"sale_currency":"DOP","subtotal":847457.63,"itbis":152542.37,"total":1000000,"down_payment":0,"financed_amount":1000000,"sale_type":"financed"}'::jsonb,
    null, null, null, null
  )$$,
  'tras cancelar, la unidad consignada se puede vender de nuevo'
);
reset role;

with inserted as (
  insert into public.documents (dealer_id, sale_order_id, name, sale_document_code, review_status, is_external_evidence)
  values
    ('c5111111-1111-4111-8111-111111111111', (select id from public.sale_orders where dealer_id = 'c5111111-1111-4111-8111-111111111111' and order_no = 'OV-CONS-03'), 'Synthetic test document', 'test_confirm', 'accepted', false),
    ('c5111111-1111-4111-8111-111111111111', (select id from public.sale_orders where dealer_id = 'c5111111-1111-4111-8111-111111111111' and order_no = 'OV-CONS-03'), 'Synthetic test document', 'test_invoice', 'accepted', false),
    ('c5111111-1111-4111-8111-111111111111', (select id from public.sale_orders where dealer_id = 'c5111111-1111-4111-8111-111111111111' and order_no = 'OV-CONS-03'), 'Synthetic test document', 'test_delivery', 'accepted', false),
    ('c5111111-1111-4111-8111-111111111111', (select id from public.sale_orders where dealer_id = 'c5111111-1111-4111-8111-111111111111' and order_no = 'OV-CONS-03'), 'Synthetic bank approval', 'evidencia_aprobacion_bancaria', 'accepted', true),
    ('c5111111-1111-4111-8111-111111111111', (select id from public.sale_orders where dealer_id = 'c5111111-1111-4111-8111-111111111111' and order_no = 'OV-CONS-03'), 'Synthetic deposit receipt', 'evidencia_comprobante_deposito', 'accepted', true)
  returning id, dealer_id, sale_order_id, sale_document_code
)
insert into public.sale_document_compliance (dealer_id, sale_order_id, document_code, status, review_status, signed_document_id)
select dealer_id, sale_order_id, sale_document_code, 'accepted', 'accepted', id from inserted;
insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name, order_id)
values (
  'c5111111-1111-4111-8111-111111111406',
  'c5111111-1111-4111-8111-111111111111',
  'INV-CONS-03',
  'B02',
  'B0200000001',
  'Comprador de prueba',
  (select id from public.sale_orders where dealer_id = 'c5111111-1111-4111-8111-111111111111' and order_no = 'OV-CONS-03')
);
update public.sale_orders set status = 'invoiced' where order_no = 'OV-CONS-03' and dealer_id = 'c5111111-1111-4111-8111-111111111111';
update public.vehicles set status = 'sold' where id = 'c5111111-1111-4111-8111-111111111301';
select is(
  (select status::text from public.consignments where id = 'c5111111-1111-4111-8111-111111111401'),
  'sold',
  'al venderse la unidad, la consignación pasa a vendida'
);

-- Unidad vendida.
set local role service_role;
select throws_ok(
  $$select public.create_sale_order_with_initial_payment(
    'c5111111-1111-4111-8111-111111111111',
    'c5111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-CONS-04","customer_id":"c5111111-1111-4111-8111-111111111201","vehicle_id":"c5111111-1111-4111-8111-111111111301","sale_price":1000000,"sale_currency":"DOP","subtotal":847457.63,"itbis":152542.37,"total":1000000,"down_payment":0,"financed_amount":1000000,"sale_type":"financed"}'::jsonb,
    null, null, null, null
  )$$,
  '23514', 'El vehículo no está disponible para venta',
  'una unidad consignada ya vendida no se vende otra vez'
);
reset role;

-- Una venta facturada no se revierte cambiando directamente el estado de la orden.
select throws_ok(
  $$update public.sale_orders set status = 'cancelled' where order_no = 'OV-CONS-03' and dealer_id = 'c5111111-1111-4111-8111-111111111111'$$,
  '23514', 'Una venta con factura emitida no se puede cancelar cambiando su estado.',
  'una venta facturada requiere una reversión autorizada'
);
select is(
  (select status::text from public.vehicles where id = 'c5111111-1111-4111-8111-111111111301'),
  'sold',
  'una venta facturada conserva la unidad como vendida'
);
select is(
  (select status::text from public.consignments where id = 'c5111111-1111-4111-8111-111111111401'),
  'sold',
  'la consignación sigue vendida mientras la factura no se revierta'
);

-- Consignado sin consignación registrada.
set local role service_role;
select throws_ok(
  $$select public.create_sale_order_with_initial_payment(
    'c5111111-1111-4111-8111-111111111111',
    'c5111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-CONS-05","customer_id":"c5111111-1111-4111-8111-111111111201","vehicle_id":"c5111111-1111-4111-8111-111111111303","sale_price":700000,"sale_currency":"DOP","subtotal":593220.34,"itbis":106779.66,"total":700000,"down_payment":0,"financed_amount":700000,"sale_type":"financed"}'::jsonb,
    null, null, null, null
  )$$,
  '23514', 'El vehículo consignado no tiene una consignación vigente',
  'un vehículo marcado consignado sin consignación vigente no se vende'
);

-- Aislamiento entre dealers.
select throws_ok(
  $$select public.create_sale_order_with_initial_payment(
    'c5111111-1111-4111-8111-111111111111',
    'c5111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-CONS-06","customer_id":"c5111111-1111-4111-8111-111111111201","vehicle_id":"c5222222-2222-4222-8222-222222222301","sale_price":800000,"sale_currency":"DOP","subtotal":677966.10,"itbis":122033.90,"total":800000,"down_payment":0,"financed_amount":800000,"sale_type":"financed"}'::jsonb,
    null, null, null, null
  )$$,
  '23514', 'El vehículo no está disponible para venta',
  'un dealer no puede vender la unidad consignada de otro dealer'
);
select throws_ok(
  $$select public.create_sale_order_with_initial_payment(
    'c5222222-2222-4222-8222-222222222222',
    'c5111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-CONS-07","customer_id":"c5111111-1111-4111-8111-111111111201","vehicle_id":"c5222222-2222-4222-8222-222222222301","sale_price":800000,"sale_currency":"DOP","subtotal":677966.10,"itbis":122033.90,"total":800000,"down_payment":0,"financed_amount":800000,"sale_type":"financed"}'::jsonb,
    null, null, null, null
  )$$,
  '42501', null,
  'un usuario no puede crear ventas a nombre de otro dealer'
);
reset role;
select is(
  (select status::text from public.vehicles where id = 'c5222222-2222-4222-8222-222222222301'),
  'consigned',
  'la unidad del otro dealer no cambia de estado'
);
select is(
  (select count(*) from public.sale_orders where vehicle_id = 'c5222222-2222-4222-8222-222222222301'),
  0::bigint,
  'no queda ninguna orden sobre la unidad del otro dealer'
);

-- El control de doble venta también cubre vehículos propios.
set local role service_role;
select lives_ok(
  $$select public.create_sale_order_with_initial_payment(
    'c5111111-1111-4111-8111-111111111111',
    'c5111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-CONS-08","customer_id":"c5111111-1111-4111-8111-111111111201","vehicle_id":"c5111111-1111-4111-8111-111111111302","sale_price":900000,"sale_currency":"DOP","subtotal":762711.86,"itbis":137288.14,"total":900000,"down_payment":0,"financed_amount":900000,"sale_type":"financed"}'::jsonb,
    null, null, null, null
  )$$,
  'un vehículo propio disponible se sigue vendiendo igual'
);
select throws_ok(
  $$select public.create_sale_order_with_initial_payment(
    'c5111111-1111-4111-8111-111111111111',
    'c5111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-CONS-09","customer_id":"c5111111-1111-4111-8111-111111111201","vehicle_id":"c5111111-1111-4111-8111-111111111302","sale_price":900000,"sale_currency":"DOP","subtotal":762711.86,"itbis":137288.14,"total":900000,"down_payment":0,"financed_amount":900000,"sale_type":"financed"}'::jsonb,
    null, null, null, null
  )$$,
  '23514', 'El vehículo ya tiene una orden de venta abierta',
  'un vehículo propio reservado por una orden abierta no admite otra orden'
);
reset role;

-- Un vehículo propio sí vuelve a disponible al cancelar.
set local role service_role;
select public.cancel_sale_order_with_initial_payment(
  'c5111111-1111-4111-8111-111111111111',
  'c5111111-1111-4111-8111-111111111110',
  (select id from public.sale_orders where order_no = 'OV-CONS-08' and dealer_id = 'c5111111-1111-4111-8111-111111111111')
);
reset role;
select is(
  (select status::text from public.vehicles where id = 'c5111111-1111-4111-8111-111111111302'),
  'available',
  'un vehículo propio vuelve a disponible al cancelar su orden'
);

select ok(
  not has_function_privilege('anon', 'public.preserve_consigned_vehicle_status()', 'execute')
    and not has_function_privilege('authenticated', 'public.sync_vehicle_status_to_consignment()', 'execute')
    and not has_function_privilege('anon', 'public.prevent_consignment_return_with_open_order()', 'execute'),
  'las funciones de los disparadores no son invocables por clientes'
);

select * from finish();
rollback;
