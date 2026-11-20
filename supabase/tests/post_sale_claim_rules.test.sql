create extension if not exists pgtap with schema extensions;

begin;
select plan(33);

insert into public.dealers (id, name, slug, status, plan) values
  ('fa111111-1111-4111-8111-111111111111', 'Reclamos A', 'reclamos-a', 'active', 'pro'),
  ('fa222222-2222-4222-8222-222222222222', 'Reclamos B', 'reclamos-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'fa111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'cr-a-service@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CR A Service"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fa111111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'cr-a-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CR A Manager"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fa111111-1111-4111-8111-111111111140', 'authenticated', 'authenticated', 'cr-a-admin@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CR A Admin"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fa111111-1111-4111-8111-111111111150', 'authenticated', 'authenticated', 'cr-a-owner@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CR A Owner"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fa111111-1111-4111-8111-111111111130', 'authenticated', 'authenticated', 'cr-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CR A Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'fa222222-2222-4222-8222-222222222210', 'authenticated', 'authenticated', 'cr-b-service@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CR B Service"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'fa111111-1111-4111-8111-111111111111', role = 'service' where id = 'fa111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'fa111111-1111-4111-8111-111111111111', role = 'manager' where id = 'fa111111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'fa111111-1111-4111-8111-111111111111', role = 'sales'   where id = 'fa111111-1111-4111-8111-111111111130';
update public.profiles set dealer_id = 'fa111111-1111-4111-8111-111111111111', role = 'admin'   where id = 'fa111111-1111-4111-8111-111111111140';
update public.profiles set dealer_id = 'fa111111-1111-4111-8111-111111111111', role = 'owner'   where id = 'fa111111-1111-4111-8111-111111111150';
update public.profiles set dealer_id = 'fa222222-2222-4222-8222-222222222222', role = 'service' where id = 'fa222222-2222-4222-8222-222222222210';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('fa111111-1111-4111-8111-111111111201', 'fa111111-1111-4111-8111-111111111111', 'Cliente A', 'e1', 'h1');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'fa111111-1111-4111-8111-111111111110', true);

