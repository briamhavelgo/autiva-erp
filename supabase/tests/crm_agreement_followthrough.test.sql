create extension if not exists pgtap with schema extensions;

begin;
select plan(59);

insert into public.dealers (id, name, slug, status, plan) values
  ('f6111111-1111-4111-8111-111111111111', 'Followthrough A', 'followthrough-a', 'active', 'pro'),
  ('f6222222-2222-4222-8222-222222222222', 'Followthrough B', 'followthrough-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f6111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'ft-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"FT A Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f6111111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'ft-a-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"FT A Manager"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f6111111-1111-4111-8111-111111111130', 'authenticated', 'authenticated', 'ft-a-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"FT A Viewer"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f6111111-1111-4111-8111-111111111140', 'authenticated', 'authenticated', 'ft-a-sales2@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"FT A Sales 2"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f6222222-2222-4222-8222-222222222210', 'authenticated', 'authenticated', 'ft-b-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"FT B Sales"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f6111111-1111-4111-8111-111111111111', role = 'sales'   where id = 'f6111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'f6111111-1111-4111-8111-111111111111', role = 'manager' where id = 'f6111111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'f6111111-1111-4111-8111-111111111111', role = 'viewer'  where id = 'f6111111-1111-4111-8111-111111111130';
update public.profiles set dealer_id = 'f6111111-1111-4111-8111-111111111111', role = 'sales'   where id = 'f6111111-1111-4111-8111-111111111140';
update public.profiles set dealer_id = 'f6222222-2222-4222-8222-222222222222', role = 'sales'   where id = 'f6222222-2222-4222-8222-222222222210';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('f6111111-1111-4111-8111-111111111201', 'f6111111-1111-4111-8111-111111111111', 'Cliente A', 'e1', 'h1'),
  ('f6222222-2222-4222-8222-222222222201', 'f6222222-2222-4222-8222-222222222222', 'Cliente B', 'e2', 'h2');
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('f6111111-1111-4111-8111-111111111301', 'f6111111-1111-4111-8111-111111111111', 'FT-A1', 'FOLLOWVIN0000A001', 'Toyota', 'Corolla', 'available'),
  ('f6222222-2222-4222-8222-222222222301', 'f6222222-2222-4222-8222-222222222222', 'FT-B1', 'FOLLOWVIN0000B001', 'Kia', 'Rio', 'available');
insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total) values
  ('f6111111-1111-4111-8111-111111111401', 'f6111111-1111-4111-8111-111111111111', 'OV-FT-A1', 'f6111111-1111-4111-8111-111111111201', 'f6111111-1111-4111-8111-111111111301', 'confirmed', 100, 'DOP', 100, 0, 100),
  ('f6222222-2222-4222-8222-222222222401', 'f6222222-2222-4222-8222-222222222222', 'OV-FT-B1', 'f6222222-2222-4222-8222-222222222201', 'f6222222-2222-4222-8222-222222222301', 'confirmed', 100, 'DOP', 100, 0, 100);

