create extension if not exists pgtap with schema extensions;

begin;
select plan(28);

insert into public.dealers (id, name, slug, status)
values
  ('e9666666-6666-4666-8666-000000000001', 'Import RPC A', 'import-rpc-a', 'active'),
  ('e9777777-7777-4777-8777-000000000002', 'Import RPC B', 'import-rpc-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  'e9666666-6666-4666-8666-000000000011',
  'authenticated', 'authenticated', 'import-rpc-owner@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Import RPC Owner"}', now(), now()
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'e9666666-6666-4666-8666-000000000001', role = 'owner'
where id = 'e9666666-6666-4666-8666-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.bank_accounts (id, dealer_id, name, currency)
values
  ('e9666666-6666-4666-8666-000000000101', 'e9666666-6666-4666-8666-000000000001', 'Cuenta A', 'DOP'),
  ('e9777777-7777-4777-8777-000000000102', 'e9777777-7777-4777-8777-000000000002', 'Cuenta B', 'DOP');

select has_function(
  'public',
  'import_bank_statement',
  array['uuid', 'uuid', 'text', 'text', 'public.currency', 'text', 'uuid', 'jsonb'],
  'the atomic bank statement import function exists'
);
select ok(
  not (select prosecdef from pg_proc where oid = 'public.import_bank_statement(uuid,uuid,text,text,public.currency,text,uuid,jsonb)'::regprocedure),
  'the import function is SECURITY INVOKER'
);
select ok(
  has_function_privilege('service_role', 'public.import_bank_statement(uuid,uuid,text,text,public.currency,text,uuid,jsonb)', 'EXECUTE'),
  'service_role can execute the import function'
);
select ok(
  not has_function_privilege('anon', 'public.import_bank_statement(uuid,uuid,text,text,public.currency,text,uuid,jsonb)', 'EXECUTE'),
  'anon cannot execute the import function'
);
select ok(
  not has_function_privilege('authenticated', 'public.import_bank_statement(uuid,uuid,text,text,public.currency,text,uuid,jsonb)', 'EXECUTE'),
  'authenticated cannot execute the import function'
);
select ok(
  not exists (
    select 1
    from pg_proc p
    cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
    where p.oid = 'public.import_bank_statement(uuid,uuid,text,text,public.currency,text,uuid,jsonb)'::regprocedure
      and acl.grantee = 0
      and acl.privilege_type = 'EXECUTE'
  ),
  'PUBLIC has no direct EXECUTE grant'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select is(
  public.import_bank_statement(
    'e9666666-6666-4666-8666-000000000001',
    'e9666666-6666-4666-8666-000000000101',
    'base.csv',
    'contenido-á-base',
    'DOP',
    'America/Santo_Domingo',
    'e9666666-6666-4666-8666-000000000011',
    jsonb_build_array(jsonb_build_object(
      'lineNo', 1, 'postedOn', '2026-12-01', 'description', 'CARGO A', 'reference', 'REF-A',
      'debitCents', 5555, 'creditCents', 0, 'balanceCents', 12345, 'currency', 'DOP', 'lineFingerprint', 'fp-base'
    )))->>'success',
  'Extracto importado (1 líneas)',
  'a fresh line is imported'
);
select is(
  (select file_sha256 from public.bank_statement_imports where file_name = 'base.csv'),
  encode(extensions.digest(convert_to('contenido-á-base', 'UTF8'), 'sha256'), 'hex'),
  'the file hash is SHA-256 of the exact UTF-8 content'
);
select is(
  (select balance_cents from public.bank_statement_lines where line_fingerprint = 'fp-base'),
  12345::bigint,
  'balance cents are preserved without changing position or rounding'
);

select is(
  public.import_bank_statement(
    'e9666666-6666-4666-8666-000000000001', 'e9666666-6666-4666-8666-000000000101',
    'base-copy.csv', 'contenido-á-base', 'DOP', 'America/Santo_Domingo',
    'e9666666-6666-4666-8666-000000000011',
    jsonb_build_array(jsonb_build_object(
      'lineNo', 1, 'postedOn', '2026-12-01', 'description', 'CARGO A', 'reference', 'REF-A',
      'debitCents', 5555, 'creditCents', 0, 'balanceCents', 12345, 'currency', 'DOP', 'lineFingerprint', 'fp-copy'
    )))->>'error',
  'Este extracto ya fue importado previamente para la cuenta seleccionada (SHA-256 duplicado).',
  'an active duplicate file is rejected with the compatible message'
);
select is(
  (select count(*)::int from public.bank_statement_imports),
  1,
  'duplicate file rejection creates no parent or child rows'
);

select is(
  public.import_bank_statement(
    'e9666666-6666-4666-8666-000000000001', 'e9666666-6666-4666-8666-000000000101',
    'pure-overlap.csv', 'contenido-puro-overlap', 'DOP', 'America/Santo_Domingo',
    'e9666666-6666-4666-8666-000000000011',
    jsonb_build_array(jsonb_build_object(
      'lineNo', 1, 'postedOn', '2026-12-01', 'description', ' CARGO A ', 'reference', ' REF-A ',
      'debitCents', 5555, 'creditCents', 0, 'balanceCents', 12345, 'currency', 'DOP', 'lineFingerprint', 'fp-pure'
    )))->>'error',
  'Todas las líneas de este extracto ya estaban importadas para la cuenta seleccionada.',
  'a pure content overlap is rejected after trim normalization'
);
select is(
  (select count(*)::int from public.bank_statement_imports),
  1,
  'pure overlap creates no import row'
);

select is(
  public.import_bank_statement(
    'e9666666-6666-4666-8666-000000000001', 'e9666666-6666-4666-8666-000000000101',
    'partial.csv', 'contenido-parcial', 'DOP', 'America/Santo_Domingo',
    'e9666666-6666-4666-8666-000000000011',
    jsonb_build_array(
      jsonb_build_object(
        'lineNo', 1, 'postedOn', '2026-12-01', 'description', 'CARGO A', 'reference', 'REF-A',
        'debitCents', 5555, 'creditCents', 0, 'balanceCents', 12345, 'currency', 'DOP', 'lineFingerprint', 'fp-overlap'
      ),
      jsonb_build_object(
        'lineNo', 2, 'postedOn', '2026-12-02', 'description', 'CARGO B', 'reference', 'REF-B',
        'debitCents', 9000, 'creditCents', 0, 'balanceCents', 3333, 'currency', 'DOP', 'lineFingerprint', 'fp-fresh'
      )
    )
  )->>'success',
  'Extracto importado (1 líneas nuevas; 1 ya estaban importadas)',
  'partial overlap imports only the fresh movement'
);
select is(
  (select total_lines from public.bank_statement_imports where file_name = 'partial.csv'),
  1,
  'partial import parent count includes only fresh lines'
);
select is(
  (select debit_cents from public.bank_statement_lines where line_fingerprint = 'fp-fresh'),
  9000::bigint,
  'the fresh line retains its exact cent amount'
);

select is(
  public.import_bank_statement(
    'e9666666-6666-4666-8666-000000000001', 'e9666666-6666-4666-8666-000000000101',
    'multiplicity.csv', 'contenido-multiplicidad', 'DOP', 'America/Santo_Domingo',
    'e9666666-6666-4666-8666-000000000011',
    jsonb_build_array(
      jsonb_build_object(
        'lineNo', 1, 'postedOn', '2026-12-01', 'description', 'CARGO A', 'reference', 'REF-A',
        'debitCents', 5555, 'creditCents', 0, 'balanceCents', 12345, 'currency', 'DOP', 'lineFingerprint', 'fp-multi-1'
      ),
      jsonb_build_object(
        'lineNo', 2, 'postedOn', '2026-12-01', 'description', 'CARGO A', 'reference', 'REF-A',
        'debitCents', 5555, 'creditCents', 0, 'balanceCents', 12345, 'currency', 'DOP', 'lineFingerprint', 'fp-multi-2'
      )
    )
  )->>'success',
  'Extracto importado (1 líneas nuevas; 1 ya estaban importadas)',
  'multiset matching lets one duplicate occurrence through'
);
select is(
  (select count(*)::int from public.bank_statement_lines where line_fingerprint like 'fp-multi-%'),
  1,
  'one existing occurrence consumes only one duplicate'
);

select public.import_bank_statement(
  'e9666666-6666-4666-8666-000000000001', 'e9666666-6666-4666-8666-000000000101',
  'pipe-base.csv', 'contenido-pipe-base', 'DOP', 'America/Santo_Domingo',
  'e9666666-6666-4666-8666-000000000011',
  jsonb_build_array(jsonb_build_object(
    'lineNo', 1, 'postedOn', '2026-12-03', 'description', 'A|B', 'reference', 'C',
    'debitCents', 1, 'creditCents', 0, 'balanceCents', 1, 'currency', 'DOP', 'lineFingerprint', 'fp-pipe-base'
  ))
);
select is(
  public.import_bank_statement(
    'e9666666-6666-4666-8666-000000000001', 'e9666666-6666-4666-8666-000000000101',
    'pipe-distinct.csv', 'contenido-pipe-distincto', 'DOP', 'America/Santo_Domingo',
    'e9666666-6666-4666-8666-000000000011',
    jsonb_build_array(jsonb_build_object(
      'lineNo', 1, 'postedOn', '2026-12-03', 'description', 'A', 'reference', 'B|C',
      'debitCents', 1, 'creditCents', 0, 'balanceCents', 1, 'currency', 'DOP', 'lineFingerprint', 'fp-pipe-distinct'
    ))
  )->>'success',
  'Extracto importado (1 líneas)',
  'pipe characters in distinct fields cannot collide'
);

select public.import_bank_statement(
  'e9666666-6666-4666-8666-000000000001', 'e9666666-6666-4666-8666-000000000101',
  'status-base.csv', 'contenido-status-base', 'DOP', 'America/Santo_Domingo',
  'e9666666-6666-4666-8666-000000000011',
  jsonb_build_array(jsonb_build_object(
    'lineNo', 1, 'postedOn', '2026-12-04', 'description', 'CARGO ESTADO', 'reference', 'REF-ESTADO',
    'debitCents', 777, 'creditCents', 0, 'balanceCents', 987, 'currency', 'DOP', 'lineFingerprint', 'fp-status-base'
  ))
);
update public.bank_statement_lines
set status = 'discarded', reviewed_by = 'e9666666-6666-4666-8666-000000000011',
    reviewed_at = now(), review_note = 'Descartada para prueba'
where line_fingerprint = 'fp-status-base';
select is(
  public.import_bank_statement(
    'e9666666-6666-4666-8666-000000000001', 'e9666666-6666-4666-8666-000000000101',
    'discarded-existing.csv', 'contenido-descartado', 'DOP', 'America/Santo_Domingo',
    'e9666666-6666-4666-8666-000000000011',
    jsonb_build_array(jsonb_build_object(
      'lineNo', 1, 'postedOn', '2026-12-04', 'description', 'CARGO ESTADO', 'reference', 'REF-ESTADO',
      'debitCents', 777, 'creditCents', 0, 'balanceCents', 987, 'currency', 'DOP', 'lineFingerprint', 'fp-discarded-new'
    ))
  )->>'error',
  'Todas las líneas de este extracto ya estaban importadas para la cuenta seleccionada.',
  'discarded lines remain in the dedup inventory'
);

update public.bank_statement_lines set status = 'reversed' where line_fingerprint = 'fp-status-base';
select is(
  public.import_bank_statement(
    'e9666666-6666-4666-8666-000000000001', 'e9666666-6666-4666-8666-000000000101',
    'reversed-excluded.csv', 'contenido-reversed', 'DOP', 'America/Santo_Domingo',
    'e9666666-6666-4666-8666-000000000011',
    jsonb_build_array(jsonb_build_object(
      'lineNo', 1, 'postedOn', '2026-12-04', 'description', 'CARGO ESTADO', 'reference', 'REF-ESTADO',
      'debitCents', 777, 'creditCents', 0, 'balanceCents', 987, 'currency', 'DOP', 'lineFingerprint', 'fp-reversed-new'
    ))
  )->>'success',
  'Extracto importado (1 líneas)',
  'reversed lines are excluded from the dedup inventory'
);

select is(
  public.import_bank_statement(
    'e9666666-6666-4666-8666-000000000001', 'e9777777-7777-4777-8777-000000000102',
    'cross-tenant.csv', 'contenido-cross-tenant', 'DOP', 'America/Santo_Domingo',
    'e9666666-6666-4666-8666-000000000011', '[]'::jsonb
  )->>'error',
  'Cuenta bancaria no encontrada',
  'a dealer cannot import using another dealer account'
);

select throws_ok(
  $$select public.import_bank_statement(
    'e9666666-6666-4666-8666-000000000001', 'e9666666-6666-4666-8666-000000000101',
    'bad-actor.csv', 'contenido-bad-actor', 'DOP', 'America/Santo_Domingo',
    'e9666666-6666-4666-8666-000000000099',
    jsonb_build_array(jsonb_build_object(
      'lineNo', 1, 'postedOn', '2026-12-08', 'description', 'CARGO', 'reference', 'REF',
      'debitCents', 1, 'creditCents', 0, 'balanceCents', 1, 'currency', 'DOP', 'lineFingerprint', 'fp-bad-actor'
    ))
  )$$,
  '23503', null,
  'the imported_by foreign key is enforced'
);
select is(
  (select count(*)::int from public.bank_statement_imports where file_name = 'bad-actor.csv'),
  0,
  'an invalid actor leaves no parent row'
);

select throws_ok(
  $$select public.import_bank_statement(
    'e9666666-6666-4666-8666-000000000001', 'e9666666-6666-4666-8666-000000000101',
    'bad-child.csv', 'contenido-bad-child', 'DOP', 'America/Santo_Domingo',
    'e9666666-6666-4666-8666-000000000011',
    jsonb_build_array(jsonb_build_object(
      'lineNo', 1, 'postedOn', '2026-12-08', 'description', 'MONTO INVÁLIDO', 'reference', 'REF',
      'debitCents', 0, 'creditCents', 0, 'balanceCents', 1, 'currency', 'DOP', 'lineFingerprint', 'fp-bad-child'
    ))
  )$$,
  '23514', null,
  'a child constraint failure aborts the parent and children together'
);
select is(
  (select count(*)::int from public.bank_statement_imports where file_name = 'bad-child.csv'),
  0,
  'an invalid child leaves no parent row'
);

select is(
  public.import_bank_statement(
    'e9666666-6666-4666-8666-000000000001', 'e9666666-6666-4666-8666-000000000101',
    'zero-lines.csv', 'contenido-cero', 'DOP', 'America/Santo_Domingo',
    'e9666666-6666-4666-8666-000000000011', '[]'::jsonb
  )->>'error',
  'Todas las líneas de este extracto ya estaban importadas para la cuenta seleccionada.',
  'zero fresh rows preserve the existing action error result'
);
select is(
  (select count(*)::int from public.bank_statement_imports where file_name = 'zero-lines.csv'),
  0,
  'zero fresh rows produce no side effects'
);

select * from finish();
rollback;
