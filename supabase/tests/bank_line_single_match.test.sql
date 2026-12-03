create extension if not exists pgtap with schema extensions;

begin;
select plan(6);

insert into public.dealers (id, name, slug, status)
values ('d2777777-7777-4777-8777-000000000001', 'Single Match Dealer', 'single-match-dealer', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  'd2777777-7777-4777-8777-000000000011',
  'authenticated', 'authenticated', 'single-match@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Single Match"}', now(), now()
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'd2777777-7777-4777-8777-000000000001', role = 'owner'
where id = 'd2777777-7777-4777-8777-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.bank_accounts (id, dealer_id, name, currency)
values ('d2777777-7777-4777-8777-000000000101', 'd2777777-7777-4777-8777-000000000001', 'Cuenta DOP', 'DOP');

insert into public.transactions (id, dealer_id, bank_account_id, type, amount, currency, date, origin_type)
values
  ('d2777777-7777-4777-8777-000000000201', 'd2777777-7777-4777-8777-000000000001',
   'd2777777-7777-4777-8777-000000000101', 'income', 100, 'DOP', current_date, 'manual'),
  ('d2777777-7777-4777-8777-000000000202', 'd2777777-7777-4777-8777-000000000001',
   'd2777777-7777-4777-8777-000000000101', 'income', 100, 'DOP', current_date, 'manual');

insert into public.bank_statement_imports (
  id, dealer_id, bank_account_id, file_name, file_sha256, currency, total_lines
) values (
  'd2777777-7777-4777-8777-000000000301', 'd2777777-7777-4777-8777-000000000001',
  'd2777777-7777-4777-8777-000000000101', 'extracto.csv', repeat('e', 64), 'DOP', 3
);

insert into public.bank_statement_lines (
  id, dealer_id, import_id, bank_account_id, line_no, posted_on, description, debit_cents, credit_cents, currency, line_fingerprint
) values
  ('d2777777-7777-4777-8777-000000000401', 'd2777777-7777-4777-8777-000000000001',
   'd2777777-7777-4777-8777-000000000301', 'd2777777-7777-4777-8777-000000000101',
   1, current_date, 'Línea 1', 0, 10000, 'DOP', 'sm-1'),
  ('d2777777-7777-4777-8777-000000000402', 'd2777777-7777-4777-8777-000000000001',
   'd2777777-7777-4777-8777-000000000301', 'd2777777-7777-4777-8777-000000000101',
   2, current_date, 'Línea 2', 0, 10000, 'DOP', 'sm-2'),
  ('d2777777-7777-4777-8777-000000000403', 'd2777777-7777-4777-8777-000000000001',
   'd2777777-7777-4777-8777-000000000301', 'd2777777-7777-4777-8777-000000000101',
   3, current_date, 'Línea 3', 0, 10000, 'DOP', 'sm-3');

select lives_ok(
  $$update public.bank_statement_lines
    set status = 'matched', matched_transaction_id = 'd2777777-7777-4777-8777-000000000201',
        matched_by = 'd2777777-7777-4777-8777-000000000011', matched_at = now()
    where id = 'd2777777-7777-4777-8777-000000000401'$$,
  'the first line can be matched with a transaction'
);

select throws_ok(
  $$update public.bank_statement_lines
    set status = 'matched', matched_transaction_id = 'd2777777-7777-4777-8777-000000000201',
        matched_by = 'd2777777-7777-4777-8777-000000000011', matched_at = now()
    where id = 'd2777777-7777-4777-8777-000000000402'$$,
  '23505', 'The transaction is already matched with another statement line',
  'a second line cannot be matched with the same transaction'
);

select lives_ok(
  $$update public.bank_statement_lines
    set status = 'matched', matched_transaction_id = 'd2777777-7777-4777-8777-000000000202',
        matched_by = 'd2777777-7777-4777-8777-000000000011', matched_at = now()
    where id = 'd2777777-7777-4777-8777-000000000402'$$,
  'the second line can be matched with a different transaction'
);

select lives_ok(
  $$update public.bank_statement_lines
    set review_note = 'nota'
    where id = 'd2777777-7777-4777-8777-000000000401'$$,
  'updating other columns of an already matched line is not blocked'
);

update public.bank_statement_lines
set status = 'unmatched', matched_transaction_id = null, matched_by = null, matched_at = null
where id = 'd2777777-7777-4777-8777-000000000401';

select lives_ok(
  $$update public.bank_statement_lines
    set status = 'matched', matched_transaction_id = 'd2777777-7777-4777-8777-000000000201',
        matched_by = 'd2777777-7777-4777-8777-000000000011', matched_at = now()
    where id = 'd2777777-7777-4777-8777-000000000403'$$,
  'a transaction freed by unmatching can be matched again'
);

select is(
  (select count(*)::int from public.bank_statement_lines
   where matched_transaction_id = 'd2777777-7777-4777-8777-000000000201' and status = 'matched'),
  1,
  'each transaction has exactly one matched line'
);

select * from finish();
rollback;
