create extension if not exists pgtap with schema extensions;

begin;
select plan(22);

insert into public.dealers (id, name, slug, status, plan)
values
  ('d1800000-0000-4000-8000-000000000001', 'Dossier A', 'dossier-a', 'active', 'pro'),
  ('d1800000-0000-4000-8000-000000000002', 'Dossier B', 'dossier-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'd1800000-0000-4000-8000-000000000010', 'authenticated', 'authenticated', 'dossier-sales-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Dossier Sales A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'd1800000-0000-4000-8000-000000000011', 'authenticated', 'authenticated', 'dossier-finance-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Dossier Finance A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'd1800000-0000-4000-8000-000000000012', 'authenticated', 'authenticated', 'dossier-manager-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Dossier Manager A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'd1800000-0000-4000-8000-000000000013', 'authenticated', 'authenticated', 'dossier-sales-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Dossier Sales B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'd1800000-0000-4000-8000-000000000001', role = 'sales' where id = 'd1800000-0000-4000-8000-000000000010';
update public.profiles set dealer_id = 'd1800000-0000-4000-8000-000000000001', role = 'finance' where id = 'd1800000-0000-4000-8000-000000000011';
update public.profiles set dealer_id = 'd1800000-0000-4000-8000-000000000001', role = 'manager' where id = 'd1800000-0000-4000-8000-000000000012';
update public.profiles set dealer_id = 'd1800000-0000-4000-8000-000000000002', role = 'sales' where id = 'd1800000-0000-4000-8000-000000000013';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.sale_orders (id, dealer_id, order_no, status)
values
  ('d1800000-0000-4000-8000-000000000021', 'd1800000-0000-4000-8000-000000000001', 'DOS-A-1', 'draft'),
  ('d1800000-0000-4000-8000-000000000022', 'd1800000-0000-4000-8000-000000000001', 'DOS-A-2', 'draft');

-- Versiones --------------------------------------------------------------
insert into public.documents (id, dealer_id, sale_order_id, sale_document_code, name, file_path)
values ('d1800000-0000-4000-8000-000000000031', 'd1800000-0000-4000-8000-000000000001', 'd1800000-0000-4000-8000-000000000021', 'contrato', 'Contrato v1', 'a/orders/1/c1.pdf');

select is(
  (select version from public.documents where id = 'd1800000-0000-4000-8000-000000000031'),
  1,
  'el primer documento de un tipo es la versión 1'
);
select ok(
  (select is_current and supersedes_id is null from public.documents where id = 'd1800000-0000-4000-8000-000000000031'),
  'la primera versión queda vigente y no reemplaza a nadie'
);

insert into public.documents (id, dealer_id, sale_order_id, sale_document_code, name, file_path)
values ('d1800000-0000-4000-8000-000000000032', 'd1800000-0000-4000-8000-000000000001', 'd1800000-0000-4000-8000-000000000021', 'contrato', 'Contrato v2', 'a/orders/1/c2.pdf');

select is(
  (select version from public.documents where id = 'd1800000-0000-4000-8000-000000000032'),
  2,
  'subir otro documento del mismo tipo crea la versión 2'
);
select is(
  (select supersedes_id from public.documents where id = 'd1800000-0000-4000-8000-000000000032'),
  'd1800000-0000-4000-8000-000000000031'::uuid,
  'la versión 2 apunta a la 1'
);
select ok(
  (select not is_current from public.documents where id = 'd1800000-0000-4000-8000-000000000031'),
  'la versión anterior pasa a histórica'
);
select is(
  (select count(*) from public.documents where sale_order_id = 'd1800000-0000-4000-8000-000000000021' and sale_document_code = 'contrato' and is_current),
  1::bigint,
  'solo hay una versión vigente por orden y tipo'
);

insert into public.documents (id, dealer_id, sale_order_id, sale_document_code, name, file_path)
values ('d1800000-0000-4000-8000-000000000033', 'd1800000-0000-4000-8000-000000000001', 'd1800000-0000-4000-8000-000000000021', 'conduce', 'Conduce', 'a/orders/1/conduce.pdf');
select is(
  (select version from public.documents where id = 'd1800000-0000-4000-8000-000000000033'),
  1,
  'otro tipo de documento arranca en su propia versión 1'
);

insert into public.documents (id, dealer_id, sale_order_id, sale_document_code, name, file_path)
values ('d1800000-0000-4000-8000-000000000034', 'd1800000-0000-4000-8000-000000000001', 'd1800000-0000-4000-8000-000000000022', 'contrato', 'Contrato otra orden', 'a/orders/2/c1.pdf');
select is(
  (select version from public.documents where id = 'd1800000-0000-4000-8000-000000000034'),
  1,
  'el mismo tipo en otra orden no comparte versiones'
);

insert into public.documents (id, dealer_id, name, file_path)
values ('d1800000-0000-4000-8000-000000000035', 'd1800000-0000-4000-8000-000000000001', 'Documento de oficina', 'a/documents/office.pdf');
select ok(
  (select version = 1 and is_current and supersedes_id is null from public.documents where id = 'd1800000-0000-4000-8000-000000000035'),
  'un documento de oficina no se versiona'
);

-- Evidencia inmutable ----------------------------------------------------
select throws_ok(
  $$update public.documents set file_path = 'otra/ruta.pdf' where id = 'd1800000-0000-4000-8000-000000000032'$$,
  '23514', null,
  'el archivo de un documento de venta no se puede reemplazar'
);
select throws_ok(
  $$update public.documents set sale_document_code = 'conduce' where id = 'd1800000-0000-4000-8000-000000000032'$$,
  '23514', null,
  'el tipo de un documento de venta no se puede cambiar'
);
select throws_ok(
  $$update public.documents set sale_order_id = 'd1800000-0000-4000-8000-000000000022' where id = 'd1800000-0000-4000-8000-000000000032'$$,
  '23514', null,
  'un documento de venta no se puede mover a otra orden'
);
select throws_ok(
  $$update public.documents set is_current = false where id = 'd1800000-0000-4000-8000-000000000032'$$,
  '23514', null,
  'la vigencia no se cambia a mano'
);
select throws_ok(
  $$update public.documents set is_current = true where id = 'd1800000-0000-4000-8000-000000000031'$$,
  '23514', null,
  'una versión histórica no se reactiva a mano'
);
select lives_ok(
  $$update public.documents set name = 'Contrato firmado v2' where id = 'd1800000-0000-4000-8000-000000000032'$$,
  'el título sí se puede corregir'
);
select lives_ok(
  $$update public.documents set name = 'Documento de oficina 2', file_path = 'a/documents/office2.pdf' where id = 'd1800000-0000-4000-8000-000000000035'$$,
  'un documento de oficina conserva su edición normal'
);

-- Lectura por rol y por dealer ------------------------------------------
set local role authenticated;

select set_config('request.jwt.claim.sub', 'd1800000-0000-4000-8000-000000000010', true);
select is(
  (select count(*) from public.documents where sale_order_id = 'd1800000-0000-4000-8000-000000000021'),
  3::bigint,
  'ventas lee los documentos de una orden, versiones incluidas'
);
select is(
  (select count(*) from public.documents where sale_order_id is null),
  0::bigint,
  'ventas no lee documentos de oficina'
);

select set_config('request.jwt.claim.sub', 'd1800000-0000-4000-8000-000000000011', true);
select is(
  (select count(*) from public.documents),
  0::bigint,
  'finanzas no lee documentos'
);

select set_config('request.jwt.claim.sub', 'd1800000-0000-4000-8000-000000000012', true);
select is(
  (select count(*) from public.documents),
  5::bigint,
  'gerencia lee los documentos de orden y los de oficina'
);

select set_config('request.jwt.claim.sub', 'd1800000-0000-4000-8000-000000000013', true);
select is(
  (select count(*) from public.documents),
  0::bigint,
  'ventas de otro dealer no lee nada'
);

-- Escritura de ventas sigue cerrada por RLS (la subida usa el servidor).
select set_config('request.jwt.claim.sub', 'd1800000-0000-4000-8000-000000000010', true);
select throws_ok(
  $$insert into public.documents (dealer_id, sale_order_id, sale_document_code, name, file_path)
    values ('d1800000-0000-4000-8000-000000000001', 'd1800000-0000-4000-8000-000000000021', 'contrato', 'Directo', 'a/x.pdf')$$,
  '42501', null,
  'ventas no inserta documentos directamente desde el cliente'
);

reset role;

select * from finish();
rollback;
