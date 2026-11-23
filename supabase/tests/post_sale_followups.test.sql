create extension if not exists pgtap with schema extensions;

begin;
select plan(30);

insert into public.dealers (id, name, slug, status, plan) values
  ('f9111111-1111-4111-8111-111111111111', 'Seguimiento A', 'seguimiento-a', 'active', 'pro'),
  ('f9222222-2222-4222-8222-222222222222', 'Seguimiento B', 'seguimiento-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f9111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'fu-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"FU A Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f9111111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'fu-a-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"FU A Manager"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f9111111-1111-4111-8111-111111111130', 'authenticated', 'authenticated', 'fu-a-service@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"FU A Service"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f9111111-1111-4111-8111-111111111140', 'authenticated', 'authenticated', 'fu-a-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"FU A Viewer"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f9111111-1111-4111-8111-111111111150', 'authenticated', 'authenticated', 'fu-a-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"FU A Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f9222222-2222-4222-8222-222222222210', 'authenticated', 'authenticated', 'fu-b-service@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"FU B Service"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f9111111-1111-4111-8111-111111111111', role = 'sales'   where id = 'f9111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'f9111111-1111-4111-8111-111111111111', role = 'admin'   where id = 'f9111111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'f9111111-1111-4111-8111-111111111111', role = 'service' where id = 'f9111111-1111-4111-8111-111111111130';
update public.profiles set dealer_id = 'f9111111-1111-4111-8111-111111111111', role = 'viewer' where id = 'f9111111-1111-4111-8111-111111111140';
update public.profiles set dealer_id = 'f9111111-1111-4111-8111-111111111111', role = 'finance' where id = 'f9111111-1111-4111-8111-111111111150';
update public.profiles set dealer_id = 'f9222222-2222-4222-8222-222222222222', role = 'service' where id = 'f9222222-2222-4222-8222-222222222210';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('f9111111-1111-4111-8111-111111111201', 'f9111111-1111-4111-8111-111111111111', 'Cliente A', 'e1', 'h1');
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('f9111111-1111-4111-8111-111111111301', 'f9111111-1111-4111-8111-111111111111', 'FU-A1', 'FOLLOWUPVIN0000A1', 'Toyota', 'Corolla', 'available'),
  ('f9111111-1111-4111-8111-111111111302', 'f9111111-1111-4111-8111-111111111111', 'FU-A2', 'FOLLOWUPVIN0000A2', 'Kia', 'Rio', 'available');
insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total) values
  ('f9111111-1111-4111-8111-111111111401', 'f9111111-1111-4111-8111-111111111111', 'OV-FU-A1', 'f9111111-1111-4111-8111-111111111201', 'f9111111-1111-4111-8111-111111111301', 'draft', 100, 'DOP', 100, 0, 100),
  ('f9111111-1111-4111-8111-111111111402', 'f9111111-1111-4111-8111-111111111111', 'OV-FU-A2', 'f9111111-1111-4111-8111-111111111201', 'f9111111-1111-4111-8111-111111111302', 'draft', 100, 'DOP', 100, 0, 100);

-- La validación documental y de factura de la venta tiene sus propias pruebas; aquí solo se prepara el estado.
set local session_replication_role = replica;
update public.sale_orders set status = 'invoiced' where id in ('f9111111-1111-4111-8111-111111111401', 'f9111111-1111-4111-8111-111111111402');
set local session_replication_role = origin;
alter table public.sale_orders disable trigger sale_order_document_transitions;
insert into public.invoices (id, dealer_id, invoice_no, order_id, ncf_type, ncf, customer_id, customer_name, total, currency) values
  ('f9111111-1111-4111-8111-111111111501', 'f9111111-1111-4111-8111-111111111111', 'INV-FU-A1', 'f9111111-1111-4111-8111-111111111401', 'B02', 'B0200077001', 'f9111111-1111-4111-8111-111111111201', 'Cliente A', 100, 'DOP'),
  ('f9111111-1111-4111-8111-111111111502', 'f9111111-1111-4111-8111-111111111111', 'INV-FU-A2', 'f9111111-1111-4111-8111-111111111402', 'B02', 'B0200077002', 'f9111111-1111-4111-8111-111111111201', 'Cliente A', 100, 'DOP');
insert into public.sale_deliveries (dealer_id, sale_order_id, delivered_at, odometer_km, received_by, vehicle_condition, keys_count, documents_delivered) values
  ('f9111111-1111-4111-8111-111111111111', 'f9111111-1111-4111-8111-111111111401', '2026-10-01 15:00:00+00', 100, 'Cliente A', 'Sin rayones', 2, 'Matrícula'),
  ('f9111111-1111-4111-8111-111111111111', 'f9111111-1111-4111-8111-111111111402', '2026-10-01 15:00:00+00', 200, 'Cliente A', 'Sin rayones', 2, 'Matrícula');

