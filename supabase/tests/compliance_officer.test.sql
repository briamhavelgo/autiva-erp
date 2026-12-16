create extension if not exists pgtap with schema extensions;

begin;
select plan(23);

insert into public.dealers (id, name, slug, status, plan) values
  ('fa111111-1111-4111-8111-111111111111', 'Oficial A', 'oficial-a', 'active', 'pro'),
  ('fa222222-2222-4222-8222-222222222222', 'Oficial B', 'oficial-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'fa111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'of-a-owner@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Of A Owner"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fa111111-1111-4111-8111-111111111115', 'authenticated', 'authenticated', 'of-a-admin@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Of A Admin"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fa111111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'of-a-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Of A Manager"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fa111111-1111-4111-8111-111111111130', 'authenticated', 'authenticated', 'of-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Of A Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fa111111-1111-4111-8111-111111111160', 'authenticated', 'authenticated', 'of-a-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Of A Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fa222222-2222-4222-8222-222222222250', 'authenticated', 'authenticated', 'of-b-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Of B Manager"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'fa111111-1111-4111-8111-111111111111', role = 'owner'   where id = 'fa111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'fa111111-1111-4111-8111-111111111111', role = 'admin'   where id = 'fa111111-1111-4111-8111-111111111115';
update public.profiles set dealer_id = 'fa111111-1111-4111-8111-111111111111', role = 'manager' where id = 'fa111111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'fa111111-1111-4111-8111-111111111111', role = 'sales'   where id = 'fa111111-1111-4111-8111-111111111130';
update public.profiles set dealer_id = 'fa111111-1111-4111-8111-111111111111', role = 'finance' where id = 'fa111111-1111-4111-8111-111111111160';
update public.profiles set dealer_id = 'fa222222-2222-4222-8222-222222222222', role = 'manager' where id = 'fa222222-2222-4222-8222-222222222250';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('fa111111-1111-4111-8111-111111111201', 'fa111111-1111-4111-8111-111111111111', 'Cliente Oficial A', 'e1', 'h1');
insert into public.suspicious_operation_cases (id, dealer_id, customer_id, description, operation_on) values
  ('fa111111-1111-4111-8111-111111111501', 'fa111111-1111-4111-8111-111111111111', 'fa111111-1111-4111-8111-111111111201', 'El cliente no explicó el origen del dinero', '2026-12-10');
insert into public.notifications (id, dealer_id, type, title, audience, dedupe_key) values
  ('fa111111-1111-4111-8111-111111111601', 'fa111111-1111-4111-8111-111111111111', 'cash_report_due', 'Efectivo desde US$15,000', 'compliance', 'of-cash'),
  ('fa111111-1111-4111-8111-111111111602', 'fa111111-1111-4111-8111-111111111111', 'invoice_issued', 'Factura emitida', 'owner', 'of-invoice');

-- Designación: solo personal activo del mismo concesionario con un rol que entra a cumplimiento.
select throws_ok(
  $$insert into public.dealer_compliance_settings (dealer_id, officer_profile_id)
    values ('fa111111-1111-4111-8111-111111111111', 'fa111111-1111-4111-8111-111111111130')$$,
  '23514', null, 'un vendedor no se designa oficial'
);
select throws_ok(
  $$insert into public.dealer_compliance_settings (dealer_id, officer_profile_id)
    values ('fa111111-1111-4111-8111-111111111111', 'fa222222-2222-4222-8222-222222222250')$$,
  '23514', null, 'no se designa a alguien de otro concesionario'
);
select lives_ok(
  $$insert into public.dealer_compliance_settings (dealer_id, officer_profile_id)
    values ('fa111111-1111-4111-8111-111111111111', 'fa111111-1111-4111-8111-111111111120')$$,
  'se designa al gerente como oficial'
);
select throws_ok(
  $$update public.dealer_compliance_settings set officer_profile_id = 'fa111111-1111-4111-8111-111111111130'
    where dealer_id = 'fa111111-1111-4111-8111-111111111111'$$,
  '23514', null, 'tampoco se cambia a un vendedor después'
);

set local role authenticated;

-- El oficial designado (gerente) lee los casos; el resto del personal no.
select set_config('request.jwt.claim.sub', 'fa111111-1111-4111-8111-111111111120', true);
select ok((select public.is_compliance_officer()), 'el gerente designado es el oficial');
select is((select count(*) from public.suspicious_operation_cases), 1::bigint, 'el oficial designado lee los casos de ROS');
select is((select count(*) from public.notifications), 1::bigint, 'el oficial ve solo los avisos de cumplimiento');
select is((select type from public.notifications), 'cash_report_due', 'no ve los avisos del dueño (facturas)');
select lives_ok(
  $$update public.notifications set read_at = now() where id = 'fa111111-1111-4111-8111-111111111601'$$,
  'el oficial marca como leído un aviso de cumplimiento'
);
select is(
  (select count(*) from public.notifications where read_at is not null), 1::bigint, 'quedó leído'
);

select set_config('request.jwt.claim.sub', 'fa111111-1111-4111-8111-111111111130', true);
select ok(not (select public.is_compliance_officer()), 'ventas no es el oficial');
select is((select count(*) from public.suspicious_operation_cases), 0::bigint, 'ventas sigue sin ver los casos');
select is((select count(*) from public.notifications), 0::bigint, 'ventas no ve avisos');

select set_config('request.jwt.claim.sub', 'fa111111-1111-4111-8111-111111111160', true);
select is((select count(*) from public.suspicious_operation_cases), 0::bigint, 'finanzas, que no es el oficial, no ve los casos');

-- El dueño y el administrador siguen leyendo todo.
select set_config('request.jwt.claim.sub', 'fa111111-1111-4111-8111-111111111110', true);
select is((select count(*) from public.suspicious_operation_cases), 1::bigint, 'el dueño sigue leyendo los casos');
select is((select count(*) from public.notifications), 2::bigint, 'el dueño sigue viendo todos los avisos');
select set_config('request.jwt.claim.sub', 'fa111111-1111-4111-8111-111111111115', true);
select is((select count(*) from public.suspicious_operation_cases), 1::bigint, 'el administrador sigue leyendo los casos');

-- Otro concesionario no gana nada con la designación.
select set_config('request.jwt.claim.sub', 'fa222222-2222-4222-8222-222222222250', true);
select ok(not (select public.is_compliance_officer()), 'el gerente de otro concesionario no es oficial');
select is((select count(*) from public.suspicious_operation_cases), 0::bigint, 'y no ve los casos');
select is((select count(*) from public.notifications), 0::bigint, 'ni los avisos');
reset role;

-- El acceso sigue el estado actual de la persona: al desactivarla o cambiarle a un rol sin acceso, lo pierde.
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set is_active = false where id = 'fa111111-1111-4111-8111-111111111120';
select set_config('autiva.bypass_profile_trigger', 'false', true);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'fa111111-1111-4111-8111-111111111120', true);
select is((select count(*) from public.suspicious_operation_cases), 0::bigint, 'un oficial desactivado pierde el acceso a los casos');
select is((select count(*) from public.notifications), 0::bigint, 'y a los avisos');
reset role;

-- Si no hay designación, el aviso de cumplimiento solo lo ve el dueño (sin cambios).
update public.dealer_compliance_settings set officer_profile_id = null where dealer_id = 'fa111111-1111-4111-8111-111111111111';
set local role authenticated;
select set_config('request.jwt.claim.sub', 'fa111111-1111-4111-8111-111111111160', true);
select is((select count(*) from public.notifications), 0::bigint, 'sin designación, finanzas no ve avisos');
reset role;

select * from finish();
rollback;
