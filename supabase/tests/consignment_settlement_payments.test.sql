create extension if not exists pgtap with schema extensions;

begin;
select plan(50);

insert into public.dealers (id, name, slug, status) values
  ('ca111111-1111-4111-8111-111111111111', 'Settlement Payments Dealer A', 'settlement-payments-dealer-a', 'active'),
  ('ca222222-2222-4222-8222-222222222222', 'Settlement Payments Dealer B', 'settlement-payments-dealer-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'ca111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'pay-sales-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Pay Sales A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'ca111111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'pay-finance-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Pay Finance A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'ca222222-2222-4222-8222-222222222220', 'authenticated', 'authenticated', 'pay-finance-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Pay Finance B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'ca111111-1111-4111-8111-111111111111', role = 'sales' where id = 'ca111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'ca111111-1111-4111-8111-111111111111', role = 'finance' where id = 'ca111111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'ca222222-2222-4222-8222-222222222222', role = 'finance' where id = 'ca222222-2222-4222-8222-222222222220';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.sale_document_policies (id, dealer_id, modality, version)
values ('ca111111-1111-4111-8111-111111111405', 'ca111111-1111-4111-8111-111111111111', 'bank', 1);
insert into public.sale_document_policy_requirements (dealer_id, policy_id, stage, document_code)
values
  ('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111405', 'before_confirm', 'test_confirm'),
  ('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111405', 'before_invoice', 'test_invoice'),
  ('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111405', 'before_delivery', 'test_delivery');
select public.approve_sale_document_policy('ca111111-1111-4111-8111-111111111405', 'ca111111-1111-4111-8111-111111111110', 'Aprobador sintético', 'test://consignment-settlement-payments');
select public.activate_sale_document_policy('ca111111-1111-4111-8111-111111111405', 'ca111111-1111-4111-8111-111111111110');

insert into public.customers (id, dealer_id, full_name)
values ('ca111111-1111-4111-8111-111111111201', 'ca111111-1111-4111-8111-111111111111', 'Comprador de prueba');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status, source, list_price, list_currency)
values ('ca111111-1111-4111-8111-111111111301', 'ca111111-1111-4111-8111-111111111111', 'PY-001', 'PAYSETTLEVIN000001', 'Toyota', 'Corolla', 'available', 'consignment', 1000000, 'DOP');

insert into public.consignments (id, dealer_id, vehicle_id, owner_name, commission_rate)
values ('ca111111-1111-4111-8111-111111111401', 'ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111301', 'Propietario A', 5);

insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, open_at) values
  ('ca111111-1111-4111-8111-111111111501', 'ca111111-1111-4111-8111-111111111111', 'Caja DOP', 'DOP', 2000000, 2000000, now()),
  ('ca111111-1111-4111-8111-111111111502', 'ca111111-1111-4111-8111-111111111111', 'Caja USD', 'USD', 50000, 50000, now()),
  ('ca111111-1111-4111-8111-111111111504', 'ca111111-1111-4111-8111-111111111111', 'Caja de devolución DOP', 'DOP', 1000, 1000, now()),
  ('ca222222-2222-4222-8222-222222222501', 'ca222222-2222-4222-8222-222222222222', 'Caja B', 'DOP', 100000, 100000, now());
insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, open_at, closed_at)
values ('ca111111-1111-4111-8111-111111111503', 'ca111111-1111-4111-8111-111111111111', 'Caja cerrada', 'DOP', 1000, 1000, now() - interval '2 days', now() - interval '1 day');
insert into public.bank_accounts (id, dealer_id, name, currency, balance) values
  ('ca111111-1111-4111-8111-111111111601', 'ca111111-1111-4111-8111-111111111111', 'Banco DOP', 'DOP', 5000000);

-- Venta facturada y liquidación calculada (1,000,000 − 5 % = 950,000).
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select public.create_sale_order_with_initial_payment(
  'ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111110',
  '{"order_no":"OV-PAY-01","customer_id":"ca111111-1111-4111-8111-111111111201","vehicle_id":"ca111111-1111-4111-8111-111111111301","sale_price":1000000,"sale_currency":"DOP","subtotal":847457.63,"itbis":152542.37,"total":1000000,"down_payment":0,"financed_amount":1000000,"sale_type":"financed"}'::jsonb,
  null, null, null, null);
