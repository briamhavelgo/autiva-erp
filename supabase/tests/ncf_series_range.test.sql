create extension if not exists pgtap with schema extensions;

-- Serie fiscal: rango, vencimiento, autorización, edición con permisos y auditoría.
begin;
select plan(30);

insert into public.dealers (id, name, slug, status) values
  ('b9808808-0000-4000-8000-000000000001', 'Serie A', 'serie-a', 'active'),
  ('b9808808-0000-4000-8000-000000000002', 'Serie B', 'serie-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'b9808808-0000-4000-8000-000000000010', 'authenticated', 'authenticated', 'serie-owner@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Serie Propietario"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b9808808-0000-4000-8000-000000000011', 'authenticated', 'authenticated', 'serie-admin@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Serie Admin"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b9808808-0000-4000-8000-000000000012', 'authenticated', 'authenticated', 'serie-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Serie Finanzas"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b9808808-0000-4000-8000-000000000013', 'authenticated', 'authenticated', 'serie-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Serie Lectura"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b9808808-0000-4000-8000-000000000020', 'authenticated', 'authenticated', 'serie-owner-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Serie Propietario B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'b9808808-0000-4000-8000-000000000001', role = 'owner'   where id = 'b9808808-0000-4000-8000-000000000010';
update public.profiles set dealer_id = 'b9808808-0000-4000-8000-000000000001', role = 'admin'   where id = 'b9808808-0000-4000-8000-000000000011';
update public.profiles set dealer_id = 'b9808808-0000-4000-8000-000000000001', role = 'finance' where id = 'b9808808-0000-4000-8000-000000000012';
update public.profiles set dealer_id = 'b9808808-0000-4000-8000-000000000001', role = 'viewer'  where id = 'b9808808-0000-4000-8000-000000000013';
update public.profiles set dealer_id = 'b9808808-0000-4000-8000-000000000002', role = 'owner'   where id = 'b9808808-0000-4000-8000-000000000020';
select set_config('autiva.bypass_profile_trigger', 'false', true);

-- Las series se siembran al configurar el dealer (B01, B02, B14 y B15 con el contador en 0).
insert into public.ncf_sequences (dealer_id, ncf_type, prefix)
select d.id, t.ncf_type::public.ncf_type, t.ncf_type
from (values ('b9808808-0000-4000-8000-000000000001'::uuid), ('b9808808-0000-4000-8000-000000000002'::uuid)) d(id),
     (values ('B01'), ('B02'), ('B14'), ('B15')) t(ncf_type);

-- Se toma la B01 de cada dealer.
create temp table seq_a as select id from public.ncf_sequences where dealer_id = 'b9808808-0000-4000-8000-000000000001' and ncf_type = 'B01';
create temp table seq_b as select id from public.ncf_sequences where dealer_id = 'b9808808-0000-4000-8000-000000000002' and ncf_type = 'B01';
grant select on seq_a, seq_b to authenticated;

select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ---------------------------------------------------------------------
-- A. Sin rango, la serie se comporta como siempre
-- ---------------------------------------------------------------------
select is(
  public.next_ncf('b9808808-0000-4000-8000-000000000001', 'B01'),
  'B0100000001',
  'una serie sin rango sigue emitiendo desde el 1'
);
select is(
  (select current from public.ncf_sequences where id = (select id from seq_a)),
  1,
  'el contador avanza'
);

-- ---------------------------------------------------------------------
-- B. Propietario: fija rango, vencimiento, autorización y siguiente número
-- ---------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"b9808808-0000-4000-8000-000000000010"}', true);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b9808808-0000-4000-8000-000000000010', true);

select lives_ok(
  $$select public.update_ncf_sequence(
      'b9808808-0000-4000-8000-000000000001', (select id from seq_a),
      2, 4, '2099-12-31', ' AUT-2026-001 ', 2, true)$$,
  'el propietario fija un rango y un número inicial'
);
reset role;
select is(
  (select jsonb_build_object('s', range_start, 'e', range_end, 'a', authorization_number, 'c', current)::text from public.ncf_sequences where id = (select id from seq_a)),
  '{"a": "AUT-2026-001", "c": 1, "e": 4, "s": 2}',
  'queda guardado el rango, la autorización sin espacios y el siguiente número (2)'
);
select is(
  (select count(*) from public.audit_logs where dealer_id = 'b9808808-0000-4000-8000-000000000001' and entity = 'ncf_sequence' and actor_id = 'b9808808-0000-4000-8000-000000000010'),
  1::bigint,
  'el cambio queda en la auditoría con quién lo hizo'
);
select is(
  (select meta->'after'->>'range_end' from public.audit_logs where entity = 'ncf_sequence' order by created_at desc limit 1),
  '4',
  'la auditoría guarda el antes y el después'
);

