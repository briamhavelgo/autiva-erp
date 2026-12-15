create extension if not exists pgtap with schema extensions;

begin;
select plan(24);

-- D3: la orden guarda tasa, fecha y fuente; la factura las copia dentro del RPC de emisión y no cambian después.

insert into public.dealers (id, name, slug, status, legal_name, issuer_document_type, issuer_document, address, phone, email) values
  ('d3d3d3d3-d3d3-4d3d-8d3d-000000000001', 'Tasa Dealer', 'tasa-dealer', 'active', 'Tasa SRL', 'rnc', '132000005', 'Av. Tasa 1', '8095550000', 'tasa@example.test');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000010',
  'authenticated', 'authenticated', 'tasa-sales@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Tasa Seller"}', now(), now()
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'd3d3d3d3-d3d3-4d3d-8d3d-000000000001', role = 'sales'
where id = 'd3d3d3d3-d3d3-4d3d-8d3d-000000000010';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash)
values ('d3d3d3d3-d3d3-4d3d-8d3d-000000000201', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000001', 'Cliente Tasa', 'enc', 'hash');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('d3d3d3d3-d3d3-4d3d-8d3d-000000000301', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000001', 'TS-1', 'D3TASAVIN00000001', 'Toyota', 'Corolla', 'available'),
  ('d3d3d3d3-d3d3-4d3d-8d3d-000000000302', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000001', 'TS-2', 'D3TASAVIN00000002', 'Honda', 'Civic', 'available'),
  ('d3d3d3d3-d3d3-4d3d-8d3d-000000000303', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000001', 'TS-3', 'D3TASAVIN00000003', 'Kia', 'Rio', 'available'),
  ('d3d3d3d3-d3d3-4d3d-8d3d-000000000304', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000001', 'TS-4', 'D3TASAVIN00000004', 'Mazda', '3', 'available'),
  ('d3d3d3d3-d3d3-4d3d-8d3d-000000000305', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000001', 'TS-5', 'D3TASAVIN00000005', 'Nissan', 'Versa', 'available');

insert into public.ncf_sequences (dealer_id, ncf_type, prefix, current)
values ('d3d3d3d3-d3d3-4d3d-8d3d-000000000001', 'B02', 'B02', 0);

insert into public.sale_document_policies (id, dealer_id, modality, version)
values ('d3d3d3d3-d3d3-4d3d-8d3d-000000000401', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000001', 'bank_cash', 1);
insert into public.sale_document_policy_requirements (dealer_id, policy_id, stage, document_code)
values
  ('d3d3d3d3-d3d3-4d3d-8d3d-000000000001', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000401', 'before_confirm', 'test_confirm'),
  ('d3d3d3d3-d3d3-4d3d-8d3d-000000000001', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000401', 'before_invoice', 'test_invoice'),
  ('d3d3d3d3-d3d3-4d3d-8d3d-000000000001', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000401', 'before_delivery', 'test_delivery');
select public.approve_sale_document_policy('d3d3d3d3-d3d3-4d3d-8d3d-000000000401', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000010', 'Aprobador sintético', 'test://sale-exchange-rate-snapshot');
select public.activate_sale_document_policy('d3d3d3d3-d3d3-4d3d-8d3d-000000000401', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000010');

-- A: USD con tasa, fecha y fuente. B: USD anterior a esta regla (tasa sin fecha ni fuente). C: DOP con una
-- tasa distinta de 1 (CIF del vehículo importado), que no convierte la factura.
insert into public.sale_orders (
  id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency,
  subtotal, itbis, total, sale_type, sale_date, due_date,
  exchange_rate, exchange_rate_date, exchange_rate_source
) values
  ('d3d3d3d3-d3d3-4d3d-8d3d-000000000501', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000001', 'OV-TS-A',
   'd3d3d3d3-d3d3-4d3d-8d3d-000000000201', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000301', 'draft', 100, 'USD',
   100, 0, 100, 'cash', '2026-12-11', '2026-12-11', 61.25, '2026-12-10', 'banco_central'),
  ('d3d3d3d3-d3d3-4d3d-8d3d-000000000502', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000001', 'OV-TS-B',
   'd3d3d3d3-d3d3-4d3d-8d3d-000000000201', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000302', 'draft', 100, 'USD',
   100, 0, 100, 'cash', '2026-12-11', '2026-12-11', 60.5, null, null),
  ('d3d3d3d3-d3d3-4d3d-8d3d-000000000503', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000001', 'OV-TS-C',
   'd3d3d3d3-d3d3-4d3d-8d3d-000000000201', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000303', 'draft', 100, 'DOP',
   100, 0, 100, 'cash', '2026-12-11', '2026-12-11', 59.8, null, null);

with inserted as (
  insert into public.documents (dealer_id, sale_order_id, name, sale_document_code, review_status)
  select 'd3d3d3d3-d3d3-4d3d-8d3d-000000000001', o.id, 'Synthetic test document', c.code, 'accepted'
  from public.sale_orders o
  cross join (values ('test_confirm'), ('test_invoice'), ('test_delivery')) as c(code)
  where o.id in (
    'd3d3d3d3-d3d3-4d3d-8d3d-000000000501',
    'd3d3d3d3-d3d3-4d3d-8d3d-000000000502',
    'd3d3d3d3-d3d3-4d3d-8d3d-000000000503'
  )
  returning id, dealer_id, sale_order_id, sale_document_code
)
insert into public.sale_document_compliance (dealer_id, sale_order_id, document_code, status, review_status, signed_document_id)
select dealer_id, sale_order_id, sale_document_code, 'accepted', 'accepted', id from inserted;

update public.sale_orders set status = 'confirmed'
where id in (
  'd3d3d3d3-d3d3-4d3d-8d3d-000000000501',
  'd3d3d3d3-d3d3-4d3d-8d3d-000000000502',
  'd3d3d3d3-d3d3-4d3d-8d3d-000000000503'
);
update public.vehicles set status = 'reserved'
where id in (
  'd3d3d3d3-d3d3-4d3d-8d3d-000000000301',
  'd3d3d3d3-d3d3-4d3d-8d3d-000000000302',
  'd3d3d3d3-d3d3-4d3d-8d3d-000000000303'
);

-- Esquema.
select has_column('public', 'sale_orders', 'exchange_rate_date', 'la orden guarda la fecha de la tasa');
select has_column('public', 'sale_orders', 'exchange_rate_source', 'la orden guarda la fuente de la tasa');
select has_column('public', 'invoices', 'exchange_rate', 'la factura guarda la tasa');
select has_column('public', 'invoices', 'exchange_rate_date', 'la factura guarda la fecha de la tasa');
select has_column('public', 'invoices', 'exchange_rate_source', 'la factura guarda la fuente de la tasa');

-- Restricciones de la orden.
select throws_ok(
  $$update public.sale_orders set exchange_rate_date = '2026-12-01', exchange_rate_source = 'inventada'
    where id = 'd3d3d3d3-d3d3-4d3d-8d3d-000000000502'$$,
  '23514', null,
  'una fuente fuera de banco_central, vehiculo o manual se rechaza'
);
select throws_ok(
  $$update public.sale_orders set exchange_rate_date = '2026-12-01'
    where id = 'd3d3d3d3-d3d3-4d3d-8d3d-000000000502'$$,
  '23514', null,
  'la fecha de la tasa no se guarda sin su fuente'
);
select throws_ok(
  $$update public.sale_orders set exchange_rate = null, exchange_rate_date = '2026-12-01', exchange_rate_source = 'manual'
    where id = 'd3d3d3d3-d3d3-4d3d-8d3d-000000000502'$$,
  '23514', null,
  'la fecha y la fuente no existen sin una tasa'
);

-- Creación de la orden por el RPC: en USD guarda fecha y fuente; en DOP las descarta.
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select lives_ok(
  $$select public.create_sale_order_with_initial_payment(
    'd3d3d3d3-d3d3-4d3d-8d3d-000000000001',
    'd3d3d3d3-d3d3-4d3d-8d3d-000000000010',
    jsonb_build_object(
      'order_no', 'OV-TS-D', 'customer_id', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000201',
      'vehicle_id', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000304', 'sale_currency', 'USD', 'sale_type', 'financed',
      'sale_price', 100, 'subtotal', 100, 'itbis', 0, 'total', 100, 'financed_amount', 100,
      'exchange_rate', 62.5, 'exchange_rate_date', '2026-12-09', 'exchange_rate_source', 'manual'
    ),
    null, null, null, null
  )$$,
  'el RPC crea una orden en USD con tasa, fecha y fuente'
);
select is(
  (select exchange_rate_date from public.sale_orders where order_no = 'OV-TS-D' and dealer_id = 'd3d3d3d3-d3d3-4d3d-8d3d-000000000001'),
  '2026-12-09'::date,
  'la orden creada guarda la fecha de la tasa'
);
select is(
  (select exchange_rate_source from public.sale_orders where order_no = 'OV-TS-D' and dealer_id = 'd3d3d3d3-d3d3-4d3d-8d3d-000000000001'),
  'manual',
  'la orden creada guarda la fuente de la tasa'
);
select lives_ok(
  $$select public.create_sale_order_with_initial_payment(
    'd3d3d3d3-d3d3-4d3d-8d3d-000000000001',
    'd3d3d3d3-d3d3-4d3d-8d3d-000000000010',
    jsonb_build_object(
      'order_no', 'OV-TS-E', 'customer_id', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000201',
      'vehicle_id', 'd3d3d3d3-d3d3-4d3d-8d3d-000000000305', 'sale_currency', 'DOP', 'sale_type', 'financed',
      'sale_price', 100, 'subtotal', 100, 'itbis', 0, 'total', 100, 'financed_amount', 100,
      'exchange_rate', 59.8, 'exchange_rate_date', '2026-12-09', 'exchange_rate_source', 'manual'
    ),
    null, null, null, null
  )$$,
  'el RPC crea una orden en DOP que conserva la tasa del CIF'
);
select is(
  (select exchange_rate_date is null and exchange_rate_source is null
   from public.sale_orders where order_no = 'OV-TS-E' and dealer_id = 'd3d3d3d3-d3d3-4d3d-8d3d-000000000001'),
  true,
  'una venta en DOP no guarda fecha ni fuente de tasa'
);

-- Emisión.
select throws_ok(
  $$select public.emit_invoice_transaction(
    'd3d3d3d3-d3d3-4d3d-8d3d-000000000502',
    'd3d3d3d3-d3d3-4d3d-8d3d-000000000001',
    jsonb_build_object('customer_name', 'Cliente Tasa', 'ncf_type', 'B02', 'lines', jsonb_build_array(jsonb_build_object(
      'description', 'Vehículo', 'qty', 1, 'unit_price', 100, 'amount', 100, 'itbis', 0, 'itbis_rate', 0, 'is_exempt', false)))
  )$$,
  'P0001', 'La tasa de cambio de la orden no tiene fecha ni fuente registradas. Regístralas en el detalle de la orden antes de emitir la factura.',
  'una orden en USD sin fecha ni fuente de la tasa no se factura'
);
select lives_ok(
  $$select public.emit_invoice_transaction(
    'd3d3d3d3-d3d3-4d3d-8d3d-000000000501',
    'd3d3d3d3-d3d3-4d3d-8d3d-000000000001',
    jsonb_build_object('customer_name', 'Cliente Tasa', 'ncf_type', 'B02', 'lines', jsonb_build_array(jsonb_build_object(
      'description', 'Vehículo', 'qty', 1, 'unit_price', 100, 'amount', 100, 'itbis', 0, 'itbis_rate', 0, 'is_exempt', false)))
  )$$,
  'una orden en USD con tasa, fecha y fuente se factura'
);
select is(
  (select exchange_rate from public.invoices where order_id = 'd3d3d3d3-d3d3-4d3d-8d3d-000000000501'),
  61.25::numeric,
  'la factura copia la tasa de la orden'
);
select is(
  (select exchange_rate_date from public.invoices where order_id = 'd3d3d3d3-d3d3-4d3d-8d3d-000000000501'),
  '2026-12-10'::date,
  'la factura copia la fecha de la tasa'
);
select is(
  (select exchange_rate_source from public.invoices where order_id = 'd3d3d3d3-d3d3-4d3d-8d3d-000000000501'),
  'banco_central',
  'la factura copia la fuente de la tasa'
);
select lives_ok(
  $$select public.emit_invoice_transaction(
    'd3d3d3d3-d3d3-4d3d-8d3d-000000000503',
    'd3d3d3d3-d3d3-4d3d-8d3d-000000000001',
    jsonb_build_object('customer_name', 'Cliente Tasa', 'ncf_type', 'B02', 'lines', jsonb_build_array(jsonb_build_object(
      'description', 'Vehículo', 'qty', 1, 'unit_price', 100, 'amount', 100, 'itbis', 0, 'itbis_rate', 0, 'is_exempt', false)))
  )$$,
  'una orden en DOP con tasa de CIF se factura sin fecha ni fuente de tasa'
);
select is(
  (select exchange_rate is null and exchange_rate_date is null and exchange_rate_source is null
   from public.invoices where order_id = 'd3d3d3d3-d3d3-4d3d-8d3d-000000000503'),
  true,
  'una factura en DOP no copia la tasa de la orden'
);

-- La tasa de la factura no cambia ni para el rol de servicio.
select throws_ok(
  $$update public.invoices set exchange_rate = 99 where order_id = 'd3d3d3d3-d3d3-4d3d-8d3d-000000000501'$$,
  '23514', 'La tasa de cambio, su fecha y su fuente no se pueden modificar en una factura emitida.',
  'la tasa de una factura emitida no se modifica'
);
select throws_ok(
  $$update public.invoices set exchange_rate_source = 'manual' where order_id = 'd3d3d3d3-d3d3-4d3d-8d3d-000000000501'$$,
  '23514', 'La tasa de cambio, su fecha y su fuente no se pueden modificar en una factura emitida.',
  'la fuente de la tasa de una factura emitida no se modifica'
);
select lives_ok(
  $$update public.invoices set notes = 'Nota posterior' where order_id = 'd3d3d3d3-d3d3-4d3d-8d3d-000000000501'$$,
  'el resto de la factura sigue pudiendo actualizarse por el flujo de servicio'
);

reset role;
select set_config('request.jwt.claims', '', true);

select ok(
  not has_function_privilege('authenticated', 'public.protect_invoice_exchange_rate()', 'execute'),
  'la función del trigger no es ejecutable por usuarios autenticados'
);

select * from finish();
rollback;
