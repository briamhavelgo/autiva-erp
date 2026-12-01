create extension if not exists pgtap with schema extensions;

begin;
select plan(13);

insert into public.dealers (id, name, slug, status) values
  ('e9011111-1111-4111-8111-111111111111', 'Financieras A', 'financieras-a', 'active'),
  ('e9022222-2222-4222-8222-222222222222', 'Financieras B', 'financieras-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'e9011111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'fin-owner@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Fin Propietario"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e9011111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'fin-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Fin Gerente"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e9011111-1111-4111-8111-111111111130', 'authenticated', 'authenticated', 'fin-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Fin Ventas"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e9011111-1111-4111-8111-111111111140', 'authenticated', 'authenticated', 'fin-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Fin Finanzas"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e9011111-1111-4111-8111-111111111150', 'authenticated', 'authenticated', 'fin-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Fin Lectura"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e9022222-2222-4222-8222-222222222210', 'authenticated', 'authenticated', 'fin-sales-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Fin Ventas B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'e9011111-1111-4111-8111-111111111111', role = 'owner'   where id = 'e9011111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'e9011111-1111-4111-8111-111111111111', role = 'manager' where id = 'e9011111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'e9011111-1111-4111-8111-111111111111', role = 'sales'   where id = 'e9011111-1111-4111-8111-111111111130';
update public.profiles set dealer_id = 'e9011111-1111-4111-8111-111111111111', role = 'finance' where id = 'e9011111-1111-4111-8111-111111111140';
update public.profiles set dealer_id = 'e9011111-1111-4111-8111-111111111111', role = 'viewer'  where id = 'e9011111-1111-4111-8111-111111111150';
update public.profiles set dealer_id = 'e9022222-2222-4222-8222-222222222222', role = 'sales'   where id = 'e9022222-2222-4222-8222-222222222210';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_financial_entities (id, dealer_id, kind, name) values
  ('e9011111-1111-4111-8111-111111111901', 'e9011111-1111-4111-8111-111111111111', 'financing', 'Financiera Existente');

set local role authenticated;

-- ---------------------------------------------------------------- propietario
select set_config('request.jwt.claim.sub', 'e9011111-1111-4111-8111-111111111110', true);
select lives_ok(
  $$insert into public.dealer_financial_entities (dealer_id, kind, name) values ('e9011111-1111-4111-8111-111111111111', 'bank', 'Banco Del Propietario')$$,
  'el propietario sigue creando bancos'
);

-- ---------------------------------------------------------------- gerencia
select set_config('request.jwt.claim.sub', 'e9011111-1111-4111-8111-111111111120', true);
select lives_ok(
  $$insert into public.dealer_financial_entities (dealer_id, kind, name) values ('e9011111-1111-4111-8111-111111111111', 'financing', 'Financiera De Gerencia')$$,
  'gerencia crea una financiera'
);
select throws_ok(
  $$insert into public.dealer_financial_entities (dealer_id, kind, name) values ('e9011111-1111-4111-8111-111111111111', 'bank', 'Banco De Gerencia')$$,
  '42501', null, 'gerencia no crea bancos'
);
select throws_ok(
  $$insert into public.dealer_financial_entities (dealer_id, kind, name) values ('e9011111-1111-4111-8111-111111111111', 'financing', 'financiera existente')$$,
  '23505', null, 'una financiera repetida se rechaza sin importar las mayúsculas'
);
update public.dealer_financial_entities set name = 'Renombrada Por Gerencia' where id = 'e9011111-1111-4111-8111-111111111901';
select is(
  (select name from public.dealer_financial_entities where id = 'e9011111-1111-4111-8111-111111111901'),
  'Financiera Existente',
  'gerencia no renombra financieras'
);
delete from public.dealer_financial_entities where id = 'e9011111-1111-4111-8111-111111111901';
select is(
  (select count(*) from public.dealer_financial_entities where id = 'e9011111-1111-4111-8111-111111111901'),
  1::bigint,
  'gerencia no elimina financieras'
);

-- ---------------------------------------------------------------- ventas
select set_config('request.jwt.claim.sub', 'e9011111-1111-4111-8111-111111111130', true);
select lives_ok(
  $$insert into public.dealer_financial_entities (dealer_id, kind, name) values ('e9011111-1111-4111-8111-111111111111', 'financing', 'Financiera De Ventas')$$,
  'ventas crea una financiera'
);
select throws_ok(
  $$insert into public.dealer_financial_entities (dealer_id, kind, name) values ('e9011111-1111-4111-8111-111111111111', 'bank', 'Banco De Ventas')$$,
  '42501', null, 'ventas no crea bancos'
);
select throws_ok(
  $$insert into public.dealer_financial_entities (dealer_id, kind, name) values ('e9022222-2222-4222-8222-222222222222', 'financing', 'Financiera En Otro Dealer')$$,
  '42501', null, 'ventas no crea financieras en otro concesionario'
);

-- ---------------------------------------------------------------- roles sin permiso
select set_config('request.jwt.claim.sub', 'e9011111-1111-4111-8111-111111111140', true);
select throws_ok(
  $$insert into public.dealer_financial_entities (dealer_id, kind, name) values ('e9011111-1111-4111-8111-111111111111', 'financing', 'Financiera De Finanzas')$$,
  '42501', null, 'finanzas no crea financieras'
);
select set_config('request.jwt.claim.sub', 'e9011111-1111-4111-8111-111111111150', true);
select throws_ok(
  $$insert into public.dealer_financial_entities (dealer_id, kind, name) values ('e9011111-1111-4111-8111-111111111111', 'financing', 'Financiera De Lectura')$$,
  '42501', null, 'solo lectura no crea financieras'
);

-- ---------------------------------------------------------------- aislamiento
select set_config('request.jwt.claim.sub', 'e9022222-2222-4222-8222-222222222210', true);
select throws_ok(
  $$insert into public.dealer_financial_entities (dealer_id, kind, name) values ('e9011111-1111-4111-8111-111111111111', 'financing', 'Intruso')$$,
  '42501', null, 'ventas de otro concesionario no escribe en este catálogo'
);

reset role;
select is(
  (select count(*) from public.dealer_financial_entities where dealer_id = 'e9011111-1111-4111-8111-111111111111'),
  4::bigint,
  'el catálogo solo tiene lo permitido: la existente, el banco del propietario y las financieras de gerencia y ventas'
);

select * from finish();
rollback;