select is((select count(*) from public.post_sale_followups), 0::bigint, 'sin autorizar la entrega no nace el seguimiento');

-- El administrador autoriza las dos entregas.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f9111111-1111-4111-8111-111111111120', true);
select lives_ok($$select public.authorize_sale_delivery('f9111111-1111-4111-8111-111111111401')$$, 'se autoriza la primera entrega');
select lives_ok($$select public.authorize_sale_delivery('f9111111-1111-4111-8111-111111111402')$$, 'se autoriza la segunda entrega');
select is((select count(*) from public.post_sale_followups), 2::bigint, 'cada entrega autorizada crea su seguimiento');
select is(
  (select due_date from public.post_sale_followups where sale_order_id = 'f9111111-1111-4111-8111-111111111401'),
  '2026-10-31'::date, 'el seguimiento toca 30 días después de la entrega'
);
select is(
  (select customer_id from public.post_sale_followups where sale_order_id = 'f9111111-1111-4111-8111-111111111401'),
  'f9111111-1111-4111-8111-111111111201'::uuid, 'el seguimiento queda ligado al cliente de la venta'
);

-- El backfill recupera seguimientos faltantes de entregas autorizadas y es idempotente.
reset role;
delete from public.post_sale_followups where sale_order_id = 'f9111111-1111-4111-8111-111111111402';
select lives_ok($$insert into public.post_sale_followups (dealer_id, sale_order_id, customer_id, order_no, vehicle_label, due_date)
  select d.dealer_id, d.sale_order_id, o.customer_id, o.order_no,
         nullif(btrim(concat_ws(' ', v.make, v.model, v.year::text)), ''),
         (d.delivered_at at time zone 'America/Santo_Domingo')::date + 30
  from public.sale_deliveries d
  join public.sale_orders o on o.id = d.sale_order_id and o.dealer_id = d.dealer_id
  left join public.vehicles v on v.id = o.vehicle_id and v.dealer_id = o.dealer_id
  where d.authorized_at is not null
  on conflict do nothing$$, 'el backfill restaura seguimientos de entregas autorizadas');
select lives_ok($$insert into public.post_sale_followups (dealer_id, sale_order_id, customer_id, order_no, vehicle_label, due_date)
  select d.dealer_id, d.sale_order_id, o.customer_id, o.order_no,
         nullif(btrim(concat_ws(' ', v.make, v.model, v.year::text)), ''),
         (d.delivered_at at time zone 'America/Santo_Domingo')::date + 30
  from public.sale_deliveries d
  join public.sale_orders o on o.id = d.sale_order_id and o.dealer_id = d.dealer_id
  left join public.vehicles v on v.id = o.vehicle_id and v.dealer_id = o.dealer_id
  where d.authorized_at is not null
  on conflict do nothing$$, 'el backfill repetido no falla');
select is((select count(*) from public.post_sale_followups), 2::bigint, 'el backfill repetido no duplica seguimientos');

-- Ventas puede consultar el seguimiento, pero no registrar intentos.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f9111111-1111-4111-8111-111111111110', true);
select is((select count(*) from public.post_sale_followups), 2::bigint, 'ventas ve los seguimientos');
select throws_ok(
  $$select public.record_followup_attempt((select id from public.post_sale_followups where sale_order_id = 'f9111111-1111-4111-8111-111111111401' limit 1), 'no_answer')$$,
  '42501', null, 'ventas no registra intentos'
);
select set_config('request.jwt.claim.sub', 'f9111111-1111-4111-8111-111111111140', true);
select throws_ok(
  $$select public.record_followup_attempt((select id from public.post_sale_followups where sale_order_id = 'f9111111-1111-4111-8111-111111111401'), 'no_answer')$$,
  '42501', null, 'viewer no registra intentos'
);
select set_config('request.jwt.claim.sub', 'f9111111-1111-4111-8111-111111111150', true);
select throws_ok(
  $$select public.record_followup_attempt((select id from public.post_sale_followups where sale_order_id = 'f9111111-1111-4111-8111-111111111401'), 'no_answer')$$,
  '42501', null, 'finance no registra intentos'
);

-- Servicio al cliente.
select set_config('request.jwt.claim.sub', 'f9111111-1111-4111-8111-111111111130', true);
select is((select count(*) from public.post_sale_followups), 2::bigint, 'servicio ve los seguimientos');
select throws_ok(
  $$update public.post_sale_followups set status = 'completed'$$,
  '42501', null, 'el estado solo cambia por el registro de intentos'
);