select throws_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, category, description)
    values ('fa111111-1111-4111-8111-111111111111', 'fa111111-1111-4111-8111-111111111201', 'service', 'Sin responsable')$$,
  '23514', 'Asigna un responsable a la reclamación', 'una reclamación exige responsable'
);
select throws_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, category, description, assigned_to)
    values ('fa111111-1111-4111-8111-111111111111', 'fa111111-1111-4111-8111-111111111201', 'service', 'Responsable de ventas', 'fa111111-1111-4111-8111-111111111130')$$,
  '42501', null, 'el responsable debe ser de servicio o gerencia'
);
select throws_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, category, description, assigned_to)
    values ('fa111111-1111-4111-8111-111111111111', 'fa111111-1111-4111-8111-111111111201', 'service', 'Responsable de otro dealer', 'fa222222-2222-4222-8222-222222222210')$$,
  '42501', null, 'el responsable debe ser del mismo dealer'
);
select throws_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, category, description, assigned_to, priority)
    values ('fa111111-1111-4111-8111-111111111111', 'fa111111-1111-4111-8111-111111111201', 'service', 'Prioridad inválida', 'fa111111-1111-4111-8111-111111111110', 'critica')$$,
  '23514', null, 'la prioridad solo puede ser urgente, normal o baja'
);
select lives_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, category, description, assigned_to, priority, due_at)
    values ('fa111111-1111-4111-8111-111111111111', 'fa111111-1111-4111-8111-111111111201', 'warranty', 'Falla mecánica grave', 'fa111111-1111-4111-8111-111111111110', 'urgent', now() + interval '30 days')$$,
  'se registra una reclamación urgente con responsable'
);
select throws_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, category, description, assigned_to, status)
    values ('fa111111-1111-4111-8111-111111111111', 'fa111111-1111-4111-8111-111111111201', 'warranty', 'Aprobación directa de servicio', 'fa111111-1111-4111-8111-111111111110', 'approved')$$,
  '42501', 'Solo el dueño o el administrador aprueban o rechazan una garantía', 'servicio no aprueba una garantía al insertarla directamente'
);
select set_config('request.jwt.claim.sub', 'fa111111-1111-4111-8111-111111111150', true);
select lives_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, category, description, assigned_to, status)
    values ('fa111111-1111-4111-8111-111111111111', 'fa111111-1111-4111-8111-111111111201', 'warranty', 'Aprobación directa de owner', 'fa111111-1111-4111-8111-111111111110', 'approved')$$,
  'owner sí puede crear directamente una garantía aprobada'
);
select set_config('request.jwt.claim.sub', 'fa111111-1111-4111-8111-111111111110', true);
select ok(
  (select due_at between now() + interval '23 hours' and now() + interval '25 hours' from public.post_sale_claims where description = 'Falla mecánica grave'),
  'el plazo de respuesta es de 24 horas aunque el cliente envíe otra fecha'
);
select is(
  (select priority from public.post_sale_claims where description = 'Falla mecánica grave'), 'urgent', 'la prioridad urgente queda guardada'
);
-- Casos urgentes: falla mecánica grave, vehículo inmovilizado, falla de frenos o dirección y documentos con error.
select lives_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, category, description, assigned_to, priority, urgent_reason)
    values ('fa111111-1111-4111-8111-111111111111', 'fa111111-1111-4111-8111-111111111201', 'service', 'Vehículo inmovilizado', 'fa111111-1111-4111-8111-111111111110', 'urgent', 'immobilized_vehicle')$$,
  'se registra un caso urgente con su motivo'
);
select is(
  (select urgent_reason from public.post_sale_claims where description = 'Vehículo inmovilizado'), 'immobilized_vehicle', 'el motivo de urgencia queda guardado'
);
select throws_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, category, description, assigned_to, priority, urgent_reason)
    values ('fa111111-1111-4111-8111-111111111111', 'fa111111-1111-4111-8111-111111111201', 'service', 'Motivo con prioridad normal', 'fa111111-1111-4111-8111-111111111110', 'normal', 'brake_or_steering_failure')$$,
  '23514', 'Un caso urgente debe tener prioridad urgente', 'un motivo de urgencia exige prioridad urgente'
);
select throws_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, category, description, assigned_to, priority, urgent_reason)
    values ('fa111111-1111-4111-8111-111111111111', 'fa111111-1111-4111-8111-111111111201', 'service', 'Motivo inventado', 'fa111111-1111-4111-8111-111111111110', 'urgent', 'ruido_raro')$$,
  '23514', null, 'el motivo de urgencia solo puede ser uno de los cuatro casos'
);
select lives_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, category, description, assigned_to, priority, urgent_reason)
    values ('fa111111-1111-4111-8111-111111111111', 'fa111111-1111-4111-8111-111111111201', 'documentation', 'Documentos con error', 'fa111111-1111-4111-8111-111111111110', 'urgent', 'document_error')$$,
  'documentos con error es un caso urgente'
);

select lives_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, category, description, assigned_to)
    values ('fa111111-1111-4111-8111-111111111111', 'fa111111-1111-4111-8111-111111111201', 'documentation', 'Falta un documento', 'fa111111-1111-4111-8111-111111111120')$$,
  'una reclamación sin prioridad indicada se registra'
);
select is(
  (select priority from public.post_sale_claims where description = 'Falta un documento'), 'normal', 'la prioridad por defecto es normal'
);
select throws_ok(
  $$update public.post_sale_claims set due_at = now() + interval '90 days' where description = 'Falta un documento'$$,
  '42501', null, 'el plazo no se cambia a mano'
);

-- Primera respuesta.
select is(
  (select first_response_at from public.post_sale_claims where description = 'Falta un documento'), null::timestamptz, 'una reclamación abierta no tiene primera respuesta'
);
select lives_ok(
  $$update public.post_sale_claims set status = 'in_review' where description = 'Falta un documento'$$,
  'se pasa la reclamación a revisión'
);
select isnt(
  (select first_response_at from public.post_sale_claims where description = 'Falta un documento'), null::timestamptz, 'el primer cambio de estado marca la primera respuesta'
);

