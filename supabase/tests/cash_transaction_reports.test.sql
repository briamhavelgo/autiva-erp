create extension if not exists pgtap with schema extensions;

begin;
select plan(20);

insert into public.dealers (id, name, slug, status, plan) values
  ('fd211111-1111-4111-8111-111111111111', 'RTE A', 'rte-a', 'active', 'pro'),
  ('fd222222-2222-4222-8222-222222222222', 'RTE B', 'rte-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'fd211111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'rte-a-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RTE A Manager"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fd211111-1111-4111-8111-111111111130', 'authenticated', 'authenticated', 'rte-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RTE A Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fd211111-1111-4111-8111-111111111160', 'authenticated', 'authenticated', 'rte-a-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RTE A Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fd211111-1111-4111-8111-111111111170', 'authenticated', 'authenticated', 'rte-a-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RTE A Viewer"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fd222222-2222-4222-8222-222222222250', 'authenticated', 'authenticated', 'rte-b-owner@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RTE B Owner"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'fd211111-1111-4111-8111-111111111111', role = 'manager' where id = 'fd211111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'fd211111-1111-4111-8111-111111111111', role = 'sales'   where id = 'fd211111-1111-4111-8111-111111111130';
update public.profiles set dealer_id = 'fd211111-1111-4111-8111-111111111111', role = 'finance' where id = 'fd211111-1111-4111-8111-111111111160';
update public.profiles set dealer_id = 'fd211111-1111-4111-8111-111111111111', role = 'viewer'  where id = 'fd211111-1111-4111-8111-111111111170';
update public.profiles set dealer_id = 'fd222222-2222-4222-8222-222222222222', role = 'owner'   where id = 'fd222222-2222-4222-8222-222222222250';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.sale_orders (id, dealer_id, order_no, status) values
  ('fd211111-1111-4111-8111-111111111401', 'fd211111-1111-4111-8111-111111111111', 'RTE-0001', 'confirmed'),
  ('fd211111-1111-4111-8111-111111111402', 'fd211111-1111-4111-8111-111111111111', 'RTE-0002', 'confirmed'),
  ('fd222222-2222-4222-8222-222222222401', 'fd222222-2222-4222-8222-222222222222', 'RTE-B-0001', 'confirmed');

select has_table('public', 'cash_transaction_reports', 'existe el registro del reporte de efectivo');

-- El servidor escribe con la clave de servicio (propietario de la tabla en la prueba).
select lives_ok(
  $$insert into public.cash_transaction_reports (dealer_id, sale_order_id, status, reported_on, reference, amount_usd)
    values ('fd211111-1111-4111-8111-111111111111', 'fd211111-1111-4111-8111-111111111401', 'sent', '2026-12-10', 'UAF-123', 16500.50)$$,
  'se registra un reporte enviado con su acuse'
);
select lives_ok(
  $$insert into public.cash_transaction_reports (dealer_id, sale_order_id, status, note)
    values ('fd211111-1111-4111-8111-111111111111', 'fd211111-1111-4111-8111-111111111402', 'not_required', 'El cobro fue una devolución, no un pago nuevo')$$,
  'se registra una operación revisada que no se reporta, con su motivo'
);

-- Reglas de cada estado.
select throws_ok(
  $$insert into public.cash_transaction_reports (dealer_id, sale_order_id, status)
    values ('fd222222-2222-4222-8222-222222222222', 'fd222222-2222-4222-8222-222222222401', 'sent')$$,
  '23514', null, 'un reporte enviado exige la fecha de envío'
);
select throws_ok(
  $$insert into public.cash_transaction_reports (dealer_id, sale_order_id, status)
    values ('fd222222-2222-4222-8222-222222222222', 'fd222222-2222-4222-8222-222222222401', 'not_required')$$,
  '23514', null, 'una operación que no se reporta exige el motivo'
);
select throws_ok(
  $$insert into public.cash_transaction_reports (dealer_id, sale_order_id, status, note, reported_on)
    values ('fd222222-2222-4222-8222-222222222222', 'fd222222-2222-4222-8222-222222222401', 'not_required', 'No aplica', '2026-12-10')$$,
  '23514', null, 'una operación que no se reporta no lleva fecha de envío'
);
select throws_ok(
  $$insert into public.cash_transaction_reports (dealer_id, sale_order_id, status, reported_on)
    values ('fd222222-2222-4222-8222-222222222222', 'fd222222-2222-4222-8222-222222222401', 'archived', '2026-12-10')$$,
  '23514', null, 'el estado debe ser uno de los dos definidos'
);
select throws_ok(
  $$insert into public.cash_transaction_reports (dealer_id, sale_order_id, status, reported_on, amount_usd)
    values ('fd222222-2222-4222-8222-222222222222', 'fd222222-2222-4222-8222-222222222401', 'sent', '2026-12-10', -1)$$,
  '23514', null, 'el monto no puede ser negativo'
);

-- Una sola fila por operación y solo de órdenes del mismo concesionario.
select throws_ok(
  $$insert into public.cash_transaction_reports (dealer_id, sale_order_id, status, reported_on)
    values ('fd211111-1111-4111-8111-111111111111', 'fd211111-1111-4111-8111-111111111401', 'sent', '2026-12-11')$$,
  '23505', null, 'la misma operación no se registra dos veces'
);
select throws_ok(
  $$insert into public.cash_transaction_reports (dealer_id, sale_order_id, status, reported_on)
    values ('fd211111-1111-4111-8111-111111111111', 'fd222222-2222-4222-8222-222222222401', 'sent', '2026-12-11')$$,
  '23503', null, 'no se registra una orden de otro concesionario'
);
select throws_ok(
  $$delete from public.sale_orders where id = 'fd211111-1111-4111-8111-111111111401'$$,
  '23503', null, 'una orden con reporte de efectivo registrado no se elimina'
);

select has_check('public', 'customer_attachments', 'customer_attachments conserva su restricción de tipos');
select lives_ok(
  $$insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash)
    values ('fd211111-1111-4111-8111-111111111201', 'fd211111-1111-4111-8111-111111111111', 'Cliente RTE', 'e1', 'h1')$$,
  'se crea un cliente para el adjunto'
);
select lives_ok(
  $$insert into public.customer_attachments (dealer_id, customer_id, kind, file_path, file_name, content_type, size_bytes)
    values (
      'fd211111-1111-4111-8111-111111111111', 'fd211111-1111-4111-8111-111111111201', 'cash_report_receipt',
      'fd211111-1111-4111-8111-111111111111/fd211111-1111-4111-8111-111111111201/acuse.pdf', 'acuse.pdf', 'application/pdf', 1024
    )$$,
  'el acuse del reporte se adjunta al cliente'
);