-- Tres acuerdos del dealer A y uno del B.
insert into public.sale_agreements (id, dealer_id, sale_order_id, agreement_type, description, assigned_to, committed_date, idempotency_key) values
  ('f6111111-1111-4111-8111-111111111501', 'f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-111111111401', 'review', 'Revisión', 'f6111111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date, 'f6111111-1111-4111-8111-111111111801'),
  ('f6111111-1111-4111-8111-111111111502', 'f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-111111111401', 'gift', 'Regalo', 'f6111111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date, 'f6111111-1111-4111-8111-111111111802'),
  ('f6111111-1111-4111-8111-111111111503', 'f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-111111111401', 'benefit', 'Beneficio', 'f6111111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date, 'f6111111-1111-4111-8111-111111111803'),
  ('f6222222-2222-4222-8222-222222222501', 'f6222222-2222-4222-8222-222222222222', 'f6222222-2222-4222-8222-222222222401', 'review', 'Revisión B', 'f6222222-2222-4222-8222-222222222210', (now() at time zone 'America/Santo_Domingo')::date, 'f6222222-2222-4222-8222-222222222801');

-- Vendedor del dealer A.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6111111-1111-4111-8111-111111111110', true);

select lives_ok(
  $$insert into public.sale_agreement_steps (dealer_id, agreement_id, title, assigned_to)
    values ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-111111111501', 'Agendar el taller', 'f6111111-1111-4111-8111-111111111110')$$,
  'un vendedor agrega un paso a un acuerdo pendiente'
);
select lives_ok(
  $$insert into public.sale_agreement_steps (dealer_id, agreement_id, title)
    values ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-111111111501', 'Confirmar con el cliente')$$,
  'el segundo paso se agrega sin responsable'
);
select is(
  (select string_agg(position::text, ',' order by position) from public.sale_agreement_steps where agreement_id = 'f6111111-1111-4111-8111-111111111501'),
  '1,2', 'los pasos se numeran en orden'
);
select throws_ok(
  $$insert into public.sale_agreement_steps (dealer_id, agreement_id, title)
    values ('f6111111-1111-4111-8111-111111111111', 'f6222222-2222-4222-8222-222222222501', 'Paso ajeno')$$,
  '23503', null, 'no se agregan pasos a un acuerdo de otro dealer'
);
select throws_ok(
  $$insert into public.sale_agreement_steps (dealer_id, agreement_id, title, assigned_to)
    values ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-111111111501', 'Paso', 'f6222222-2222-4222-8222-222222222210')$$,
  '42501', null, 'el responsable del paso debe ser del mismo dealer'
);
select lives_ok(
  $$update public.sale_agreement_steps set status = 'done' where title = 'Agendar el taller'$$,
  'se marca un paso como hecho'
);
select is(
  (select completed_by from public.sale_agreement_steps where title = 'Agendar el taller'),
  'f6111111-1111-4111-8111-111111111110'::uuid, 'el paso guarda quién lo completó'
);

-- Cierre del acuerdo 1 (tiene un paso pendiente).
select throws_ok(
  $$update public.sale_agreements set status = 'fulfilled' where id = 'f6111111-1111-4111-8111-111111111501'$$,
  '23514', 'Indica la fecha real de cumplimiento', 'cumplir exige la fecha real'
);
select throws_ok(
  $$update public.sale_agreements set status = 'fulfilled', fulfilled_on = (now() at time zone 'America/Santo_Domingo')::date + 2 where id = 'f6111111-1111-4111-8111-111111111502'$$,
  '23514', 'La fecha de cumplimiento no puede ser futura', 'la fecha real no puede ser futura'
);
select throws_ok(
  $$update public.sale_agreements set status = 'fulfilled', fulfilled_on = (now() at time zone 'America/Santo_Domingo')::date, status_reason = 'Lo cerré yo' where id = 'f6111111-1111-4111-8111-111111111501'$$,
  '42501', 'Hay pasos pendientes: solo la gerencia puede autorizar el cierre del acuerdo', 'un vendedor no cierra un acuerdo con pasos pendientes'
);
select set_config('request.jwt.claim.sub', 'f6111111-1111-4111-8111-111111111120', true);
select throws_ok(
  $$update public.sale_agreements set status = 'fulfilled', fulfilled_on = (now() at time zone 'America/Santo_Domingo')::date where id = 'f6111111-1111-4111-8111-111111111501'$$,
  '23514', 'Hay pasos pendientes: indica el motivo para cerrar el acuerdo', 'la gerencia debe indicar el motivo al cerrar con pasos pendientes'
);
select lives_ok(
  $$update public.sale_agreements set status = 'fulfilled', fulfilled_on = (now() at time zone 'America/Santo_Domingo')::date, status_reason = 'El cliente lo cerró en persona' where id = 'f6111111-1111-4111-8111-111111111501'$$,
  'la gerencia cierra con motivo aunque haya un paso pendiente'
);
select set_config('request.jwt.claim.sub', 'f6111111-1111-4111-8111-111111111110', true);
-- B1: un regalo o beneficio exige evidencia para cumplirse.
select throws_ok(
  $$update public.sale_agreements set status = 'fulfilled', fulfilled_on = (now() at time zone 'America/Santo_Domingo')::date where id = 'f6111111-1111-4111-8111-111111111502'$$,
  '23514', 'Adjunta la evidencia (foto o documento firmado) antes de cumplir un beneficio o regalo', 'un regalo sin evidencia no se cumple'
);
select lives_ok(
  $$insert into public.sale_agreement_evidence (dealer_id, agreement_id, file_path, file_name, content_type, size_bytes)
    values ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-111111111502', 'f6111111-1111-4111-8111-111111111111/f6111111-1111-4111-8111-111111111502/recibo.pdf', 'recibo.pdf', 'application/pdf', 2048)$$,
  'se adjunta la evidencia del regalo'
);
select lives_ok(
  $$update public.sale_agreements set status = 'fulfilled', fulfilled_on = (now() at time zone 'America/Santo_Domingo')::date where id = 'f6111111-1111-4111-8111-111111111502'$$,
  'con evidencia y sin pasos pendientes el regalo se cumple solo con la fecha real'
);
select throws_ok(
  $$update public.sale_agreements set description = 'Cambio' where id = 'f6111111-1111-4111-8111-111111111502'$$,
  '42501', null, 'un acuerdo cumplido no se edita'
);
select throws_ok(
  $$insert into public.sale_agreement_steps (dealer_id, agreement_id, title)
    values ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-111111111501', 'Paso tardío')$$,
  '23514', null, 'no se agregan pasos a un acuerdo cumplido'
);

-- Cancelación: solo gerencia.
select throws_ok(
  $$update public.sale_agreements set status = 'cancelled', status_reason = 'El cliente renunció al beneficio' where id = 'f6111111-1111-4111-8111-111111111503'$$,
  '42501', 'Solo el gerente o el administrador puede cancelar un acuerdo', 'un vendedor no cancela acuerdos'
);
select set_config('request.jwt.claim.sub', 'f6111111-1111-4111-8111-111111111120', true);
select throws_ok(
  $$update public.sale_agreements set status = 'cancelled' where id = 'f6111111-1111-4111-8111-111111111503'$$,
  '23514', 'Indica el motivo de la cancelación', 'cancelar exige motivo'
);
select lives_ok(
  $$update public.sale_agreements set status = 'cancelled', status_reason = 'El cliente renunció al beneficio' where id = 'f6111111-1111-4111-8111-111111111503'$$,
  'cancelar con motivo funciona'
);
select throws_ok(
  $$update public.sale_agreements set status = 'fulfilled', fulfilled_on = (now() at time zone 'America/Santo_Domingo')::date where id = 'f6111111-1111-4111-8111-111111111503'$$,
  '42501', null, 'un acuerdo cancelado no pasa a cumplido sin reabrirse'
);

-- Reapertura: solo gerencia y con motivo.
select set_config('request.jwt.claim.sub', 'f6111111-1111-4111-8111-111111111110', true);
select throws_ok(
  $$update public.sale_agreements set status = 'pending', status_reason = 'Error de captura' where id = 'f6111111-1111-4111-8111-111111111501'$$,
  '42501', 'Solo owner, admin o gerente puede reabrir un acuerdo', 'un vendedor no reabre acuerdos'
);
select set_config('request.jwt.claim.sub', 'f6111111-1111-4111-8111-111111111120', true);
select throws_ok(
  $$update public.sale_agreements set status = 'pending' where id = 'f6111111-1111-4111-8111-111111111501'$$,
  '23514', 'Indica el motivo de la reapertura', 'reabrir exige motivo'
);
select lives_ok(
  $$update public.sale_agreements set status = 'pending', status_reason = 'Falta el paso pendiente' where id = 'f6111111-1111-4111-8111-111111111501'$$,
  'el gerente reabre con motivo'
);
select is(
  (select fulfilled_on from public.sale_agreements where id = 'f6111111-1111-4111-8111-111111111501'),
  null::date, 'al reabrir se limpia la fecha real'
);

-- A5: solo el responsable, quien lo registró y la gerencia gestionan un acuerdo.
select set_config('request.jwt.claim.sub', 'f6111111-1111-4111-8111-111111111140', true);
select throws_ok(
  $$update public.sale_agreements set description = 'Lo cambio yo' where id = 'f6111111-1111-4111-8111-111111111501'$$,
  '42501', 'Solo el responsable, quien registró el acuerdo o la gerencia pueden modificarlo', 'otro vendedor no edita un acuerdo ajeno'
);
select throws_ok(
  $$insert into public.sale_agreement_steps (dealer_id, agreement_id, title)
    values ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-111111111501', 'Paso ajeno')$$,
  '42501', 'Solo el responsable, quien registró el acuerdo o la gerencia pueden gestionar sus pasos', 'otro vendedor no agrega pasos a un acuerdo ajeno'
);
select throws_ok(
  $$update public.sale_agreement_steps set status = 'done' where title = 'Confirmar con el cliente' and agreement_id = 'f6111111-1111-4111-8111-111111111501'$$,
  '42501', 'Solo el responsable, quien registró el acuerdo o la gerencia pueden gestionar sus pasos', 'otro vendedor no completa un paso sin responsable de un acuerdo ajeno'
);
select throws_ok(
  $$insert into public.sale_agreement_evidence (dealer_id, agreement_id, file_path, file_name, content_type, size_bytes)
    values ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-111111111501', 'f6111111-1111-4111-8111-111111111111/f6111111-1111-4111-8111-111111111501/x.pdf', 'x.pdf', 'application/pdf', 100)$$,
  '42501', 'Solo el responsable, quien registró el acuerdo o la gerencia pueden adjuntar evidencia', 'otro vendedor no adjunta evidencia a un acuerdo ajeno'
);
select lives_ok(
  $$insert into public.sale_agreements (dealer_id, sale_order_id, agreement_type, description, assigned_to, committed_date, idempotency_key)
    values ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-111111111401', 'review', 'Revisión del segundo vendedor', 'f6111111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date, 'f6111111-1111-4111-8111-111111111804')$$,
  'el segundo vendedor registra un acuerdo y se lo asigna a otro'
);
select lives_ok(
  $$update public.sale_agreements set description = 'Revisión corregida' where idempotency_key = 'f6111111-1111-4111-8111-111111111804'$$,
  'quien registró el acuerdo lo puede editar'
);
select set_config('request.jwt.claim.sub', 'f6111111-1111-4111-8111-111111111110', true);
select lives_ok(
  $$update public.sale_agreements set description = 'Revisión corregida por el responsable' where idempotency_key = 'f6111111-1111-4111-8111-111111111804'$$,
  'el responsable del acuerdo lo puede editar'
);
select set_config('request.jwt.claim.sub', 'f6111111-1111-4111-8111-111111111120', true);
select lives_ok(
  $$update public.sale_agreements set description = 'Revisión corregida por la gerencia' where idempotency_key = 'f6111111-1111-4111-8111-111111111804'$$,
  'la gerencia edita cualquier acuerdo'
);

-- A2: datos del beneficio.
select set_config('request.jwt.claim.sub', 'f6111111-1111-4111-8111-111111111110', true);
select lives_ok(
  $$insert into public.sale_agreements (dealer_id, sale_order_id, agreement_type, description, assigned_to, committed_date, benefit_amount, benefit_quantity, benefit_km_limit, valid_until, idempotency_key)
    values ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-111111111401', 'benefit', '24 lavados gratis', 'f6111111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date, 1200, 24, 5000, (now() at time zone 'America/Santo_Domingo')::date + 365, 'f6111111-1111-4111-8111-111111111805')$$,
  'un beneficio guarda monto, cantidad, kilometraje límite y vigencia'
);
select throws_ok(
  $$insert into public.sale_agreements (dealer_id, sale_order_id, agreement_type, description, assigned_to, committed_date, benefit_quantity, idempotency_key)
    values ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-111111111401', 'review', 'Revisión con cantidad', 'f6111111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date, 3, 'f6111111-1111-4111-8111-111111111806')$$,
  '23514', 'El monto, la cantidad, el kilometraje y la vigencia solo aplican a beneficios y regalos', 'una revisión no lleva datos de beneficio'
);
select throws_ok(
  $$update public.sale_agreements set valid_until = (now() at time zone 'America/Santo_Domingo')::date - 1 where idempotency_key = 'f6111111-1111-4111-8111-111111111805'$$,
  '23514', 'La vigencia no puede ser anterior a la fecha comprometida', 'la vigencia no puede ser anterior a la fecha comprometida'
);
select throws_ok(
  $$update public.sale_agreements set benefit_quantity = 0 where idempotency_key = 'f6111111-1111-4111-8111-111111111805'$$,
  '23514', null, 'la cantidad debe ser positiva'
);