reset role;
with inserted as (
  insert into public.documents (dealer_id, sale_order_id, name, sale_document_code, review_status)
  select 'ca111111-1111-4111-8111-111111111111', o.id, 'Synthetic test document', code, 'accepted'
  from public.sale_orders o
  cross join (values ('test_confirm'), ('test_invoice'), ('test_delivery')) as required(code)
  where o.order_no = 'OV-PAY-01'
  returning id, dealer_id, sale_order_id, sale_document_code
)
insert into public.sale_document_compliance (dealer_id, sale_order_id, document_code, status, review_status, signed_document_id)
select dealer_id, sale_order_id, sale_document_code, 'accepted', 'accepted', id from inserted;
update public.sale_orders set status = 'confirmed' where order_no = 'OV-PAY-01';
update public.vehicles set status = 'sold' where id = 'ca111111-1111-4111-8111-111111111301';
set local role service_role;
select set_config('t.sid', public.create_consignment_settlement(
  'ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120',
  (select id from public.sale_orders where order_no = 'OV-PAY-01'))::text, false);
reset role;

select ok(
  not has_function_privilege('authenticated', 'public.pay_consignment_settlement(uuid, uuid, uuid, uuid, numeric, date, text, uuid, uuid, text, numeric)', 'execute'),
  'los usuarios autenticados no registran pagos directamente'
);
select is(
  (select owner_amount from public.consignment_settlements where id = current_setting('t.sid')::uuid),
  950000.00::numeric,
  'la liquidación de partida es de 950,000'
);

set local role service_role;
select throws_ok(
  $$select public.pay_consignment_settlement('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111110', 'ca111111-1111-4111-8111-111111111701', current_setting('t.sid')::uuid, 100, (now() at time zone 'America/Santo_Domingo')::date, 'cash', 'ca111111-1111-4111-8111-111111111501', null, null)$$,
  '42501', null, 'un vendedor no puede pagar al propietario'
);

-- Pago parcial en efectivo.
select lives_ok(
  $$select public.pay_consignment_settlement('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111701', current_setting('t.sid')::uuid, 400000, (now() at time zone 'America/Santo_Domingo')::date, 'cash', 'ca111111-1111-4111-8111-111111111501', null, 'Adelanto')$$,
  'finanzas registra un pago parcial en efectivo'
);
reset role;

select is(
  (select status from public.consignment_settlements where id = current_setting('t.sid')::uuid),
  'open',
  'con un pago parcial la liquidación sigue abierta'
);
select is(
  (select amount::text || '/' || method || '/' || status from public.consignment_settlement_payments where id = 'ca111111-1111-4111-8111-111111111701'),
  '400000.00/cash/active',
  'el pago queda guardado con su importe, medio y estado'
);
select is(
  (select type || '/' || counterparty || '/' || category || '/' || amount::text from public.transactions where id = (select transaction_id from public.consignment_settlement_payments where id = 'ca111111-1111-4111-8111-111111111701')),
  'expense/Propietario A/Consignaciones/400000.00',
  'el pago genera la salida de caja a nombre del propietario'
);
select is(
  (select balance from public.cash_boxes where id = 'ca111111-1111-4111-8111-111111111501'),
  1600000.00::numeric,
  'la caja baja por el pago'
);

-- Reintento idéntico y con datos distintos.
set local role service_role;
select is(
  public.pay_consignment_settlement('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111701', current_setting('t.sid')::uuid, 400000, (now() at time zone 'America/Santo_Domingo')::date, 'cash', 'ca111111-1111-4111-8111-111111111501', null, 'Adelanto'),
  'ca111111-1111-4111-8111-111111111701'::uuid,
  'repetir el mismo pago devuelve el ya registrado'
);
select throws_ok(
  $$select public.pay_consignment_settlement('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111701', current_setting('t.sid')::uuid, 1, (now() at time zone 'America/Santo_Domingo')::date, 'cash', 'ca111111-1111-4111-8111-111111111501', null, null)$$,
  '23505', null, 'la misma clave con otro importe se rechaza'
);
reset role;
select is(
  (select count(*)::int from public.consignment_settlement_payments where settlement_id = current_setting('t.sid')::uuid),
  1,
  'el reintento no duplica el pago'
);
select is(
  (select count(*)::int from public.transactions where dealer_id = 'ca111111-1111-4111-8111-111111111111' and category = 'Consignaciones'),
  1,
  'el reintento no duplica el movimiento de caja'
);

