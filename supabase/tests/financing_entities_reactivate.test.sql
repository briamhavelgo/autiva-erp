create extension if not exists pgtap with schema extensions;

begin;
select plan(26);

insert into public.dealers (id, name, slug, status) values
  ('ea011111-1111-4111-8111-111111111111', 'Reactivar A', 'reactivar-a', 'active'),
  ('ea022222-2222-4222-8222-222222222222', 'Reactivar B', 'reactivar-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'ea011111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'react-owner@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"React Propietario"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'ea011111-1111-4111-8111-111111111115', 'authenticated', 'authenticated', 'react-admin@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"React Administración"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'ea011111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'react-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"React Gerente"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'ea011111-1111-4111-8111-111111111130', 'authenticated', 'authenticated', 'react-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"React Ventas"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'ea011111-1111-4111-8111-111111111140', 'authenticated', 'authenticated', 'react-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"React Finanzas"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'ea011111-1111-4111-8111-111111111150', 'authenticated', 'authenticated', 'react-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"React Lectura"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'ea022222-2222-4222-8222-222222222210', 'authenticated', 'authenticated', 'react-sales-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"React Ventas B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'ea011111-1111-4111-8111-111111111111', role = 'owner'   where id = 'ea011111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'ea011111-1111-4111-8111-111111111111', role = 'admin'   where id = 'ea011111-1111-4111-8111-111111111115';
update public.profiles set dealer_id = 'ea011111-1111-4111-8111-111111111111', role = 'manager' where id = 'ea011111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'ea011111-1111-4111-8111-111111111111', role = 'sales'   where id = 'ea011111-1111-4111-8111-111111111130';
update public.profiles set dealer_id = 'ea011111-1111-4111-8111-111111111111', role = 'finance' where id = 'ea011111-1111-4111-8111-111111111140';
update public.profiles set dealer_id = 'ea011111-1111-4111-8111-111111111111', role = 'viewer'  where id = 'ea011111-1111-4111-8111-111111111150';
update public.profiles set dealer_id = 'ea022222-2222-4222-8222-222222222222', role = 'sales'   where id = 'ea022222-2222-4222-8222-222222222210';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_financial_entities (id, dealer_id, kind, name, rnc, is_active) values
  -- Concesionario A: una desactivada por cada rol que puede reactivar.
  ('ea011111-1111-4111-8111-111111111901', 'ea011111-1111-4111-8111-111111111111', 'financing', 'Financiera Del Propietario', null, false),
  ('ea011111-1111-4111-8111-111111111902', 'ea011111-1111-4111-8111-111111111111', 'financing', 'Financiera De Administración', null, false),
  ('ea011111-1111-4111-8111-111111111903', 'ea011111-1111-4111-8111-111111111111', 'financing', 'Financiera De Gerencia', '101010101', false),
  ('ea011111-1111-4111-8111-111111111904', 'ea011111-1111-4111-8111-111111111111', 'financing', 'Financiera De Ventas', null, false),
  -- Las que nadie debe poder reactivar con este RPC.
  ('ea011111-1111-4111-8111-111111111905', 'ea011111-1111-4111-8111-111111111111', 'financing', 'Financiera Que Sigue Inactiva', null, false),
  ('ea011111-1111-4111-8111-111111111906', 'ea011111-1111-4111-8111-111111111111', 'bank', 'Banco Inactivo', null, false),
  -- Ya activa.
  ('ea011111-1111-4111-8111-111111111907', 'ea011111-1111-4111-8111-111111111111', 'financing', 'Financiera Activa', null, true),
  -- Concesionario B.
  ('ea022222-2222-4222-8222-222222222901', 'ea022222-2222-4222-8222-222222222222', 'financing', 'Financiera De Otro Concesionario', null, false);

-- ---------------------------------------------------------------- permisos de ejecución
select ok(
  not has_function_privilege('anon', 'public.reactivate_financing_entity(uuid)', 'execute'),
  'anon no tiene EXECUTE sobre el RPC'
);
select ok(
  has_function_privilege('authenticated', 'public.reactivate_financing_entity(uuid)', 'execute'),
  'authenticated tiene EXECUTE sobre el RPC'
);
select ok(
  (select prosecdef from pg_proc where oid = 'public.reactivate_financing_entity(uuid)'::regprocedure),
  'el RPC es security definer'
);
select ok(
  exists (
    select 1
    from pg_proc p, unnest(p.proconfig) c
    where p.oid = 'public.reactivate_financing_entity(uuid)'::regprocedure
      and c like 'search_path=%'
  ),
  'el RPC tiene search_path fijo'
);

set local role anon;
select throws_ok(
  $$select public.reactivate_financing_entity('ea011111-1111-4111-8111-111111111905')$$,
  '42501', null, 'anon no puede ejecutar el RPC'
);
reset role;

set local role authenticated;

-- ---------------------------------------------------------------- sin sesión
select set_config('request.jwt.claim.sub', '', true);
select throws_ok(
  $$select public.reactivate_financing_entity('ea011111-1111-4111-8111-111111111905')$$,
  '42501', null, 'sin usuario en la sesión no se reactiva nada'
);

-- ---------------------------------------------------------------- roles que pueden
select set_config('request.jwt.claim.sub', 'ea011111-1111-4111-8111-111111111110', true);
select lives_ok(
  $$select public.reactivate_financing_entity('ea011111-1111-4111-8111-111111111901')$$,
  'el propietario reactiva una financiera'
);
select set_config('request.jwt.claim.sub', 'ea011111-1111-4111-8111-111111111115', true);
select lives_ok(
  $$select public.reactivate_financing_entity('ea011111-1111-4111-8111-111111111902')$$,
  'administración reactiva una financiera'
);
select set_config('request.jwt.claim.sub', 'ea011111-1111-4111-8111-111111111120', true);
select is(
  (select r.name || '|' || r.is_active::text || '|' || r.kind from public.reactivate_financing_entity('ea011111-1111-4111-8111-111111111903') r),
  'Financiera De Gerencia|true|financing',
  'gerencia reactiva una financiera y el RPC devuelve la fila ya activa'
);
select set_config('request.jwt.claim.sub', 'ea011111-1111-4111-8111-111111111130', true);
select lives_ok(
  $$select public.reactivate_financing_entity('ea011111-1111-4111-8111-111111111904')$$,
  'ventas reactiva una financiera'
);

-- ---------------------------------------------------------------- límites (como ventas)
select is(
  (select r.id from public.reactivate_financing_entity('ea011111-1111-4111-8111-111111111907') r),
  'ea011111-1111-4111-8111-111111111907'::uuid,
  'una financiera ya activa se devuelve sin error'
);
select throws_ok(
  $$select public.reactivate_financing_entity('ea011111-1111-4111-8111-1111111119ff')$$,
  'P0002', null, 'una financiera que no existe se rechaza'
);
select throws_ok(
  $$select public.reactivate_financing_entity(null)$$,
  'P0002', null, 'un id nulo se rechaza'
);
select throws_ok(
  $$select public.reactivate_financing_entity('ea011111-1111-4111-8111-111111111906')$$,
  'P0002', null, 'un banco no se reactiva con este RPC'
);
select throws_ok(
  $$select public.reactivate_financing_entity('ea022222-2222-4222-8222-222222222901')$$,
  'P0002', null, 'la financiera de otro concesionario responde como si no existiera'
);

-- ---------------------------------------------------------------- roles sin permiso
select set_config('request.jwt.claim.sub', 'ea011111-1111-4111-8111-111111111140', true);
select throws_ok(
  $$select public.reactivate_financing_entity('ea011111-1111-4111-8111-111111111905')$$,
  '42501', null, 'finanzas no reactiva financieras'
);
select set_config('request.jwt.claim.sub', 'ea011111-1111-4111-8111-111111111150', true);
select throws_ok(
  $$select public.reactivate_financing_entity('ea011111-1111-4111-8111-111111111905')$$,
  '42501', null, 'solo lectura no reactiva financieras'
);

-- ---------------------------------------------------------------- aislamiento
select set_config('request.jwt.claim.sub', 'ea022222-2222-4222-8222-222222222210', true);
select throws_ok(
  $$select public.reactivate_financing_entity('ea011111-1111-4111-8111-111111111905')$$,
  'P0002', null, 'ventas de otro concesionario no reactiva una financiera de este'
);
select lives_ok(
  $$select public.reactivate_financing_entity('ea022222-2222-4222-8222-222222222901')$$,
  'ventas del otro concesionario sí reactiva la suya'
);

-- ---------------------------------------------------------------- las políticas de la tabla no cambian
select set_config('request.jwt.claim.sub', 'ea011111-1111-4111-8111-111111111130', true);
update public.dealer_financial_entities set is_active = false where id = 'ea011111-1111-4111-8111-111111111904';
update public.dealer_financial_entities set name = 'Renombrada Por Ventas' where id = 'ea011111-1111-4111-8111-111111111904';

reset role;

select is(
  (select name || '|' || is_active::text from public.dealer_financial_entities where id = 'ea011111-1111-4111-8111-111111111904'),
  'Financiera De Ventas|true',
  'ventas sigue sin poder desactivar ni renombrar financieras por su cuenta'
);

-- ---------------------------------------------------------------- estado final
select is(
  (select count(*) from public.dealer_financial_entities
   where id in (
     'ea011111-1111-4111-8111-111111111901', 'ea011111-1111-4111-8111-111111111902',
     'ea011111-1111-4111-8111-111111111903', 'ea011111-1111-4111-8111-111111111904'
   ) and is_active),
  4::bigint,
  'las cuatro financieras reactivadas quedan activas'
);
select is(
  (select name || '|' || coalesce(rnc, '') || '|' || kind || '|' || dealer_id::text from public.dealer_financial_entities where id = 'ea011111-1111-4111-8111-111111111903'),
  'Financiera De Gerencia|101010101|financing|ea011111-1111-4111-8111-111111111111',
  'reactivar no cambia el nombre, el RNC, el tipo ni el concesionario'
);
select is(
  (select is_active from public.dealer_financial_entities where id = 'ea011111-1111-4111-8111-111111111905'),
  false,
  'la financiera que nadie con permiso reactivó sigue inactiva'
);
select is(
  (select is_active from public.dealer_financial_entities where id = 'ea011111-1111-4111-8111-111111111906'),
  false,
  'el banco sigue inactivo'
);
select is(
  (select is_active from public.dealer_financial_entities where id = 'ea011111-1111-4111-8111-111111111907'),
  true,
  'la financiera que ya estaba activa sigue activa'
);
select is(
  (select is_active from public.dealer_financial_entities where id = 'ea022222-2222-4222-8222-222222222901'),
  true,
  'la financiera del otro concesionario solo la reactivó su propio usuario'
);

select * from finish();
rollback;
