create extension if not exists pgtap with schema extensions;

-- CxP: una factura no se puede pagar dos veces. El pago individual con factura 606 solo se acepta desde la
-- cuenta por pagar propia de la factura y no supera el total del documento (pagos activos más retenciones).
begin;
select plan(31);

insert into public.dealers (id, name, slug, status) values
  ('d2c0d2c0-0000-4000-8000-000000000001', 'Pago único A', 'pago-unico-factura-a', 'active'),
  ('d2c0d2c0-0000-4000-8000-000000000002', 'Pago único B', 'pago-unico-factura-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'd2c0d2c0-0000-4000-8000-000000000010', 'authenticated', 'authenticated',
   'pago-unico-factura-a@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'd2c0d2c0-0000-4000-8000-000000000011', 'authenticated', 'authenticated',
   'pago-unico-factura-ventas@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Ventas A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'd2c0d2c0-0000-4000-8000-000000000012', 'authenticated', 'authenticated',
   'pago-unico-factura-b@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas B"}', now(), now());
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'd2c0d2c0-0000-4000-8000-000000000001', role = 'finance'
where id = 'd2c0d2c0-0000-4000-8000-000000000010';
update public.profiles set dealer_id = 'd2c0d2c0-0000-4000-8000-000000000001', role = 'sales'
where id = 'd2c0d2c0-0000-4000-8000-000000000011';
update public.profiles set dealer_id = 'd2c0d2c0-0000-4000-8000-000000000002', role = 'finance'
where id = 'd2c0d2c0-0000-4000-8000-000000000012';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.suppliers (id, dealer_id, name) values
  ('d2c0d2c0-0000-4000-8000-000000000301', 'd2c0d2c0-0000-4000-8000-000000000001', 'Proveedor pago único A'),
  ('d2c0d2c0-0000-4000-8000-000000000302', 'd2c0d2c0-0000-4000-8000-000000000002', 'Proveedor pago único B');

-- Facturas 401 y 402: con forma de pago, el INSERT crea su propia cuenta por pagar (por el total).
-- Factura 403: sin forma de pago (camino anterior del 606), no tiene cuenta por pagar propia. Total 800.
insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_goods, source_file_path,
  source_mime, currency, exchange_rate, default_payment_form, created_by, payment_mode
) values
  ('d2c0d2c0-0000-4000-8000-000000000401', 'd2c0d2c0-0000-4000-8000-000000000001',
   'd2c0d2c0-0000-4000-8000-000000000301', 'Proveedor pago único A', 1, 'enc-pago-unico-factura', 'hash-pago-unico-factura',
   'B0100000701', '2026-11-01', 2, 1000,
   'd2c0d2c0-0000-4000-8000-000000000001/606/factura-401.pdf', 'application/pdf', 'DOP', 1, 4,
   'd2c0d2c0-0000-4000-8000-000000000010', 'credit'),
  ('d2c0d2c0-0000-4000-8000-000000000402', 'd2c0d2c0-0000-4000-8000-000000000001',
   'd2c0d2c0-0000-4000-8000-000000000301', 'Proveedor pago único A', 1, 'enc-pago-unico-factura', 'hash-pago-unico-factura',
   'B0100000702', '2026-11-01', 2, 500,
   'd2c0d2c0-0000-4000-8000-000000000001/606/factura-402.pdf', 'application/pdf', 'DOP', 1, 4,
   'd2c0d2c0-0000-4000-8000-000000000010', 'credit');

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_goods, source_file_path,
  source_mime, currency, exchange_rate, default_payment_form, created_by
) values
  ('d2c0d2c0-0000-4000-8000-000000000403', 'd2c0d2c0-0000-4000-8000-000000000001',
   'd2c0d2c0-0000-4000-8000-000000000301', 'Proveedor pago único A', 1, 'enc-pago-unico-factura', 'hash-pago-unico-factura',
   'B0100000703', '2026-11-01', 2, 800,
   'd2c0d2c0-0000-4000-8000-000000000001/606/factura-403.pdf', 'application/pdf', 'DOP', 1, 4,
   'd2c0d2c0-0000-4000-8000-000000000010'),
  ('d2c0d2c0-0000-4000-8000-000000000501', 'd2c0d2c0-0000-4000-8000-000000000002',
   'd2c0d2c0-0000-4000-8000-000000000302', 'Proveedor pago único B', 1, 'enc-pago-unico-factura-b', 'hash-pago-unico-factura-b',
   'B0100000704', '2026-11-01', 2, 100,
   'd2c0d2c0-0000-4000-8000-000000000002/606/factura-501.pdf', 'application/pdf', 'DOP', 1, 4,
   'd2c0d2c0-0000-4000-8000-000000000012');

