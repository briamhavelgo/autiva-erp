create extension if not exists pgtap with schema extensions;

begin;
select plan(23);

-- Conservación a 10 años (Norma 02-2018, art. 33): los adjuntos y las personas vinculadas del cliente se
-- retiran, no se borran, y el candado vale también para la clave de servicio y para el archivo del bucket.

insert into public.dealers (id, name, slug, status, plan) values
  ('fd111111-1111-4111-8111-111111111111', 'Retención Cliente', 'retencion-cliente', 'active', 'pro');

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('fd111111-1111-4111-8111-111111111201', 'fd111111-1111-4111-8111-111111111111', 'Cliente Retención', 'enc-a', 'hash-a');

insert into public.customer_attachments (id, dealer_id, customer_id, kind, file_path, file_name, content_type, size_bytes) values
  ('fd111111-1111-4111-8111-111111111301', 'fd111111-1111-4111-8111-111111111111', 'fd111111-1111-4111-8111-111111111201', 'identity',
   'fd111111-1111-4111-8111-111111111111/fd111111-1111-4111-8111-111111111201/cedula.pdf', 'cedula.pdf', 'application/pdf', 100),
  ('fd111111-1111-4111-8111-111111111302', 'fd111111-1111-4111-8111-111111111111', 'fd111111-1111-4111-8111-111111111201', 'other',
   'fd111111-1111-4111-8111-111111111111/fd111111-1111-4111-8111-111111111201/otro.pdf', 'otro.pdf', 'application/pdf', 100);

insert into public.customer_related_persons (id, dealer_id, customer_id, role, full_name) values
  ('fd111111-1111-4111-8111-111111111401', 'fd111111-1111-4111-8111-111111111111', 'fd111111-1111-4111-8111-111111111201', 'beneficial_owner', 'Beneficiario Uno'),
  ('fd111111-1111-4111-8111-111111111402', 'fd111111-1111-4111-8111-111111111111', 'fd111111-1111-4111-8111-111111111201', 'representative', 'Representante Dos');

-- ------------------------------- adjuntos -------------------------------
select ok(
  (select retain_until >= current_date + 3649 from public.customer_attachments where id = 'fd111111-1111-4111-8111-111111111301'),
  'un adjunto nuevo se conserva unos 10 años'
);
select ok(
  not has_table_privilege('authenticated', 'public.customer_attachments', 'DELETE'),
  'los roles de la aplicación no tienen DELETE sobre los adjuntos'
);

set local role service_role;
select throws_ok(
  $$delete from public.customer_attachments where id = 'fd111111-1111-4111-8111-111111111301'$$,
  '42501', null, 'ni la clave de servicio borra un adjunto dentro del plazo'
);
select throws_ok(
  $$update public.customer_attachments set file_name = 'otro-nombre.pdf' where id = 'fd111111-1111-4111-8111-111111111301'$$,
  '42501', null, 'un adjunto no se edita'
);
select throws_ok(
  $$update public.customer_attachments set retain_until = current_date where id = 'fd111111-1111-4111-8111-111111111301'$$,
  '42501', null, 'el plazo de conservación no se acorta'
);
select throws_ok(
  $$update public.customer_attachments set removed_at = now(), removal_reason = 'no' where id = 'fd111111-1111-4111-8111-111111111301'$$,
  '23514', null, 'el retiro exige un motivo de al menos 5 caracteres'
);
select lives_ok(
  $$update public.customer_attachments set removed_at = now(), removal_reason = 'Se cargó el archivo equivocado' where id = 'fd111111-1111-4111-8111-111111111301'$$,
  'retirar un adjunto con motivo es posible'
);
select throws_ok(
  $$update public.customer_attachments set removed_at = null, removal_reason = null where id = 'fd111111-1111-4111-8111-111111111301'$$,
  '42501', null, 'un adjunto retirado no se «des-retira»'
);
select throws_ok(
  $$update public.customer_attachments set removal_reason = 'Otro motivo distinto' where id = 'fd111111-1111-4111-8111-111111111301'$$,
  '42501', null, 'el motivo de un retiro ya asentado no se cambia'
);
select throws_ok(
  $$delete from public.customer_attachments where id = 'fd111111-1111-4111-8111-111111111301'$$,
  '42501', null, 'un adjunto retirado tampoco se borra dentro del plazo'
);
select is(
  (select count(*) from public.customer_attachments where id = 'fd111111-1111-4111-8111-111111111301' and removed_at is not null),
  1::bigint, 'el adjunto retirado sigue guardado con su retiro'
);
reset role;

