create extension if not exists pgtap with schema extensions;

begin;
select plan(8);

insert into public.dealers (id, name, slug, status, plan) values
  ('fb111111-1111-4111-8111-111111111111', 'MP A', 'mp-a', 'active', 'pro');
insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('fb111111-1111-4111-8111-111111111201', 'fb111111-1111-4111-8111-111111111111', 'Cliente MP', 'e1', 'h1');

-- Un caso del listado de la ONU se anota sin constancia: queda abierto.
select lives_ok(
  $$insert into public.suspicious_operation_cases (id, dealer_id, customer_id, signals, description, operation_on)
    values ('fb111111-1111-4111-8111-111111111501', 'fb111111-1111-4111-8111-111111111111',
      'fb111111-1111-4111-8111-111111111201', array['un_listed'], 'El cliente figura en el listado de la ONU', '2026-12-10')$$,
  'se anota un caso del listado de la ONU sin notificación todavía'
);

-- Art. 40: el ROS de ese caso exige antes la notificación al Ministerio Público.
select throws_ok(
  $$update public.suspicious_operation_cases
    set status = 'reported', decided_at = now(), analysis = 'Coincide con el listado', reported_on = '2026-12-11'
    where id = 'fb111111-1111-4111-8111-111111111501'$$,
  '23514', null, 'un ROS del listado de la ONU no se da por enviado sin notificar al Ministerio Público'
);

select throws_ok(
  $$update public.suspicious_operation_cases set public_prosecutor_reference = 'MP-1'
    where id = 'fb111111-1111-4111-8111-111111111501'$$,
  '23514', null, 'una referencia sin fecha de notificación no es válida'
);
select throws_ok(
  $$update public.suspicious_operation_cases set public_prosecutor_notified_on = '2026-12-10', public_prosecutor_reference = '   '
    where id = 'fb111111-1111-4111-8111-111111111501'$$,
  '23514', null, 'la referencia no puede estar en blanco'
);

select lives_ok(
  $$update public.suspicious_operation_cases set public_prosecutor_notified_on = '2026-12-10', public_prosecutor_reference = 'MP-1'
    where id = 'fb111111-1111-4111-8111-111111111501'$$,
  'se registra la notificación al Ministerio Público'
);
select lives_ok(
  $$update public.suspicious_operation_cases
    set status = 'reported', decided_at = now(), analysis = 'Coincide con el listado', reported_on = '2026-12-11'
    where id = 'fb111111-1111-4111-8111-111111111501'$$,
  'con la notificación registrada, el ROS se da por enviado'
);
select throws_ok(
  $$update public.suspicious_operation_cases set public_prosecutor_notified_on = null, public_prosecutor_reference = null
    where id = 'fb111111-1111-4111-8111-111111111501'$$,
  '23514', null, 'un ROS enviado no pierde la constancia de la notificación'
);

-- Los casos sin la señal de la ONU no la necesitan.
select lives_ok(
  $$insert into public.suspicious_operation_cases (dealer_id, customer_id, signals, description, operation_on, status, decided_at, analysis, reported_on)
    values ('fb111111-1111-4111-8111-111111111111', 'fb111111-1111-4111-8111-111111111201', array['profile_mismatch'],
      'No guarda relación con el perfil', '2026-12-10', 'reported', now(), 'Se reporta', '2026-12-11')$$,
  'un ROS por otra señal no exige notificar al Ministerio Público'
);

select * from finish();
rollback;