-- Cuentas por pagar manuales (sin factura enlazada): M1 y M2 del dealer A, PB del dealer B.
insert into public.payables (id, dealer_id, supplier_id, description, amount, currency, status) values
  ('d2c0d2c0-0000-4000-8000-000000000311', 'd2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000301', 'CxP manual 1', 1000, 'DOP', 'open'),
  ('d2c0d2c0-0000-4000-8000-000000000312', 'd2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000301', 'CxP manual 2', 1000, 'DOP', 'open'),
  ('d2c0d2c0-0000-4000-8000-000000000321', 'd2c0d2c0-0000-4000-8000-000000000002', 'd2c0d2c0-0000-4000-8000-000000000302', 'CxP manual dealer B', 100, 'DOP', 'open');

select is(
  (select count(*) from public.payables where supplier_tax_document_id in ('d2c0d2c0-0000-4000-8000-000000000401', 'd2c0d2c0-0000-4000-8000-000000000402')),
  2::bigint,
  'las facturas con forma de pago crean su propia cuenta por pagar'
);
select is(
  (select count(*) from public.payables where supplier_tax_document_id = 'd2c0d2c0-0000-4000-8000-000000000403'),
  0::bigint,
  'la factura sin forma de pago no tiene cuenta por pagar propia'
);

select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ---------------------------------------------------------------------
-- A. Pago normal desde la cuenta por pagar propia de la factura
-- ---------------------------------------------------------------------
select is(
  public.record_supplier_payable_payment(
    'd2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000010',
    'd2c0d2c0-0000-4000-8000-000000000601',
    (select id from public.payables where supplier_tax_document_id = 'd2c0d2c0-0000-4000-8000-000000000401'),
    600, '2026-11-20', 'transfer', 'Primer pago', 'd2c0d2c0-0000-4000-8000-000000000401',
    2::smallint, 1::numeric, 0::numeric, null::smallint, 0::numeric
  ),
  'd2c0d2c0-0000-4000-8000-000000000601'::uuid,
  'pagar la factura desde su propia cuenta por pagar se registra'
);
select is(
  (select status::text from public.payables where supplier_tax_document_id = 'd2c0d2c0-0000-4000-8000-000000000401'),
  'open',
  'un pago parcial deja la cuenta por pagar abierta'
);
select is(
  public.record_supplier_payable_payment(
    'd2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000010',
    'd2c0d2c0-0000-4000-8000-000000000601',
    (select id from public.payables where supplier_tax_document_id = 'd2c0d2c0-0000-4000-8000-000000000401'),
    600, '2026-11-20', 'transfer', 'Primer pago', 'd2c0d2c0-0000-4000-8000-000000000401',
    2::smallint, 1::numeric, 0::numeric, null::smallint, 0::numeric
  ),
  'd2c0d2c0-0000-4000-8000-000000000601'::uuid,
  'el reintento con la misma clave devuelve el pago existente sin volver a medir el tope'
);
select is(
  (select count(*) from public.supplier_tax_document_payments where document_id = 'd2c0d2c0-0000-4000-8000-000000000401' and record_status = 'active'),
  1::bigint,
  'y no duplica el evento fiscal'
);