-- Vencido el plazo, el registro ya se puede borrar (se simula con un adjunto de hace 12 años).
insert into public.customer_attachments (id, dealer_id, customer_id, kind, file_path, file_name, content_type, size_bytes, created_at, retain_until) values
  ('fd111111-1111-4111-8111-111111111303', 'fd111111-1111-4111-8111-111111111111', 'fd111111-1111-4111-8111-111111111201', 'other',
   'fd111111-1111-4111-8111-111111111111/fd111111-1111-4111-8111-111111111201/viejo.pdf', 'viejo.pdf', 'application/pdf', 100,
   now() - interval '12 years', (current_date - interval '1 year')::date);
select lives_ok(
  $$delete from public.customer_attachments where id = 'fd111111-1111-4111-8111-111111111303'$$,
  'cumplido el plazo, el registro se puede borrar'
);

-- ------------------------------- archivo del bucket -------------------------------
insert into storage.objects (bucket_id, name) values
  ('customer-documents', 'fd111111-1111-4111-8111-111111111111/fd111111-1111-4111-8111-111111111201/cedula.pdf'),
  ('customer-documents', 'fd111111-1111-4111-8111-111111111111/fd111111-1111-4111-8111-111111111201/huerfano.pdf');
-- La API de Storage borra con esta marca; sin ella Supabase ya bloquea el DELETE directo, así que se prueba el candado propio.
select set_config('storage.allow_delete_query', 'true', true);
select throws_like(
  $$delete from storage.objects where bucket_id = 'customer-documents' and name = 'fd111111-1111-4111-8111-111111111111/fd111111-1111-4111-8111-111111111201/cedula.pdf'$$,
  '%se conserva 10 años%', 'el archivo de un adjunto con plazo vigente no se borra'
);
select throws_like(
  $$update storage.objects set name = 'fd111111-1111-4111-8111-111111111111/fd111111-1111-4111-8111-111111111201/movido.pdf' where bucket_id = 'customer-documents' and name = 'fd111111-1111-4111-8111-111111111111/fd111111-1111-4111-8111-111111111201/cedula.pdf'$$,
  '%se conserva 10 años%', 'el archivo de un adjunto con plazo vigente no se mueve'
);
select lives_ok(
  $$delete from storage.objects where bucket_id = 'customer-documents' and name = 'fd111111-1111-4111-8111-111111111111/fd111111-1111-4111-8111-111111111201/huerfano.pdf'$$,
  'un archivo huérfano (sin adjunto) sí se limpia'
);
select is(
  (select count(*) from storage.objects where bucket_id = 'customer-documents' and name like 'fd111111-1111-4111-8111-111111111111/%'),
  1::bigint, 'queda el archivo protegido'
);

-- ------------------------------- representantes y beneficiarios finales -------------------------------
set local role service_role;
select throws_ok(
  $$delete from public.customer_related_persons where id = 'fd111111-1111-4111-8111-111111111401'$$,
  '42501', null, 'ni la clave de servicio borra a una persona vinculada dentro del plazo'
);
select throws_ok(
  $$update public.customer_related_persons set full_name = 'Otro Nombre' where id = 'fd111111-1111-4111-8111-111111111401'$$,
  '42501', null, 'una persona vinculada no se edita'
);
select lives_ok(
  $$update public.customer_related_persons set removed_at = now(), removal_reason = 'Dejó de ser beneficiario final' where id = 'fd111111-1111-4111-8111-111111111401'$$,
  'quitar a una persona de la ficha se asienta con motivo'
);
select throws_ok(
  $$update public.customer_related_persons set removed_at = null, removal_reason = null where id = 'fd111111-1111-4111-8111-111111111401'$$,
  '42501', null, 'una persona retirada no se «des-retira»'
);
select throws_ok(
  $$delete from public.customer_related_persons where id = 'fd111111-1111-4111-8111-111111111401'$$,
  '42501', null, 'una persona retirada tampoco se borra dentro del plazo'
);
select is(
  (select count(*) from public.customer_related_persons where id = 'fd111111-1111-4111-8111-111111111401' and removed_at is not null),
  1::bigint, 'la persona retirada sigue guardada con su retiro'
);
reset role;

-- Un cliente con registros retirados tampoco se elimina.
select throws_ok(
  $$delete from public.customers where id = 'fd111111-1111-4111-8111-111111111201'$$,
  '23503', null, 'no se elimina un cliente con documentos o personas retiradas'
);

select * from finish();
rollback;
