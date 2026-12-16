create extension if not exists pgtap with schema extensions;

begin;
select plan(15);

insert into public.dealers (id, name, slug, status, plan) values
  ('fe111111-1111-4111-8111-111111111111', 'Feriados A', 'feriados-a', 'active', 'pro'),
  ('fe222222-2222-4222-8222-222222222222', 'Feriados B', 'feriados-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'fe111111-1111-4111-8111-111111111170', 'authenticated', 'authenticated', 'fer-a-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Fer A Viewer"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fe222222-2222-4222-8222-222222222250', 'authenticated', 'authenticated', 'fer-b-owner@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Fer B Owner"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'fe111111-1111-4111-8111-111111111111', role = 'viewer' where id = 'fe111111-1111-4111-8111-111111111170';
update public.profiles set dealer_id = 'fe222222-2222-4222-8222-222222222222', role = 'owner' where id = 'fe222222-2222-4222-8222-222222222250';
select set_config('autiva.bypass_profile_trigger', 'false', true);

-- Calendario oficial cargado.
select is((select count(*) from public.business_holidays where dealer_id is null and holiday_on between '2026-01-01' and '2026-12-31'), 12::bigint, 'el calendario oficial de 2026 trae 12 feriados');
select is((select count(*) from public.business_holidays where dealer_id is null and holiday_on between '2027-01-01' and '2027-12-31'), 12::bigint, 'el calendario oficial de 2027 trae 12 feriados');
select is(
  (select original_on from public.business_holidays where dealer_id is null and holiday_on = '2027-01-04'),
  '2027-01-06'::date, 'Reyes de 2027 se trasladó al lunes 4 y guarda su fecha original'
);
select is(
  (select count(*) from public.business_holidays where dealer_id is null and holiday_on = '2026-12-25' and name = 'Navidad'),
  1::bigint, 'la Navidad de 2026 está en el calendario'
);

-- Unicidad: un feriado oficial por fecha y un día propio por fecha y concesionario.
select throws_ok(
  $$insert into public.business_holidays (holiday_on, name) values ('2026-12-25', 'Navidad repetida')$$,
  '23505', null, 'no se repite un feriado oficial'
);
select lives_ok(
  $$insert into public.business_holidays (dealer_id, holiday_on, name) values
    ('fe111111-1111-4111-8111-111111111111', '2026-12-31', 'Cierre decretado'),
    ('fe222222-2222-4222-8222-222222222222', '2026-12-31', 'Cierre propio de B')$$,
  'dos concesionarios pueden tener el mismo día propio'
);
select throws_ok(
  $$insert into public.business_holidays (dealer_id, holiday_on, name) values ('fe111111-1111-4111-8111-111111111111', '2026-12-31', 'Repetido')$$,
  '23505', null, 'un concesionario no repite su día propio'
);
select throws_ok(
  $$insert into public.business_holidays (holiday_on, name) values ('2026-12-30', 'x')$$,
  '23514', null, 'el nombre exige al menos 2 caracteres'
);

-- Lectura: oficiales más los del propio concesionario; nunca los de otro.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'fe111111-1111-4111-8111-111111111170', true);
select is((select count(*) from public.business_holidays), 25::bigint, 'incluso el rol de solo lectura ve los 24 oficiales y su día propio');
select is((select count(*) from public.business_holidays where name = 'Cierre propio de B'), 0::bigint, 'no ve los días propios de otro concesionario');
select throws_ok(
  $$insert into public.business_holidays (dealer_id, holiday_on, name) values ('fe111111-1111-4111-8111-111111111111', '2026-12-29', 'Directo por la API')$$,
  '42501', null, 'los roles de la aplicación no agregan feriados directo por la API'
);
select throws_ok(
  $$delete from public.business_holidays where name = 'Cierre decretado'$$,
  '42501', null, 'los roles de la aplicación no borran feriados directo por la API'
);
select throws_ok(
  $$update public.business_holidays set name = 'Cambiado' where dealer_id is null$$,
  '42501', null, 'los roles de la aplicación no editan feriados directo por la API'
);
select set_config('request.jwt.claim.sub', 'fe222222-2222-4222-8222-222222222250', true);
select is((select count(*) from public.business_holidays where dealer_id is not null), 1::bigint, 'el otro concesionario ve solo su día propio');
reset role;

-- El servidor (clave de servicio) quita un día propio.
set local role service_role;
select lives_ok(
  $$delete from public.business_holidays where dealer_id = 'fe111111-1111-4111-8111-111111111111' and holiday_on = '2026-12-31'$$,
  'el servidor quita un día propio'
);
reset role;

select * from finish();
rollback;
