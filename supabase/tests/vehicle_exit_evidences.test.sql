create extension if not exists pgtap with schema extensions;

begin;
select plan(28);

insert into public.dealers (id, name, slug, status, plan) values
  ('fe111111-1111-4111-8111-111111111111', 'Evidencias A', 'evidencias-a', 'active', 'pro'),
  ('fe222222-2222-4222-8222-222222222222', 'Evidencias B', 'evidencias-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'fe111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 've-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"VE A Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fe111111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 've-a-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"VE A Viewer"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fe222222-2222-4222-8222-222222222210', 'authenticated', 'authenticated', 've-b-owner@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"VE B Owner"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'fe111111-1111-4111-8111-111111111111', role = 'sales'  where id = 'fe111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'fe111111-1111-4111-8111-111111111111', role = 'viewer' where id = 'fe111111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'fe222222-2222-4222-8222-222222222222', role = 'owner'  where id = 'fe222222-2222-4222-8222-222222222210';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model) values
  ('fe111111-1111-4111-8111-1111111111a1', 'fe111111-1111-4111-8111-111111111111', 'VE-A1', 'VEVIN00000000A01', 'Toyota', 'Corolla'),
  ('fe111111-1111-4111-8111-1111111111a2', 'fe111111-1111-4111-8111-111111111111', 'VE-A2', 'VEVIN00000000A02', 'Kia', 'Rio'),
  ('fe111111-1111-4111-8111-1111111111a3', 'fe111111-1111-4111-8111-111111111111', 'VE-A3', 'VEVIN00000000A03', 'Honda', 'Fit'),
  ('fe222222-2222-4222-8222-2222222222b1', 'fe222222-2222-4222-8222-222222222222', 'VE-B1', 'VEVIN00000000B01', 'Mazda', 'CX-5');

-- A1: salida abierta. A2: salida ya devuelta. A3: salida anulada. B1: salida abierta de otro dealer.
insert into public.vehicle_exits (id, dealer_id, vehicle_id, reason) values
  ('fe111111-1111-4111-8111-1111111111e1', 'fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-1111111111a1', 'test_drive'),
  ('fe111111-1111-4111-8111-1111111111e2', 'fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-1111111111a2', 'test_drive'),
  ('fe111111-1111-4111-8111-1111111111e3', 'fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-1111111111a3', 'test_drive'),
  ('fe222222-2222-4222-8222-2222222222e1', 'fe222222-2222-4222-8222-222222222222', 'fe222222-2222-4222-8222-2222222222b1', 'test_drive');
update public.vehicle_exits set returned_at = now() where id = 'fe111111-1111-4111-8111-1111111111e2';
update public.vehicle_exits set voided_at = now(), void_reason = 'Registrado por error' where id = 'fe111111-1111-4111-8111-1111111111e3';

-- Una foto previa en cada dealer (como propietario de la base, sin pasar por RLS).
insert into public.vehicle_exit_evidences (dealer_id, exit_id, phase, file_path, file_name, content_type, size_bytes) values
  ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-1111111111e1', 'out',
   'fe111111-1111-4111-8111-111111111111/fe111111-1111-4111-8111-1111111111e1/previa.jpg', 'previa.jpg', 'image/jpeg', 1024),
  ('fe222222-2222-4222-8222-222222222222', 'fe222222-2222-4222-8222-2222222222e1', 'out',
   'fe222222-2222-4222-8222-222222222222/fe222222-2222-4222-8222-2222222222e1/ajena.jpg', 'ajena.jpg', 'image/jpeg', 1024);

-- Estructura y permisos.
select has_table('public', 'vehicle_exit_evidences', 'existe la tabla de evidencias del conduce');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.vehicle_exit_evidences'::regclass),
  'las evidencias tienen RLS'
);
select ok(
  not has_table_privilege('anon', 'public.vehicle_exit_evidences', 'select'),
  'un usuario anónimo no lee evidencias'
);
select ok(
  has_table_privilege('authenticated', 'public.vehicle_exit_evidences', 'select')
  and has_column_privilege('authenticated', 'public.vehicle_exit_evidences', 'file_path', 'insert')
  and not has_column_privilege('authenticated', 'public.vehicle_exit_evidences', 'uploaded_by', 'insert')
  and not has_table_privilege('authenticated', 'public.vehicle_exit_evidences', 'update')
  and not has_table_privilege('authenticated', 'public.vehicle_exit_evidences', 'delete'),
  'authenticated lee y agrega evidencias, pero no las edita ni las borra'
);
select is(
  (select public from storage.buckets where id = 'vehicle-exit-evidences'),
  false,
  'el bucket de evidencias es privado'
);
select is(
  (select allowed_mime_types from storage.buckets where id = 'vehicle-exit-evidences'),
  array['image/jpeg', 'image/png', 'image/webp'],
  'el bucket de evidencias solo acepta imágenes'
);
select ok(
  exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Tenant read vehicle-exit-evidences')
  and exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Tenant insert vehicle-exit-evidences'),
  'el bucket de evidencias tiene políticas de lectura y alta por dealer'
);

