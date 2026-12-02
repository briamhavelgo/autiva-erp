create extension if not exists pgtap with schema extensions;

begin;
select plan(26);

insert into public.dealers (id, name, slug, status, plan) values
  ('f7111111-1111-4111-8111-111111111111', 'Reschedule A', 'reschedule-a', 'active', 'pro'),
  ('f7222222-2222-4222-8222-222222222222', 'Reschedule B', 'reschedule-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f7111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'rs-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RS A Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f7222222-2222-4222-8222-222222222210', 'authenticated', 'authenticated', 'rs-b-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RS B Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f7111111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'rs-a-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RS A Manager"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f7111111-1111-4111-8111-111111111111', role = 'sales' where id = 'f7111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'f7222222-2222-4222-8222-222222222222', role = 'sales' where id = 'f7222222-2222-4222-8222-222222222210';
update public.profiles set dealer_id = 'f7111111-1111-4111-8111-111111111111', role = 'sales' where id = 'f7111111-1111-4111-8111-111111111120';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('f7111111-1111-4111-8111-111111111201', 'f7111111-1111-4111-8111-111111111111', 'Cliente A', 'e1', 'h1'),
  ('f7222222-2222-4222-8222-222222222201', 'f7222222-2222-4222-8222-222222222222', 'Cliente B', 'e2', 'h2');
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('f7111111-1111-4111-8111-111111111301', 'f7111111-1111-4111-8111-111111111111', 'RS-A1', 'RESCHEDVIN000A001', 'Toyota', 'Corolla', 'available'),
  ('f7222222-2222-4222-8222-222222222301', 'f7222222-2222-4222-8222-222222222222', 'RS-B1', 'RESCHEDVIN000B001', 'Kia', 'Rio', 'available');
insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total) values
  ('f7111111-1111-4111-8111-111111111401', 'f7111111-1111-4111-8111-111111111111', 'OV-RS-A1', 'f7111111-1111-4111-8111-111111111201', 'f7111111-1111-4111-8111-111111111301', 'confirmed', 100, 'DOP', 100, 0, 100),
  ('f7222222-2222-4222-8222-222222222401', 'f7222222-2222-4222-8222-222222222222', 'OV-RS-B1', 'f7222222-2222-4222-8222-222222222201', 'f7222222-2222-4222-8222-222222222301', 'confirmed', 100, 'DOP', 100, 0, 100);
