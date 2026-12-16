create extension if not exists pgtap with schema extensions;

begin;
select plan(28);

insert into public.dealers (id, name, slug, status, plan) values
  ('fb111111-1111-4111-8111-111111111111', 'Adjuntos Cliente A', 'adjuntos-cliente-a', 'active', 'pro'),
  ('fb222222-2222-4222-8222-222222222222', 'Adjuntos Cliente B', 'adjuntos-cliente-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'fb111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'ca-a-service@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CA A Service"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fb111111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'ca-a-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CA A Manager"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fb111111-1111-4111-8111-111111111130', 'authenticated', 'authenticated', 'ca-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CA A Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fb111111-1111-4111-8111-111111111160', 'authenticated', 'authenticated', 'ca-a-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CA A Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fb111111-1111-4111-8111-111111111170', 'authenticated', 'authenticated', 'ca-a-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CA A Viewer"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fb222222-2222-4222-8222-222222222250', 'authenticated', 'authenticated', 'ca-b-owner@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CA B Owner"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'fb111111-1111-4111-8111-111111111111', role = 'service' where id = 'fb111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'fb111111-1111-4111-8111-111111111111', role = 'manager' where id = 'fb111111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'fb111111-1111-4111-8111-111111111111', role = 'sales'   where id = 'fb111111-1111-4111-8111-111111111130';
update public.profiles set dealer_id = 'fb111111-1111-4111-8111-111111111111', role = 'finance' where id = 'fb111111-1111-4111-8111-111111111160';
update public.profiles set dealer_id = 'fb111111-1111-4111-8111-111111111111', role = 'viewer'  where id = 'fb111111-1111-4111-8111-111111111170';
update public.profiles set dealer_id = 'fb222222-2222-4222-8222-222222222222', role = 'owner'   where id = 'fb222222-2222-4222-8222-222222222250';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('fb111111-1111-4111-8111-111111111201', 'fb111111-1111-4111-8111-111111111111', 'Cliente A', 'e1', 'h1'),
  ('fb111111-1111-4111-8111-111111111202', 'fb111111-1111-4111-8111-111111111111', 'Cliente A2', 'e2', 'h2'),
  ('fb222222-2222-4222-8222-222222222301', 'fb222222-2222-4222-8222-222222222222', 'Cliente B', 'e3', 'h3');

-- Estructura y bucket.
select has_table('public', 'customer_attachments', 'existe la tabla de adjuntos por cliente');
select is((select public from storage.buckets where id = 'customer-documents'), false, 'el bucket de documentos de clientes es privado');

-- El servidor (clave de servicio, aquí el dueño de la tabla) registra el documento después de validar el archivo.
-- Las validaciones de la fila corren en la base de datos.
select lives_ok(
  $$insert into public.customer_attachments (dealer_id, customer_id, kind, file_path, file_name, content_type, size_bytes, description, uploaded_by)
    values ('fb111111-1111-4111-8111-111111111111', 'fb111111-1111-4111-8111-111111111201', 'identity', 'fb111111-1111-4111-8111-111111111111/fb111111-1111-4111-8111-111111111201/cedula.pdf', 'cedula.pdf', 'application/pdf', 2048, 'Cédula, ambos lados', 'fb111111-1111-4111-8111-111111111130')$$,
  'el servidor registra un documento de identidad del cliente'
);
select is(
  (select uploaded_by from public.customer_attachments where file_name = 'cedula.pdf'),
  'fb111111-1111-4111-8111-111111111130'::uuid,
  'el adjunto queda atribuido a quien lo subió'
);
select throws_ok(
  $$insert into public.customer_attachments (dealer_id, customer_id, kind, file_path, file_name, content_type, size_bytes)
    values ('fb111111-1111-4111-8111-111111111111', 'fb111111-1111-4111-8111-111111111201', 'pasaporte', 'fb111111-1111-4111-8111-111111111111/fb111111-1111-4111-8111-111111111201/p.pdf', 'p.pdf', 'application/pdf', 100)$$,
  '23514', null, 'el tipo del documento debe ser identidad, autorización u otro'
);
select throws_ok(
  $$insert into public.customer_attachments (dealer_id, customer_id, kind, file_path, file_name, content_type, size_bytes)
    values ('fb111111-1111-4111-8111-111111111111', 'fb111111-1111-4111-8111-111111111201', 'other',
            'fb111111-1111-4111-8111-111111111111/fb111111-1111-4111-8111-111111111202/otro.pdf', 'otro.pdf', 'application/pdf', 100)$$,
  '23514', 'La ruta del archivo no corresponde al cliente', 'la ruta debe ser la carpeta del mismo cliente'
);
select throws_ok(
  $$insert into public.customer_attachments (dealer_id, customer_id, kind, file_path, file_name, content_type, size_bytes)
    values ('fb111111-1111-4111-8111-111111111111', 'fb111111-1111-4111-8111-111111111201', 'other', 'fb111111-1111-4111-8111-111111111111/fb111111-1111-4111-8111-111111111201/grande.pdf', 'grande.pdf', 'application/pdf', 10485761)$$,
  '23514', null, 'un adjunto no puede superar 10 MB'
);
select throws_ok(
  $$insert into public.customer_attachments (dealer_id, customer_id, kind, file_path, file_name, content_type, size_bytes)
    values ('fb111111-1111-4111-8111-111111111111', 'fb222222-2222-4222-8222-222222222301', 'other', 'fb111111-1111-4111-8111-111111111111/fb222222-2222-4222-8222-222222222301/x.pdf', 'x.pdf', 'application/pdf', 100)$$,
  '23503', 'El cliente no existe para este concesionario', 'no se adjunta a un cliente de otro dealer'
);
select lives_ok(
  $$insert into public.customer_attachments (dealer_id, customer_id, kind, file_path, file_name, content_type, size_bytes, uploaded_by)
    values ('fb111111-1111-4111-8111-111111111111', 'fb111111-1111-4111-8111-111111111201', 'authorization', 'fb111111-1111-4111-8111-111111111111/fb111111-1111-4111-8111-111111111201/autorizacion.pdf', 'autorizacion.pdf', 'application/pdf', 4096, 'fb111111-1111-4111-8111-111111111160')$$,
  'el servidor registra una autorización subida por finanzas'
);

set local role authenticated;

-- Finanzas ve lo de ventas; nadie inserta filas directo por la API (la tabla no tiene permiso de inserción).
select set_config('request.jwt.claim.sub', 'fb111111-1111-4111-8111-111111111160', true);
select is((select count(*) from public.customer_attachments), 2::bigint, 'finanzas ve los adjuntos del cliente');
select throws_ok(
  $$insert into public.customer_attachments (dealer_id, customer_id, kind, file_path, file_name, content_type, size_bytes, uploaded_by)
    values ('fb111111-1111-4111-8111-111111111111', 'fb111111-1111-4111-8111-111111111201', 'other', 'fb111111-1111-4111-8111-111111111111/fb111111-1111-4111-8111-111111111201/directo.pdf', 'directo.pdf', 'application/pdf', 100, 'fb111111-1111-4111-8111-111111111160')$$,
  '42501', null, 'finanzas no inserta una fila directo por la API'
);
select set_config('request.jwt.claim.sub', 'fb111111-1111-4111-8111-111111111130', true);
select throws_ok(
  $$insert into public.customer_attachments (dealer_id, customer_id, kind, file_path, file_name, content_type, size_bytes, uploaded_by)
    values ('fb111111-1111-4111-8111-111111111111', 'fb111111-1111-4111-8111-111111111201', 'other', 'fb111111-1111-4111-8111-111111111111/fb111111-1111-4111-8111-111111111201/directo.pdf', 'directo.pdf', 'application/pdf', 100, 'fb111111-1111-4111-8111-111111111130')$$,
  '42501', null, 'ventas no inserta una fila directo por la API'
);

-- Servicio y solo lectura no ven documentos de identidad.
select set_config('request.jwt.claim.sub', 'fb111111-1111-4111-8111-111111111110', true);
select is((select count(*) from public.customer_attachments), 0::bigint, 'servicio no ve los adjuntos');
select throws_ok(
  $$insert into public.customer_attachments (dealer_id, customer_id, kind, file_path, file_name, content_type, size_bytes)
    values ('fb111111-1111-4111-8111-111111111111', 'fb111111-1111-4111-8111-111111111201', 'other', 'fb111111-1111-4111-8111-111111111111/fb111111-1111-4111-8111-111111111201/s.pdf', 's.pdf', 'application/pdf', 100)$$,
  '42501', null, 'servicio no inserta una fila directo por la API'
);
select set_config('request.jwt.claim.sub', 'fb111111-1111-4111-8111-111111111170', true);
select is((select count(*) from public.customer_attachments), 0::bigint, 'el rol de solo lectura no ve los adjuntos');
select throws_ok(
  $$insert into public.customer_attachments (dealer_id, customer_id, kind, file_path, file_name, content_type, size_bytes)
    values ('fb111111-1111-4111-8111-111111111111', 'fb111111-1111-4111-8111-111111111201', 'other', 'fb111111-1111-4111-8111-111111111111/fb111111-1111-4111-8111-111111111201/v.pdf', 'v.pdf', 'application/pdf', 100)$$,
  '42501', null, 'el rol de solo lectura no inserta una fila directo por la API'
);

-- Otro dealer no ve nada ni inserta sobre el cliente ajeno.
select set_config('request.jwt.claim.sub', 'fb222222-2222-4222-8222-222222222250', true);
select is((select count(*) from public.customer_attachments), 0::bigint, 'otro dealer no ve los adjuntos');
select throws_ok(
  $$insert into public.customer_attachments (dealer_id, customer_id, kind, file_path, file_name, content_type, size_bytes)
    values ('fb111111-1111-4111-8111-111111111111', 'fb111111-1111-4111-8111-111111111201', 'other', 'fb111111-1111-4111-8111-111111111111/fb111111-1111-4111-8111-111111111201/b.pdf', 'b.pdf', 'application/pdf', 100)$$,
  '42501', null, 'otro dealer no inserta sobre un cliente ajeno'
);

-- Los adjuntos no se editan ni se borran por la API: retirarlos lo hace el servidor (ver retención a 10 años).
select set_config('request.jwt.claim.sub', 'fb111111-1111-4111-8111-111111111130', true);
select throws_ok(
  $$delete from public.customer_attachments where file_name = 'autorizacion.pdf'$$,
  '42501', null, 'ventas no borra documentos directo por la API'
);
select throws_ok(
  $$update public.customer_attachments set file_name = 'otro-nombre.pdf' where file_name = 'cedula.pdf'$$,
  '42501', null, 'un adjunto no se edita'
);
select set_config('request.jwt.claim.sub', 'fb111111-1111-4111-8111-111111111120', true);
select throws_ok(
  $$delete from public.customer_attachments where file_name = 'autorizacion.pdf'$$,
  '42501', null, 'gerencia tampoco borra documentos directo por la API'
);

-- Almacenamiento: carpeta del dealer y roles que editan clientes.
select set_config('request.jwt.claim.sub', 'fb111111-1111-4111-8111-111111111130', true);
select lives_ok(
  $$insert into storage.objects (bucket_id, name, owner) values ('customer-documents', 'fb111111-1111-4111-8111-111111111111/fb111111-1111-4111-8111-111111111201/cedula.pdf', 'fb111111-1111-4111-8111-111111111130')$$,
  'ventas guarda archivos en la carpeta de su dealer'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name, owner) values ('customer-documents', 'fb222222-2222-4222-8222-222222222222/fb222222-2222-4222-8222-222222222301/cedula.pdf', 'fb111111-1111-4111-8111-111111111130')$$,
  '42501', null, 'ventas no guarda archivos en la carpeta de otro dealer'
);
select is(
  (select count(*) from storage.objects where bucket_id = 'customer-documents'), 1::bigint, 'ventas lee el archivo de su dealer'
);
select set_config('request.jwt.claim.sub', 'fb111111-1111-4111-8111-111111111110', true);
select is((select count(*) from storage.objects where bucket_id = 'customer-documents'), 0::bigint, 'servicio no lee los archivos de clientes');
select throws_ok(
  $$insert into storage.objects (bucket_id, name, owner) values ('customer-documents', 'fb111111-1111-4111-8111-111111111111/fb111111-1111-4111-8111-111111111201/s.pdf', 'fb111111-1111-4111-8111-111111111110')$$,
  '42501', null, 'servicio no guarda archivos de clientes'
);
select set_config('request.jwt.claim.sub', 'fb222222-2222-4222-8222-222222222250', true);
select is((select count(*) from storage.objects where bucket_id = 'customer-documents'), 0::bigint, 'otro dealer no lee los archivos');

-- Un cliente con documentos no se elimina en silencio.
reset role;
select throws_ok(
  $$delete from public.customers where id = 'fb111111-1111-4111-8111-111111111201'$$,
  '23503', null, 'no se elimina un cliente que tiene documentos adjuntos'
);

select * from finish();
rollback;