-- ---------------------------------------------------------------------
-- C. La emisión respeta el rango
-- ---------------------------------------------------------------------
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(public.next_ncf('b9808808-0000-4000-8000-000000000001', 'B01'), 'B0100000002', 'la siguiente factura sale con el número fijado');
select is(public.next_ncf('b9808808-0000-4000-8000-000000000001', 'B01'), 'B0100000003', 'y el siguiente');
select is(public.next_ncf('b9808808-0000-4000-8000-000000000001', 'B01'), 'B0100000004', 'hasta el último del rango');
select throws_ok(
  $$select public.next_ncf('b9808808-0000-4000-8000-000000000001', 'B01')$$,
  '55000', 'El rango autorizado de la serie B01 se agotó (llegó al número 00000004). Actualiza el rango en Impuestos → Serie fiscal antes de emitir.',
  'con el rango agotado no se puede emitir, y el mensaje dice por qué'
);
select is(
  (select current from public.ncf_sequences where id = (select id from seq_a)),
  4,
  'una emisión rechazada no avanza el contador'
);

-- ---------------------------------------------------------------------
-- D. Serie vencida
-- ---------------------------------------------------------------------
update public.ncf_sequences
set range_start = 1, range_end = 100, expires_at = (now() at time zone 'America/Santo_Domingo')::date - 1
where id = (select id from seq_a);
select throws_like(
  $$select public.next_ncf('b9808808-0000-4000-8000-000000000001', 'B01')$$,
  'La serie fiscal B01 venció el %. Actualiza el vencimiento en Impuestos → Serie fiscal antes de emitir.',
  'con la serie vencida no se puede emitir, y el mensaje dice por qué'
);

-- ---------------------------------------------------------------------
-- E. Validaciones de la edición (propietario)
-- ---------------------------------------------------------------------
update public.ncf_sequences set expires_at = null where id = (select id from seq_a);
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"b9808808-0000-4000-8000-000000000010"}', true);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'b9808808-0000-4000-8000-000000000010', true);

select throws_ok(
  $$select public.update_ncf_sequence('b9808808-0000-4000-8000-000000000001', (select id from seq_a), 1, 100, null, null, 3, true)$$,
  '22023', 'El siguiente número debe ser mayor que el último emitido (00000004)',
  'el siguiente número no puede ser menor que el último emitido'
);
select throws_ok(
  $$select public.update_ncf_sequence('b9808808-0000-4000-8000-000000000001', (select id from seq_a), 10, null, null, null, null, true)$$,
  '22023', 'Indica el rango completo (desde y hasta) o déjalo vacío',
  'el rango se indica completo o vacío'
);
select throws_ok(
  $$select public.update_ncf_sequence('b9808808-0000-4000-8000-000000000001', (select id from seq_a), 50, 10, null, null, null, true)$$,
  '22023', null,
  'el final del rango no puede ser menor que el inicio'
);
select throws_ok(
  $$select public.update_ncf_sequence('b9808808-0000-4000-8000-000000000001', (select id from seq_a), 1, 3, null, null, null, true)$$,
  '22023', 'El rango termina en el 00000003, pero ya se emitió hasta el 00000004',
  'el rango no puede terminar antes de lo ya emitido'
);
select throws_ok(
  $$select public.update_ncf_sequence('b9808808-0000-4000-8000-000000000001', (select id from seq_a), 1, 100, null, null, 500, true)$$,
  '22023', 'El siguiente número debe estar dentro del rango autorizado (00000001 a 00000100)',
  'el siguiente número debe estar dentro del rango'
);
select throws_ok(
  $$select public.update_ncf_sequence('b9808808-0000-4000-8000-000000000001', (select id from seq_a), 1, 100, current_date - 5, null, null, true)$$,
  '22023', 'El vencimiento no puede ser una fecha pasada',
  'no se puede fijar un vencimiento pasado'
);
select throws_ok(
  $$select public.update_ncf_sequence('b9808808-0000-4000-8000-000000000001', (select id from seq_a), 1, 100, null, repeat('x', 61), null, true)$$,
  '22023', null,
  'el número de autorización tiene un máximo'
);

