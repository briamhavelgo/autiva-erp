create extension if not exists pgtap with schema extensions;

begin;
select plan(11);

insert into public.dealers (id, name, slug, status)
values
  ('d1650000-0000-4000-8000-000000000001', 'Duplicate Match A', 'duplicate-match-a', 'active'),
  ('d1650000-0000-4000-8000-000000000002', 'Duplicate Match B', 'duplicate-match-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'd1650000-0000-4000-8000-000000000011',
   'authenticated', 'authenticated', 'duplicate-finance@example.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000012', 'd1650000-0000-4000-8000-000000000012',
   'authenticated', 'authenticated', 'duplicate-sales@example.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'd1650000-0000-4000-8000-000000000001', role = 'finance'
where id = 'd1650000-0000-4000-8000-000000000011';
update public.profiles set dealer_id = 'd1650000-0000-4000-8000-000000000001', role = 'sales'
where id = 'd1650000-0000-4000-8000-000000000012';
select set_config('autiva.bypass_profile_trigger', 'false', true);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into public.bank_accounts (id, dealer_id, name, currency, balance)
values
  ('d1650000-0000-4000-8000-000000000101', 'd1650000-0000-4000-8000-000000000001', 'Cuenta A', 'DOP', 125.00),
  ('d1650000-0000-4000-8000-000000000102', 'd1650000-0000-4000-8000-000000000002', 'Cuenta B', 'DOP', 0);
insert into public.transactions (id, dealer_id, bank_account_id, type, amount, currency, date, origin_type)
values ('d1650000-0000-4000-8000-000000000201', 'd1650000-0000-4000-8000-000000000001',
        'd1650000-0000-4000-8000-000000000101', 'income', 25, 'DOP', current_date, 'manual');
insert into public.bank_statement_imports (
  id, dealer_id, bank_account_id, file_name, file_sha256, currency, total_lines
) values
  ('d1650000-0000-4000-8000-000000000301', 'd1650000-0000-4000-8000-000000000001',
   'd1650000-0000-4000-8000-000000000101', 'duplicate-a.csv', repeat('a', 64), 'DOP', 2),
  ('d1650000-0000-4000-8000-000000000302', 'd1650000-0000-4000-8000-000000000002',
   'd1650000-0000-4000-8000-000000000102', 'duplicate-b.csv', repeat('b', 64), 'DOP', 1);
insert into public.bank_statement_lines (
  id, dealer_id, import_id, bank_account_id, line_no, posted_on, description,
  debit_cents, credit_cents, currency, line_fingerprint
) values
  ('d1650000-0000-4000-8000-000000000401', 'd1650000-0000-4000-8000-000000000001',
   'd1650000-0000-4000-8000-000000000301', 'd1650000-0000-4000-8000-000000000101',
   1, current_date, 'Keep', 0, 2500, 'DOP', 'duplicate-keep'),
  ('d1650000-0000-4000-8000-000000000402', 'd1650000-0000-4000-8000-000000000001',
   'd1650000-0000-4000-8000-000000000301', 'd1650000-0000-4000-8000-000000000101',
   2, current_date, 'Release', 0, 2500, 'DOP', 'duplicate-release'),
  ('d1650000-0000-4000-8000-000000000403', 'd1650000-0000-4000-8000-000000000002',
   'd1650000-0000-4000-8000-000000000302', 'd1650000-0000-4000-8000-000000000102',
   1, current_date, 'Other tenant', 0, 2500, 'DOP', 'duplicate-other');
-- Model rows left by the pre-guard behavior without changing any ledger data.
reset role;
alter table public.bank_statement_lines disable trigger bank_statement_lines_single_match;
update public.bank_statement_lines
set status = 'matched', matched_transaction_id = 'd1650000-0000-4000-8000-000000000201',
    matched_by = 'd1650000-0000-4000-8000-000000000011', matched_at = now()
where id in ('d1650000-0000-4000-8000-000000000401', 'd1650000-0000-4000-8000-000000000402');
alter table public.bank_statement_lines enable trigger bank_statement_lines_single_match;
reset role;

select ok(
  has_function_privilege('authenticated', 'public.resolve_duplicate_bank_statement_match(uuid,uuid)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.resolve_duplicate_bank_statement_match(uuid,uuid)', 'EXECUTE'),
  'only authenticated callers can execute the repair RPC'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1650000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select throws_ok(
  $$select public.resolve_duplicate_bank_statement_match(
    'd1650000-0000-4000-8000-000000000001', 'd1650000-0000-4000-8000-000000000401'
  )$$,
  '42501', 'Not authorized to resolve bank statement matches',
  'non-finance actors cannot repair a duplicate group'
);

select set_config('request.jwt.claims', '{"sub":"d1650000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select throws_ok(
  $$select public.resolve_duplicate_bank_statement_match(
    'd1650000-0000-4000-8000-000000000002', 'd1650000-0000-4000-8000-000000000403'
  )$$,
  '42501', 'Not authorized to resolve bank statement matches',
  'finance actor cannot repair a different dealer'
);
select set_config('autiva.test.bank_state_before', (
  select jsonb_build_object(
    'balance', b.balance,
    'amount', t.amount,
    'journal_entries', (
      select count(*) from public.journal_entries e
      where e.dealer_id = t.dealer_id and e.source_type = 'manual_transaction' and e.source_id = t.id
    ),
    'journal_lines', (
      select count(*) from public.journal_lines jl
      join public.journal_entries e on e.dealer_id = jl.dealer_id and e.id = jl.entry_id
      where e.dealer_id = t.dealer_id and e.source_type = 'manual_transaction' and e.source_id = t.id
    )
  )::text
  from public.bank_accounts b
  join public.transactions t on t.bank_account_id = b.id
  where b.id = 'd1650000-0000-4000-8000-000000000101'
    and t.id = 'd1650000-0000-4000-8000-000000000201'
), true);
select is(
  (current_setting('autiva.test.bank_state_before')::jsonb)->'balance',
  '150.00'::jsonb,
  'the transaction insert trigger has already added 25 to the opening 125 before the repair RPC'
);
select is(
  public.resolve_duplicate_bank_statement_match(
    'd1650000-0000-4000-8000-000000000001', 'd1650000-0000-4000-8000-000000000401'
  ),
  1,
  'finance actor keeps the explicitly selected link and releases the other match'
);
select is(
  (select status from public.bank_statement_lines where id = 'd1650000-0000-4000-8000-000000000401'),
  'matched',
  'the selected link remains matched'
);
select is(
  (select jsonb_build_object(
     'status', status, 'matched_transaction_id', matched_transaction_id,
     'matched_by', matched_by, 'matched_at', matched_at
   ) from public.bank_statement_lines where id = 'd1650000-0000-4000-8000-000000000402'),
  '{"status":"unmatched","matched_transaction_id":null,"matched_by":null,"matched_at":null}'::jsonb,
  'only the other duplicate line is returned to the reconcilable state'
);
select throws_ok(
  $$select public.resolve_duplicate_bank_statement_match(
    'd1650000-0000-4000-8000-000000000001', 'd1650000-0000-4000-8000-000000000401'
  )$$,
  '55000', 'The selected line is not part of a duplicate matched group',
  'repeating the repair fails closed after the group is resolved'
);
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(
  (select count(*)::int from public.audit_logs
   where dealer_id = 'd1650000-0000-4000-8000-000000000001'
     and actor_id = 'd1650000-0000-4000-8000-000000000011'
     and action = 'bank_statement_duplicate_match_resolved'
     and entity_id = 'd1650000-0000-4000-8000-000000000401'
     and meta->>'released_line_ids' = '["d1650000-0000-4000-8000-000000000402"]'),
  1,
  'audit records the verified actor, kept line, and changed line IDs'
);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1650000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select is(
  (select jsonb_build_object(
    'balance', b.balance,
    'amount', t.amount,
    'journal_entries', (
      select count(*) from public.journal_entries e
      where e.dealer_id = t.dealer_id and e.source_type = 'manual_transaction' and e.source_id = t.id
    ),
    'journal_lines', (
      select count(*) from public.journal_lines jl
      join public.journal_entries e on e.dealer_id = jl.dealer_id and e.id = jl.entry_id
      where e.dealer_id = t.dealer_id and e.source_type = 'manual_transaction' and e.source_id = t.id
    )
  )
  from public.bank_accounts b
  join public.transactions t on t.bank_account_id = b.id
  where b.id = 'd1650000-0000-4000-8000-000000000101'
    and t.id = 'd1650000-0000-4000-8000-000000000201'),
  current_setting('autiva.test.bank_state_before')::jsonb,
  'repair leaves the pre-RPC bank balance, transaction amount, and accounting entries unchanged'
);
select is(
  (select count(*)::int from public.bank_statement_lines
   where import_id = 'd1650000-0000-4000-8000-000000000301'),
  2,
  'repair preserves imported statement lines'
);

select * from finish();
rollback;
