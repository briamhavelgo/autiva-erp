create extension if not exists pgtap with schema extensions;

begin;
select plan(30);

insert into public.dealers (id, name, slug, status)
values ('c3200000-0000-4000-8000-000000000001', 'Rec32 Dealer', 'rec32-dealer', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-8000-000000000000', 'c3200000-0000-4000-8000-000000000010',
  'authenticated', 'authenticated', 'fin32@example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Fin32"}', now(), now()
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c3200000-0000-4000-8000-000000000001', role = 'finance'
where id = 'c3200000-0000-4000-8000-000000000010';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.bank_accounts (id, dealer_id, name, currency, balance, opening_balance_cents)
values ('c3200000-0000-4000-8000-000000000101', 'c3200000-0000-4000-8000-000000000001', 'Banco 32', 'DOP', 100000, 10000000);

insert into public.transactions (id, dealer_id, bank_account_id, type, amount, currency, note, date, created_by) values
  ('c3200000-0000-4000-8000-000000000201', 'c3200000-0000-4000-8000-000000000001', 'c3200000-0000-4000-8000-000000000101', 'income', 600, 'DOP', 'Pago 1', '2026-11-10', 'c3200000-0000-4000-8000-000000000010'),
  ('c3200000-0000-4000-8000-000000000202', 'c3200000-0000-4000-8000-000000000001', 'c3200000-0000-4000-8000-000000000101', 'income', 400, 'DOP', 'Pago 2', '2026-11-11', 'c3200000-0000-4000-8000-000000000010'),
  ('c3200000-0000-4000-8000-000000000203', 'c3200000-0000-4000-8000-000000000001', 'c3200000-0000-4000-8000-000000000101', 'expense', 500, 'DOP', 'Cargo único', '2026-11-12', 'c3200000-0000-4000-8000-000000000010');

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

-- 1. Importación atómica
select lives_ok(
  $$select set_config('t.imp', public.import_bank_statement_atomic(
    'c3200000-0000-4000-8000-000000000001',
    'c3200000-0000-4000-8000-000000000010',
    'c3200000-0000-4000-8000-000000000101',
    'extracto.csv',
    encode(extensions.digest(convert_to('contenido-base', 'UTF8'), 'sha256'), 'hex'),
    'America/Santo_Domingo',
    '[
      {"line_no":1,"posted_on":"2026-11-10","description":"Depósito consolidado","reference":"DEP1","debit_cents":0,"credit_cents":100000,"balance_cents":10100000,"line_fingerprint":"f1"},
      {"line_no":2,"posted_on":"2026-11-12","description":"Cargo 1","reference":"C1","debit_cents":20000,"credit_cents":0,"balance_cents":10080000,"line_fingerprint":"f2"},
      {"line_no":3,"posted_on":"2026-11-12","description":"Cargo 2","reference":"C2","debit_cents":30000,"credit_cents":0,"balance_cents":10050000,"line_fingerprint":"f3"}
    ]'::jsonb
  )::text, false)$$,
  'import_bank_statement_atomic crea cabecera y 3 líneas'
);

select is(
  (select file_sha256 from public.bank_statement_imports where id = current_setting('t.imp')::uuid),
  encode(extensions.digest(convert_to('contenido-base', 'UTF8'), 'sha256'), 'hex'),
  'el RPC conserva el SHA-256 del contenido exacto'
);

select is(
  (select count(*)::int from public.bank_statement_lines where import_id = current_setting('t.imp')::uuid),
  3,
  'las 3 líneas quedan insertadas atómicamente'
);

select throws_ok(
  $$select public.import_bank_statement_atomic(
    'c3200000-0000-4000-8000-000000000001',
    'c3200000-0000-4000-8000-000000000010',
    'c3200000-0000-4000-8000-000000000101',
    'mismo-sha.csv',
    encode(extensions.digest(convert_to('contenido-base', 'UTF8'), 'sha256'), 'hex'),
    'America/Santo_Domingo',
    '[{"line_no":1,"posted_on":"2026-11-10","description":"Otro","debit_cents":0,"credit_cents":100,"line_fingerprint":"sha-dup"}]'::jsonb
  )$$,
  '23505',
  'Este extracto ya fue importado previamente para la cuenta seleccionada (SHA-256 duplicado).',
  'el SHA-256 exacto repetido se rechaza'
);

