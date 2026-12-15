begin;
create extension if not exists pgtap with schema extensions;
select plan(67);

insert into public.dealers (id, name, slug, status)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'Finance movements', 'finance-movements', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000103', 'Other dealer', 'finance-movements-other', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
  'authenticated', 'authenticated', 'finance-movements@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Finance movements"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', role = 'finance'
where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102';

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 1, 'active', 'Finance movements', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000110', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', '101', 'Banco', 'asset'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000111', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', '102', 'Caja', 'asset'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000112', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', '501', 'Gastos', 'expense');
insert into public.accounting_accounts (id, dealer_id, code, name, type)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000113', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000103', '101', 'Banco otro dealer', 'asset');
insert into public.accounting_periods (dealer_id, name, starts_on, ends_on)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000101', '2026', '2026-01-01', '2026-12-31');
insert into public.bank_accounts (id, dealer_id, name, currency, accounting_account_id)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000120', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'Banco', 'DOP', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000110');
insert into public.bank_accounts (id, dealer_id, name, currency, accounting_account_id)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000123', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000103', 'Banco otro dealer', 'DOP', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000113');
insert into public.bank_accounts (id, dealer_id, name, currency, accounting_account_id)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000124', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'Banco USD', 'USD', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000110');
insert into public.bank_accounts (id, dealer_id, name, currency, accounting_account_id)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000125', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'Banco USD destino', 'USD', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000110');
insert into public.bank_accounts (id, dealer_id, name, currency)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000127', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'Banco sin cuenta', 'DOP');
insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, open_at, accounting_account_id, adjustment_account_id)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000121', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'Caja', 'DOP', 100, 100, now(), 'aaaaaaaa-aaaa-4aaa-8aaa-000000000111', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000112');
insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, open_at, accounting_account_id)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000122', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'Caja sin ajuste', 'DOP', 50, 50, now(), 'aaaaaaaa-aaaa-4aaa-8aaa-000000000111');
insert into public.transactions (id, dealer_id, bank_account_id, type, amount, currency, date, origin_type, counterparty_account_id)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000130', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000120', 'expense', 10, 'DOP', current_date, 'manual', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000112');
insert into public.transactions (
  id, dealer_id, bank_account_id, type, amount, currency, date, origin_type, counterparty_account_id, exchange_rate
) values (
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000135', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000124', 'expense', 10, 'USD', current_date, 'manual',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000112', null
), (
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000136', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000124', 'expense', 10, 'USD', current_date, 'manual',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000112', 58.5
), (
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000137', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000124', 'expense', 100000, 'USD', current_date, 'manual',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000112', null
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select throws_ok(
  $$select public.post_manual_transaction(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000136',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000112',
    0.0000001
  )$$,
  '23514', null, 'a positive rate rounded to zero is rejected after updating the row'
);
select is(
  (select exchange_rate from public.transactions where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000136'),
  58.5::numeric,
  'post-update validation failure restores the prior persisted rate'
);
select lives_ok(
  $$select public.post_manual_transaction(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000135',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000112',
    61.25
  )$$,
  'USD manual transaction posts with its rate atomically'
);
select is(
  (select exchange_rate from public.transactions where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000135'),
  61.25::numeric,
  'posting persists the supplied rate on the transaction'
);
select is(
  (select min(l.exchange_rate) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id
   where e.source_type = 'manual_transaction' and e.source_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000135'),
  61.25::numeric,
  'posted journal lines use the supplied rate'
);
select is(
  (select sum(l.base_debit) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id
   where e.source_type = 'manual_transaction' and e.source_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000135'
     and l.account_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000112'),
  612.50::numeric,
  'USD posting converts using the same persisted rate'
);
select lives_ok(
  $$select public.post_manual_transaction(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000135',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000111',
    70
  )$$,
  'three-argument retry with changed inputs remains idempotent'
);
select is(
  (select exchange_rate from public.transactions where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000135'),
  61.25::numeric,
  'an idempotent retry cannot overwrite the rate used by the posted entry'
);
select is(
  (select counterparty_account_id from public.transactions where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000135'),
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000112'::uuid,
  'the three-argument retry cannot overwrite the posted counterparty'
);
select is(
  (select count(*) from public.journal_entries
   where source_type = 'manual_transaction' and source_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000135'
     and reversal_of is null),
  1::bigint,
  'USD posting retries do not create a second journal entry'
);
select lives_ok(
  $$select public.post_manual_transaction(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000135',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000111'
  )$$,
  'two-argument retry remains idempotent'
);
select is(
  (select counterparty_account_id from public.transactions where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000135'),
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000112'::uuid,
  'the compatible two-argument retry cannot overwrite the posted counterparty'
);
select lives_ok(
  $$select public.post_manual_transaction(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000137',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000112',
    61.1234567
  )$$,
  'USD 100,000 posts with a rate having more than six decimals'
);
select is(
  (select exchange_rate from public.transactions where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000137'),
  61.123457::numeric,
  'the stored USD rate is rounded to six decimal places'
);
select is(
  (select sum(l.base_debit) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id
   where e.source_type = 'manual_transaction' and e.source_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000137'
     and l.account_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000112'),
  6112345.70::numeric,
  'the USD base amount uses the persisted six-decimal rate'
);
select is(
  (select min(l.exchange_rate) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id
   where e.source_type = 'manual_transaction' and e.source_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000137'),
  (select exchange_rate from public.transactions where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000137'),
  'journal line rate matches the persisted transaction rate'
);

select lives_ok(
  $$select public.post_manual_transaction('aaaaaaaa-aaaa-4aaa-8aaa-000000000130', null)$$,
  'manual transaction posts'
);
select lives_ok(
  $$select public.post_manual_transaction('aaaaaaaa-aaaa-4aaa-8aaa-000000000130', null)$$,
  'manual transaction posting is idempotent'
);
select is(
  (select count(*) from public.journal_entries where source_type = 'manual_transaction' and source_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000130' and status = 'posted'),
  1::bigint,
  'exactly one posted entry exists'
);
select is(
  (select sum(l.credit) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id
   where e.source_type = 'manual_transaction' and e.source_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000130'
     and l.account_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000110'),
  10::numeric,
  'expense credits the selected bank accounting account'
);
select is(
  (select sum(l.debit) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id
   where e.source_type = 'manual_transaction' and e.source_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000130'
     and l.account_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000112'),
  10::numeric,
  'expense debits its counterparty account'
);
reset role;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000102","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102', true);
set local role authenticated;
select throws_ok(
  $$select public.reverse_journal_entry(
    (select id from public.journal_entries
     where source_type = 'manual_transaction' and source_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000130'
       and reversal_of is null),
    current_date, 'Anulacion fuera de Finanzas'
  )$$,
  '42501', null, 'a finance movement cannot be reversed outside the atomic finance flow'
);
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select lives_ok(
  $$select public.void_transaction(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000130', 'motivo válido'
  )$$,
  'manual transaction voids via reversal-capable function'
);
select is(
   (select count(*) from public.journal_entries where reversal_of = (
     select id from public.journal_entries where source_type = 'manual_transaction' and source_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000130' and reversal_of is null
   )),
  1::bigint,
  'voiding a manual transaction reverses its journal entry'
);
select is(
  (select count(*) from public.transactions where origin_type = 'manual' and record_status = 'voided'),
  1::bigint,
  'manual transaction is voided'
);
insert into public.transactions (
  id, dealer_id, bank_account_id, type, amount, currency, date, origin_type
) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000134', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000103',
   'aaaaaaaa-aaaa-4aaa-8aaa-000000000123', 'income', 2, 'DOP', current_date, 'manual'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000131', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101',
   'aaaaaaaa-aaaa-4aaa-8aaa-000000000120', 'income', 2, 'DOP', current_date, 'automatic'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000132', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101',
   'aaaaaaaa-aaaa-4aaa-8aaa-000000000120', 'income', 2, 'DOP', current_date, 'transfer_leg');
select throws_ok(
  $$select public.void_transaction(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000134', 'otro dealer'
  )$$,
  'P0002', null, 'a transaction from another dealer cannot be voided'
);
select throws_ok(
  $$select public.void_transaction(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000131', 'bloqueo automatico'
  )$$,
  '23514', null, 'automatic transactions cannot be voided manually'
);
select throws_ok(
  $$select public.void_transaction(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000132', 'bloqueo transferencia'
  )$$,
  '23514', null, 'transfer legs cannot be voided individually'
);
select lives_ok(
  $$select public.transfer_funds(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
    null, 'aaaaaaaa-aaaa-4aaa-8aaa-000000000121',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000120', null, 5, current_date, 'Caja a banco', null
  )$$,
  'cash to bank transfer succeeds'
);
select is(
  (select count(*) from public.journal_entries e
   where e.source_type = 'transaction_transfer'
     and e.source_id = (select transfer_group_id from public.transactions
                        where category = 'Transferencia' and transfer_group_id is not null limit 1)
     and e.status = 'posted' and e.reversal_of is null),
  1::bigint,
  'cash to bank transfer creates one posted journal entry'
);
reset role;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-000000000102","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102', true);
set local role authenticated;
select throws_ok(
  $$select public.reverse_journal_entry(
    (select id from public.journal_entries
     where source_type = 'transaction_transfer' and reversal_of is null and status = 'posted'
     limit 1),
    current_date, 'Reverso fuera de Finanzas'
  )$$,
  '42501', null, 'a transfer entry cannot be reversed outside the atomic finance flow'
);
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select throws_ok(
  $$select public.void_transaction(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
    (select id from public.transactions where transfer_group_id is not null limit 1), 'una por una'
  )$$,
  '23514', null, 'transfer legs can only be voided as a group'
);
select lives_ok(
  $$select public.void_transfer(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
    (select transfer_group_id from public.transactions where transfer_group_id is not null limit 1),
    'reversion completa'
  )$$,
  'void transfer reverses both legs and its entry'
);
select is(
  (select count(*) from public.transactions where transfer_group_id is not null and record_status = 'voided'),
  2::bigint,
  'void transfer voids both legs'
);
select is(
  (select count(*) from public.journal_entries e
   where e.source_type = 'transaction_transfer' and e.reversal_of is not null),
  1::bigint,
  'void transfer creates one journal reversal'
);
select lives_ok(
  $$select public.void_transfer(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
    (select transfer_group_id from public.transactions where transfer_group_id is not null limit 1),
    'repetir anulacion'
  )$$,
  'void transfer is idempotent'
);
select throws_ok(
  $$select public.transfer_funds(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000124', null,
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000125', null, 5, current_date, 'USD sin tasa', null
  )$$,
  '23514', null, 'USD transfer without rate asks for an exchange rate'
);
select lives_ok(
  $$select public.transfer_funds(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000124', null,
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000125', null, 5, current_date, 'USD con tasa', 60
  )$$,
  'USD transfer with exchange rate succeeds'
);
insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, open_at, accounting_account_id)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000128', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'Caja petty', 'DOP', 100, 100, now(), 'aaaaaaaa-aaaa-4aaa-8aaa-000000000111');
select public.configure_petty_cash_box(
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000128', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000102', 500, 100, 200, true
);
select throws_ok(
  $$select public.transfer_funds(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000120', null,
    null, 'aaaaaaaa-aaaa-4aaa-8aaa-000000000128', 5, current_date, 'Banco hacia petty', null
  )$$,
  '23514', null, 'manual bank-to-petty transfer is rejected'
);
select throws_ok(
  $$select public.transfer_funds(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
    null, 'aaaaaaaa-aaaa-4aaa-8aaa-000000000128',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000120', null, 5, current_date, 'Petty hacia banco', null
  )$$,
  '23514', null, 'manual petty-to-bank transfer is rejected'
);
select throws_ok(
  $$insert into public.transactions (
    id, dealer_id, cash_box_id, type, amount, currency, date, origin_type
  ) values (
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000139', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000128', 'expense', 5, 'DOP', current_date, 'manual'
  )$$,
  '23514', null, 'manual petty movement is rejected before it can persist without an accounting counterpart'
);
select throws_ok(
  $$insert into public.transactions (
    id, dealer_id, cash_box_id, type, amount, currency, date, origin_type
  ) values (
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000140', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000128', 'income', 5, 'DOP', current_date, 'automatic'
  )$$,
  '23514', null, 'direct petty movement cannot bypass the boundary by copying an authorized-looking origin type'
);
select ok(
  (
    select not has_function_privilege('service_role', function_row.oid, 'execute')
    from pg_catalog.pg_proc function_row
    join pg_catalog.pg_namespace schema_row on schema_row.oid = function_row.pronamespace
    where schema_row.nspname = 'private'
      and function_row.proname = 'authorize_petty_cash_transaction'
      and function_row.pronargs = 3
  ),
  'service_role cannot mint petty transaction authorization outside the SECURITY DEFINER business RPCs'
);
update public.cash_boxes
set adjustment_account_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000112'
where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000128';
select lives_ok(
  $$select public.close_cash_box(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000128', 99, 'Arqueo caja petty'
  )$$,
  'the authorized petty cash count flow can insert and post its audit adjustment'
);
select is(
  (select count(*) from public.transactions
   where id in (
     select source_id from public.journal_entries
     where source_type = 'manual_transaction' and status = 'posted'
   ) and cash_box_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000128'
     and origin_type = 'audit_adjustment'),
  1::bigint,
  'authorized petty cash audit adjustment remains linked to its posted journal entry'
);
select is(
  (select min(l.exchange_rate) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id
   where e.source_type = 'transaction_transfer' and e.source_id = (
     select transfer_group_id from public.transactions where note = 'USD con tasa' limit 1
   )),
  60::numeric,
  'USD transfer stores exchange rate on journal lines'
);
select throws_ok(
  $$select public.transfer_funds(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000127', null,
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000120', null, 5, current_date, 'sin cuenta', null
  )$$,
  '23514', null, 'transfer rejects an endpoint without an accounting account or transfer rule'
);
select is(
  (select count(*) from public.transactions where note = 'sin cuenta'),
  0::bigint,
  'rejected transfer creates no movement legs'
);
select is(
  (select count(*) from public.journal_entries where source_type = 'transaction_transfer'
    and source_id in (select transfer_group_id from public.transactions where note = 'sin cuenta')),
  0::bigint,
  'rejected transfer creates no journal entry'
);
select throws_ok(
  $$select public.transfer_funds(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000103', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000123', null,
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000123', null, 5, current_date, 'otro dealer', null
  )$$,
  '42501', null, 'transfer rejects an actor from another dealer'
);
select ok(
  not has_function_privilege('authenticated', 'public.transfer_funds(uuid, uuid, uuid, uuid, uuid, uuid, numeric, date, text, numeric)', 'execute'),
  'authenticated cannot call transfer_funds directly'
);
insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, open_at, accounting_account_id, adjustment_account_id)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000126', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'Caja periodo abierto', 'DOP', 100, 100, now(), 'aaaaaaaa-aaaa-4aaa-8aaa-000000000111', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000112');
select lives_ok(
  $$select public.close_cash_box(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000126', 97, 'Faltante en periodo abierto'
  )$$,
  'cash count with adjustment account in open period closes successfully'
);
select is(
  (select count(*) from public.transactions t join public.journal_entries e
    on e.source_type = 'manual_transaction' and e.source_id = t.id and e.status = 'posted'
   where t.cash_box_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000126'
     and t.origin_type = 'audit_adjustment' and t.type = 'expense' and t.amount = 3),
  1::bigint,
  'cash count in open period creates an adjustment movement and posts its journal entry'
);
select is(
  (select sum(l.debit) from public.journal_lines l join public.journal_entries e on e.id = l.entry_id
   where e.source_type = 'manual_transaction'
     and e.source_id = (select id from public.transactions
                        where cash_box_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000126' and origin_type = 'audit_adjustment')
     and l.account_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000112'),
  3::numeric,
  'cash count shortage debits the configured adjustment account'
);
select throws_ok(
  $$select public.close_cash_box(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000126', 97, 'Faltante en periodo abierto'
  )$$,
  '23514', 'La caja no está abierta o está inactiva', 'replaying a confirmed close is rejected by the closed-box state guard'
);
select is(
  (select count(*) from public.cash_box_audits where cash_box_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000126'),
  1::bigint,
  'close retry leaves exactly one cash audit'
);
select is(
  (select count(*) from public.transactions t
   where t.cash_box_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000126' and t.origin_type = 'audit_adjustment'),
  1::bigint,
  'close retry leaves exactly one adjustment movement'
);
select is(
  (select count(*) from public.journal_entries e join public.transactions t
    on e.source_type = 'manual_transaction' and e.source_id = t.id
   where t.cash_box_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000126'
     and t.origin_type = 'audit_adjustment' and e.status = 'posted'),
  1::bigint,
  'close retry leaves exactly one posted adjustment entry'
);
update public.accounting_periods set status = 'closed' where dealer_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000101';
select lives_ok(
  $$select public.close_cash_box(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000121', 95, 'Faltante con cuenta'
  )$$,
  'cash count with adjustment account closes successfully'
);
select is(
  (select count(*) from public.transactions t
   where t.cash_box_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000121'
     and t.origin_type = 'audit_adjustment'
     and not exists (select 1 from public.journal_entries e where e.source_type = 'manual_transaction' and e.source_id = t.id)),
  1::bigint,
  'cash adjustment in closed period remains unposted'
);
select is(
  (select count(*) from public.transactions t
    where t.cash_box_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000121'
      and t.origin_type = 'audit_adjustment' and t.type = 'expense' and t.amount = 5),
  1::bigint,
  'cash count shortage creates an adjustment movement'
);
select lives_ok(
  $$select public.close_cash_box(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000101', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000102',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000122', 47, 'Faltante sin cuenta'
  )$$,
  'cash count without adjustment account closes successfully'
);
select is(
  (select count(*) from public.transactions t join public.journal_entries e
    on e.source_type = 'manual_transaction' and e.source_id = t.id and e.status = 'posted'
   where t.cash_box_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000122'
     and t.origin_type = 'audit_adjustment'),
  0::bigint,
  'cash count without adjustment account remains unposted'
);
select ok(
  not has_function_privilege('authenticated', 'public.post_manual_transaction(uuid, uuid)', 'execute'),
  'authenticated users cannot post manual entries directly'
);
select ok(
  not has_function_privilege('authenticated', 'public.post_manual_transaction(uuid, uuid, numeric)', 'execute'),
  'authenticated users cannot execute the atomic USD posting RPC'
);
select ok(
  has_column_privilege('authenticated', 'public.cash_boxes', 'accounting_account_id', 'UPDATE')
    and has_column_privilege('authenticated', 'public.cash_boxes', 'adjustment_account_id', 'UPDATE')
    and not has_table_privilege('authenticated', 'public.cash_boxes', 'UPDATE')
    and not has_column_privilege('authenticated', 'public.cash_boxes', 'balance', 'UPDATE')
    and has_column_privilege('authenticated', 'public.bank_accounts', 'accounting_account_id', 'UPDATE'),
  'authenticated may update only the explicitly granted cash box accounting columns; bank account retains existing broad update grant'
);
select is(
  has_table_privilege('authenticated', 'public.transactions', 'UPDATE'),
  false,
  'authenticated users cannot update transactions directly'
);

select * from finish();
rollback;
