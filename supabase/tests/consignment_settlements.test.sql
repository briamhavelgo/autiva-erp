create extension if not exists pgtap with schema extensions;

begin;
select plan(29);

insert into public.dealers (id, name, slug, status) values
  ('c9111111-1111-4111-8111-111111111111', 'Consignment Settlement Dealer A', 'consignment-settlement-dealer-a', 'active'),
  ('c9222222-2222-4222-8222-222222222222', 'Consignment Settlement Dealer B', 'consignment-settlement-dealer-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'c9111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'settlement-sales-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Settlement Sales A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c9111111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'settlement-finance-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Settlement Finance A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c9222222-2222-4222-8222-222222222220', 'authenticated', 'authenticated', 'settlement-finance-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Settlement Finance B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c9111111-1111-4111-8111-111111111111', role = 'sales' where id = 'c9111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'c9111111-1111-4111-8111-111111111111', role = 'finance' where id = 'c9111111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'c9222222-2222-4222-8222-222222222222', role = 'finance' where id = 'c9222222-2222-4222-8222-222222222220';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.sale_document_policies (id, dealer_id, modality, version)
values ('c9111111-1111-4111-8111-111111111501', 'c9111111-1111-4111-8111-111111111111', 'bank', 1);
insert into public.sale_document_policy_requirements (dealer_id, policy_id, stage, document_code)
values
  ('c9111111-1111-4111-8111-111111111111', 'c9111111-1111-4111-8111-111111111501', 'before_confirm', 'test_confirm'),
  ('c9111111-1111-4111-8111-111111111111', 'c9111111-1111-4111-8111-111111111501', 'before_invoice', 'test_invoice'),
  ('c9111111-1111-4111-8111-111111111111', 'c9111111-1111-4111-8111-111111111501', 'before_delivery', 'test_delivery');
select public.approve_sale_document_policy('c9111111-1111-4111-8111-111111111501', 'c9111111-1111-4111-8111-111111111110', 'Aprobador sintético', 'test://consignment-settlement');
select public.activate_sale_document_policy('c9111111-1111-4111-8111-111111111501', 'c9111111-1111-4111-8111-111111111110');

insert into public.customers (id, dealer_id, full_name)
values ('c9111111-1111-4111-8111-111111111201', 'c9111111-1111-4111-8111-111111111111', 'Comprador de prueba');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status, source, list_price, list_currency) values
  ('c9111111-1111-4111-8111-111111111301', 'c9111111-1111-4111-8111-111111111111', 'ST-001', 'SETTLEMENTVIN00001', 'Toyota', 'Corolla', 'available', 'consignment', 1000000, 'DOP'),
  ('c9111111-1111-4111-8111-111111111302', 'c9111111-1111-4111-8111-111111111111', 'ST-002', 'SETTLEMENTVIN00002', 'Honda', 'Civic', 'available', 'purchase', 900000, 'DOP');

insert into public.consignments (id, dealer_id, vehicle_id, owner_name, commission_rate) values
  ('c9111111-1111-4111-8111-111111111401', 'c9111111-1111-4111-8111-111111111111', 'c9111111-1111-4111-8111-111111111301', 'Propietario A', 5);

-- Privilegios: solo el servidor ejecuta el RPC.
select ok(
  not has_function_privilege('authenticated', 'public.create_consignment_settlement(uuid, uuid, uuid)', 'execute'),
  'los usuarios autenticados no ejecutan el cálculo de liquidación'
);
select ok(
  has_function_privilege('service_role', 'public.create_consignment_settlement(uuid, uuid, uuid)', 'execute'),
  'el servidor sí ejecuta el cálculo de liquidación'
);

-- Órdenes: una de la unidad consignada y una de la unidad propia.
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

select lives_ok(
  $$select public.create_sale_order_with_initial_payment(
    'c9111111-1111-4111-8111-111111111111', 'c9111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-LIQ-01","customer_id":"c9111111-1111-4111-8111-111111111201","vehicle_id":"c9111111-1111-4111-8111-111111111301","sale_price":1000000,"sale_currency":"DOP","subtotal":847457.63,"itbis":152542.37,"total":1000000,"down_payment":0,"financed_amount":1000000,"sale_type":"financed"}'::jsonb,
    null, null, null, null)$$,
  'se crea la orden de la unidad consignada'
);
select lives_ok(
  $$select public.create_sale_order_with_initial_payment(
    'c9111111-1111-4111-8111-111111111111', 'c9111111-1111-4111-8111-111111111110',
    '{"order_no":"OV-LIQ-02","customer_id":"c9111111-1111-4111-8111-111111111201","vehicle_id":"c9111111-1111-4111-8111-111111111302","sale_price":900000,"sale_currency":"DOP","subtotal":762711.86,"itbis":137288.14,"total":900000,"down_payment":0,"financed_amount":900000,"sale_type":"financed"}'::jsonb,
    null, null, null, null)$$,
  'se crea la orden de la unidad propia'
);
reset role;