-- Validaciones.
set local role service_role;
select throws_ok(
  $$select public.pay_consignment_settlement('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111702', current_setting('t.sid')::uuid, 550000.01, (now() at time zone 'America/Santo_Domingo')::date, 'cash', 'ca111111-1111-4111-8111-111111111501', null, null)$$,
  '23514', 'El pago excede el saldo pendiente con el propietario', 'no se paga más de lo pendiente'
);
select throws_ok(
  $$select public.pay_consignment_settlement('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111702', current_setting('t.sid')::uuid, 100, (now() at time zone 'America/Santo_Domingo')::date, 'cash', 'ca111111-1111-4111-8111-111111111502', null, null)$$,
  '23514', 'La moneda de la caja no coincide con la liquidación', 'la caja debe ser de la misma moneda'
);
select throws_ok(
  $$select public.pay_consignment_settlement('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111702', current_setting('t.sid')::uuid, 100, (now() at time zone 'America/Santo_Domingo')::date, 'cash', 'ca111111-1111-4111-8111-111111111503', null, null)$$,
  '23514', 'La caja seleccionada no está abierta', 'no se paga desde una caja cerrada'
);
select throws_ok(
  $$select public.pay_consignment_settlement('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111702', current_setting('t.sid')::uuid, 100, (now() at time zone 'America/Santo_Domingo')::date, 'cash', 'ca222222-2222-4222-8222-222222222501', null, null)$$,
  'P0002', 'La caja no pertenece a este concesionario', 'no se paga con la caja de otro concesionario'
);
select throws_ok(
  $$select public.pay_consignment_settlement('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111702', current_setting('t.sid')::uuid, 100, (now() at time zone 'America/Santo_Domingo')::date, 'cash', 'ca111111-1111-4111-8111-111111111501', 'ca111111-1111-4111-8111-111111111601', null)$$,
  '22023', null, 'el efectivo no admite una cuenta bancaria a la vez'
);
select throws_ok(
  $$select public.pay_consignment_settlement('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111702', current_setting('t.sid')::uuid, 100, (now() at time zone 'America/Santo_Domingo')::date + 1, 'transfer', null, 'ca111111-1111-4111-8111-111111111601', null)$$,
  '23514', 'La fecha del pago no puede ser futura', 'la fecha del pago no puede ser futura'
);
select throws_ok(
  $$select public.pay_consignment_settlement('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111702', current_setting('t.sid')::uuid, 100.005, (now() at time zone 'America/Santo_Domingo')::date, 'transfer', null, 'ca111111-1111-4111-8111-111111111601', null)$$,
  '22023', null, 'el importe no admite más de dos decimales'
);

-- Pago del saldo restante por transferencia: cierra la liquidación.
select lives_ok(
  $$select public.pay_consignment_settlement('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111703', current_setting('t.sid')::uuid, 550000, (now() at time zone 'America/Santo_Domingo')::date, 'transfer', null, 'ca111111-1111-4111-8111-111111111601', 'Saldo')$$,
  'el pago del saldo restante por transferencia se registra'
);
reset role;
select is(
  (select status from public.consignment_settlements where id = current_setting('t.sid')::uuid),
  'paid',
  'al llegar a saldo cero la liquidación queda pagada'
);
set local role service_role;
select throws_ok(
  $$select public.pay_consignment_settlement('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111704', current_setting('t.sid')::uuid, 1, (now() at time zone 'America/Santo_Domingo')::date, 'transfer', null, 'ca111111-1111-4111-8111-111111111601', null)$$,
  '23514', 'La liquidación no está abierta para pagos', 'una liquidación pagada no recibe más pagos'
);

