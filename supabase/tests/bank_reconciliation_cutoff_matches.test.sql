create extension if not exists pgtap with schema extensions;

begin;
select plan(7);

insert into public.dealers (id, name, slug, status)
values ('c3300000-0000-4000-8000-000000000001', 'Rec33 Dealer', 'rec33-dealer', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-8000-000000000000', 'c3300000-0000-4000-8000-000000000010',
  'authenticated', 'authenticated', 'fin33@example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Fin33"}', now(), now()
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c3300000-0000-4000-8000-000000000001', role = 'finance'
where id = 'c3300000-0000-4000-8000-000000000010';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.bank_accounts (id, dealer_id, name, currency, balance, opening_balance_cents)
values ('c3300000-0000-4000-8000-000000000101', 'c3300000-0000-4000-8000-000000000001', 'Banco 33', 'DOP', 0, 0);

insert into public.transactions (id, dealer_id, bank_account_id, type, amount, currency, note, date, created_by) values
  ('c3300000-0000-4000-8000-000000000201', 'c3300000-0000-4000-8000-000000000001', 'c3300000-0000-4000-8000-000000000101', 'income', 1000, 'DOP', 'Cobro visto en el extracto del mes', '2026-11-10', 'c3300000-0000-4000-8000-000000000010'),
  ('c3300000-0000-4000-8000-000000000202', 'c3300000-0000-4000-8000-000000000001', 'c3300000-0000-4000-8000-000000000101', 'income', 500, 'DOP', 'Cobro que el banco registra en diciembre', '2026-11-28', 'c3300000-0000-4000-8000-000000000010'),
  ('c3300000-0000-4000-8000-000000000203', 'c3300000-0000-4000-8000-000000000001', 'c3300000-0000-4000-8000-000000000101', 'income', 200, 'DOP', 'Cobro sin línea de extracto', '2026-11-29', 'c3300000-0000-4000-8000-000000000010');

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

select lives_ok(
  $$select set_config('t.imp', public.import_bank_statement_atomic(
    'c3300000-0000-4000-8000-000000000001',
    'c3300000-0000-4000-8000-000000000010',
    'c3300000-0000-4000-8000-000000000101',
    'extracto-corte.csv',
    encode(extensions.digest(convert_to('corte-lineas-posteriores', 'UTF8'), 'sha256'), 'hex'),
    'America/Santo_Domingo',
    '[
      {"line_no":1,"posted_on":"2026-11-10","description":"Cobro de noviembre","reference":"N1","debit_cents":0,"credit_cents":100000,"line_fingerprint":"cut-1"},
      {"line_no":2,"posted_on":"2026-12-02","description":"Cobro de diciembre","reference":"D1","debit_cents":0,"credit_cents":50000,"line_fingerprint":"cut-2"}
    ]'::jsonb
  )::text, false)$$,
  'importa un extracto con una línea del mes y otra posterior al corte'
);

select lives_ok(
  $$select public.match_bank_statement_lines(
    'c3300000-0000-4000-8000-000000000001',
    'c3300000-0000-4000-8000-000000000010',
    array(select id from public.bank_statement_lines where import_id = current_setting('t.imp')::uuid and line_no = 1),
    array['c3300000-0000-4000-8000-000000000201'::uuid],
    'Conciliado en noviembre'
  );
  select public.match_bank_statement_lines(
    'c3300000-0000-4000-8000-000000000001',
    'c3300000-0000-4000-8000-000000000010',
    array(select id from public.bank_statement_lines where import_id = current_setting('t.imp')::uuid and line_no = 2),
    array['c3300000-0000-4000-8000-000000000202'::uuid],
    'Línea posterior al corte'
  )$$,
  'concilia ambos movimientos, uno con una línea posterior al corte'
);

select lives_ok(
  $$select public.close_bank_reconciliation(
    'c3300000-0000-4000-8000-000000000001',
    'c3300000-0000-4000-8000-000000000010',
    'c3300000-0000-4000-8000-000000000101',
    '2026-11',
    '2026-11-30',
    null
  )$$,
  'cierra noviembre con corte al 30'
);

select is(
  (select book_balance_cents from public.bank_reconciliations where bank_account_id = 'c3300000-0000-4000-8000-000000000101' and period_month = '2026-11'),
  170000::bigint,
  'el saldo en libros incluye los tres movimientos'
);

select is(
  (select reconciled_cents from public.bank_reconciliations where bank_account_id = 'c3300000-0000-4000-8000-000000000101' and period_month = '2026-11'),
  100000::bigint,
  'solo el movimiento vinculado a una línea hasta el corte cuenta como conciliado'
);

select is(
  (select in_transit_cents from public.bank_reconciliations where bank_account_id = 'c3300000-0000-4000-8000-000000000101' and period_month = '2026-11'),
  70000::bigint,
  'el movimiento vinculado a una línea posterior al corte y el que no tiene línea quedan en tránsito'
);

select is(
  (select reconciled_cents + in_transit_cents - book_balance_cents from public.bank_reconciliations where bank_account_id = 'c3300000-0000-4000-8000-000000000101' and period_month = '2026-11'),
  0::bigint,
  'conciliado más en tránsito suma el saldo en libros'
);

select * from finish();
rollback;
