create extension if not exists pgtap with schema extensions;

begin;
select plan(15);

insert into public.dealers (id, name, slug, status)
values ('e1800000-0000-4000-8000-000000000001', 'Bank Charge Dealer', 'bank-charge-dealer', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  'e1800000-0000-4000-8000-000000000011',
  'authenticated', 'authenticated', 'bank-charge@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Bank Charge Owner"}', now(), now()
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'e1800000-0000-4000-8000-000000000001', role = 'owner'
where id = 'e1800000-0000-4000-8000-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('e1800000-0000-4000-8000-000000000001', 1, 'active', 'Bank Charge Dealer', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('e1800000-0000-4000-8000-000000000051', 'e1800000-0000-4000-8000-000000000001', '110201', 'Banco DOP', 'asset'::public.accounting_account_type),
  ('e1800000-0000-4000-8000-000000000052', 'e1800000-0000-4000-8000-000000000001', '420101', 'Otros ingresos bancarios', 'income'::public.accounting_account_type),
  ('e1800000-0000-4000-8000-000000000053', 'e1800000-0000-4000-8000-000000000001', '610101', 'Comisión bancaria', 'expense'::public.accounting_account_type);

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on)
values (
  'e1800000-0000-4000-8000-000000000001',
  to_char(current_date, 'YYYY-MM'),
  date_trunc('month', current_date)::date,
  (date_trunc('month', current_date) + interval '1 month - 1 day')::date
);

insert into public.bank_accounts (id, dealer_id, name, currency, accounting_account_id, is_active)
values (
  'e1800000-0000-4000-8000-000000000101',
  'e1800000-0000-4000-8000-000000000001',
  'Banco Popular DOP',
  'DOP',
  'e1800000-0000-4000-8000-000000000051',
  true
);

insert into public.cash_boxes (id, dealer_id, name, currency, is_active, open_at)
values (
  'e1800000-0000-4000-8000-000000000102',
  'e1800000-0000-4000-8000-000000000001',
  'Caja General',
  'DOP',
  true,
  now()
);

insert into public.transaction_concepts (id, dealer_id, name, scope, direction, account_id, is_active)
values (
  'e1800000-0000-4000-8000-000000000151',
  'e1800000-0000-4000-8000-000000000001',
  'Interés / crédito bancario',
  'banco',
  'entrada',
  'e1800000-0000-4000-8000-000000000052',
  true
);

insert into public.bank_statement_imports (
  id, dealer_id, bank_account_id, file_name, file_sha256, currency, total_lines
) values (
  'e1800000-0000-4000-8000-000000000301',
  'e1800000-0000-4000-8000-000000000001',
  'e1800000-0000-4000-8000-000000000101',
  'extracto-cargos.csv',
  repeat('c', 64),
  'DOP',
  3
);

insert into public.bank_statement_lines (
  id, dealer_id, import_id, bank_account_id, line_no, posted_on, description, reference, debit_cents, credit_cents, currency, line_fingerprint
) values
  ('e1800000-0000-4000-8000-000000000401', 'e1800000-0000-4000-8000-000000000001',
   'e1800000-0000-4000-8000-000000000301', 'e1800000-0000-4000-8000-000000000101',
   1, current_date, 'Cargo comisión bancaria', 'REF-CHG-01', 15000, 0, 'DOP', 'bc-1'),
  ('e1800000-0000-4000-8000-000000000402', 'e1800000-0000-4000-8000-000000000001',
   'e1800000-0000-4000-8000-000000000301', 'e1800000-0000-4000-8000-000000000101',
   2, current_date, 'Crédito intereses', 'REF-CRD-01', 0, 25000, 'DOP', 'bc-2'),
  ('e1800000-0000-4000-8000-000000000403', 'e1800000-0000-4000-8000-000000000001',
   'e1800000-0000-4000-8000-000000000301', 'e1800000-0000-4000-8000-000000000101',
   3, current_date, 'Comisión de transferencia', 'REF-CHG-02', 4500, 0, 'DOP', 'bc-3');

-- 1-3: Constraints de document_kind y ncf
select throws_ok(
  $$insert into public.transactions (dealer_id, bank_account_id, type, document_kind, amount, currency, date, origin_type)
    values ('e1800000-0000-4000-8000-000000000001', 'e1800000-0000-4000-8000-000000000101', 'income', 'bank_charge', 50, 'DOP', current_date, 'manual')$$,
  '23514', null, 'bank_charge cannot be income'
);

select throws_ok(
  $$insert into public.transactions (dealer_id, cash_box_id, type, document_kind, amount, currency, date, origin_type)
    values ('e1800000-0000-4000-8000-000000000001', 'e1800000-0000-4000-8000-000000000102', 'expense', 'bank_charge', 50, 'DOP', current_date, 'manual')$$,
  '23514', null, 'bank_charge cannot target a cash box'
);

select throws_ok(
  $$insert into public.transactions (dealer_id, bank_account_id, type, document_kind, ncf, amount, currency, date, origin_type)
    values ('e1800000-0000-4000-8000-000000000001', 'e1800000-0000-4000-8000-000000000101', 'expense', 'bank_charge', 'BAD', 50, 'DOP', current_date, 'manual')$$,
  '23514', null, 'short ncf is rejected'
);

-- 4: Seguridad service_role
select set_config('request.jwt.claim.role', 'authenticated', true);
select throws_ok(
  $$select public.create_bank_charge_credit_from_line(
    'e1800000-0000-4000-8000-000000000001',
    'e1800000-0000-4000-8000-000000000011',
    'e1800000-0000-4000-8000-000000000401'
  )$$,
  '42501', null, 'authenticated caller cannot call create_bank_charge_credit_from_line'
);

