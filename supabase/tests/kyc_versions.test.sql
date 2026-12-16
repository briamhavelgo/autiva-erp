create extension if not exists pgtap with schema extensions;

begin;
select plan(31);

insert into public.dealers (id, name, slug, status, plan) values
  ('fd111111-1111-4111-8111-111111111111', 'Versiones A', 'kyc-ver-a', 'active', 'pro'),
  ('fd222222-2222-4222-8222-222222222222', 'Versiones B', 'kyc-ver-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'fd111111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'kyc-ver-a-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Marta Gerente"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fd111111-1111-4111-8111-111111111130', 'authenticated', 'authenticated', 'kyc-ver-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Saúl Ventas"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fd111111-1111-4111-8111-111111111170', 'authenticated', 'authenticated', 'kyc-ver-a-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Vera Lectora"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fd222222-2222-4222-8222-222222222250', 'authenticated', 'authenticated', 'kyc-ver-b-owner@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Olga B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'fd111111-1111-4111-8111-111111111111', role = 'manager' where id = 'fd111111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'fd111111-1111-4111-8111-111111111111', role = 'sales'   where id = 'fd111111-1111-4111-8111-111111111130';
update public.profiles set dealer_id = 'fd111111-1111-4111-8111-111111111111', role = 'viewer'  where id = 'fd111111-1111-4111-8111-111111111170';
update public.profiles set dealer_id = 'fd222222-2222-4222-8222-222222222222', role = 'owner'   where id = 'fd222222-2222-4222-8222-222222222250';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash, nationality) values
  ('fd111111-1111-4111-8111-111111111201', 'fd111111-1111-4111-8111-111111111111', 'Cliente Versiones', 'e1', 'h1', 'Dominicana'),
  ('fd111111-1111-4111-8111-111111111202', 'fd111111-1111-4111-8111-111111111111', 'Cliente Sin Ficha', 'e2', 'h2', null);

select has_table('public', 'customer_kyc_versions', 'existe el historial de versiones de la ficha');
select has_function('public', 'record_kyc_version', array['uuid', 'uuid', 'text', 'uuid'], 'existe la función que registra versiones');

-- Sin ficha no hay nada que versionar.
select is(
  public.record_kyc_version('fd111111-1111-4111-8111-111111111111', 'fd111111-1111-4111-8111-111111111202', 'profile_saved', 'fd111111-1111-4111-8111-111111111120'),
  null::integer, 'un cliente sin ficha no genera versión'
);

insert into public.customer_kyc_profiles (dealer_id, customer_id, occupation, risk_score, risk_level)
values ('fd111111-1111-4111-8111-111111111111', 'fd111111-1111-4111-8111-111111111201', 'Comerciante', 0, 'low');

select is(
  public.record_kyc_version('fd111111-1111-4111-8111-111111111111', 'fd111111-1111-4111-8111-111111111201', 'profile_saved', 'fd111111-1111-4111-8111-111111111120'),
  1, 'la primera versión es la 1'
);
select is(
  public.record_kyc_version('fd111111-1111-4111-8111-111111111111', 'fd111111-1111-4111-8111-111111111201', 'profile_saved', 'fd111111-1111-4111-8111-111111111120'),
  null::integer, 'guardar lo mismo no crea otra versión'
);
select is(
  (select changed_by_name from public.customer_kyc_versions where version = 1),
  'Marta Gerente', 'la versión guarda el nombre de quien hizo el cambio'
);
select is(
  (select snapshot -> 'profile' ->> 'occupation' from public.customer_kyc_versions where version = 1),
  'Comerciante', 'la versión guarda los datos de la ficha'
);
select is(
  (select snapshot ->> 'nationality' from public.customer_kyc_versions where version = 1),
  'Dominicana', 'la versión guarda la nacionalidad del cliente'
);
select ok(
  (select not (snapshot -> 'profile' ? 'dealer_id') and not (snapshot -> 'profile' ? 'updated_at') from public.customer_kyc_versions where version = 1),
  'la copia no arrastra identificadores internos ni marcas de tiempo'
);

update public.customer_kyc_profiles set occupation = 'Empresario', risk_score = 20
where customer_id = 'fd111111-1111-4111-8111-111111111201';
select is(
  public.record_kyc_version('fd111111-1111-4111-8111-111111111111', 'fd111111-1111-4111-8111-111111111201', 'profile_saved', 'fd111111-1111-4111-8111-111111111130'),
  2, 'un cambio en la ficha crea la versión 2'
);
select is(
  (select snapshot -> 'profile' ->> 'occupation' from public.customer_kyc_versions where version = 1),
  'Comerciante', 'la versión anterior conserva el dato anterior'
);
select is(
  (select changed_by_name from public.customer_kyc_versions where version = 2),
  'Saúl Ventas', 'cada versión registra a su autor'
);