insert into public.sale_agreements (id, dealer_id, sale_order_id, agreement_type, description, assigned_to, committed_date, idempotency_key) values
  ('f7111111-1111-4111-8111-111111111501', 'f7111111-1111-4111-8111-111111111111', 'f7111111-1111-4111-8111-111111111401', 'review', 'Revisión', 'f7111111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date, 'f7111111-1111-4111-8111-111111111801'),
  ('f7111111-1111-4111-8111-111111111502', 'f7111111-1111-4111-8111-111111111111', 'f7111111-1111-4111-8111-111111111401', 'gift', 'Regalo', 'f7111111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date, 'f7111111-1111-4111-8111-111111111802'),
  ('f7222222-2222-4222-8222-222222222501', 'f7222222-2222-4222-8222-222222222222', 'f7222222-2222-4222-8222-222222222401', 'review', 'Revisión B', 'f7222222-2222-4222-8222-222222222210', (now() at time zone 'America/Santo_Domingo')::date, 'f7222222-2222-4222-8222-222222222801');

select is(
  (select original_committed_date from public.sale_agreements where id = 'f7111111-1111-4111-8111-111111111501'),
  (now() at time zone 'America/Santo_Domingo')::date, 'al registrar un acuerdo se guarda la fecha original'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f7111111-1111-4111-8111-111111111110', true);

select throws_ok(
  $$update public.sale_agreements set committed_date = (now() at time zone 'America/Santo_Domingo')::date + 19 where id = 'f7111111-1111-4111-8111-111111111501'$$,
  '23514', 'Indica el motivo de la reprogramación', 'reprogramar exige motivo'
);
select lives_ok(
  $$update public.sale_agreements set committed_date = (now() at time zone 'America/Santo_Domingo')::date + 19, reschedule_reason = 'El cliente viaja hasta el 15' where id = 'f7111111-1111-4111-8111-111111111501'$$,
  'reprogramar con motivo funciona'
);
select is(
  (select committed_date::text || '/' || original_committed_date::text from public.sale_agreements where id = 'f7111111-1111-4111-8111-111111111501'),
  format('%s/%s',
    (now() at time zone 'America/Santo_Domingo')::date + 19,
    (now() at time zone 'America/Santo_Domingo')::date), 'la fecha cambia y la original se conserva'
);
select is(
  (select reschedule_reason from public.sale_agreements where id = 'f7111111-1111-4111-8111-111111111501'),
  null::text, 'el motivo no queda guardado en el acuerdo, solo en el historial'
);
select is(
  (select reason || ' | ' || (meta->>'from') || ' -> ' || (meta->>'to') || ' | ' || (actor_id = 'f7111111-1111-4111-8111-111111111110')::text
   from public.sale_agreement_events where agreement_id = 'f7111111-1111-4111-8111-111111111501' and event_type = 'rescheduled'),
  format('El cliente viaja hasta el 15 | %s -> %s | true',
    (now() at time zone 'America/Santo_Domingo')::date,
    (now() at time zone 'America/Santo_Domingo')::date + 19),
  'el historial conserva el motivo, la fecha anterior, la nueva y quién lo hizo'
);
select lives_ok(
  $$update public.sale_agreements set description = 'Revisión completa', reschedule_reason = 'sin cambio de fecha' where id = 'f7111111-1111-4111-8111-111111111501'$$,
  'editar sin cambiar la fecha no exige motivo'
);
select is(
  (select count(*) from public.sale_agreement_events where agreement_id = 'f7111111-1111-4111-8111-111111111501' and event_type = 'rescheduled'),
  1::bigint, 'editar sin cambiar la fecha no genera una reprogramación'
);
select throws_ok(
  $$update public.sale_agreements set original_committed_date = '2026-01-01' where id = 'f7111111-1111-4111-8111-111111111501'$$,
  '42501', null, 'la fecha original no se puede modificar'
);

-- Un acuerdo cerrado no se reprograma.
select throws_ok(
  $$update public.sale_agreements set status = 'cancelled', status_reason = 'Renunció' where id = 'f7111111-1111-4111-8111-111111111502'$$,
  '42501', 'Solo el gerente o el administrador puede cancelar un acuerdo', 'un vendedor no cancela el segundo acuerdo'
);
reset role;
select set_config('request.jwt.claim.sub', '', true);
select lives_ok(
  $$update public.sale_agreements set status = 'cancelled', status_reason = 'Renunció' where id = 'f7111111-1111-4111-8111-111111111502'$$,
  'se cancela el segundo acuerdo'
);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f7111111-1111-4111-8111-111111111110', true);
select throws_ok(
  $$update public.sale_agreements set committed_date = (now() at time zone 'America/Santo_Domingo')::date + 29, reschedule_reason = 'Intento' where id = 'f7111111-1111-4111-8111-111111111502'$$,
  '42501', null, 'un acuerdo cerrado no se reprograma'
);

-- La autoridad de base de datos rechaza altas/reprogramaciones retroactivas, sin invalidar históricos.
select throws_ok(
  $$insert into public.sale_agreements (dealer_id, sale_order_id, agreement_type, description, assigned_to, committed_date, idempotency_key)
    values ('f7111111-1111-4111-8111-111111111111', 'f7111111-1111-4111-8111-111111111401', 'other', 'Alta pasada', 'f7111111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date - 1, 'f7111111-1111-4111-8111-111111111803')$$,
  '23514', 'La fecha comprometida no puede ser pasada', 'la base rechaza nuevas fechas de compromiso pasadas'
);
reset role;
insert into public.sale_agreements (id, dealer_id, sale_order_id, agreement_type, description, assigned_to, committed_date, idempotency_key)
values (
  'f7111111-1111-4111-8111-111111111503', 'f7111111-1111-4111-8111-111111111111',
  'f7111111-1111-4111-8111-111111111401',
  'other', 'Acuerdo histórico', 'f7111111-1111-4111-8111-111111111110',
  (now() at time zone 'America/Santo_Domingo')::date, 'f7111111-1111-4111-8111-111111111803'
);
alter table public.sale_agreements disable trigger sale_agreements_committed_date_not_past;
update public.sale_agreements
set committed_date = (now() at time zone 'America/Santo_Domingo')::date - 30,
    reschedule_reason = 'Migración de acuerdo histórico'
where id = 'f7111111-1111-4111-8111-111111111503';
alter table public.sale_agreements enable trigger sale_agreements_committed_date_not_past;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f7111111-1111-4111-8111-111111111110', true);
select lives_ok(
  $$update public.sale_agreements set description = 'Histórico actualizado' where id = 'f7111111-1111-4111-8111-111111111503'$$,
  'un acuerdo histórico permite editar otros campos sin cambiar su fecha'
);
select is(
  (select committed_date from public.sale_agreements where id = 'f7111111-1111-4111-8111-111111111503'),
  (now() at time zone 'America/Santo_Domingo')::date - 30,
  'la edición conserva la fecha histórica'
);
select throws_ok(
  $$update public.sale_agreements set committed_date = (now() at time zone 'America/Santo_Domingo')::date - 1, reschedule_reason = 'Cambio retroactivo' where id = 'f7111111-1111-4111-8111-111111111501'$$,
  '23514', 'La fecha comprometida no puede ser pasada', 'la base rechaza reprogramar a una fecha pasada'
);

-- Se registra una sola edición de campos de negocio; una escritura no-op no añade eventos.
select lives_ok(
  $$update public.sale_agreements
    set agreement_type = 'gift', description = 'Descripción editada', conditions = 'Condiciones editadas',
        assigned_to = 'f7111111-1111-4111-8111-111111111120'
    where id = 'f7111111-1111-4111-8111-111111111501'$$,
  'tipo, descripción, condiciones y responsable pueden editarse juntos'
);
select is(
  (select count(*) from public.sale_agreement_events where agreement_id = 'f7111111-1111-4111-8111-111111111501' and event_type = 'edited' and meta->'changed_fields' @> '["agreement_type"]'::jsonb),
  1::bigint, 'la edición combinada produce un único evento'
);
select is(
  (select meta->'changed_fields' from public.sale_agreement_events where agreement_id = 'f7111111-1111-4111-8111-111111111501' and event_type = 'edited' and meta->'changed_fields' @> '["agreement_type"]'::jsonb),
  '["agreement_type", "description", "conditions", "assigned_to"]'::jsonb,
  'la auditoría enumera los campos que realmente cambiaron'
);
select is(
  (select (actor_id = 'f7111111-1111-4111-8111-111111111110' and created_at is not null) from public.sale_agreement_events where agreement_id = 'f7111111-1111-4111-8111-111111111501' and event_type = 'edited' and meta->'changed_fields' @> '["agreement_type"]'::jsonb),
  true, 'la edición conserva actor e instante'
);
-- Tras reasignar el acuerdo, el nuevo responsable es quien puede seguir editándolo.
select set_config('request.jwt.claim.sub', 'f7111111-1111-4111-8111-111111111120', true);
select lives_ok(
  $$update public.sale_agreements
    set agreement_type = 'gift', description = 'Descripción editada', conditions = 'Condiciones editadas',
        assigned_to = 'f7111111-1111-4111-8111-111111111120'
    where id = 'f7111111-1111-4111-8111-111111111501'$$,
  'repetir los mismos valores no es una edición de negocio'
);
select is(
  (select count(*) from public.sale_agreement_events where agreement_id = 'f7111111-1111-4111-8111-111111111501' and event_type = 'edited'),
  2::bigint, 'un no-op no duplica el evento de edición'
);
select lives_ok(
  $$update public.sale_agreements
    set committed_date = (now() at time zone 'America/Santo_Domingo')::date + 23, reschedule_reason = 'Cambio acordado',
        description = 'Reprogramado y editado'
    where id = 'f7111111-1111-4111-8111-111111111501'$$,
  'una reprogramación combinada conserva su flujo de motivo e historial'
);
select is(
  (select count(*) from public.sale_agreement_events where agreement_id = 'f7111111-1111-4111-8111-111111111501' and event_type = 'rescheduled'),
  2::bigint, 'la reprogramación combinada conserva el único evento de reprogramación'
);
select is(
  (select meta->'changed_fields' from public.sale_agreement_events where agreement_id = 'f7111111-1111-4111-8111-111111111501' and event_type = 'rescheduled' order by created_at desc limit 1),
  '["description"]'::jsonb, 'el evento de reprogramación incluye los demás campos editados en esa misma escritura'
);
select is(
  (select count(*) from public.sale_agreement_events where agreement_id = 'f7111111-1111-4111-8111-111111111501' and event_type = 'edited'),
  2::bigint, 'la reprogramación combinada no añade un segundo evento de edición'
);

select * from finish();
rollback;