-- 5-7: Cargo bancario desde línea de débito sin concepto
select set_config('request.jwt.claim.role', 'service_role', true);
select is(
  (public.create_bank_charge_credit_from_line(
    'e1800000-0000-4000-8000-000000000001',
    'e1800000-0000-4000-8000-000000000011',
    'e1800000-0000-4000-8000-000000000401',
    null,
    'Banco Popular',
    'B0100000001',
    null
  ))->>'document_kind',
  'bank_charge',
  'debit line creates bank_charge transaction'
);

select is(
  (select status || ':' || coalesce(ncf, '') from public.bank_statement_lines l
   join public.transactions t on t.id = l.matched_transaction_id
   where l.id = 'e1800000-0000-4000-8000-000000000401'),
  'matched:B0100000001',
  'debit line becomes matched and transaction stores ncf'
);

-- 8: No se puede reutilizar línea ya conciliada
select throws_ok(
  $$select public.create_bank_charge_credit_from_line(
    'e1800000-0000-4000-8000-000000000001',
    'e1800000-0000-4000-8000-000000000011',
    'e1800000-0000-4000-8000-000000000401'
  )$$,
  '23514', null, 'matched line cannot generate another bank document'
);

-- 9-10: Crédito bancario desde línea de crédito CON concepto con cuenta contable
select is(
  (public.create_bank_charge_credit_from_line(
    'e1800000-0000-4000-8000-000000000001',
    'e1800000-0000-4000-8000-000000000011',
    'e1800000-0000-4000-8000-000000000402',
    'e1800000-0000-4000-8000-000000000151',
    'Banco Popular',
    null,
    'Crédito por intereses mensuales'
  ))->>'posted',
  'true',
  'credit line with concept account posts journal entry'
);

select is(
  (select count(*)::int from public.journal_entries e
   join public.bank_statement_lines l on l.matched_transaction_id = e.source_id
   where l.id = 'e1800000-0000-4000-8000-000000000402'
     and e.source_type = 'manual_transaction'
     and e.status = 'posted'),
  1,
  'manual_transaction journal entry is posted for bank_credit'
);

-- 11-12: Primero deshacer la conciliación de la línea y luego anular el movimiento reversa el asiento
select lives_ok(
  $$select public.unmatch_bank_statement_line(
    'e1800000-0000-4000-8000-000000000001',
    'e1800000-0000-4000-8000-000000000011',
    'e1800000-0000-4000-8000-000000000402',
    'Liberar antes de anular'
  );
  select public.void_transaction_internal(
    'e1800000-0000-4000-8000-000000000001',
    'e1800000-0000-4000-8000-000000000011',
    (select id from public.transactions where dealer_id = 'e1800000-0000-4000-8000-000000000001' and document_kind = 'bank_credit' order by created_at desc limit 1),
    'Reverso por error de registro',
    false
  )$$,
  'unmatch + void_transaction_internal succeeds on posted bank_credit'
);

select is(
  (select status || ':' || coalesce(matched_transaction_id::text, 'none')
   from public.bank_statement_lines
   where id = 'e1800000-0000-4000-8000-000000000402'),
  'unmatched:none',
  'voiding transaction releases matched bank_statement_line back to unmatched'
);

select is(
  (select count(*)::int from public.journal_entries
   where dealer_id = 'e1800000-0000-4000-8000-000000000001'
     and reversal_of is not null),
  1,
  'reversal journal entry is created when voiding bank_credit'
);

-- Un cargo tipificado conserva origen, referencia, asiento y monto conciliado.
insert into public.bank_charge_type_accounts (dealer_id, charge_type, accounting_account_id)
values ('e1800000-0000-4000-8000-000000000001', 'bank_fee', 'e1800000-0000-4000-8000-000000000053');
insert into public.transactions (id, dealer_id, bank_account_id, type, document_kind, amount, currency, date, origin_type)
values (
  'e1800000-0000-4000-8000-000000000501',
  'e1800000-0000-4000-8000-000000000001',
  'e1800000-0000-4000-8000-000000000101',
  'expense', 'transfer', 100, 'DOP', current_date, 'manual'
);

select is(
  public.create_bank_charge_credit_from_line(
    'e1800000-0000-4000-8000-000000000001',
    'e1800000-0000-4000-8000-000000000011',
    'e1800000-0000-4000-8000-000000000403',
    p_bank_charge_type => 'bank_fee',
    p_linked_transaction_id => 'e1800000-0000-4000-8000-000000000501'
  )->>'posted', 'true',
  'typed bank charge posts to the configured account without a concept'
);

select is(
  (select t.bank_charge_type || ':' || t.reference || ':' || t.linked_transaction_id::text
   from public.bank_statement_lines l join public.transactions t on t.id = l.matched_transaction_id
   where l.id = 'e1800000-0000-4000-8000-000000000403'),
  'bank_fee:REF-CHG-02:e1800000-0000-4000-8000-000000000501',
  'charge retains type, statement reference and origin'
);

select is(
  (select m.matched_amount_cents::bigint from public.bank_statement_line_matches m
   join public.bank_statement_lines l on l.id = m.statement_line_id and l.matched_transaction_id = m.transaction_id
   where l.id = 'e1800000-0000-4000-8000-000000000403'),
  4500::bigint,
  'charge match records the reconciled amount'
);

select * from finish();
rollback;