with inserted as (
  insert into public.documents (dealer_id, sale_order_id, name, sale_document_code, review_status)
  select 'c9111111-1111-4111-8111-111111111111', o.id, 'Synthetic test document', code, 'accepted'
  from public.sale_orders o
  cross join (values ('test_confirm'), ('test_invoice'), ('test_delivery')) as required(code)
  where o.order_no in ('OV-LIQ-01', 'OV-LIQ-02')
  returning id, dealer_id, sale_order_id, sale_document_code
)
insert into public.sale_document_compliance (dealer_id, sale_order_id, document_code, status, review_status, signed_document_id)
select dealer_id, sale_order_id, sale_document_code, 'accepted', 'accepted', id from inserted;

-- Rechazos antes de que la venta exista como tal.
set local role service_role;
select throws_ok(
  $$select public.create_consignment_settlement(
    'c9111111-1111-4111-8111-111111111111', 'c9111111-1111-4111-8111-111111111110',
    (select id from public.sale_orders where order_no = 'OV-LIQ-01'))$$,
  '42501', null,
  'un vendedor no puede liquidar al propietario'
);
select throws_ok(
  $$select public.create_consignment_settlement(
    'c9111111-1111-4111-8111-111111111111', 'c9111111-1111-4111-8111-111111111120',
    (select id from public.sale_orders where order_no = 'OV-LIQ-01'))$$,
  '23514', 'Solo se liquida una orden confirmada o facturada',
  'una orden en borrador no se liquida'
);
reset role;

update public.sale_orders set status = 'confirmed' where order_no in ('OV-LIQ-01', 'OV-LIQ-02');

set local role service_role;
select throws_ok(
  $$select public.create_consignment_settlement(
    'c9111111-1111-4111-8111-111111111111', 'c9111111-1111-4111-8111-111111111120',
    (select id from public.sale_orders where order_no = 'OV-LIQ-01'))$$,
  '23514', 'La consignación aún no figura como vendida; factura la orden antes de liquidar',
  'no se liquida mientras la consignación sigue vigente (sin factura)'
);
select throws_ok(
  $$select public.create_consignment_settlement(
    'c9111111-1111-4111-8111-111111111111', 'c9111111-1111-4111-8111-111111111120',
    (select id from public.sale_orders where order_no = 'OV-LIQ-02'))$$,
  '23514', 'La unidad de la orden no es una consignación',
  'la venta de una unidad propia no genera liquidación'
);
select throws_ok(
  $$select public.create_consignment_settlement(
    'c9222222-2222-4222-8222-222222222222', 'c9222222-2222-4222-8222-222222222220',
    (select id from public.sale_orders where order_no = 'OV-LIQ-01'))$$,
  'P0002', 'La orden de venta no existe para este concesionario',
  'otro concesionario no puede liquidar una orden ajena'
);
reset role;

-- La venta se factura: el vehículo pasa a vendido y la consignación lo sigue.
update public.vehicles set status = 'sold' where id = 'c9111111-1111-4111-8111-111111111301';
select is(
  (select status::text from public.consignments where id = 'c9111111-1111-4111-8111-111111111401'),
  'sold',
  'la consignación queda vendida cuando se factura la orden'
);

-- Cálculo: 1,000,000 − 5% = 950,000.
set local role service_role;
select lives_ok(
  $$select public.create_consignment_settlement(
    'c9111111-1111-4111-8111-111111111111', 'c9111111-1111-4111-8111-111111111120',
    (select id from public.sale_orders where order_no = 'OV-LIQ-01'))$$,
  'finanzas calcula la liquidación de la unidad vendida'
);
reset role;

select is(
  (select sale_amount::text || '/' || commission_amount::text || '/' || owner_amount::text from public.consignment_settlements where consignment_id = 'c9111111-1111-4111-8111-111111111401'),
  '1000000.00/50000.00/950000.00',
  'el ejemplo 1,000,000 − 50,000 = 950,000 cuadra'
);
select is(
  (select commission_rate::text || '/' || currency::text || '/' || status from public.consignment_settlements where consignment_id = 'c9111111-1111-4111-8111-111111111401'),
  '5.00/DOP/open',
  'la liquidación guarda la comisión %, la moneda y queda abierta'
);
select is(
  (select vehicle_id::text || '/' || sale_order_id::text from public.consignment_settlements where consignment_id = 'c9111111-1111-4111-8111-111111111401'),
  'c9111111-1111-4111-8111-111111111301/' || (select id::text from public.sale_orders where order_no = 'OV-LIQ-01'),
  'queda vinculada al vehículo y a la orden de venta'
);

-- Reintento: devuelve la misma liquidación sin duplicar.
set local role service_role;
select is(
  public.create_consignment_settlement(
    'c9111111-1111-4111-8111-111111111111', 'c9111111-1111-4111-8111-111111111120',
    (select id from public.sale_orders where order_no = 'OV-LIQ-01')),
  (select id from public.consignment_settlements where consignment_id = 'c9111111-1111-4111-8111-111111111401'),
  'repetir el cálculo devuelve la misma liquidación'
);
reset role;
select is(
  (select count(*)::int from public.consignment_settlements where consignment_id = 'c9111111-1111-4111-8111-111111111401'),
  1,
  'el reintento no duplica la liquidación'
);