-- Mientras haya pagos activos no se anula la liquidación ni se revierte la venta.
select throws_ok(
  $$select public.void_consignment_settlement('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', current_setting('t.sid')::uuid, 'Error de cálculo')$$,
  '23514', 'Solo se anula una liquidación abierta', 'una liquidación pagada no se anula'
);
reset role;
select throws_ok(
  $$update public.vehicles set status = 'consigned' where id = 'ca111111-1111-4111-8111-111111111301'$$,
  '23514', 'La liquidación ya tiene pagos al propietario; anúlalos antes de revertir la venta',
  'no se revierte la venta mientras el propietario tenga pagos activos'
);

-- Anulación de un pago.
set local role service_role;
select throws_ok(
  $$select public.void_consignment_settlement_payment('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111703', 'no', null)$$,
  '22023', null, 'anular un pago exige un motivo de al menos cinco caracteres'
);
select throws_ok(
  $$select public.void_consignment_settlement_payment('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111110', 'ca111111-1111-4111-8111-111111111703', 'Transferencia devuelta', null)$$,
  '42501', null, 'un vendedor no anula pagos'
);
select lives_ok(
  $$select public.void_consignment_settlement_payment('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111703', 'Transferencia devuelta', null)$$,
  'finanzas anula el pago de la transferencia'
);
select throws_ok(
  $$select public.void_consignment_settlement_payment('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111703', 'Transferencia devuelta', null)$$,
  '23514', 'El pago ya está anulado', 'un pago anulado no se anula dos veces'
);
reset role;
select is(
  (select status from public.consignment_settlements where id = current_setting('t.sid')::uuid),
  'open',
  'anular un pago reabre la liquidación cerrada'
);
select is(
  (select p.status || '/' || t.record_status from public.consignment_settlement_payments p join public.transactions t on t.id = p.transaction_id where p.id = 'ca111111-1111-4111-8111-111111111703'),
  'void/voided',
  'el pago anulado reversa también su movimiento de banco'
);

-- El saldo vuelve a estar pendiente y se puede pagar de nuevo.
set local role service_role;
select lives_ok(
  $$select public.pay_consignment_settlement('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111705', current_setting('t.sid')::uuid, 550000, (now() at time zone 'America/Santo_Domingo')::date, 'check', null, 'ca111111-1111-4111-8111-111111111601', null)$$,
  'tras anular, el saldo se paga con un pago nuevo (cheque)'
);
reset role;
select is(
  (select coalesce(sum(amount), 0) from public.consignment_settlement_payments where settlement_id = current_setting('t.sid')::uuid and status = 'active'),
  950000.00::numeric,
  'lo pagado activo suma exactamente el saldo del propietario'
);

-- Datos inmutables.
select throws_ok(
  $$update public.consignment_settlement_payments set amount = 1 where id = 'ca111111-1111-4111-8111-111111111701'$$,
  '42501', 'Los datos del pago no se pueden modificar', 'el importe de un pago no se edita'
);
select throws_ok(
  $$delete from public.consignment_settlement_payments where id = 'ca111111-1111-4111-8111-111111111701'$$,
  '42501', 'Los pagos al propietario no se eliminan; se anulan', 'un pago no se elimina'
);

-- Lectura por rol y dealer.
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"ca111111-1111-4111-8111-111111111120"}', true);
select set_config('request.jwt.claim.sub', 'ca111111-1111-4111-8111-111111111120', true);
set local role authenticated;
select is((select count(*)::int from public.consignment_settlement_payments), 3, 'finanzas del dealer ve todos sus pagos, también los anulados');
reset role;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"ca222222-2222-4222-8222-222222222220"}', true);
select set_config('request.jwt.claim.sub', 'ca222222-2222-4222-8222-222222222220', true);
set local role authenticated;
select is((select count(*)::int from public.consignment_settlement_payments), 0, 'otro concesionario no ve los pagos');
reset role;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"ca111111-1111-4111-8111-111111111110"}', true);
select set_config('request.jwt.claim.sub', 'ca111111-1111-4111-8111-111111111110', true);
set local role authenticated;
select is((select count(*)::int from public.consignment_settlement_payments), 0, 'un vendedor no ve los pagos al propietario');
reset role;