select throws_ok(
  $$select public.import_bank_statement_atomic(
    'c3200000-0000-4000-8000-000000000099',
    'c3200000-0000-4000-8000-000000000010',
    'c3200000-0000-4000-8000-000000000101',
    'otro-tenant.csv',
    encode(extensions.digest(convert_to('fixture-tenant', 'UTF8'), 'sha256'), 'hex'),
    'America/Santo_Domingo',
    '[{"line_no":1,"posted_on":"2026-12-04","description":"No autorizado","debit_cents":0,"credit_cents":100,"line_fingerprint":"tenant"}]'::jsonb
  )$$,
  '42501',
  'El usuario no puede operar la caja de este concesionario',
  'el RPC rechaza actor de otro tenant'
);
select ok(
  not has_function_privilege('authenticated', 'public.import_bank_statement_atomic(uuid,uuid,uuid,text,text,text,jsonb)', 'EXECUTE'),
  'authenticated no puede ejecutar el RPC de importación'
);
select ok(
  has_function_privilege('service_role', 'public.import_bank_statement_atomic(uuid,uuid,uuid,text,text,text,jsonb)', 'EXECUTE'),
  'service_role puede ejecutar el RPC de importación'
);

select set_config('t.multi_imp', public.import_bank_statement_atomic(
  'c3200000-0000-4000-8000-000000000001',
  'c3200000-0000-4000-8000-000000000010',
  'c3200000-0000-4000-8000-000000000101',
  'multiset.csv',
  encode(extensions.digest(convert_to('fixture-multiset', 'UTF8'), 'sha256'), 'hex'),
  'America/Santo_Domingo',
  '[
    {"line_no":1,"posted_on":"2026-11-10","description":" Depósito consolidado ","reference":" DEP1 ","debit_cents":0,"credit_cents":100000,"line_fingerprint":"overlap-1"},
    {"line_no":2,"posted_on":"2026-11-10","description":"Depósito consolidado","reference":"DEP1","debit_cents":0,"credit_cents":100000,"line_fingerprint":"overlap-2"}
  ]'::jsonb
)::text, true);
select is(
  (select total_lines from public.bank_statement_imports where id = current_setting('t.multi_imp')::uuid),
  1,
  'la deduplicación multiset conserva solo el excedente de ocurrencias'
);

update public.bank_statement_lines
set status = 'discarded',
    reviewed_by = 'c3200000-0000-4000-8000-000000000010',
    reviewed_at = now(),
    review_note = 'Duplicado multiset no conciliado'
where import_id = current_setting('t.multi_imp')::uuid;

select set_config('t.pipe_imp', public.import_bank_statement_atomic(
  'c3200000-0000-4000-8000-000000000001',
  'c3200000-0000-4000-8000-000000000010',
  'c3200000-0000-4000-8000-000000000101',
  'pipes.csv',
  encode(extensions.digest(convert_to('fixture-pipes', 'UTF8'), 'sha256'), 'hex'),
  'America/Santo_Domingo',
  '[
    {"line_no":1,"posted_on":"2026-12-01","description":"A|B","reference":"C","debit_cents":0,"credit_cents":100,"line_fingerprint":"pipe-1"},
    {"line_no":2,"posted_on":"2026-12-01","description":"A","reference":"B|C","debit_cents":0,"credit_cents":100,"line_fingerprint":"pipe-2"}
  ]'::jsonb
)::text, true);
select is(
  (select total_lines from public.bank_statement_imports where id = current_setting('t.pipe_imp')::uuid),
  2,
  'tuplas distintas con pipes no colisionan por concatenación'
);

select throws_ok(
  $$select public.import_bank_statement_atomic(
    'c3200000-0000-4000-8000-000000000001',
    'c3200000-0000-4000-8000-000000000010',
    'c3200000-0000-4000-8000-000000000101',
    'sin-nuevas.csv',
    encode(extensions.digest(convert_to('fixture-no-new-lines', 'UTF8'), 'sha256'), 'hex'),
    'America/Santo_Domingo',
    '[{"line_no":1,"posted_on":"2026-11-10","description":"Depósito consolidado","reference":"DEP1","debit_cents":0,"credit_cents":100000,"line_fingerprint":"all-dup"}]'::jsonb
  )$$,
  'P0003',
  'El extracto no contiene líneas nuevas para importar.',
  'sin líneas nuevas devuelve error controlado'
);

select is(
  (select count(*)::int from public.bank_statement_imports where dealer_id = 'c3200000-0000-4000-8000-000000000001'),
  3,
  'error sin líneas nuevas no deja cabecera parcial'
);

