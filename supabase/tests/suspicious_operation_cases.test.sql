create extension if not exists pgtap with schema extensions;

begin;
select plan(26);

insert into public.dealers (id, name, slug, status, plan) values
  ('fe111111-1111-4111-8111-111111111111', 'ROS A', 'ros-a', 'active', 'pro'),
  ('fe222222-2222-4222-8222-222222222222', 'ROS B', 'ros-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'fe111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'ros-a-owner@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"ROS A Owner"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fe111111-1111-4111-8111-111111111115', 'authenticated', 'authenticated', 'ros-a-admin@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"ROS A Admin"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fe111111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'ros-a-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"ROS A Manager"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fe111111-1111-4111-8111-111111111130', 'authenticated', 'authenticated', 'ros-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"ROS A Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fe111111-1111-4111-8111-111111111160', 'authenticated', 'authenticated', 'ros-a-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"ROS A Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fe222222-2222-4222-8222-222222222250', 'authenticated', 'authenticated', 'ros-b-owner@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"ROS B Owner"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'fe111111-1111-4111-8111-111111111111', role = 'owner'   where id = 'fe111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'fe111111-1111-4111-8111-111111111111', role = 'admin'   where id = 'fe111111-1111-4111-8111-111111111115';
update public.profiles set dealer_id = 'fe111111-1111-4111-8111-111111111111', role = 'manager' where id = 'fe111111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'fe111111-1111-4111-8111-111111111111', role = 'sales'   where id = 'fe111111-1111-4111-8111-111111111130';
update public.profiles set dealer_id = 'fe111111-1111-4111-8111-111111111111', role = 'finance' where id = 'fe111111-1111-4111-8111-111111111160';
update public.profiles set dealer_id = 'fe222222-2222-4222-8222-222222222222', role = 'owner'   where id = 'fe222222-2222-4222-8222-222222222250';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('fe111111-1111-4111-8111-111111111201', 'fe111111-1111-4111-8111-111111111111', 'Cliente ROS A', 'e1', 'h1'),
  ('fe222222-2222-4222-8222-222222222301', 'fe222222-2222-4222-8222-222222222222', 'Cliente ROS B', 'e2', 'h2');
insert into public.sale_orders (id, dealer_id, order_no, status) values
  ('fe111111-1111-4111-8111-111111111401', 'fe111111-1111-4111-8111-111111111111', 'ROS-0001', 'confirmed');

select has_table('public', 'suspicious_operation_cases', 'existe el registro de operaciones sospechosas');

-- El servidor escribe con la clave de servicio (propietario de la tabla en la prueba).
select lives_ok(
  $$insert into public.suspicious_operation_cases
      (id, dealer_id, customer_id, sale_order_id, signals, description, operation_on, amount, currency, created_by)
    values ('fe111111-1111-4111-8111-111111111501', 'fe111111-1111-4111-8111-111111111111',
      'fe111111-1111-4111-8111-111111111201', 'fe111111-1111-4111-8111-111111111401',
      array['profile_mismatch', 'incomplete_information'], 'El cliente pidió pagar todo en efectivo y no explicó el origen',
      '2026-12-10', 750000, 'DOP', 'fe111111-1111-4111-8111-111111111130')$$,
  'se anota una sospecha: queda abierta'
);
select is(
  (select status from public.suspicious_operation_cases where id = 'fe111111-1111-4111-8111-111111111501'),
  'open', 'una sospecha nueva queda abierta'
);

-- Reglas de los datos.
select throws_ok(
  $$insert into public.suspicious_operation_cases (dealer_id, customer_id, description, operation_on)
    values ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-111111111201', 'muy corta', '2026-12-10')$$,
  '23514', null, 'la descripción debe explicar la sospecha (mínimo 10 caracteres)'
);
select throws_ok(
  $$insert into public.suspicious_operation_cases (dealer_id, customer_id, description, operation_on, amount)
    values ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-111111111201', 'Descripción suficiente', '2026-12-10', 100)$$,
  '23514', null, 'un monto va con su moneda'
);
select throws_ok(
  $$insert into public.suspicious_operation_cases (dealer_id, customer_id, description, operation_on, amount, currency)
    values ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-111111111201', 'Descripción suficiente', '2026-12-10', -5, 'DOP')$$,
  '23514', null, 'el monto no puede ser negativo'
);
select throws_ok(
  $$insert into public.suspicious_operation_cases (dealer_id, customer_id, description, operation_on, status)
    values ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-111111111201', 'Descripción suficiente', '2026-12-10', 'archived')$$,
  '23514', null, 'el estado debe ser uno de los definidos'
);
select throws_ok(
  $$insert into public.suspicious_operation_cases (dealer_id, customer_id, description, operation_on)
    values ('fe111111-1111-4111-8111-111111111111', 'fe222222-2222-4222-8222-222222222301', 'Descripción suficiente', '2026-12-10')$$,
  '23503', null, 'no se anota una sospecha sobre un cliente de otro concesionario'
);
select throws_ok(
  $$insert into public.suspicious_operation_cases (dealer_id, customer_id, description, operation_on, status, decided_at, reported_on)
    values ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-111111111201', 'Descripción suficiente', '2026-12-10', 'reported', now(), '2026-12-12')$$,
  '23514', null, 'un ROS enviado exige el análisis'
);
select throws_ok(
  $$update public.suspicious_operation_cases set status = 'dismissed', decided_at = now()
    where id = 'fe111111-1111-4111-8111-111111111501'$$,
  '23514', null, 'descartar una sospecha exige el análisis'
);
select throws_ok(
  $$update public.suspicious_operation_cases set status = 'dismissed', decided_at = now(), analysis = 'Era un error', reported_on = '2026-12-12'
    where id = 'fe111111-1111-4111-8111-111111111501'$$,
  '23514', null, 'una sospecha descartada no lleva fecha de envío'
);

-- Decisiones del oficial.
select lives_ok(
  $$update public.suspicious_operation_cases
    set status = 'reported', decided_at = now(), decided_by = 'fe111111-1111-4111-8111-111111111110',
        analysis = 'El perfil no justifica el monto', reported_on = '2026-12-12', reference = 'UAF-ROS-1'
    where id = 'fe111111-1111-4111-8111-111111111501'$$,
  'el oficial registra que envió el ROS'
);
select lives_ok(
  $$update public.suspicious_operation_cases set reference = 'UAF-ROS-1-corregido'
    where id = 'fe111111-1111-4111-8111-111111111501'$$,
  'un ROS enviado se corrige'
);
select throws_ok(
  $$update public.suspicious_operation_cases
    set status = 'open', decided_at = null, reported_on = null, reference = null
    where id = 'fe111111-1111-4111-8111-111111111501'$$,
  '23514', null, 'un ROS ya enviado no se reabre'
);
select throws_ok(
  $$update public.suspicious_operation_cases
    set status = 'dismissed', reported_on = null, reference = null
    where id = 'fe111111-1111-4111-8111-111111111501'$$,
  '23514', null, 'un ROS ya enviado no se descarta'
);
select throws_ok(
  $$update public.suspicious_operation_cases set customer_id = 'fe111111-1111-4111-8111-111111111201', dealer_id = 'fe222222-2222-4222-8222-222222222222'
    where id = 'fe111111-1111-4111-8111-111111111501'$$,
  '23514', null, 'un caso no se pasa a otro concesionario'
);

-- Conservación.
select throws_ok(
  $$delete from public.customers where id = 'fe111111-1111-4111-8111-111111111201'$$,
  '23503', null, 'un cliente con casos registrados no se elimina'
);
select throws_ok(
  $$delete from public.sale_orders where id = 'fe111111-1111-4111-8111-111111111401'$$,
  '23503', null, 'una orden con un caso registrado no se elimina'
);

set local role service_role;
select throws_ok(
  $$delete from public.suspicious_operation_cases$$,
  '42501', null, 'ni el servidor borra casos: se conservan 10 años'
);
reset role;

set local role authenticated;

-- Art. 39: solo dueño y administrador leen. Nadie más, ni quien anotó la sospecha (ventas).
select set_config('request.jwt.claim.sub', 'fe111111-1111-4111-8111-111111111110', true);
select is((select count(*) from public.suspicious_operation_cases), 1::bigint, 'el dueño lee los casos');
select set_config('request.jwt.claim.sub', 'fe111111-1111-4111-8111-111111111115', true);
select is((select count(*) from public.suspicious_operation_cases), 1::bigint, 'el administrador lee los casos');
select set_config('request.jwt.claim.sub', 'fe111111-1111-4111-8111-111111111130', true);
select is((select count(*) from public.suspicious_operation_cases), 0::bigint, 'quien anotó la sospecha (ventas) no la ve');
select set_config('request.jwt.claim.sub', 'fe111111-1111-4111-8111-111111111120', true);
select is((select count(*) from public.suspicious_operation_cases), 0::bigint, 'el gerente no ve los casos');
select set_config('request.jwt.claim.sub', 'fe111111-1111-4111-8111-111111111160', true);
select is((select count(*) from public.suspicious_operation_cases), 0::bigint, 'finanzas no ve los casos');

-- Otro concesionario no ve nada, y nadie escribe directo por la API.
select set_config('request.jwt.claim.sub', 'fe222222-2222-4222-8222-222222222250', true);
select is((select count(*) from public.suspicious_operation_cases), 0::bigint, 'otro concesionario no ve los casos');
select set_config('request.jwt.claim.sub', 'fe111111-1111-4111-8111-111111111110', true);
select throws_ok(
  $$insert into public.suspicious_operation_cases (dealer_id, customer_id, description, operation_on)
    values ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-111111111201', 'Descripción suficiente', '2026-12-10')$$,
  '42501', null, 'nadie escribe un caso directo por la API'
);

select * from finish();
rollback;
