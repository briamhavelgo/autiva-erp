create extension if not exists pgtap with schema extensions;

begin;
select plan(28);

insert into public.dealers (id, name, slug, status, plan) values
  ('fe111111-1111-4111-8111-111111111111', 'RTE Hist A', 'rte-hist-a', 'active', 'pro'),
  ('fe222222-2222-4222-8222-222222222222', 'RTE Hist B', 'rte-hist-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'fe111111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'rte-hist-a-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Marta Oficial"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fe111111-1111-4111-8111-111111111130', 'authenticated', 'authenticated', 'rte-hist-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Saúl Ventas"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fe111111-1111-4111-8111-111111111160', 'authenticated', 'authenticated', 'rte-hist-a-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Fina Finanzas"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fe111111-1111-4111-8111-111111111170', 'authenticated', 'authenticated', 'rte-hist-a-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Vera Lectora"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fe222222-2222-4222-8222-222222222250', 'authenticated', 'authenticated', 'rte-hist-b-owner@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Olga B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'fe111111-1111-4111-8111-111111111111', role = 'manager' where id = 'fe111111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'fe111111-1111-4111-8111-111111111111', role = 'sales'   where id = 'fe111111-1111-4111-8111-111111111130';
update public.profiles set dealer_id = 'fe111111-1111-4111-8111-111111111111', role = 'finance' where id = 'fe111111-1111-4111-8111-111111111160';
update public.profiles set dealer_id = 'fe111111-1111-4111-8111-111111111111', role = 'viewer'  where id = 'fe111111-1111-4111-8111-111111111170';
update public.profiles set dealer_id = 'fe222222-2222-4222-8222-222222222222', role = 'owner'   where id = 'fe222222-2222-4222-8222-222222222250';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.sale_orders (id, dealer_id, order_no, status) values
  ('fe111111-1111-4111-8111-111111111401', 'fe111111-1111-4111-8111-111111111111', 'RTH-0001', 'confirmed'),
  ('fe111111-1111-4111-8111-111111111402', 'fe111111-1111-4111-8111-111111111111', 'RTH-0002', 'confirmed'),
  ('fe222222-2222-4222-8222-222222222401', 'fe222222-2222-4222-8222-222222222222', 'RTH-B-0001', 'confirmed');

select has_table('public', 'cash_transaction_report_events', 'existe el historial del reporte de efectivo');
select has_function('public', 'reopen_cash_report', array['uuid', 'uuid', 'uuid', 'text'], 'existe la función que reabre una operación');

-- Registrar una operación que no se reporta deja el primer evento.
insert into public.cash_transaction_reports (dealer_id, sale_order_id, status, note, amount_usd, recorded_by)
values ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-111111111401', 'not_required', 'El cobro fue una devolución, no un pago nuevo', 16000, 'fe111111-1111-4111-8111-111111111120');

select is(
  (select count(*) from public.cash_transaction_report_events where sale_order_id = 'fe111111-1111-4111-8111-111111111401'),
  1::bigint, 'registrar la operación deja un evento'
);
select is(
  (select event || '/' || status || '/' || actor_name from public.cash_transaction_report_events where sale_order_id = 'fe111111-1111-4111-8111-111111111401'),
  'recorded/not_required/Marta Oficial', 'el evento guarda el estado y el nombre de quien lo registró'
);

-- Corregir el análisis deja otro evento y conserva el anterior.
update public.cash_transaction_reports set note = 'Devolución de un cobro anterior, según el recibo 15', recorded_by = 'fe111111-1111-4111-8111-111111111160'
where sale_order_id = 'fe111111-1111-4111-8111-111111111401';
select is(
  (select count(*) from public.cash_transaction_report_events where sale_order_id = 'fe111111-1111-4111-8111-111111111401'),
  2::bigint, 'corregir el registro deja otro evento'
);
select is(
  (select note from public.cash_transaction_report_events where sale_order_id = 'fe111111-1111-4111-8111-111111111401' and event = 'recorded'),
  'El cobro fue una devolución, no un pago nuevo', 'el análisis anterior se conserva'
);
select is(
  (select actor_name from public.cash_transaction_report_events where sale_order_id = 'fe111111-1111-4111-8111-111111111401' and event = 'updated'),
  'Fina Finanzas', 'la corrección registra a quien la hizo'
);

-- Guardar lo mismo no repite el evento.
update public.cash_transaction_reports set note = note where sale_order_id = 'fe111111-1111-4111-8111-111111111401';
select is(
  (select count(*) from public.cash_transaction_report_events where sale_order_id = 'fe111111-1111-4111-8111-111111111401'),
  2::bigint, 'guardar sin cambios no crea otro evento'
);

-- El registro no se borra directo: solo se reabre.
select throws_ok(
  $$delete from public.cash_transaction_reports where sale_order_id = 'fe111111-1111-4111-8111-111111111401'$$,
  '42501', null, 'el registro no se borra directo'
);

-- Reglas de reabrir.
select throws_ok(
  $$select public.reopen_cash_report('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-111111111401', 'fe111111-1111-4111-8111-111111111120', 'x')$$,
  '22023', null, 'reabrir exige un motivo de al menos 5 caracteres'
);
select throws_ok(
  $$select public.reopen_cash_report('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-111111111401', 'fe111111-1111-4111-8111-111111111120', null)$$,
  '22023', null, 'reabrir sin motivo se rechaza'
);
select throws_ok(
  $$select public.reopen_cash_report('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-111111111402', 'fe111111-1111-4111-8111-111111111120', 'No tiene registro')$$,
  'P0002', null, 'no se reabre una operación sin registro'
);
insert into public.cash_transaction_reports (dealer_id, sale_order_id, status, reported_on, reference, amount_usd, recorded_by)
values ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-111111111402', 'sent', '2026-12-10', 'UAF-9', 17000, 'fe111111-1111-4111-8111-111111111120');
select throws_ok(
  $$select public.reopen_cash_report('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-111111111402', 'fe111111-1111-4111-8111-111111111120', 'Quiero reabrirlo')$$,
  '23514', null, 'un reporte enviado no se reabre'
);
select throws_ok(
  $$select public.reopen_cash_report('fe222222-2222-4222-8222-222222222222', 'fe111111-1111-4111-8111-111111111401', 'fe111111-1111-4111-8111-111111111120', 'Otro concesionario')$$,
  'P0002', null, 'no se reabre una operación de otro concesionario'
);

-- Reabrir deja el análisis y el motivo en el historial.
select lives_ok(
  $$select public.reopen_cash_report('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-111111111401', 'fe111111-1111-4111-8111-111111111120', 'Llegó un segundo cobro en efectivo')$$,
  'se reabre una operación que no se reportaba'
);
select is(
  (select count(*) from public.cash_transaction_reports where sale_order_id = 'fe111111-1111-4111-8111-111111111401'),
  0::bigint, 'la operación vuelve a quedar sin registro (pendiente)'
);
select is(
  (select note || '/' || reason || '/' || actor_name from public.cash_transaction_report_events where sale_order_id = 'fe111111-1111-4111-8111-111111111401' and event = 'reopened'),
  'Devolución de un cobro anterior, según el recibo 15/Llegó un segundo cobro en efectivo/Marta Oficial',
  'el evento conserva el análisis, el motivo de la reapertura y quién reabrió'
);
select is(
  (select count(*) from public.cash_transaction_report_events where sale_order_id = 'fe111111-1111-4111-8111-111111111401'),
  3::bigint, 'el historial conserva todos los eventos'
);

-- Volver a registrar la operación continúa el historial.
insert into public.cash_transaction_reports (dealer_id, sale_order_id, status, reported_on, reference, amount_usd, recorded_by)
values ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-111111111401', 'sent', '2026-12-15', 'UAF-77', 24000, 'fe111111-1111-4111-8111-111111111120');
select is(
  (select string_agg(event, ',' order by event) from public.cash_transaction_report_events where sale_order_id = 'fe111111-1111-4111-8111-111111111401'),
  'recorded,recorded,reopened,updated', 'registrar de nuevo continúa el historial'
);

-- Reglas de la tabla de eventos.
select throws_ok(
  $$update public.cash_transaction_report_events set note = 'x'$$,
  'P0001', null, 'un evento no se modifica'
);
select throws_ok(
  $$delete from public.cash_transaction_report_events$$,
  'P0001', null, 'un evento no se elimina'
);
select throws_ok(
  $$insert into public.cash_transaction_report_events (dealer_id, sale_order_id, event, status, note)
    values ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-111111111401', 'reopened', 'not_required', 'x')$$,
  '23514', null, 'un evento de reapertura exige su motivo'
);

set local role service_role;
select throws_ok(
  $$insert into public.cash_transaction_report_events (dealer_id, sale_order_id, event, status, note)
    values ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-111111111401', 'recorded', 'not_required', 'falso')$$,
  '42501', null, 'la clave de servicio no inserta eventos directo'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'fe111111-1111-4111-8111-111111111120', true);
select throws_ok(
  $$select public.reopen_cash_report('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-111111111401', 'fe111111-1111-4111-8111-111111111120', 'Directo por la API')$$,
  '42501', null, 'un usuario no reabre directo por la API'
);
select is((select count(*) from public.cash_transaction_report_events), 5::bigint, 'el gerente lee el historial de su concesionario');
select set_config('request.jwt.claim.sub', 'fe111111-1111-4111-8111-111111111160', true);
select is((select count(*) from public.cash_transaction_report_events), 5::bigint, 'finanzas lee el historial');
select set_config('request.jwt.claim.sub', 'fe111111-1111-4111-8111-111111111130', true);
select is((select count(*) from public.cash_transaction_report_events), 0::bigint, 'ventas no ve el historial');
select set_config('request.jwt.claim.sub', 'fe222222-2222-4222-8222-222222222250', true);
select is((select count(*) from public.cash_transaction_report_events), 0::bigint, 'otro concesionario no ve el historial');

select * from finish();
rollback;