-- Reanudar tras ampliar el rango.
select lives_ok(
  $$select public.update_ncf_sequence('b9808808-0000-4000-8000-000000000001', (select id from seq_a), 1, 100, '2099-12-31', 'AUT-2026-002', null, true)$$,
  'ampliar el rango reanuda la emisión'
);
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(public.next_ncf('b9808808-0000-4000-8000-000000000001', 'B01'), 'B0100000005', 'y continúa desde el siguiente número');

-- ---------------------------------------------------------------------
-- F. Quién puede cambiarla
-- ---------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"b9808808-0000-4000-8000-000000000012"}', true);
select set_config('request.jwt.claim.sub', 'b9808808-0000-4000-8000-000000000012', true);
select throws_ok(
  $$select public.update_ncf_sequence('b9808808-0000-4000-8000-000000000001', (select id from seq_a), 1, 100, null, null, null, true)$$,
  '42501', null, 'finanzas no cambia la serie'
);
select set_config('request.jwt.claim.sub', 'b9808808-0000-4000-8000-000000000013', true);
select throws_ok(
  $$select public.update_ncf_sequence('b9808808-0000-4000-8000-000000000001', (select id from seq_a), 1, 100, null, null, null, true)$$,
  '42501', null, 'solo lectura no cambia la serie'
);
select set_config('request.jwt.claim.sub', 'b9808808-0000-4000-8000-000000000020', true);
select throws_ok(
  $$select public.update_ncf_sequence('b9808808-0000-4000-8000-000000000001', (select id from seq_a), 1, 100, null, null, null, true)$$,
  '42501', null, 'el propietario de otro concesionario no cambia la serie'
);
select set_config('request.jwt.claim.sub', 'b9808808-0000-4000-8000-000000000011', true);
select lives_ok(
  $$select public.update_ncf_sequence('b9808808-0000-4000-8000-000000000001', (select id from seq_a), 1, 100, null, 'AUT-ADMIN', null, true)$$,
  'administración sí cambia la serie'
);
select throws_ok(
  $$update public.ncf_sequences set current = 0 where dealer_id = 'b9808808-0000-4000-8000-000000000001'$$,
  '42501', null, 'la tabla sigue sin escritura directa'
);
select set_config('request.jwt.claim.sub', 'b9808808-0000-4000-8000-000000000012', true);
select is(
  (select count(*) from public.ncf_sequences where dealer_id = 'b9808808-0000-4000-8000-000000000001'),
  4::bigint,
  'finanzas sigue viendo las series'
);
reset role;

-- ---------------------------------------------------------------------
-- G. Deshabilitar y el último número emitido por facturas
-- ---------------------------------------------------------------------
insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name, subtotal, itbis, total, currency, issue_date)
values ('b9808808-0000-4000-8000-000000000301', 'b9808808-0000-4000-8000-000000000001', 'SERIE-INV-1', 'B01', 'B0100000150', 'Cliente Serie', 100, 18, 118, 'DOP', '2026-12-01');
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"b9808808-0000-4000-8000-000000000010"}', true);
select set_config('request.jwt.claim.sub', 'b9808808-0000-4000-8000-000000000010', true);
select throws_ok(
  $$select public.update_ncf_sequence('b9808808-0000-4000-8000-000000000001', (select id from seq_a), 1, 500, null, null, 120, true)$$,
  '22023', 'El siguiente número debe ser mayor que el último emitido (00000150)',
  'el último emitido también se toma de las facturas ya emitidas'
);
select lives_ok(
  $$select public.update_ncf_sequence('b9808808-0000-4000-8000-000000000001', (select id from seq_a), 1, 500, null, null, 151, false)$$,
  'se puede empezar después de la última factura emitida y deshabilitar la serie'
);
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select throws_ok(
  $$select public.next_ncf('b9808808-0000-4000-8000-000000000001', 'B01')$$,
  'P0001', 'no hay secuencia NCF habilitada para B01',
  'una serie deshabilitada no emite'
);

select * from finish();
rollback;