-- Ventas (A) agrega fotos.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'fe111111-1111-4111-8111-111111111110', true);

select lives_ok(
  $$insert into public.vehicle_exit_evidences (dealer_id, exit_id, phase, file_path, file_name, content_type, size_bytes, note)
    values ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-1111111111e1', 'out',
            'fe111111-1111-4111-8111-111111111111/fe111111-1111-4111-8111-1111111111e1/frente.jpg', 'frente.jpg', 'image/jpeg', 2048, 'Frente')$$,
  'ventas agrega una foto de salida'
);
select throws_ok(
  $$insert into public.vehicle_exit_evidences (dealer_id, exit_id, phase, file_path, file_name, content_type, size_bytes)
    values ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-1111111111e1', 'return',
            'fe111111-1111-4111-8111-111111111111/fe111111-1111-4111-8111-1111111111e1/regreso.jpg', 'regreso.jpg', 'image/jpeg', 2048)$$,
  '23514', 'Las fotos de regreso se agregan cuando el vehículo ya regresó',
  'no hay fotos de regreso si el vehículo sigue fuera'
);
select lives_ok(
  $$insert into public.vehicle_exit_evidences (dealer_id, exit_id, phase, file_path, file_name, content_type, size_bytes)
    values ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-1111111111e2', 'return',
            'fe111111-1111-4111-8111-111111111111/fe111111-1111-4111-8111-1111111111e2/regreso.jpg', 'regreso.jpg', 'image/jpeg', 2048)$$,
  'ventas agrega una foto de regreso a un conduce devuelto'
);
select throws_ok(
  $$insert into public.vehicle_exit_evidences (dealer_id, exit_id, phase, file_path, file_name, content_type, size_bytes)
    values ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-1111111111e3', 'out',
            'fe111111-1111-4111-8111-111111111111/fe111111-1111-4111-8111-1111111111e3/foto.jpg', 'foto.jpg', 'image/jpeg', 2048)$$,
  '23514', 'El conduce está anulado y no admite fotos',
  'un conduce anulado no admite fotos'
);
select throws_ok(
  $$insert into public.vehicle_exit_evidences (dealer_id, exit_id, phase, file_path, file_name, content_type, size_bytes)
    values ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-1111111111e1', 'out',
            'fe111111-1111-4111-8111-111111111111/otro-conduce/foto.jpg', 'foto.jpg', 'image/jpeg', 2048)$$,
  '23514', 'La ruta del archivo no corresponde al conduce',
  'la ruta de la foto debe estar en la carpeta del conduce'
);
select throws_ok(
  $$insert into public.vehicle_exit_evidences (dealer_id, exit_id, phase, file_path, file_name, content_type, size_bytes)
    values ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-1111111111e1', 'out',
            'fe111111-1111-4111-8111-111111111111/fe111111-1111-4111-8111-1111111111e1/doc.pdf', 'doc.pdf', 'application/pdf', 2048)$$,
  '23514', null,
  'solo se aceptan imágenes'
);
select throws_ok(
  $$insert into public.vehicle_exit_evidences (dealer_id, exit_id, phase, file_path, file_name, content_type, size_bytes)
    values ('fe111111-1111-4111-8111-111111111111', 'fe222222-2222-4222-8222-2222222222e1', 'out',
            'fe111111-1111-4111-8111-111111111111/fe222222-2222-4222-8222-2222222222e1/foto.jpg', 'foto.jpg', 'image/jpeg', 2048)$$,
  '23503', 'El conduce no existe para este concesionario',
  'no se agregan fotos a un conduce de otro dealer'
);
select throws_ok(
  $$insert into public.vehicle_exit_evidences (dealer_id, exit_id, phase, file_path, file_name, content_type, size_bytes)
    values ('fe222222-2222-4222-8222-222222222222', 'fe222222-2222-4222-8222-2222222222e1', 'out',
            'fe222222-2222-4222-8222-222222222222/fe222222-2222-4222-8222-2222222222e1/foto.jpg', 'foto.jpg', 'image/jpeg', 2048)$$,
  '42501', null,
  'ventas no inserta evidencias con el dealer de otro concesionario'
);

