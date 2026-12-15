create extension if not exists pgtap with schema extensions;

begin;
select plan(31);

insert into public.dealers (id, name, slug, status, plan) values
  ('fc111111-1111-4111-8111-111111111111', 'KYC A', 'kyc-a', 'active', 'pro'),
  ('fc222222-2222-4222-8222-222222222222', 'KYC B', 'kyc-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'fc111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'kyc-a-service@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"KYC A Service"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fc111111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'kyc-a-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"KYC A Manager"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fc111111-1111-4111-8111-111111111130', 'authenticated', 'authenticated', 'kyc-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"KYC A Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fc111111-1111-4111-8111-111111111160', 'authenticated', 'authenticated', 'kyc-a-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"KYC A Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fc111111-1111-4111-8111-111111111170', 'authenticated', 'authenticated', 'kyc-a-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"KYC A Viewer"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fc222222-2222-4222-8222-222222222250', 'authenticated', 'authenticated', 'kyc-b-owner@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"KYC B Owner"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'fc111111-1111-4111-8111-111111111111', role = 'service' where id = 'fc111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'fc111111-1111-4111-8111-111111111111', role = 'manager' where id = 'fc111111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'fc111111-1111-4111-8111-111111111111', role = 'sales'   where id = 'fc111111-1111-4111-8111-111111111130';
update public.profiles set dealer_id = 'fc111111-1111-4111-8111-111111111111', role = 'finance' where id = 'fc111111-1111-4111-8111-111111111160';
update public.profiles set dealer_id = 'fc111111-1111-4111-8111-111111111111', role = 'viewer'  where id = 'fc111111-1111-4111-8111-111111111170';
update public.profiles set dealer_id = 'fc222222-2222-4222-8222-222222222222', role = 'owner'   where id = 'fc222222-2222-4222-8222-222222222250';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('fc111111-1111-4111-8111-111111111201', 'fc111111-1111-4111-8111-111111111111', 'Cliente KYC A', 'e1', 'h1'),
  ('fc111111-1111-4111-8111-111111111202', 'fc111111-1111-4111-8111-111111111111', 'Cliente KYC A2', 'e2', 'h2'),
  ('fc222222-2222-4222-8222-222222222301', 'fc222222-2222-4222-8222-222222222222', 'Cliente KYC B', 'e3', 'h3');

select has_table('public', 'customer_kyc_profiles', 'existe la ficha KYC por cliente');
select has_table('public', 'customer_related_persons', 'existen los representantes y beneficiarios finales');
select has_table('public', 'dealer_compliance_settings', 'existen los ajustes de cumplimiento por concesionario');

-- El servidor escribe con la clave de servicio (propietario de la tabla en la prueba).
select lives_ok(
  $$insert into public.dealer_compliance_settings (dealer_id, officer_name, officer_position)
    values ('fc111111-1111-4111-8111-111111111111', 'Ana Pérez', 'Gerente')$$,
  'el servidor guarda los ajustes de cumplimiento'
);
select lives_ok(
  $$insert into public.customer_kyc_profiles (dealer_id, customer_id, residence_country, risk_score, risk_level)
    values ('fc111111-1111-4111-8111-111111111111', 'fc111111-1111-4111-8111-111111111201', 'DO', 0, 'low')$$,
  'el servidor crea la ficha del cliente'
);
select lives_ok(
  $$insert into public.customer_related_persons (dealer_id, customer_id, role, full_name, ownership_pct)
    values ('fc111111-1111-4111-8111-111111111111', 'fc111111-1111-4111-8111-111111111201', 'beneficial_owner', 'Juan Dueño', 40)$$,
  'el servidor registra un beneficiario final'
);

-- Validaciones de datos.
select throws_ok(
  $$insert into public.customer_kyc_profiles (dealer_id, customer_id, residence_country)
    values ('fc111111-1111-4111-8111-111111111111', 'fc111111-1111-4111-8111-111111111202', 'dom')$$,
  '23514', null, 'el país de residencia son dos letras mayúsculas'
);
select throws_ok(
  $$insert into public.customer_kyc_profiles (dealer_id, customer_id, risk_level)
    values ('fc111111-1111-4111-8111-111111111111', 'fc111111-1111-4111-8111-111111111202', 'critical')$$,
  '23514', null, 'el nivel de riesgo es bajo, medio o alto'
);
select throws_ok(
  $$insert into public.customer_kyc_profiles (dealer_id, customer_id, risk_override_level)
    values ('fc111111-1111-4111-8111-111111111111', 'fc111111-1111-4111-8111-111111111202', 'high')$$,
  '23514', null, 'un ajuste manual del riesgo exige su motivo'
);
select throws_ok(
  $$insert into public.customer_kyc_profiles (dealer_id, customer_id)
    values ('fc111111-1111-4111-8111-111111111111', 'fc111111-1111-4111-8111-111111111201')$$,
  '23505', null, 'un cliente tiene una sola ficha'
);
select throws_ok(
  $$insert into public.customer_related_persons (dealer_id, customer_id, role, full_name, ownership_pct)
    values ('fc111111-1111-4111-8111-111111111111', 'fc111111-1111-4111-8111-111111111201', 'beneficial_owner', 'Exceso', 101)$$,
  '23514', null, 'la participación no supera 100 %'
);
select throws_ok(
  $$insert into public.customer_related_persons (dealer_id, customer_id, role, full_name)
    values ('fc111111-1111-4111-8111-111111111111', 'fc111111-1111-4111-8111-111111111201', 'owner', 'Rol malo')$$,
  '23514', null, 'el rol es representante o beneficiario final'
);
select throws_ok(
  $$insert into public.customer_related_persons (dealer_id, customer_id, role, full_name)
    values ('fc111111-1111-4111-8111-111111111111', 'fc222222-2222-4222-8222-222222222301', 'representative', 'Cruzado')$$,
  '23503', null, 'no se registra a una persona sobre un cliente de otro concesionario'
);
select throws_ok(
  $$insert into public.dealer_compliance_settings (dealer_id, risk_medium_from, risk_high_from)
    values ('fc222222-2222-4222-8222-222222222222', 50, 50)$$,
  '23514', null, 'el riesgo alto empieza después del medio'
);
select throws_ok(
  $$insert into public.dealer_compliance_settings (dealer_id, risk_factors)
    values ('fc222222-2222-4222-8222-222222222222', '{"a":1}'::jsonb)$$,
  '23514', null, 'los factores de riesgo son una lista'
);

-- Tipos de documento de soporte del cliente.
select throws_ok(
  $$insert into public.customer_attachments (dealer_id, customer_id, kind, file_path, file_name, content_type, size_bytes)
    values ('fc111111-1111-4111-8111-111111111111', 'fc111111-1111-4111-8111-111111111201', 'pasaporte',
            'fc111111-1111-4111-8111-111111111111/fc111111-1111-4111-8111-111111111201/p.pdf', 'p.pdf', 'application/pdf', 100)$$,
  '23514', null, 'un tipo de documento desconocido se rechaza'
);
select lives_ok(
  $$insert into public.customer_attachments (dealer_id, customer_id, kind, file_path, file_name, content_type, size_bytes)
    values ('fc111111-1111-4111-8111-111111111111', 'fc111111-1111-4111-8111-111111111201', 'address_proof',
            'fc111111-1111-4111-8111-111111111111/fc111111-1111-4111-8111-111111111201/recibo.pdf', 'recibo.pdf', 'application/pdf', 100)$$,
  'se acepta el comprobante de domicilio como tipo de documento'
);

-- La ficha se conserva 10 años: un cliente con ficha no se elimina.
select throws_ok(
  $$delete from public.customers where id = 'fc111111-1111-4111-8111-111111111201'$$,
  '23503', null, 'un cliente con ficha o representantes no se elimina'
);

set local role authenticated;

-- Ventas lee, pero no escribe: el riesgo lo calcula el servidor.
select set_config('request.jwt.claim.sub', 'fc111111-1111-4111-8111-111111111130', true);
select is((select count(*) from public.customer_kyc_profiles), 1::bigint, 'ventas lee la ficha de su concesionario');
select is((select count(*) from public.customer_related_persons), 1::bigint, 'ventas lee los beneficiarios finales de su concesionario');
select is((select count(*) from public.dealer_compliance_settings), 1::bigint, 'ventas lee los ajustes de cumplimiento');
select throws_ok(
  $$insert into public.customer_kyc_profiles (dealer_id, customer_id, risk_level)
    values ('fc111111-1111-4111-8111-111111111111', 'fc111111-1111-4111-8111-111111111202', 'low')$$,
  '42501', null, 'ventas no crea una ficha directo por la API'
);
select throws_ok(
  $$insert into public.customer_related_persons (dealer_id, customer_id, role, full_name)
    values ('fc111111-1111-4111-8111-111111111111', 'fc111111-1111-4111-8111-111111111201', 'representative', 'Directo')$$,
  '42501', null, 'ventas no agrega personas directo por la API'
);
select throws_ok(
  $$insert into public.dealer_compliance_settings (dealer_id) values ('fc111111-1111-4111-8111-111111111111')$$,
  '42501', null, 'ventas no cambia los ajustes de cumplimiento'
);
select throws_ok(
  $$update public.customer_kyc_profiles set risk_level = 'low', risk_score = 0$$,
  '42501', null, 'ventas no baja el nivel de riesgo directo por la API'
);
select throws_ok(
  $$delete from public.customer_related_persons$$,
  '42501', null, 'ventas no borra personas directo por la API'
);

-- Gerencia y finanzas también leen.
select set_config('request.jwt.claim.sub', 'fc111111-1111-4111-8111-111111111120', true);
select is((select count(*) from public.customer_kyc_profiles), 1::bigint, 'el gerente lee la ficha');
select set_config('request.jwt.claim.sub', 'fc111111-1111-4111-8111-111111111160', true);
select is((select count(*) from public.dealer_compliance_settings), 1::bigint, 'finanzas lee los ajustes de cumplimiento');

-- Solo lectura y servicio no ven datos personales.
select set_config('request.jwt.claim.sub', 'fc111111-1111-4111-8111-111111111170', true);
select is(
  (select count(*) from public.customer_kyc_profiles) + (select count(*) from public.customer_related_persons),
  0::bigint, 'el rol de solo lectura no ve fichas ni personas'
);
select set_config('request.jwt.claim.sub', 'fc111111-1111-4111-8111-111111111110', true);
select is((select count(*) from public.dealer_compliance_settings), 0::bigint, 'el rol de servicio no ve los ajustes');

-- Otro concesionario no ve nada.
select set_config('request.jwt.claim.sub', 'fc222222-2222-4222-8222-222222222250', true);
select is(
  (select count(*) from public.customer_kyc_profiles) + (select count(*) from public.customer_related_persons)
    + (select count(*) from public.dealer_compliance_settings),
  0::bigint, 'otro concesionario no ve fichas, personas ni ajustes'
);

select * from finish();
rollback;