-- Evidencia privada.
select set_config('request.jwt.claim.sub', 'f6111111-1111-4111-8111-111111111110', true);
select throws_ok(
  $$insert into public.sale_agreement_evidence (dealer_id, agreement_id, file_path, file_name, content_type, size_bytes)
    values ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-111111111502', 'otra-ruta/a.pdf', 'a.pdf', 'application/pdf', 100)$$,
  '23514', null, 'la ruta del archivo debe corresponder al acuerdo'
);
select lives_ok(
  $$insert into public.sale_agreement_evidence (dealer_id, agreement_id, file_path, file_name, content_type, size_bytes, description)
    values ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-111111111502', 'f6111111-1111-4111-8111-111111111111/f6111111-1111-4111-8111-111111111502/acta.pdf', 'acta.pdf', 'application/pdf', 1024, 'Acta de entrega')$$,
  'se adjunta evidencia a un acuerdo cumplido'
);
select throws_ok(
  $$insert into public.sale_agreement_evidence (dealer_id, agreement_id, file_path, file_name, content_type, size_bytes)
    values ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-111111111503', 'f6111111-1111-4111-8111-111111111111/f6111111-1111-4111-8111-111111111503/x.pdf', 'x.pdf', 'application/pdf', 100)$$,
  '23514', null, 'no se adjunta evidencia a un acuerdo cancelado'
);