-- Aprobar o rechazar una garantía: solo el dueño y el administrador (gerente general).
select throws_ok(
  $$update public.post_sale_claims set status = 'approved' where description = 'Falla mecánica grave'$$,
  '42501', 'Solo el dueño o el administrador aprueban o rechazan una garantía', 'servicio no aprueba una garantía'
);
select set_config('request.jwt.claim.sub', 'fa111111-1111-4111-8111-111111111120', true);
select throws_ok(
  $$update public.post_sale_claims set status = 'rejected' where description = 'Falla mecánica grave'$$,
  '42501', null, 'el gerente tampoco rechaza una garantía'
);
select lives_ok(
  $$update public.post_sale_claims set status = 'in_review' where description = 'Falla mecánica grave'$$,
  'el gerente sí puede pasar una garantía a revisión'
);
select set_config('request.jwt.claim.sub', 'fa111111-1111-4111-8111-111111111140', true);
select lives_ok(
  $$update public.post_sale_claims set status = 'approved' where description = 'Falla mecánica grave'$$,
  'el administrador aprueba la garantía'
);
select set_config('request.jwt.claim.sub', 'fa111111-1111-4111-8111-111111111110', true);
select lives_ok(
  $$update public.post_sale_claims set status = 'approved' where description = 'Falta un documento'$$,
  'una reclamación que no es de garantía la aprueba cualquiera con permiso'
);

-- Responsable y prioridad se pueden reasignar, pero no quitar.
select lives_ok(
  $$update public.post_sale_claims set assigned_to = 'fa111111-1111-4111-8111-111111111110', priority = 'low' where description = 'Falta un documento'$$,
  'se reasigna el responsable y se cambia la prioridad'
);
select throws_ok(
  $$update public.post_sale_claims set assigned_to = null where description = 'Falta un documento'$$,
  '23514', 'Una reclamación no puede quedar sin responsable', 'no se quita el responsable'
);

-- Adjuntos.
select lives_ok(
  $$insert into public.post_sale_claim_attachments (dealer_id, claim_id, file_path, file_name, content_type, size_bytes, description)
    select dealer_id, id, dealer_id::text || '/' || id::text || '/foto-falla.jpg', 'foto-falla.jpg', 'image/jpeg', 2048, 'Foto de la falla'
    from public.post_sale_claims where description = 'Falla mecánica grave'$$,
  'se adjunta una foto a la reclamación'
);
select throws_ok(
  $$insert into public.post_sale_claim_attachments (dealer_id, claim_id, file_path, file_name, content_type, size_bytes)
    select dealer_id, id, 'otra-ruta/x.jpg', 'x.jpg', 'image/jpeg', 100 from public.post_sale_claims where description = 'Falla mecánica grave'$$,
  '23514', null, 'la ruta del adjunto debe corresponder a la reclamación'
);
select lives_ok(
  $$insert into storage.objects (bucket_id, name, owner) values ('claim-attachments', 'fa111111-1111-4111-8111-111111111111/prueba/foto.jpg', 'fa111111-1111-4111-8111-111111111110')$$,
  'servicio guarda archivos en la carpeta de su dealer'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name, owner) values ('claim-attachments', 'fa222222-2222-4222-8222-222222222222/prueba/foto.jpg', 'fa111111-1111-4111-8111-111111111110')$$,
  '42501', null, 'servicio no guarda archivos en la carpeta de otro dealer'
);

-- Ventas lee, pero no adjunta; otro dealer no ve nada.
select set_config('request.jwt.claim.sub', 'fa111111-1111-4111-8111-111111111130', true);
select throws_ok(
  $$insert into public.post_sale_claim_attachments (dealer_id, claim_id, file_path, file_name, content_type, size_bytes)
    select dealer_id, id, dealer_id::text || '/' || id::text || '/x.jpg', 'x.jpg', 'image/jpeg', 100 from public.post_sale_claims where description = 'Falla mecánica grave'$$,
  '42501', null, 'ventas no adjunta archivos a una reclamación'
);
select set_config('request.jwt.claim.sub', 'fa222222-2222-4222-8222-222222222210', true);
select is(
  (select count(*) from public.post_sale_claim_attachments), 0::bigint, 'otro dealer no ve los adjuntos'
);

reset role;
select * from finish();
rollback;