select set_config('t.rev_imp', public.import_bank_statement_atomic(
  'c3200000-0000-4000-8000-000000000001',
  'c3200000-0000-4000-8000-000000000010',
  'c3200000-0000-4000-8000-000000000101',
  'reverso.csv',
  encode(extensions.digest(convert_to('fixture-reversed-original', 'UTF8'), 'sha256'), 'hex'),
  'America/Santo_Domingo',
  '[{"line_no":1,"posted_on":"2026-12-02","description":"Reutilizable","reference":"REV","debit_cents":0,"credit_cents":500,"line_fingerprint":"rev-1"}]'::jsonb
)::text, true);
select lives_ok(
  $$select public.reverse_bank_statement_import_atomic(
    'c3200000-0000-4000-8000-000000000001',
    'c3200000-0000-4000-8000-000000000010',
    current_setting('t.rev_imp')::uuid,
    'Reimportación de prueba'
  );
  select public.import_bank_statement_atomic(
    'c3200000-0000-4000-8000-000000000001',
    'c3200000-0000-4000-8000-000000000010',
    'c3200000-0000-4000-8000-000000000101',
    'reverso-reimportado.csv',
    encode(extensions.digest(convert_to('fixture-reversed-reimport', 'UTF8'), 'sha256'), 'hex'),
    'America/Santo_Domingo',
    '[{"line_no":1,"posted_on":"2026-12-02","description":"Reutilizable","reference":"REV","debit_cents":0,"credit_cents":500,"line_fingerprint":"rev-2"}]'::jsonb
  )$$,
  'las líneas reversed se excluyen de la deduplicación'
);

-- 2. Emparejamiento 1:N (1 línea de 1000 con 2 ingresos de 600 + 400)
select lives_ok(
  $$select public.match_bank_statement_lines(
    'c3200000-0000-4000-8000-000000000001',
    'c3200000-0000-4000-8000-000000000010',
    array[(select id from public.bank_statement_lines where import_id = current_setting('t.imp')::uuid and line_no = 1)],
    array['c3200000-0000-4000-8000-000000000201'::uuid, 'c3200000-0000-4000-8000-000000000202'::uuid],
    '1:N ok'
  )$$,
  'emparejamiento 1:N concilia 1 línea con 2 movimientos'
);

select is(
  (select count(*)::int from public.bank_statement_line_matches where dealer_id = 'c3200000-0000-4000-8000-000000000001'),
  2,
  'tabla puente guarda los 2 vínculos del 1:N'
);

-- 3. Emparejamiento N:1 (2 líneas de 200 + 300 con 1 egreso de 500)
select lives_ok(
  $$select public.match_bank_statement_lines(
    'c3200000-0000-4000-8000-000000000001',
    'c3200000-0000-4000-8000-000000000010',
    array(select id from public.bank_statement_lines where import_id = current_setting('t.imp')::uuid and line_no in (2, 3) order by line_no),
    array['c3200000-0000-4000-8000-000000000203'::uuid],
    'N:1 ok'
  )$$,
  'emparejamiento N:1 concilia 2 líneas con 1 movimiento'
);

-- 4. Movimiento conciliado no puede anularse
select throws_ok(
  $$select public.void_transaction_internal('c3200000-0000-4000-8000-000000000001', 'c3200000-0000-4000-8000-000000000010', 'c3200000-0000-4000-8000-000000000201', 'Intento inválido', false)$$,
  '23514', null, 'bloquea anulación de movimiento conciliado'
);

-- 5. Deshacer una sola línea (N:1 libera el grupo de ese movimiento)
select lives_ok(
  $$select public.unmatch_bank_statement_line(
    'c3200000-0000-4000-8000-000000000001',
    'c3200000-0000-4000-8000-000000000010',
    (select id from public.bank_statement_lines where import_id = current_setting('t.imp')::uuid and line_no = 2),
    'Deshacer para reasignar'
  )$$,
  'unmatch_bank_statement_line deshace la conciliación'
);

-- 6. No permite cerrar el mes mientras queden líneas pendientes
select throws_ok(
  $$select public.close_bank_reconciliation('c3200000-0000-4000-8000-000000000001', 'c3200000-0000-4000-8000-000000000010', 'c3200000-0000-4000-8000-000000000101', '2026-11', '2026-11-30', 10050000)$$,
  '23514', null, 'no cierra el mes con líneas pendientes'
);

-- Re-conciliar líneas 2 y 3 y cerrar el mes
select lives_ok(
  $$select public.match_bank_statement_lines(
    'c3200000-0000-4000-8000-000000000001',
    'c3200000-0000-4000-8000-000000000010',
    array(select id from public.bank_statement_lines where import_id = current_setting('t.imp')::uuid and line_no in (2, 3) order by line_no),
    array['c3200000-0000-4000-8000-000000000203'::uuid],
    'Reconciliado'
  );
  select public.close_bank_reconciliation(
    'c3200000-0000-4000-8000-000000000001',
    'c3200000-0000-4000-8000-000000000010',
    'c3200000-0000-4000-8000-000000000101',
    '2026-11',
    '2026-11-30',
    10050000
  )$$,
  'cierra el mes cuando todas las líneas están conciliadas o descartadas'
);

select is(
  (select status from public.bank_reconciliations where bank_account_id = 'c3200000-0000-4000-8000-000000000101' and period_month = '2026-11'),
  'closed',
  'el estado del mes queda closed'
);