-- Historial inmutable.
select is(
  (select string_agg(event_type, ',' order by created_at, event_type) from public.sale_agreement_events where agreement_id = 'f6111111-1111-4111-8111-111111111501'),
  'created,step_added,step_added,step_done,fulfilled,reopened',
  'el historial del acuerdo 1 conserva todos sus cambios'
);
select throws_ok(
  $$delete from public.sale_agreement_events where agreement_id = 'f6111111-1111-4111-8111-111111111501'$$,
  '42501', null, 'el historial no se borra'
);

-- Otros usuarios.
select set_config('request.jwt.claim.sub', 'f6111111-1111-4111-8111-111111111130', true);
select throws_ok(
  $$insert into public.sale_agreement_steps (dealer_id, agreement_id, title)
    values ('f6111111-1111-4111-8111-111111111111', 'f6111111-1111-4111-8111-111111111501', 'Intento')$$,
  '42501', null, 'el rol de solo lectura no agrega pasos'
);
-- Almacenamiento privado por dealer.
select set_config('request.jwt.claim.sub', 'f6111111-1111-4111-8111-111111111110', true);
select lives_ok(
  $$insert into storage.objects (bucket_id, name, owner) values ('agreement-evidence', 'f6111111-1111-4111-8111-111111111111/f6111111-1111-4111-8111-111111111502/prueba.pdf', 'f6111111-1111-4111-8111-111111111110')$$,
  'un vendedor guarda archivos en la carpeta de su dealer'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name, owner) values ('agreement-evidence', 'f6222222-2222-4222-8222-222222222222/f6222222-2222-4222-8222-222222222501/ajeno.pdf', 'f6111111-1111-4111-8111-111111111110')$$,
  '42501', null, 'un vendedor no guarda archivos en la carpeta de otro dealer'
);
select set_config('request.jwt.claim.sub', 'f6222222-2222-4222-8222-222222222210', true);
select is(
  (select count(*) from storage.objects where bucket_id = 'agreement-evidence'),
  0::bigint, 'otro dealer no ve los archivos de evidencia'
);