-- Anular la liquidación solo es posible sin pagos activos.
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select throws_ok(
  $$select public.void_consignment_settlement('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', current_setting('t.sid')::uuid, 'Error de cálculo')$$,
  '23514', 'Solo se anula una liquidación abierta', 'la liquidación con el saldo pagado no se anula'
);
select lives_ok(
  $$select public.void_consignment_settlement_payment('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111705', 'Cheque devuelto', null)$$,
  'se anula el cheque'
);
select public.close_cash_box('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111501', 1600000, 'Cierre previo a reversa');
select throws_ok(
  $$select public.void_consignment_settlement_payment('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111701', 'Efectivo devuelto', null)$$,
  '23514', 'Selecciona una caja abierta de la misma moneda para registrar la reversa', 'una caja cerrada exige una caja de destino abierta'
);
select throws_ok(
  $$select public.void_consignment_settlement_payment('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111701', 'Efectivo devuelto', 'ca111111-1111-4111-8111-111111111502')$$,
  '23514', 'La caja de reversa debe usar la misma moneda del pago', 'la caja de reversa debe coincidir en moneda'
);
select throws_ok(
  $$select public.void_consignment_settlement_payment('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111701', 'Efectivo devuelto', 'ca222222-2222-4222-8222-222222222501')$$,
  'P0002', 'La caja de reversa no pertenece a este concesionario', 'no se compensa en la caja de otro concesionario'
);
select lives_ok(
  $$select public.void_consignment_settlement_payment('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111701', 'Efectivo devuelto', 'ca111111-1111-4111-8111-111111111504')$$,
  'se anula el adelanto en efectivo'
);
select throws_ok(
  $$select public.void_transaction('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', (select transaction_id from public.consignment_settlement_payments where id = 'ca111111-1111-4111-8111-111111111701'), 'Anulación posterior')$$,
  '23514', 'El movimiento ya tiene una reversa compensatoria', 'el movimiento compensado no se anula dos veces tras reabrir su caja'
);
reset role;
select is(
  (select balance from public.cash_boxes where id = 'ca111111-1111-4111-8111-111111111501'),
  1600000.00::numeric,
  'la reversa no altera el saldo contado al cerrar la caja original'
);
select is(
  (select p.status || '/' || original.record_status || '/' || reversal.type || '/' || reversal.cash_box_id::text || '/' || reversal.amount::text
   from public.consignment_settlement_payments p
   join public.transactions original on original.id = p.transaction_id
   join public.transactions reversal on reversal.id = p.reversal_transaction_id
   where p.id = 'ca111111-1111-4111-8111-111111111701'),
  'void/active/income/ca111111-1111-4111-8111-111111111504/400000.00',
  'la anulación conserva el egreso cerrado y lo vincula a un ingreso compensatorio'
);
select is(
  (select balance from public.cash_boxes where id = 'ca111111-1111-4111-8111-111111111504'),
  401000.00::numeric,
  'el ingreso compensatorio se registra en la caja abierta seleccionada'
);
select is(
  (select a.expected_balance::text || '/' || a.counted_balance::text
   from public.cash_box_audits a
   where a.cash_box_id = 'ca111111-1111-4111-8111-111111111501'),
  '1600000.00/1600000.00',
  'el arqueo de cierre original queda intacto'
);
set local role service_role;
select lives_ok(
  $$select public.void_consignment_settlement('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', current_setting('t.sid')::uuid, 'Error de cálculo')$$,
  'sin pagos activos la liquidación se anula con motivo'
);
select throws_ok(
  $$select public.pay_consignment_settlement('ca111111-1111-4111-8111-111111111111', 'ca111111-1111-4111-8111-111111111120', 'ca111111-1111-4111-8111-111111111706', current_setting('t.sid')::uuid, 1, (now() at time zone 'America/Santo_Domingo')::date, 'transfer', null, 'ca111111-1111-4111-8111-111111111601', null)$$,
  '23514', 'La liquidación no está abierta para pagos', 'una liquidación anulada no recibe pagos'
);
reset role;

select * from finish();
rollback;