set local role authenticated;

-- Gerencia y finanzas leen; ventas y solo lectura no.
select set_config('request.jwt.claim.sub', 'fd211111-1111-4111-8111-111111111120', true);
select is((select count(*) from public.cash_transaction_reports), 2::bigint, 'el gerente lee los reportes de su concesionario');
select set_config('request.jwt.claim.sub', 'fd211111-1111-4111-8111-111111111160', true);
select is((select count(*) from public.cash_transaction_reports), 2::bigint, 'finanzas lee los reportes de su concesionario');
select set_config('request.jwt.claim.sub', 'fd211111-1111-4111-8111-111111111130', true);
select is(
  (select count(*) from public.cash_transaction_reports) + (select count(*) from public.customer_kyc_profiles),
  0::bigint, 'ventas no ve los reportes de efectivo'
);
select set_config('request.jwt.claim.sub', 'fd211111-1111-4111-8111-111111111170', true);
select is((select count(*) from public.cash_transaction_reports), 0::bigint, 'el rol de solo lectura no ve los reportes');

-- Otro concesionario no ve nada, y nadie escribe directo por la API.
select set_config('request.jwt.claim.sub', 'fd222222-2222-4222-8222-222222222250', true);
select is((select count(*) from public.cash_transaction_reports), 0::bigint, 'otro concesionario no ve los reportes');
select throws_ok(
  $$insert into public.cash_transaction_reports (dealer_id, sale_order_id, status, reported_on)
    values ('fd222222-2222-4222-8222-222222222222', 'fd222222-2222-4222-8222-222222222401', 'sent', '2026-12-10')$$,
  '42501', null, 'nadie escribe un reporte directo por la API'
);

select * from finish();
rollback;