select is(
  (select status from public.bank_statement_imports where id = current_setting('t.imp')::uuid),
  'reconciled',
  'la importación del mes cerrado pasa a reconciled'
);

select throws_ok(
  $$select public.import_bank_statement_atomic(
    'c3200000-0000-4000-8000-000000000001',
    'c3200000-0000-4000-8000-000000000010',
    'c3200000-0000-4000-8000-000000000101',
    'negative-debit.csv',
    encode(extensions.digest(convert_to('fixture-negative-debit', 'UTF8'), 'sha256'), 'hex'),
    'America/Santo_Domingo',
    '[{"line_no":1,"posted_on":"2026-11-15","description":"D��bito negativo","debit_cents":-1,"credit_cents":1,"line_fingerprint":"negative-debit"}]'::jsonb
  )$$,
  '22023', null,
  'el RPC rechaza d��bito negativo con cr��dito positivo'
);
select throws_ok(
  $$select public.import_bank_statement_atomic(
    'c3200000-0000-4000-8000-000000000001',
    'c3200000-0000-4000-8000-000000000010',
    'c3200000-0000-4000-8000-000000000101',
    'negative-credit.csv',
    encode(extensions.digest(convert_to('fixture-negative-credit', 'UTF8'), 'sha256'), 'hex'),
    'America/Santo_Domingo',
    '[{"line_no":1,"posted_on":"2026-11-15","description":"Cr��dito negativo","debit_cents":1,"credit_cents":-1,"line_fingerprint":"negative-credit"}]'::jsonb
  )$$,
  '22023', null,
  'el RPC rechaza cr��dito negativo con d��bito positivo'
);
select is(
  (select count(*)::int from public.bank_statement_imports where file_name in ('negative-debit.csv', 'negative-credit.csv')),
  0,
  'los importes negativos no dejan cabeceras de importaci��n'
);
select is(
  (select count(*)::int from public.bank_statement_lines where line_fingerprint in ('negative-debit', 'negative-credit')),
  0,
  'los importes negativos no dejan l��neas de extracto'
);

select set_config('t.mixed_imp', public.import_bank_statement_atomic(
  'c3200000-0000-4000-8000-000000000001',
  'c3200000-0000-4000-8000-000000000010',
  'c3200000-0000-4000-8000-000000000101',
  'mezcla-cerrado-abierto.csv',
  encode(extensions.digest(convert_to('fixture-mixed-months', 'UTF8'), 'sha256'), 'hex'),
  'America/Santo_Domingo',
  '[
    {"line_no":1,"posted_on":"2026-11-10","description":"Depósito consolidado","reference":"DEP1","debit_cents":0,"credit_cents":100000,"line_fingerprint":"closed-duplicate"},
    {"line_no":2,"posted_on":"2026-12-03","description":"Nuevo abierto","reference":"OPEN","debit_cents":0,"credit_cents":700,"line_fingerprint":"open-new"}
  ]'::jsonb
)::text, true);
select is(
  (select total_lines from public.bank_statement_imports where id = current_setting('t.mixed_imp')::uuid),
  1,
  'duplicada de mes cerrado no bloquea la inserción nueva de mes abierto'
);

-- 7. Mes cerrado bloquea deshacer y reverso
select throws_ok(
  $$select public.unmatch_bank_statement_line('c3200000-0000-4000-8000-000000000001', 'c3200000-0000-4000-8000-000000000010', (select id from public.bank_statement_lines where import_id = current_setting('t.imp')::uuid and line_no = 1), 'No debe')$$,
  '23514', null, 'mes cerrado bloquea deshacer línea'
);

select throws_ok(
  $$select public.reverse_bank_statement_import_atomic('c3200000-0000-4000-8000-000000000001', 'c3200000-0000-4000-8000-000000000010', current_setting('t.imp')::uuid, 'No debe')$$,
  '23514', null, 'mes cerrado bloquea reversar importación'
);

-- 8. Reabrir mes con motivo y volver a permitir deshacer
select lives_ok(
  $$select public.reopen_bank_reconciliation('c3200000-0000-4000-8000-000000000001', 'c3200000-0000-4000-8000-000000000010', 'c3200000-0000-4000-8000-000000000101', '2026-11', 'Ajuste por nota de banco');
  select public.unmatch_bank_statement_line('c3200000-0000-4000-8000-000000000001', 'c3200000-0000-4000-8000-000000000010', (select id from public.bank_statement_lines where import_id = current_setting('t.imp')::uuid and line_no = 1), 'Deshecho tras reabrir')$$,
  'reabrir mes permite modificar líneas nuevamente'
);

select is(
  (select status from public.bank_reconciliations where bank_account_id = 'c3200000-0000-4000-8000-000000000101' and period_month = '2026-11'),
  'open',
  'el estado vuelve a open al reabrir'
);

reset role;
select * from finish();
rollback;
