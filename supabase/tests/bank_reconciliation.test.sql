create extension if not exists pgtap with schema extensions;

begin;
select plan(10);

insert into public.dealers (id, name, slug, status)
values
  ('e9444444-4444-4444-8444-000000000001', 'Bank Dealer A', 'bank-dealer-a', 'active'),
  ('e9555555-5555-4555-8555-000000000002', 'Bank Dealer B', 'bank-dealer-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  'e9444444-4444-4444-8444-000000000011',
  'authenticated', 'authenticated', 'bank-owner-a@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Bank Owner A"}', now(), now()
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'e9444444-4444-4444-8444-000000000001', role = 'owner'
where id = 'e9444444-4444-4444-8444-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.bank_accounts (id, dealer_id, name, currency)
values
  ('e9444444-4444-4444-8444-000000000101', 'e9444444-4444-4444-8444-000000000001', 'Cuenta A DOP', 'DOP'),
  ('e9555555-5555-4555-8555-000000000102', 'e9555555-5555-4555-8555-000000000002', 'Cuenta B DOP', 'DOP');

select has_table('public', 'bank_statement_imports', 'bank_statement_imports table exists');
select has_table('public', 'bank_statement_lines', 'bank_statement_lines table exists');

select ok(
  not has_table_privilege('authenticated', 'public.bank_statement_imports', 'INSERT'),
  'authenticated users cannot insert bank_statement_imports directly'
);
select ok(
  not has_table_privilege('authenticated', 'public.bank_statement_lines', 'INSERT'),
  'authenticated users cannot insert bank_statement_lines directly'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into public.bank_statement_imports (
  id, dealer_id, bank_account_id, file_name, file_sha256, currency, total_lines, imported_by
) values (
  'e9444444-4444-4444-8444-000000000201',
  'e9444444-4444-4444-8444-000000000001',
  'e9444444-4444-4444-8444-000000000101',
  'extracto-nov.csv',
  repeat('a', 64),
  'DOP',
  1,
  'e9444444-4444-4444-8444-000000000011'
);

select throws_ok(
  $$insert into public.bank_statement_imports (
      dealer_id, bank_account_id, file_name, file_sha256, currency, total_lines, imported_by
    ) values (
      'e9444444-4444-4444-8444-000000000001',
      'e9444444-4444-4444-8444-000000000101',
      'extracto-nov-dup.csv',
      repeat('a', 64),
      'DOP',
      1,
      'e9444444-4444-4444-8444-000000000011'
    )$$,
  '23505', null,
  'duplicate active file_sha256 is rejected for the same bank account'
);

select throws_ok(
  $$insert into public.bank_statement_imports (
      dealer_id, bank_account_id, file_name, file_sha256, currency, total_lines
    ) values (
      'e9444444-4444-4444-8444-000000000001',
      'e9555555-5555-4555-8555-000000000102',
      'cross-dealer.csv',
      repeat('b', 64),
      'DOP',
      1
    )$$,
  '23503', null,
  'cross-dealer bank_account_id is rejected by composite FK'
);

select throws_ok(
  $$insert into public.bank_statement_lines (
      dealer_id, import_id, bank_account_id, line_no, posted_on, description, debit_cents, credit_cents, currency, line_fingerprint
    ) values (
      'e9444444-4444-4444-8444-000000000001',
      'e9444444-4444-4444-8444-000000000201',
      'e9444444-4444-4444-8444-000000000101',
      1, '2026-11-10', 'Ambas columnas', 100, 100, 'DOP', 'fp1'
    )$$,
  '23514', null,
  'line with both debit and credit > 0 is rejected'
);

insert into public.bank_statement_lines (
  id, dealer_id, import_id, bank_account_id, line_no, posted_on, description, debit_cents, credit_cents, currency, line_fingerprint
) values (
  'e9444444-4444-4444-8444-000000000301',
  'e9444444-4444-4444-8444-000000000001',
  'e9444444-4444-4444-8444-000000000201',
  'e9444444-4444-4444-8444-000000000101',
  1, '2026-11-10', 'Cobro cliente', 0, 500000, 'DOP', 'fp-ok'
);

select throws_ok(
  $$update public.bank_statement_lines set status = 'discarded', reviewed_by = 'e9444444-4444-4444-8444-000000000011', reviewed_at = now()
    where id = 'e9444444-4444-4444-8444-000000000301'$$,
  '23514', null,
  'discarding a line without review_note is rejected'
);

select throws_ok(
  $$update public.bank_statement_imports set status = 'reversed', reversed_by = 'e9444444-4444-4444-8444-000000000011', reversed_at = now()
    where id = 'e9444444-4444-4444-8444-000000000201'$$,
  '23514', null,
  'reversing an import without reversal_reason is rejected'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e9555555-5555-4555-8555-000000000099","role":"authenticated"}', true);
select is(
  (select count(*)::int from public.bank_statement_imports where dealer_id = 'e9444444-4444-4444-8444-000000000001'),
  0,
  'other dealers cannot read bank_statement_imports via RLS'
);

select * from finish();
rollback;
