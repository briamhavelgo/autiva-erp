create extension if not exists pgtap with schema extensions;

begin;
select plan(12);

insert into public.dealers (id, name, slug, status)
values ('d1666666-6666-4666-8666-000000000001', 'Finance RLS', 'finance-rls', 'active');
insert into public.dealers (id, name, slug, status)
values ('d1666666-6666-4666-8666-000000000002', 'Finance RLS Other', 'finance-rls-other', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'd1666666-6666-4666-8666-000000000011',
   'authenticated', 'authenticated', 'finance-rls-finance@example.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000012', 'd1666666-6666-4666-8666-000000000012',
   'authenticated', 'authenticated', 'finance-rls-sales@example.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000013', 'd1666666-6666-4666-8666-000000000013',
   'authenticated', 'authenticated', 'finance-rls-viewer@example.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'd1666666-6666-4666-8666-000000000001', role = 'finance'
where id = 'd1666666-6666-4666-8666-000000000011';
update public.profiles set dealer_id = 'd1666666-6666-4666-8666-000000000001', role = 'sales'
where id = 'd1666666-6666-4666-8666-000000000012';
update public.profiles set dealer_id = 'd1666666-6666-4666-8666-000000000001', role = 'viewer'
where id = 'd1666666-6666-4666-8666-000000000013';
select set_config('autiva.bypass_profile_trigger', 'false', true);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into public.bank_accounts (id, dealer_id, name, currency, balance)
values ('d1666666-6666-4666-8666-000000000021', 'd1666666-6666-4666-8666-000000000001', 'Cuenta heredada', 'DOP', 54.32);
insert into public.transactions (id, dealer_id, bank_account_id, type, amount, currency, date, origin_type)
values ('d1666666-6666-4666-8666-000000000031', 'd1666666-6666-4666-8666-000000000001',
        'd1666666-6666-4666-8666-000000000021', 'income', 10, 'DOP', current_date, 'manual');
insert into public.transactions (id, dealer_id, bank_account_id, type, amount, currency, date, origin_type, record_status, void_reason, voided_at)
values ('d1666666-6666-4666-8666-000000000032', 'd1666666-6666-4666-8666-000000000001',
        'd1666666-6666-4666-8666-000000000021', 'income', 99, 'DOP', current_date, 'manual', 'voided', 'voided test', now());
insert into public.bank_statement_imports (
  id, dealer_id, bank_account_id, file_name, file_sha256, currency, total_lines
) values (
  'd1666666-6666-4666-8666-000000000041', 'd1666666-6666-4666-8666-000000000001',
  'd1666666-6666-4666-8666-000000000021', 'extracto.csv', repeat('d', 64), 'DOP', 1
);
insert into public.bank_statement_lines (
  id, dealer_id, import_id, bank_account_id, line_no, posted_on, description,
  debit_cents, credit_cents, currency, line_fingerprint
) values (
  'd1666666-6666-4666-8666-000000000051', 'd1666666-6666-4666-8666-000000000001',
  'd1666666-6666-4666-8666-000000000041', 'd1666666-6666-4666-8666-000000000021',
  1, current_date, 'Depósito', 0, 1000, 'DOP', 'finance-rls-line'
);

insert into public.bank_accounts (id, dealer_id, name, currency, balance)
values ('d1666666-6666-4666-8666-000000000022', 'd1666666-6666-4666-8666-000000000002', 'Other dealer account', 'DOP', 0);
insert into public.bank_statement_imports (
  id, dealer_id, bank_account_id, file_name, file_sha256, currency, total_lines
) values (
  'd1666666-6666-4666-8666-000000000042', 'd1666666-6666-4666-8666-000000000002',
  'd1666666-6666-4666-8666-000000000022', 'other.csv', repeat('e', 64), 'DOP', 1
);
insert into public.bank_statement_lines (
  id, dealer_id, import_id, bank_account_id, line_no, posted_on, description,
  debit_cents, credit_cents, currency, line_fingerprint
) values (
  'd1666666-6666-4666-8666-000000000052', 'd1666666-6666-4666-8666-000000000002',
  'd1666666-6666-4666-8666-000000000042', 'd1666666-6666-4666-8666-000000000022',
  1, current_date, 'Other dealer line', 0, 1000, 'DOP', 'finance-rls-other-line'
);

select is(
  (select opening_balance_cents from public.bank_accounts where id = 'd1666666-6666-4666-8666-000000000021'),
  0::bigint,
  'new opening balance defaults to zero'
);
select is(
  (select balance from public.bank_accounts where id = 'd1666666-6666-4666-8666-000000000021'),
  64.32::numeric,
  'adding the opening balance column preserves the existing ledger balance'
);

update public.bank_accounts set opening_balance_cents = 2500
where id = 'd1666666-6666-4666-8666-000000000021';
select is(
  (select balance from public.bank_accounts where id = 'd1666666-6666-4666-8666-000000000021'),
  35.00::numeric,
  'voided movements do not affect recalculated balance'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1666666-6666-4666-8666-000000000011","role":"authenticated"}', true);
select is(
  (select count(*)::int from public.bank_statement_imports where dealer_id = 'd1666666-6666-4666-8666-000000000001'),
  1,
  'finance role can read statement imports for its dealer'
);
select is(
  (select count(*)::int from public.bank_statement_lines where dealer_id = 'd1666666-6666-4666-8666-000000000001'),
  1,
  'finance role can read statement lines for its dealer'
);

select set_config('request.jwt.claims', '{"sub":"d1666666-6666-4666-8666-000000000013","role":"authenticated"}', true);
select is(
  (select count(*)::int from public.bank_statement_imports where dealer_id = 'd1666666-6666-4666-8666-000000000001'),
  1,
  'viewer can read its dealer statement imports'
);
select is(
  (select count(*)::int from public.bank_statement_lines where dealer_id = 'd1666666-6666-4666-8666-000000000001'),
  1,
  'viewer can read its dealer statement lines'
);
select is(
  (select count(*)::int from public.bank_statement_imports where dealer_id = 'd1666666-6666-4666-8666-000000000002'),
  0,
  'viewer cannot read another dealer statement imports'
);
select is(
  (select count(*)::int from public.bank_statement_lines where dealer_id = 'd1666666-6666-4666-8666-000000000002'),
  0,
  'viewer cannot read another dealer statement lines'
);

select set_config('request.jwt.claims', '{"sub":"d1666666-6666-4666-8666-000000000012","role":"authenticated"}', true);
select is(
  (select count(*)::int from public.bank_statement_imports where dealer_id = 'd1666666-6666-4666-8666-000000000001'),
  0,
  'non-finance role cannot read statement imports'
);
select is(
  (select count(*)::int from public.bank_statement_lines where dealer_id = 'd1666666-6666-4666-8666-000000000001'),
  0,
  'non-finance role cannot read statement lines'
);
select ok(
  not has_table_privilege('authenticated', 'public.bank_statement_imports', 'INSERT')
  and not has_table_privilege('authenticated', 'public.bank_statement_lines', 'INSERT'),
  'authenticated users still cannot directly insert statement data'
);

select * from finish();
rollback;