-- ---------------------------------------------------------------------
-- B. Tope por documento: pagos activos más retenciones no superan el total de la factura
-- ---------------------------------------------------------------------
select throws_ok(
  $$select public.record_supplier_payable_payment('d2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000010', 'd2c0d2c0-0000-4000-8000-000000000602', (select id from public.payables where supplier_tax_document_id = 'd2c0d2c0-0000-4000-8000-000000000401'), 350, '2026-11-21', 'transfer', 'Se pasa con la retención', 'd2c0d2c0-0000-4000-8000-000000000401', 2::smallint, 1::numeric, 100::numeric, null::smallint, 0::numeric)$$,
  '23514', 'Payment exceeds the supplier invoice total',
  'las retenciones cuentan en el tope de la factura (600 + 350 + 100 > 1000)'
);
select is(
  public.record_supplier_payable_payment(
    'd2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000010',
    'd2c0d2c0-0000-4000-8000-000000000603',
    (select id from public.payables where supplier_tax_document_id = 'd2c0d2c0-0000-4000-8000-000000000401'),
    300, '2026-11-21', 'transfer', 'Pago final con retención', 'd2c0d2c0-0000-4000-8000-000000000401',
    2::smallint, 1::numeric, 100::numeric, null::smallint, 0::numeric
  ),
  'd2c0d2c0-0000-4000-8000-000000000603'::uuid,
  'el pago que completa exactamente el total de la factura se registra (600 + 300 + 100)'
);
select is(
  (select status::text from public.payables where supplier_tax_document_id = 'd2c0d2c0-0000-4000-8000-000000000401'),
  'paid',
  'y la cuenta por pagar de la factura queda pagada'
);

-- Factura 403 (sin cuenta por pagar propia, total 800) pagada desde dos cuentas por pagar manuales.
select is(
  public.record_supplier_payable_payment(
    'd2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000010',
    'd2c0d2c0-0000-4000-8000-000000000611', 'd2c0d2c0-0000-4000-8000-000000000311',
    500, '2026-11-22', 'transfer', 'Abono de la factura 403', 'd2c0d2c0-0000-4000-8000-000000000403',
    2::smallint, 1::numeric, 0::numeric, null::smallint, 0::numeric
  ),
  'd2c0d2c0-0000-4000-8000-000000000611'::uuid,
  'una factura sin cuenta por pagar propia se abona desde una cuenta manual'
);
select throws_ok(
  $$select public.record_supplier_payable_payment('d2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000010', 'd2c0d2c0-0000-4000-8000-000000000612', 'd2c0d2c0-0000-4000-8000-000000000312', 400, '2026-11-22', 'transfer', 'Segundo pago que excede', 'd2c0d2c0-0000-4000-8000-000000000403', 2::smallint, 1::numeric, 0::numeric, null::smallint, 0::numeric)$$,
  '23514', 'Payment exceeds the supplier invoice total',
  'un segundo pago que excede el saldo de la factura desde otra cuenta se rechaza (500 + 400 > 800)'
);
select is(
  (select count(*) from public.payments where id = 'd2c0d2c0-0000-4000-8000-000000000612'),
  0::bigint,
  'y el pago rechazado no deja rastro'
);
select is(
  public.record_supplier_payable_payment(
    'd2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000010',
    'd2c0d2c0-0000-4000-8000-000000000613', 'd2c0d2c0-0000-4000-8000-000000000312',
    300, '2026-11-23', 'transfer', 'Completa la factura 403', 'd2c0d2c0-0000-4000-8000-000000000403',
    2::smallint, 1::numeric, 0::numeric, null::smallint, 0::numeric
  ),
  'd2c0d2c0-0000-4000-8000-000000000613'::uuid,
  'el pago que deja la factura exactamente en su total se registra (500 + 300 = 800)'
);
select throws_ok(
  $$select public.record_supplier_payable_payment('d2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000010', 'd2c0d2c0-0000-4000-8000-000000000614', 'd2c0d2c0-0000-4000-8000-000000000312', 0.01, '2026-11-23', 'transfer', 'Un centavo de más', 'd2c0d2c0-0000-4000-8000-000000000403', 2::smallint, 1::numeric, 0::numeric, null::smallint, 0::numeric)$$,
  '23514', 'Payment exceeds the supplier invoice total',
  'con la factura ya saldada no entra ni un centavo más'
);
select lives_ok(
  $$select public.void_supplier_payable_payment('d2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000010', 'd2c0d2c0-0000-4000-8000-000000000611', 'Abono registrado por error')$$,
  'anular un pago de la factura lo libera del tope'
);
select is(
  public.record_supplier_payable_payment(
    'd2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000010',
    'd2c0d2c0-0000-4000-8000-000000000615', 'd2c0d2c0-0000-4000-8000-000000000312',
    400, '2026-11-24', 'transfer', 'Nuevo abono tras la anulación', 'd2c0d2c0-0000-4000-8000-000000000403',
    2::smallint, 1::numeric, 0::numeric, null::smallint, 0::numeric
  ),
  'd2c0d2c0-0000-4000-8000-000000000615'::uuid,
  'tras la anulación vuelve a caber un abono (300 + 400 <= 800)'
);