select set_config('request.jwt.claim.sub', 'f6222222-2222-4222-8222-222222222210', true);
select is(
  (select (select count(*) from public.sale_agreement_steps) + (select count(*) from public.sale_agreement_events where agreement_id = 'f6111111-1111-4111-8111-111111111501') + (select count(*) from public.sale_agreement_evidence)),
  0::bigint, 'otro dealer no ve pasos, historial ni evidencia'
);

reset role;
select set_config('request.jwt.claim.sub', 'f6111111-1111-4111-8111-111111111130', true);
select is(
  public.can_manage_sale_agreement(null, null),
  false, 'can_manage_sale_agreement devuelve false sin responsable ni creador'
);
select is(
  (select public from storage.buckets where id = 'agreement-evidence'),
  false, 'el bucket de evidencia es privado'
);

set local role service_role;
insert into public.sale_agreements (
  id, dealer_id, sale_order_id, agreement_type, description, assigned_to,
  created_by, committed_date, idempotency_key
) values (
  'f6111111-1111-4111-8111-111111111504', 'f6111111-1111-4111-8111-111111111111',
  'f6111111-1111-4111-8111-111111111401', 'review', 'Acuerdo sin creador',
  null, null, (now() at time zone 'America/Santo_Domingo')::date,
  'f6111111-1111-4111-8111-111111111807'
);
reset role;
select is(
  (select created_by from public.sale_agreements where id = 'f6111111-1111-4111-8111-111111111504'),
  null::uuid, 'un acuerdo creado por service_role conserva created_by NULL'
);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f6111111-1111-4111-8111-111111111140', true);
select throws_ok(
  $$update public.sale_agreements set description = 'Edición de tercero' where id = 'f6111111-1111-4111-8111-111111111504'$$,
  '42501', 'Solo el responsable, quien registró el acuerdo o la gerencia pueden modificarlo',
  'el trigger bloquea a un tercero si el creador fue dado de baja'
);
reset role;