-- Máximo 10 fotos por conduce y fase: ya hay 2 de salida en el conduce A1 (la previa y «frente»).
select lives_ok(
  $$insert into public.vehicle_exit_evidences (dealer_id, exit_id, phase, file_path, file_name, content_type, size_bytes)
    select 'fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-1111111111e1', 'out',
           'fe111111-1111-4111-8111-111111111111/fe111111-1111-4111-8111-1111111111e1/lote-' || n || '.jpg', 'lote-' || n || '.jpg', 'image/jpeg', 2048
    from generate_series(1, 8) as n$$,
  'se llega a 10 fotos de salida'
);
select throws_ok(
  $$insert into public.vehicle_exit_evidences (dealer_id, exit_id, phase, file_path, file_name, content_type, size_bytes)
    values ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-1111111111e1', 'out',
            'fe111111-1111-4111-8111-111111111111/fe111111-1111-4111-8111-1111111111e1/once.jpg', 'once.jpg', 'image/jpeg', 2048)$$,
  '23514', 'Un conduce admite máximo 10 fotos por salida o regreso',
  'la foto número 11 de la misma fase se rechaza'
);

-- Solo se agrega: no se edita ni se borra.
select throws_ok(
  $$update public.vehicle_exit_evidences set note = 'cambio' where dealer_id = 'fe111111-1111-4111-8111-111111111111'$$,
  '42501', null,
  'las evidencias no se editan'
);
select throws_ok(
  $$delete from public.vehicle_exit_evidences where dealer_id = 'fe111111-1111-4111-8111-111111111111'$$,
  '42501', null,
  'las evidencias no se borran'
);
select is(
  (select count(*) from public.vehicle_exit_evidences),
  11::bigint,
  'ventas ve solo las 11 evidencias de su dealer (10 de salida y 1 de regreso)'
);

-- Almacenamiento.
select lives_ok(
  $$insert into storage.objects (bucket_id, name, owner) values ('vehicle-exit-evidences', 'fe111111-1111-4111-8111-111111111111/fe111111-1111-4111-8111-1111111111e1/frente.jpg', 'fe111111-1111-4111-8111-111111111110')$$,
  'ventas guarda archivos en la carpeta de su dealer'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name, owner) values ('vehicle-exit-evidences', 'fe222222-2222-4222-8222-222222222222/fe222222-2222-4222-8222-2222222222e1/frente.jpg', 'fe111111-1111-4111-8111-111111111110')$$,
  '42501', null,
  'ventas no guarda archivos en la carpeta de otro dealer'
);

-- Lector (A): ve, pero no agrega.
select set_config('request.jwt.claim.sub', 'fe111111-1111-4111-8111-111111111120', true);
select is(
  (select count(*) from public.vehicle_exit_evidences),
  11::bigint,
  'un lector ve las evidencias de su dealer'
);
select throws_ok(
  $$insert into public.vehicle_exit_evidences (dealer_id, exit_id, phase, file_path, file_name, content_type, size_bytes)
    values ('fe111111-1111-4111-8111-111111111111', 'fe111111-1111-4111-8111-1111111111e2', 'return',
            'fe111111-1111-4111-8111-111111111111/fe111111-1111-4111-8111-1111111111e2/lector.jpg', 'lector.jpg', 'image/jpeg', 2048)$$,
  '42501', null,
  'un lector no agrega evidencias'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name, owner) values ('vehicle-exit-evidences', 'fe111111-1111-4111-8111-111111111111/fe111111-1111-4111-8111-1111111111e1/lector.jpg', 'fe111111-1111-4111-8111-111111111120')$$,
  '42501', null,
  'un lector no sube archivos al bucket de evidencias'
);
select is(
  (select count(*) from storage.objects where bucket_id = 'vehicle-exit-evidences'),
  1::bigint,
  'un lector ve los archivos de evidencias de su dealer'
);

-- Otro dealer (B): no ve nada de A.
select set_config('request.jwt.claim.sub', 'fe222222-2222-4222-8222-222222222210', true);
select is(
  (select count(*) from public.vehicle_exit_evidences where dealer_id = 'fe111111-1111-4111-8111-111111111111'),
  0::bigint,
  'otro dealer no ve las evidencias de A'
);
select is(
  (select count(*) from storage.objects where bucket_id = 'vehicle-exit-evidences'),
  0::bigint,
  'otro dealer no ve los archivos de evidencias de A'
);

reset role;
select * from finish();
rollback;