-- ---------------------------------------------------------------------
-- C. Una factura solo se paga desde su propia cuenta por pagar
-- ---------------------------------------------------------------------
select throws_ok(
  $$select public.record_supplier_payable_payment('d2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000010', 'd2c0d2c0-0000-4000-8000-000000000621', 'd2c0d2c0-0000-4000-8000-000000000311', 10, '2026-11-25', 'transfer', 'Desde otra cuenta', 'd2c0d2c0-0000-4000-8000-000000000402', 2::smallint, 1::numeric, 0::numeric, null::smallint, 0::numeric)$$,
  '23514', 'Supplier invoice must be paid from its own payable',
  'pagar una factura desde una cuenta por pagar manual se rechaza'
);
select throws_ok(
  $$select public.record_supplier_payable_payment('d2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000010', 'd2c0d2c0-0000-4000-8000-000000000622', (select id from public.payables where supplier_tax_document_id = 'd2c0d2c0-0000-4000-8000-000000000402'), 10, '2026-11-25', 'transfer', 'Desde la cuenta de otra factura', 'd2c0d2c0-0000-4000-8000-000000000401', 2::smallint, 1::numeric, 0::numeric, null::smallint, 0::numeric)$$,
  '23514', 'Supplier invoice must be paid from its own payable',
  'pagar una factura desde la cuenta por pagar de otra factura se rechaza'
);
select throws_ok(
  $$select public.record_supplier_payable_payment('d2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000010', 'd2c0d2c0-0000-4000-8000-000000000623', (select id from public.payables where supplier_tax_document_id = 'd2c0d2c0-0000-4000-8000-000000000402'), 10, '2026-11-25', 'transfer', 'Otra factura contra esta cuenta', 'd2c0d2c0-0000-4000-8000-000000000403', 2::smallint, 1::numeric, 0::numeric, null::smallint, 0::numeric)$$,
  '23514', 'This payable belongs to a different supplier invoice',
  'una cuenta por pagar enlazada a una factura no se paga contra otra factura'
);
select is(
  (select count(*) from public.payments where id in ('d2c0d2c0-0000-4000-8000-000000000621', 'd2c0d2c0-0000-4000-8000-000000000622', 'd2c0d2c0-0000-4000-8000-000000000623')),
  0::bigint,
  'los pagos rechazados no dejan rastro'
);
select is(
  public.record_supplier_payable_payment(
    'd2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000010',
    'd2c0d2c0-0000-4000-8000-000000000624',
    (select id from public.payables where supplier_tax_document_id = 'd2c0d2c0-0000-4000-8000-000000000402'),
    500, '2026-11-25', 'transfer', 'Pago completo desde su propia cuenta', 'd2c0d2c0-0000-4000-8000-000000000402',
    2::smallint, 1::numeric, 0::numeric, null::smallint, 0::numeric
  ),
  'd2c0d2c0-0000-4000-8000-000000000624'::uuid,
  'la misma factura sí se paga desde su propia cuenta por pagar'
);
select is(
  (select status::text from public.payables where supplier_tax_document_id = 'd2c0d2c0-0000-4000-8000-000000000402'),
  'paid',
  'y esa cuenta por pagar queda pagada'
);
select is(
  public.record_supplier_payable_payment(
    'd2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000010',
    'd2c0d2c0-0000-4000-8000-000000000625', 'd2c0d2c0-0000-4000-8000-000000000311',
    100, '2026-11-25', 'transfer', 'Pago sin factura 606', null,
    null::smallint, null::numeric, 0::numeric, null::smallint, 0::numeric
  ),
  'd2c0d2c0-0000-4000-8000-000000000625'::uuid,
  'un pago sin factura 606 desde una cuenta manual sigue permitido'
);

