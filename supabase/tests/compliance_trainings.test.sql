create extension if not exists pgtap with schema extensions;

begin;
select plan(26);

insert into public.dealers (id, name, slug, status, plan) values
  ('fb111111-1111-4111-8111-111111111111', 'Capacita A', 'capacita-a', 'active', 'pro'),
  ('fb222222-2222-4222-8222-222222222222', 'Capacita B', 'capacita-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'fb111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'cap-a-owner@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Cap A Owner"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fb111111-1111-4111-8111-111111111130', 'authenticated', 'authenticated', 'cap-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Cap A Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fb111111-1111-4111-8111-111111111140', 'authenticated', 'authenticated', 'cap-a-mech@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Cap A Mechanic"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fb222222-2222-4222-8222-222222222250', 'authenticated', 'authenticated', 'cap-b-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Cap B Manager"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'fb111111-1111-4111-8111-111111111111', role = 'owner'    where id = 'fb111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'fb111111-1111-4111-8111-111111111111', role = 'sales'    where id = 'fb111111-1111-4111-8111-111111111130';
update public.profiles set dealer_id = 'fb111111-1111-4111-8111-111111111111', role = 'mechanic' where id = 'fb111111-1111-4111-8111-111111111140';
update public.profiles set dealer_id = 'fb222222-2222-4222-8222-222222222222', role = 'manager'  where id = 'fb222222-2222-4222-8222-222222222250';
select set_config('autiva.bypass_profile_trigger', 'false', true);

-- Ajustes: los valores por defecto son los de la Norma (art. 9).
insert into public.dealer_compliance_settings (dealer_id) values ('fb111111-1111-4111-8111-111111111111');
select is((select training_officer_min_hours from public.dealer_compliance_settings), 12.0, 'por defecto el oficial necesita 12 horas al año');
select is((select training_general_min_per_year from public.dealer_compliance_settings), 1::smallint, 'por defecto una capacitación general al año');
select is(
  (select training_staff_roles from public.dealer_compliance_settings),
  array['owner', 'admin', 'manager', 'sales', 'finance', 'service']::text[],
  'por defecto cuenta el personal de negocios, comercial y de contacto con el cliente'
);
select throws_ok(
  $$update public.dealer_compliance_settings set training_staff_roles = array['jefe']::text[]$$,
  '23514', null, 'los roles del personal deben existir'
);
select throws_ok(
  $$update public.dealer_compliance_settings set training_officer_min_hours = 201$$,
  '23514', null, 'las horas mínimas tienen tope'
);

-- Registro de capacitaciones.
insert into public.compliance_trainings (id, dealer_id, held_on, topic, kind, modality, location, hours, trainer_name, trainer_credential, topics, created_by) values
  ('fb111111-1111-4111-8111-111111111301', 'fb111111-1111-4111-8111-111111111111', '2026-03-10', 'Introducción a la prevención de lavado', 'general', 'talk', 'internal', 2.5, 'Lic. Capacitador Demo', 'Certificación CAMS y 5 años de experiencia', array['kyc', 'ros'], 'fb111111-1111-4111-8111-111111111110');
select throws_ok(
  $$insert into public.compliance_trainings (dealer_id, held_on, topic, kind, modality, location, hours, trainer_name, trainer_credential)
    values ('fb111111-1111-4111-8111-111111111111', '2026-03-10', 'Tema válido', 'general', 'talk', 'internal', 0, 'Capacitador', 'Título en la materia')$$,
  '23514', null, 'las horas deben ser mayores que cero'
);
select throws_ok(
  $$insert into public.compliance_trainings (dealer_id, held_on, topic, kind, modality, location, hours, trainer_name, trainer_credential)
    values ('fb111111-1111-4111-8111-111111111111', '2026-03-10', 'Tema válido', 'otro', 'talk', 'internal', 1, 'Capacitador', 'Título en la materia')$$,
  '23514', null, 'el tipo es general o especializada'
);
select throws_ok(
  $$insert into public.compliance_trainings (dealer_id, held_on, topic, kind, modality, location, hours, trainer_name, trainer_credential)
    values ('fb111111-1111-4111-8111-111111111111', '2026-03-10', 'Tema válido', 'general', 'talk', 'internal', 1, 'Capacitador', '')$$,
  '23514', null, 'el capacitador se acredita (art. 9, párrafo IV)'
);
select throws_ok(
  $$insert into public.compliance_trainings (dealer_id, held_on, topic, kind, modality, location, hours, trainer_name, trainer_credential, topics)
    values ('fb111111-1111-4111-8111-111111111111', '2026-03-10', 'Tema válido', 'general', 'talk', 'internal', 1, 'Capacitador', 'Título en la materia', array['astrologia'])$$,
  '23514', null, 'los temas son los del art. 9'
);

-- Asistentes.
insert into public.compliance_training_attendees (id, dealer_id, training_id, profile_id, attendee_name) values
  ('fb111111-1111-4111-8111-111111111401', 'fb111111-1111-4111-8111-111111111111', 'fb111111-1111-4111-8111-111111111301', 'fb111111-1111-4111-8111-111111111130', 'Cap A Sales'),
  ('fb111111-1111-4111-8111-111111111402', 'fb111111-1111-4111-8111-111111111111', 'fb111111-1111-4111-8111-111111111301', null, 'Recepcionista sin usuario');
select throws_ok(
  $$insert into public.compliance_training_attendees (dealer_id, training_id, profile_id, attendee_name)
    values ('fb111111-1111-4111-8111-111111111111', 'fb111111-1111-4111-8111-111111111301', 'fb111111-1111-4111-8111-111111111130', 'Otra vez')$$,
  '23505', null, 'un usuario no se repite en la misma capacitación'
);
select throws_ok(
  $$insert into public.compliance_training_attendees (dealer_id, training_id, profile_id, attendee_name)
    values ('fb111111-1111-4111-8111-111111111111', 'fb111111-1111-4111-8111-111111111301', 'fb222222-2222-4222-8222-222222222250', 'De otro concesionario')$$,
  '23514', null, 'el asistente es del mismo concesionario'
);
select throws_ok(
  $$insert into public.compliance_training_attendees (dealer_id, training_id, attendee_name)
    values ('fb222222-2222-4222-8222-222222222222', 'fb111111-1111-4111-8111-111111111301', 'Cruzado')$$,
  '23503', null, 'la capacitación debe ser del mismo concesionario'
);
select lives_ok(
  $$insert into public.compliance_training_attendees (dealer_id, training_id, attendee_name)
    values ('fb111111-1111-4111-8111-111111111111', 'fb111111-1111-4111-8111-111111111301', 'Otra persona sin usuario')$$,
  'varias personas sin usuario pueden asistir'
);

-- No se borra ni se reescribe.
select throws_ok(
  $$delete from public.compliance_trainings where id = 'fb111111-1111-4111-8111-111111111301'$$,
  'P0001', null, 'una capacitación no se borra'
);
select throws_ok(
  $$delete from public.compliance_training_attendees where id = 'fb111111-1111-4111-8111-111111111401'$$,
  'P0001', null, 'un asistente no se borra'
);
select throws_ok(
  $$update public.compliance_trainings set hours = 8 where id = 'fb111111-1111-4111-8111-111111111301'$$,
  'P0001', null, 'las horas de una capacitación no se cambian'
);
select throws_ok(
  $$update public.compliance_training_attendees set attendee_name = 'Otro Nombre' where id = 'fb111111-1111-4111-8111-111111111401'$$,
  'P0001', null, 'el nombre de un asistente no se cambia'
);

-- Quitar con motivo.
select throws_ok(
  $$update public.compliance_trainings set removed_at = now() where id = 'fb111111-1111-4111-8111-111111111301'$$,
  '23514', null, 'quitar una capacitación exige el motivo'
);
select lives_ok(
  $$update public.compliance_trainings set removed_at = now(), removed_by = 'fb111111-1111-4111-8111-111111111110', removal_reason = 'Se registró dos veces por error'
    where id = 'fb111111-1111-4111-8111-111111111301'$$,
  'se quita con motivo'
);
select throws_ok(
  $$update public.compliance_trainings set removed_at = null, removal_reason = null where id = 'fb111111-1111-4111-8111-111111111301'$$,
  'P0001', null, 'una capacitación quitada no se reactiva'
);
-- Si se elimina la cuenta de quien la quitó, la constancia queda (la referencia pasa a nula).
select lives_ok(
  $$update public.compliance_trainings set removed_by = null where id = 'fb111111-1111-4111-8111-111111111301'$$,
  'la referencia a quien quitó puede quedar nula'
);

-- Lectura: RLS por concesionario y por rol.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'fb111111-1111-4111-8111-111111111110', true);
select is((select count(*) from public.compliance_trainings), 1::bigint, 'el dueño lee las capacitaciones');
select is((select count(*) from public.compliance_training_attendees), 3::bigint, 'y sus asistentes');
select set_config('request.jwt.claim.sub', 'fb111111-1111-4111-8111-111111111130', true);
select is((select count(*) from public.compliance_trainings), 0::bigint, 'ventas no lee el registro');
select set_config('request.jwt.claim.sub', 'fb222222-2222-4222-8222-222222222250', true);
select is((select count(*) from public.compliance_trainings), 0::bigint, 'otro concesionario no lee el registro');
select throws_ok(
  $$insert into public.compliance_trainings (dealer_id, held_on, topic, kind, modality, location, hours, trainer_name, trainer_credential)
    values ('fb222222-2222-4222-8222-222222222222', '2026-03-10', 'Directo', 'general', 'talk', 'internal', 1, 'Capacitador', 'Título en la materia')$$,
  '42501', null, 'desde el navegador no se escribe'
);
reset role;

select * from finish();
rollback;