-- Un beneficiario final que se agrega y luego se quita queda en el historial.
insert into public.customer_related_persons (id, dealer_id, customer_id, role, full_name, ownership_pct)
values ('fd111111-1111-4111-8111-111111111301', 'fd111111-1111-4111-8111-111111111111', 'fd111111-1111-4111-8111-111111111201', 'beneficial_owner', 'Juan Dueño', 40);
select is(
  public.record_kyc_version('fd111111-1111-4111-8111-111111111111', 'fd111111-1111-4111-8111-111111111201', 'person_added', 'fd111111-1111-4111-8111-111111111120'),
  3, 'agregar un beneficiario final crea otra versión'
);
select is(
  (select jsonb_array_length(snapshot -> 'persons') from public.customer_kyc_versions where version = 3),
  1, 'la versión incluye al beneficiario final'
);
select is(
  (select jsonb_array_length(snapshot -> 'persons') from public.customer_kyc_versions where version = 2),
  0, 'la versión anterior no lo tenía'
);

-- Las personas no se borran: se retiran con fecha y motivo (art. 33).
update public.customer_related_persons set removed_at = now(), removal_reason = 'Ya no participa en la empresa'
where id = 'fd111111-1111-4111-8111-111111111301';
select is(
  public.record_kyc_version('fd111111-1111-4111-8111-111111111111', 'fd111111-1111-4111-8111-111111111201', 'person_removed', 'fd111111-1111-4111-8111-111111111120'),
  4, 'quitar al beneficiario final crea otra versión'
);
select is(
  (select snapshot -> 'persons' -> 0 ->> 'full_name' from public.customer_kyc_versions where version = 3),
  'Juan Dueño', 'quien se quitó sigue en la versión donde estaba'
);
select is(
  (select snapshot -> 'persons' -> 0 ->> 'removal_reason' from public.customer_kyc_versions where version = 4),
  'Ya no participa en la empresa', 'la versión del retiro guarda el motivo'
);
select ok(
  (select snapshot -> 'persons' -> 0 ->> 'removed_at' is not null and snapshot -> 'persons' -> 0 ->> 'retain_until' is null
   from public.customer_kyc_versions where version = 4),
  'quien se retiró sigue en la copia, marcado como retirado, sin el plazo de conservación'
);
select is(
  (select event from public.customer_kyc_versions where version = 4),
  'person_removed', 'la versión registra el motivo del cambio'
);

-- Cambiar la nacionalidad del cliente también cuenta.
update public.customers set nationality = 'Española' where id = 'fd111111-1111-4111-8111-111111111201';
select is(
  public.record_kyc_version('fd111111-1111-4111-8111-111111111111', 'fd111111-1111-4111-8111-111111111201', 'profile_saved', 'fd111111-1111-4111-8111-111111111120'),
  5, 'un cambio de nacionalidad crea otra versión'
);

-- Un evento desconocido se rechaza.
update public.customer_kyc_profiles set occupation = 'Jubilado' where customer_id = 'fd111111-1111-4111-8111-111111111201';
select throws_ok(
  $$select public.record_kyc_version('fd111111-1111-4111-8111-111111111111', 'fd111111-1111-4111-8111-111111111201', 'borrado', 'fd111111-1111-4111-8111-111111111120')$$,
  '23514', null, 'el motivo debe ser uno de los conocidos'
);

-- Las versiones no se tocan.
select throws_ok(
  $$update public.customer_kyc_versions set snapshot = '{}'::jsonb where version = 1$$,
  'P0001', null, 'una versión no se modifica'
);
select throws_ok(
  $$delete from public.customer_kyc_versions where version = 1$$,
  'P0001', null, 'una versión no se elimina'
);
select throws_ok(
  $$delete from public.customers where id = 'fd111111-1111-4111-8111-111111111201'$$,
  '23503', null, 'un cliente con historial no se elimina'
);

-- Ni el servidor inserta directo: solo la función.
set local role service_role;
select throws_ok(
  $$insert into public.customer_kyc_versions (dealer_id, customer_id, version, event, snapshot)
    values ('fd111111-1111-4111-8111-111111111111', 'fd111111-1111-4111-8111-111111111201', 99, 'profile_saved', '{}'::jsonb)$$,
  '42501', null, 'la clave de servicio no inserta versiones directo'
);
select is(
  public.record_kyc_version('fd111111-1111-4111-8111-111111111111', 'fd111111-1111-4111-8111-111111111201', 'profile_saved', 'fd111111-1111-4111-8111-111111111120'),
  6, 'la clave de servicio registra versiones con la función'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'fd111111-1111-4111-8111-111111111130', true);
select throws_ok(
  $$select public.record_kyc_version('fd111111-1111-4111-8111-111111111111', 'fd111111-1111-4111-8111-111111111201', 'profile_saved', 'fd111111-1111-4111-8111-111111111130')$$,
  '42501', null, 'un usuario no puede llamar la función directo por la API'
);
select is((select count(*) from public.customer_kyc_versions), 6::bigint, 'ventas lee el historial de su concesionario');

select set_config('request.jwt.claim.sub', 'fd111111-1111-4111-8111-111111111170', true);
select is((select count(*) from public.customer_kyc_versions), 0::bigint, 'el rol de solo lectura no ve el historial');

select set_config('request.jwt.claim.sub', 'fd222222-2222-4222-8222-222222222250', true);
select is((select count(*) from public.customer_kyc_versions), 0::bigint, 'otro concesionario no ve el historial');

select * from finish();
rollback;