reset role;
-- Las dos entregas ya cumplieron 30 días: el vencimiento pasó.
update public.post_sale_followups set due_date = (now() at time zone 'America/Santo_Domingo')::date;
update public.post_sale_followups set due_date = due_date + 5 where sale_order_id = 'f9111111-1111-4111-8111-111111111402';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f9111111-1111-4111-8111-111111111130', true);

select throws_ok(
  $$select public.record_followup_attempt((select id from public.post_sale_followups where sale_order_id = 'f9111111-1111-4111-8111-111111111402'), 'no_answer')$$,
  '23514', null, 'no se contacta antes del vencimiento'
);

-- Primer seguimiento: no contesta tres veces.
select is(
  public.record_followup_attempt((select id from public.post_sale_followups where sale_order_id = 'f9111111-1111-4111-8111-111111111401'), 'no_answer', 'Buzón de voz'),
  'pending', 'primer intento sin respuesta: sigue pendiente'
);
select is(
  public.record_followup_attempt((select id from public.post_sale_followups where sale_order_id = 'f9111111-1111-4111-8111-111111111401'), 'no_answer'),
  'pending', 'primer reintento sin respuesta: sigue pendiente'
);
select is(
  public.record_followup_attempt((select id from public.post_sale_followups where sale_order_id = 'f9111111-1111-4111-8111-111111111401'), 'no_answer'),
  'unreachable', 'segundo reintento sin respuesta: queda sin contacto'
);
select is(
  (select attempts_count from public.post_sale_followups where sale_order_id = 'f9111111-1111-4111-8111-111111111401'),
  3::smallint, 'se cuentan tres intentos'
);
select throws_ok(
  $$select public.record_followup_attempt((select id from public.post_sale_followups where sale_order_id = 'f9111111-1111-4111-8111-111111111401'), 'no_answer')$$,
  '23514', 'Este seguimiento ya está cerrado', 'un seguimiento cerrado no recibe más intentos'
);
select is(
  (select count(*) from public.post_sale_followup_attempts), 3::bigint, 'cada intento queda registrado'
);
select set_config('request.jwt.claim.sub', 'f9111111-1111-4111-8111-111111111110', true);
select is((select count(*) from public.post_sale_followup_attempts), 3::bigint, 'ventas ve los intentos registrados');

-- Segundo seguimiento: el cliente contesta.
reset role;
update public.post_sale_followups set due_date = (now() at time zone 'America/Santo_Domingo')::date where sale_order_id = 'f9111111-1111-4111-8111-111111111402';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f9111111-1111-4111-8111-111111111130', true);

select throws_ok(
  $$select public.record_followup_attempt((select id from public.post_sale_followups where sale_order_id = 'f9111111-1111-4111-8111-111111111402'), 'answered')$$,
  '23514', 'Completa la encuesta del cliente', 'si contestó, la encuesta es obligatoria'
);
select throws_ok(
  $$select public.record_followup_attempt((select id from public.post_sale_followups where sale_order_id = 'f9111111-1111-4111-8111-111111111402'), 'answered', null,
    '{"experience_comment":"Buena","had_mechanical_failure":true,"response_time_ok":true}'::jsonb)$$,
  '23514', null, 'si hubo falla, hay que detallarla e indicar si se reportó'
);
select is(
  (select attempts_count from public.post_sale_followups where sale_order_id = 'f9111111-1111-4111-8111-111111111402'),
  0::smallint, 'una encuesta rechazada no cuenta como intento'
);
select is(
  public.record_followup_attempt((select id from public.post_sale_followups where sale_order_id = 'f9111111-1111-4111-8111-111111111402'), 'answered', 'Habló con la esposa',
    '{"experience_comment":"Muy buena","had_mechanical_failure":true,"failure_details":"Ruido en la suspensión","failure_reported":true,"response_time_ok":false,"suggestions":"Más rapidez en el taller"}'::jsonb),
  'completed', 'con la encuesta completa el seguimiento se cierra'
);
select is(
  (select failure_details || '|' || response_time_ok::text || '|' || (completed_by = 'f9111111-1111-4111-8111-111111111130')::text from public.post_sale_followups where sale_order_id = 'f9111111-1111-4111-8111-111111111402'),
  'Ruido en la suspensión|false|true', 'la encuesta y quién la hizo quedan guardadas'
);

-- Otro dealer no ve nada.
select set_config('request.jwt.claim.sub', 'f9222222-2222-4222-8222-222222222210', true);
select is((select count(*) from public.post_sale_followups), 0::bigint, 'otro dealer no ve los seguimientos');
select throws_ok(
  $$select public.record_followup_attempt((select id from public.post_sale_followups where sale_order_id = 'f9111111-1111-4111-8111-111111111402'), 'no_answer')$$,
  null, null, 'otro dealer no registra intentos de un seguimiento ajeno'
);

reset role;
select * from finish();
rollback;