-- A8: al cancelar la venta, sus acuerdos pendientes se cancelan solos.
select set_config('request.jwt.claim.sub', 'f6111111-1111-4111-8111-111111111120', true);
update public.sale_agreements
set status = 'pending', status_reason = 'Venta cancelada: el acuerdo se canceló automáticamente'
where id = 'f6111111-1111-4111-8111-111111111503';
select is(
  (select count(*) from public.sale_agreements where sale_order_id = 'f6111111-1111-4111-8111-111111111401' and status = 'pending'),
  5::bigint, 'antes de cancelar la venta hay cinco acuerdos pendientes'
);
select lives_ok(
  $$update public.sale_orders set status = 'cancelled' where id = 'f6111111-1111-4111-8111-111111111401'$$,
  'cancelar la venta no exige reemplazar el motivo del sistema'
);
select is(
  (select count(*) from public.sale_agreements where sale_order_id = 'f6111111-1111-4111-8111-111111111401' and status = 'pending'),
  0::bigint, 'al cancelar la venta no quedan acuerdos pendientes'
);
select is(
  (select status from public.sale_agreements where id = 'f6111111-1111-4111-8111-111111111503'),
  'cancelled', 'el acuerdo con motivo de sistema también queda cancelado'
);
select is(
  (select status from public.sale_agreements where id = 'f6222222-2222-4222-8222-222222222501'),
  'pending', 'cancelar la venta del dealer A no cambia los acuerdos del dealer B'
);
select is(
  (select status_reason from public.sale_agreements where idempotency_key = 'f6111111-1111-4111-8111-111111111805'),
  'Venta cancelada: el acuerdo se canceló automáticamente', 'los acuerdos cancelados por la venta guardan el motivo'
);
select is(
  (select status from public.sale_agreements where id = 'f6111111-1111-4111-8111-111111111502'),
  'fulfilled', 'un acuerdo ya cumplido no cambia al cancelar la venta'
);
select is(
  (select (meta ->> 'automatic')::boolean from public.sale_agreement_events where agreement_id = (select id from public.sale_agreements where idempotency_key = 'f6111111-1111-4111-8111-111111111805') and event_type = 'cancelled'),
  true, 'el historial marca la cancelación como automática'
);

select * from finish();
rollback;