-- Congelada: la comisión posterior no cambia lo calculado, y los importes no se editan.
update public.consignments set commission_rate = 20 where id = 'c9111111-1111-4111-8111-111111111401';
select is(
  (select owner_amount from public.consignment_settlements where consignment_id = 'c9111111-1111-4111-8111-111111111401'),
  950000.00::numeric,
  'cambiar la comisión después no altera la liquidación ya calculada'
);
select throws_ok(
  $$update public.consignment_settlements set owner_amount = 1 where consignment_id = 'c9111111-1111-4111-8111-111111111401'$$,
  '42501', 'Los importes y las referencias de la liquidación no se pueden modificar',
  'los importes de la liquidación no se editan'
);
select throws_ok(
  $$delete from public.consignment_settlements where consignment_id = 'c9111111-1111-4111-8111-111111111401'$$,
  '42501', 'Las liquidaciones de consignación no se eliminan',
  'la liquidación no se elimina'
);
select throws_ok(
  $$update public.consignment_settlements set void_reason = 'x' where consignment_id = 'c9111111-1111-4111-8111-111111111401'$$,
  '42501', 'La anulación solo se registra al cambiar el estado',
  'no se escribe un motivo de anulación sin cambiar el estado'
);

-- Permisos de lectura.
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c9111111-1111-4111-8111-111111111120"}', true);
select set_config('request.jwt.claim.sub', 'c9111111-1111-4111-8111-111111111120', true);
set local role authenticated;
select is((select count(*)::int from public.consignment_settlements), 1, 'finanzas del dealer consulta sus liquidaciones');
select throws_ok(
  $$insert into public.consignment_settlements (dealer_id, consignment_id, vehicle_id, sale_order_id, currency, sale_amount, commission_rate, commission_amount, owner_amount)
    values ('c9111111-1111-4111-8111-111111111111', 'c9111111-1111-4111-8111-111111111401', 'c9111111-1111-4111-8111-111111111301', (select id from public.sale_orders where order_no = 'OV-LIQ-02'), 'DOP', 10, 10, 1, 9)$$,
  '42501', null,
  'un usuario no inserta liquidaciones directamente'
);
reset role;

select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c9222222-2222-4222-8222-222222222220"}', true);
select set_config('request.jwt.claim.sub', 'c9222222-2222-4222-8222-222222222220', true);
set local role authenticated;
select is((select count(*)::int from public.consignment_settlements), 0, 'otro concesionario no ve las liquidaciones');
reset role;

select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c9111111-1111-4111-8111-111111111110"}', true);
select set_config('request.jwt.claim.sub', 'c9111111-1111-4111-8111-111111111110', true);
set local role authenticated;
select is((select count(*)::int from public.consignment_settlements), 0, 'un vendedor no ve lo que se paga al propietario');
reset role;

-- Venta revertida: la liquidación abierta se anula y la venta se puede volver a liquidar.
update public.vehicles set status = 'consigned' where id = 'c9111111-1111-4111-8111-111111111301';
select is(
  (select status || '/' || void_reason from public.consignment_settlements where consignment_id = 'c9111111-1111-4111-8111-111111111401'),
  'void/Venta revertida',
  'revertir la venta anula la liquidación abierta'
);

update public.vehicles set status = 'sold' where id = 'c9111111-1111-4111-8111-111111111301';
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select lives_ok(
  $$select public.create_consignment_settlement(
    'c9111111-1111-4111-8111-111111111111', 'c9111111-1111-4111-8111-111111111120',
    (select id from public.sale_orders where order_no = 'OV-LIQ-01'))$$,
  'tras revertir y volver a vender se calcula una liquidación nueva'
);
reset role;
select is(
  (select count(*)::int || '/' || count(*) filter (where status = 'open')::int from public.consignment_settlements where consignment_id = 'c9111111-1111-4111-8111-111111111401'),
  '2/1',
  'queda la anulada como historial y una sola abierta'
);
select is(
  (select commission_amount from public.consignment_settlements where consignment_id = 'c9111111-1111-4111-8111-111111111401' and status = 'open'),
  200000.00::numeric,
  'la liquidación nueva toma la comisión vigente en ese momento'
);

-- Transiciones directas: una liquidación abierta no salta a anulada desde pagada.
update public.consignment_settlements set status = 'paid' where status = 'open' and consignment_id = 'c9111111-1111-4111-8111-111111111401';
select throws_ok(
  $$update public.consignment_settlements set status = 'void', voided_at = now(), void_reason = 'x' where status = 'paid'$$,
  '42501', 'Transición de estado de liquidación inválida',
  'una liquidación pagada no se anula directamente'
);

select * from finish();
rollback;