-- ---------------------------------------------------------------------
-- D. Roles y dealer ajeno
-- ---------------------------------------------------------------------
select throws_ok(
  $$select public.record_supplier_payable_payment('d2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000011', 'd2c0d2c0-0000-4000-8000-000000000631', 'd2c0d2c0-0000-4000-8000-000000000311', 10, '2026-11-26', 'transfer', 'Ventas no paga', null, null::smallint, null::numeric, 0::numeric, null::smallint, 0::numeric)$$,
  '42501', null,
  'un usuario sin rol de finanzas no registra pagos'
);
select throws_ok(
  $$select public.record_supplier_payable_payment('d2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000012', 'd2c0d2c0-0000-4000-8000-000000000632', 'd2c0d2c0-0000-4000-8000-000000000311', 10, '2026-11-26', 'transfer', 'Actor de otro dealer', null, null::smallint, null::numeric, 0::numeric, null::smallint, 0::numeric)$$,
  '42501', null,
  'un actor de otro dealer no paga con el dealer A'
);
select throws_ok(
  $$select public.record_supplier_payable_payment('d2c0d2c0-0000-4000-8000-000000000002', 'd2c0d2c0-0000-4000-8000-000000000012', 'd2c0d2c0-0000-4000-8000-000000000633', 'd2c0d2c0-0000-4000-8000-000000000311', 10, '2026-11-26', 'transfer', 'Cuenta de otro dealer', null, null::smallint, null::numeric, 0::numeric, null::smallint, 0::numeric)$$,
  'P0002', 'Payable is not open for this dealer',
  'el dealer B no paga una cuenta por pagar del dealer A'
);
select throws_ok(
  $$select public.record_supplier_payable_payment('d2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000010', 'd2c0d2c0-0000-4000-8000-000000000634', 'd2c0d2c0-0000-4000-8000-000000000311', 10, '2026-11-26', 'transfer', 'Factura de otro dealer', 'd2c0d2c0-0000-4000-8000-000000000501', 2::smallint, 1::numeric, 0::numeric, null::smallint, 0::numeric)$$,
  'P0002', 'Supplier fiscal document is not active for this dealer',
  'el dealer A no paga con una factura del dealer B'
);
select throws_ok(
  $$select public.record_supplier_payable_payment('d2c0d2c0-0000-4000-8000-000000000001', 'd2c0d2c0-0000-4000-8000-000000000010', 'd2c0d2c0-0000-4000-8000-000000000635', 'd2c0d2c0-0000-4000-8000-000000000321', 10, '2026-11-26', 'transfer', 'Cuenta de otro dealer', null, null::smallint, null::numeric, 0::numeric, null::smallint, 0::numeric)$$,
  'P0002', 'Payable is not open for this dealer',
  'el dealer A no paga una cuenta por pagar del dealer B'
);

-- ---------------------------------------------------------------------
-- E. Permisos: solo el envoltorio es invocable, y solo por el servidor
-- ---------------------------------------------------------------------
select ok(
  not has_function_privilege('authenticated', 'public.record_supplier_payable_payment(uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint, numeric, numeric, smallint, numeric, uuid, uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.record_supplier_payable_payment(uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint, numeric, numeric, smallint, numeric, uuid, uuid, text)', 'execute'),
  'authenticated y anon no ejecutan el RPC de pago'
);
select ok(
  has_function_privilege('service_role', 'public.record_supplier_payable_payment(uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint, numeric, numeric, smallint, numeric, uuid, uuid, text)', 'execute'),
  'service_role sí ejecuta el RPC de pago'
);
select ok(
  not has_function_privilege('authenticated', 'public.record_supplier_payable_payment_unlocked(uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint, numeric, numeric, smallint, numeric, uuid, uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.record_supplier_payable_payment_unlocked(uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint, numeric, numeric, smallint, numeric, uuid, uuid, text)', 'execute')
  and not has_function_privilege('service_role', 'public.record_supplier_payable_payment_unlocked(uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint, numeric, numeric, smallint, numeric, uuid, uuid, text)', 'execute'),
  'el cuerpo sin candado no lo ejecuta nadie fuera del envoltorio'
);

select * from finish();
rollback;
