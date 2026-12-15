create extension if not exists pgtap with schema extensions;

begin;
select plan(17);

insert into public.dealers (id, name, slug, status)
values
  ('f1777777-7777-4777-8777-000000000001', 'Close requirements A', 'close-requirements-a', 'active'),
  ('f1777777-7777-4777-8777-000000000002', 'Close requirements B', 'close-requirements-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f1777777-7777-4777-8777-000000000011',
   'authenticated', 'authenticated', 'close-finance-a@example.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}',
   '{"full_name":"Close Finance A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f1777777-7777-4777-8777-000000000012',
   'authenticated', 'authenticated', 'close-sales-a@example.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}',
   '{"full_name":"Close Sales A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f1777777-7777-4777-8777-000000000013',
   'authenticated', 'authenticated', 'close-finance-b@example.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}',
   '{"full_name":"Close Finance B"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000',
   'f1777777-7777-4777-8777-000000000014',
   'authenticated', 'authenticated', 'close-finance-no-dealer@example.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}',
   '{"full_name":"Close Finance Without Dealer"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f1777777-7777-4777-8777-000000000001', role = 'finance'
where id = 'f1777777-7777-4777-8777-000000000011';
update public.profiles set dealer_id = 'f1777777-7777-4777-8777-000000000001', role = 'sales'
where id = 'f1777777-7777-4777-8777-000000000012';
update public.profiles set dealer_id = 'f1777777-7777-4777-8777-000000000002', role = 'finance'
where id = 'f1777777-7777-4777-8777-000000000013';
update public.profiles set role = 'finance'
where id = 'f1777777-7777-4777-8777-000000000014';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name,
   effective_from, approved_at, approved_by, approver_name, approver_function, evidence_reference)
values
  ('f1777777-7777-4777-8777-000000000001', 1, 'active', 'Close requirements A', '000000001',
   'niif_pymes', 'NIIF para Pymes', current_date, now(), 'f1777777-7777-4777-8777-000000000011',
   'Finance A', 'Finance', 'test fixture'),
  ('f1777777-7777-4777-8777-000000000002', 1, 'active', 'Close requirements B', '000000002',
   'niif_pymes', 'NIIF para Pymes', current_date, now(), 'f1777777-7777-4777-8777-000000000013',
   'Finance B', 'Finance', 'test fixture');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('f1777777-7777-4777-8777-000000000101', 'f1777777-7777-4777-8777-000000000001', '1100', 'CxC', 'asset'),
  ('f1777777-7777-4777-8777-000000000102', 'f1777777-7777-4777-8777-000000000001', '2100', 'CxP', 'liability'),
  ('f1777777-7777-4777-8777-000000000103', 'f1777777-7777-4777-8777-000000000001', '1110', 'Caja', 'asset'),
  ('f1777777-7777-4777-8777-000000000104', 'f1777777-7777-4777-8777-000000000001', '1120', 'Banco', 'asset'),
  ('f1777777-7777-4777-8777-000000000105', 'f1777777-7777-4777-8777-000000000001', '1200', 'Inventario', 'asset'),
  ('f1777777-7777-4777-8777-000000000106', 'f1777777-7777-4777-8777-000000000001', '3000', 'Capital', 'equity');

insert into public.accounting_periods (id, dealer_id, name, starts_on, ends_on, status)
values
  ('f1777777-7777-4777-8777-000000000201', 'f1777777-7777-4777-8777-000000000001', 'Enero 2026', '2026-01-01', '2026-01-31', 'open'),
  ('f1777777-7777-4777-8777-000000000202', 'f1777777-7777-4777-8777-000000000001', 'Febrero 2026', '2026-02-01', '2026-02-28', 'open'),
  ('f1777777-7777-4777-8777-000000000203', 'f1777777-7777-4777-8777-000000000002', 'Enero 2026', '2026-01-01', '2026-01-31', 'open');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
values
  ('f1777777-7777-4777-8777-000000000001', 'sale_credit', 'accounts_receivable', 'f1777777-7777-4777-8777-000000000101'),
  ('f1777777-7777-4777-8777-000000000001', 'purchase_credit', 'accounts_payable', 'f1777777-7777-4777-8777-000000000102'),
  ('f1777777-7777-4777-8777-000000000001', 'transfer', 'cash', 'f1777777-7777-4777-8777-000000000103'),
  ('f1777777-7777-4777-8777-000000000001', 'transfer', 'bank', 'f1777777-7777-4777-8777-000000000104'),
  ('f1777777-7777-4777-8777-000000000001', 'purchase_credit', 'inventory', 'f1777777-7777-4777-8777-000000000105');

insert into public.journal_entries (id, dealer_id, entry_date, description, status)
values
  ('f1777777-7777-4777-8777-000000000301', 'f1777777-7777-4777-8777-000000000001', '2026-01-10', 'AR control', 'draft'),
  ('f1777777-7777-4777-8777-000000000302', 'f1777777-7777-4777-8777-000000000001', '2026-01-15', 'AR reversal source', 'draft'),
  ('f1777777-7777-4777-8777-000000000304', 'f1777777-7777-4777-8777-000000000001', '2026-01-16', 'AP control', 'draft'),
  ('f1777777-7777-4777-8777-000000000305', 'f1777777-7777-4777-8777-000000000001', '2026-01-17', 'Cash control', 'draft'),
  ('f1777777-7777-4777-8777-000000000306', 'f1777777-7777-4777-8777-000000000001', '2026-01-18', 'Bank control', 'draft'),
  ('f1777777-7777-4777-8777-000000000307', 'f1777777-7777-4777-8777-000000000001', '2026-01-19', 'Inventory control', 'draft'),
  ('f1777777-7777-4777-8777-000000000308', 'f1777777-7777-4777-8777-000000000001', '2026-02-10', 'After January cut', 'draft');

insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, base_debit, base_credit)
values
  ('f1777777-7777-4777-8777-000000000001', 'f1777777-7777-4777-8777-000000000301', 'f1777777-7777-4777-8777-000000000101', 100, 0, 100, 0),
  ('f1777777-7777-4777-8777-000000000001', 'f1777777-7777-4777-8777-000000000301', 'f1777777-7777-4777-8777-000000000106', 0, 100, 0, 100),
  ('f1777777-7777-4777-8777-000000000001', 'f1777777-7777-4777-8777-000000000302', 'f1777777-7777-4777-8777-000000000101', 5, 0, 5, 0),
  ('f1777777-7777-4777-8777-000000000001', 'f1777777-7777-4777-8777-000000000302', 'f1777777-7777-4777-8777-000000000106', 0, 5, 0, 5),
  ('f1777777-7777-4777-8777-000000000001', 'f1777777-7777-4777-8777-000000000304', 'f1777777-7777-4777-8777-000000000106', 50, 0, 50, 0),
  ('f1777777-7777-4777-8777-000000000001', 'f1777777-7777-4777-8777-000000000304', 'f1777777-7777-4777-8777-000000000102', 0, 50, 0, 50),
  ('f1777777-7777-4777-8777-000000000001', 'f1777777-7777-4777-8777-000000000305', 'f1777777-7777-4777-8777-000000000103', 20, 0, 20, 0),
  ('f1777777-7777-4777-8777-000000000001', 'f1777777-7777-4777-8777-000000000305', 'f1777777-7777-4777-8777-000000000106', 0, 20, 0, 20),
  ('f1777777-7777-4777-8777-000000000001', 'f1777777-7777-4777-8777-000000000306', 'f1777777-7777-4777-8777-000000000104', 30, 0, 30, 0),
  ('f1777777-7777-4777-8777-000000000001', 'f1777777-7777-4777-8777-000000000306', 'f1777777-7777-4777-8777-000000000106', 0, 30, 0, 30),
  ('f1777777-7777-4777-8777-000000000001', 'f1777777-7777-4777-8777-000000000307', 'f1777777-7777-4777-8777-000000000105', 40, 0, 40, 0),
  ('f1777777-7777-4777-8777-000000000001', 'f1777777-7777-4777-8777-000000000307', 'f1777777-7777-4777-8777-000000000106', 0, 40, 0, 40),
  ('f1777777-7777-4777-8777-000000000001', 'f1777777-7777-4777-8777-000000000308', 'f1777777-7777-4777-8777-000000000103', 7, 0, 7, 0),
  ('f1777777-7777-4777-8777-000000000001', 'f1777777-7777-4777-8777-000000000308', 'f1777777-7777-4777-8777-000000000106', 0, 7, 0, 7);

update public.journal_entries
set status = 'posted', posted_at = now()
where dealer_id = 'f1777777-7777-4777-8777-000000000001'
  and id in (
    'f1777777-7777-4777-8777-000000000301',
    'f1777777-7777-4777-8777-000000000302',
    'f1777777-7777-4777-8777-000000000304',
    'f1777777-7777-4777-8777-000000000305',
    'f1777777-7777-4777-8777-000000000306',
    'f1777777-7777-4777-8777-000000000307',
    'f1777777-7777-4777-8777-000000000308'
  );

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.reverse_journal_entry(
  'f1777777-7777-4777-8777-000000000302', '2026-01-20', 'Reversal fixture'
);

select public.import_accounting_auxiliaries(
  'f1777777-7777-4777-8777-000000000001', null, 'f1777777-7777-4777-8777-000000000201', '2026-01-31',
  '[
    {"role":"accounts_receivable","reference":"AR-1","amount":"100","currency":"DOP","exchange_rate":null},
    {"role":"accounts_payable","reference":"AP-1","amount":"50","currency":"DOP","exchange_rate":null},
    {"role":"cash","reference":"CASH-1","amount":"20","currency":"DOP","exchange_rate":null},
    {"role":"bank","reference":"BANK-1","amount":"30","currency":"DOP","exchange_rate":null},
    {"role":"inventory","reference":"INV-1","amount":"40","currency":"DOP","exchange_rate":null}
  ]'::jsonb,
  'close-requirements-jan-v1'
);
select public.import_accounting_auxiliaries(
  'f1777777-7777-4777-8777-000000000001', null, 'f1777777-7777-4777-8777-000000000201', '2026-01-31',
  '[
    {"role":"accounts_receivable","reference":"AR-2","amount":"100","currency":"DOP","exchange_rate":null},
    {"role":"accounts_payable","reference":"AP-2","amount":"50","currency":"DOP","exchange_rate":null},
    {"role":"cash","reference":"CASH-2","amount":"20","currency":"DOP","exchange_rate":null},
    {"role":"bank","reference":"BANK-2","amount":"30","currency":"DOP","exchange_rate":null},
    {"role":"inventory","reference":"INV-2","amount":"41","currency":"DOP","exchange_rate":null}
  ]'::jsonb,
  'close-requirements-jan-v2'
);
select public.import_accounting_auxiliaries(
  'f1777777-7777-4777-8777-000000000001', null, 'f1777777-7777-4777-8777-000000000202', '2026-02-28',
  '[
    {"role":"accounts_receivable","reference":"AR-3","amount":"100","currency":"DOP","exchange_rate":null},
    {"role":"accounts_payable","reference":"AP-3","amount":"50","currency":"DOP","exchange_rate":null},
    {"role":"cash","reference":"CASH-3","amount":"27","currency":"DOP","exchange_rate":null},
    {"role":"bank","reference":"BANK-3","amount":"30","currency":"DOP","exchange_rate":null},
    {"role":"inventory","reference":"INV-3","amount":"40","currency":"DOP","exchange_rate":null}
  ]'::jsonb,
  'close-requirements-feb-v1'
);

insert into public.accounting_event_outbox
  (dealer_id, event_type, source_type, source_id, entry_date, description, amounts, status, currency)
values
  ('f1777777-7777-4777-8777-000000000001', 'test_event', 'close_requirements_test',
   'f1777777-7777-4777-8777-000000000301', '2026-02-10', 'Terminal test event', '{}', 'superseded', 'DOP');

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"f1777777-7777-4777-8777-000000000011","role":"authenticated"}',
  true
);
select set_config('request.jwt.claim.sub', 'f1777777-7777-4777-8777-000000000011', true);

select ok(
  (select count(distinct p.oid) = 1
     and bool_and(not has_function_privilege(r.role_name::name, p.oid, 'EXECUTE'))
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   cross join (values ('anon'), ('authenticated'), ('service_role')) r(role_name)
   where n.nspname = 'private'
     and p.proname = 'accounting_period_close_requirements'
     and p.pronargs = 1
     and p.proargtypes[0] = 'uuid'::regtype::oid),
  'authenticated users cannot access the private evaluator (ACL checked by OID)'
);
select is(
  (select array_agg(r->>'id' order by r->>'id')
   from jsonb_array_elements(public.preview_accounting_period_close('f1777777-7777-4777-8777-000000000202')->'requirements') r),
  array[
    'auxiliary:accounts_payable',
    'auxiliary:accounts_receivable',
    'auxiliary:bank',
    'auxiliary:cash',
    'auxiliary:inventory',
    'profile_active'
  ]::text[],
  'monthly preview always returns the five auxiliary roles and separate active-profile requirement'
);
select is(
  public.preview_accounting_period_close('f1777777-7777-4777-8777-000000000202')->>'period_id',
  'f1777777-7777-4777-8777-000000000202',
  'finance can preview its own period'
);
select is(
  (select array_agg(r->>'status' order by r->>'id')
   from jsonb_array_elements(public.preview_accounting_period_close('f1777777-7777-4777-8777-000000000202')->'requirements') r),
  array_fill('satisfied'::text, array[6]),
  'posted/reversed ledger balances including AP sign and post-cutoff movement reconcile for February'
);
select is(
  public.preview_accounting_period_close('f1777777-7777-4777-8777-000000000202')->>'can_close',
  'true',
  'a superseded event is terminal and does not block the matching February period'
);
select lives_ok(
  $$select public.close_accounting_period('f1777777-7777-4777-8777-000000000202', 'Close preview parity')$$,
  'the effective monthly close accepts the period whose preview passes'
);
select is(
  (select status from public.accounting_periods where id = 'f1777777-7777-4777-8777-000000000202'),
  'closed',
  'the successful close was persisted'
);
select is(
  public.preview_accounting_period_close('f1777777-7777-4777-8777-000000000201')->>'can_close',
  'false',
  'the latest January version blocks despite the earlier matching snapshot'
);
select is(
  (select r->>'status'
   from jsonb_array_elements(public.preview_accounting_period_close('f1777777-7777-4777-8777-000000000201')->'requirements') r
   where r->>'id' = 'auxiliary:inventory'),
  'blocking',
  'the latest inventory mismatch is identified as a blocker'
);
select is(
  (select r->>'status'
   from jsonb_array_elements(public.preview_accounting_period_close('f1777777-7777-4777-8777-000000000201')->'requirements') r
   where r->>'id' = 'auxiliary:cash'),
  'satisfied',
  'the January preview excludes the cash movement dated after its ends_on'
);
select throws_ok(
  $$select public.close_accounting_period('f1777777-7777-4777-8777-000000000201', 'Mismatch parity')$$,
  '23514', null,
  'the effective monthly close rejects the period whose preview blocks'
);
select is(
  (select status from public.accounting_periods where id = 'f1777777-7777-4777-8777-000000000201'),
  'open',
  'the rejected close leaves January open'
);
select set_config(
  'request.jwt.claims',
  '{"sub":"f1777777-7777-4777-8777-000000000012","role":"authenticated"}',
  true
);
select set_config('request.jwt.claim.sub', 'f1777777-7777-4777-8777-000000000012', true);
select throws_ok(
  $$select public.preview_accounting_period_close('f1777777-7777-4777-8777-000000000201')$$,
  '42501', null,
  'a dealer user without finance close authority is denied'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"f1777777-7777-4777-8777-000000000014","role":"authenticated"}',
  true
);
select set_config('request.jwt.claim.sub', 'f1777777-7777-4777-8777-000000000014', true);
select throws_ok(
  $$select public.preview_accounting_period_close('f1777777-7777-4777-8777-000000000201')$$,
  '42501', null,
  'a finance role without a dealer is denied'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"f1777777-7777-4777-8777-000000000011","role":"authenticated"}',
  true
);
select set_config('request.jwt.claim.sub', 'f1777777-7777-4777-8777-000000000011', true);
select throws_ok(
  $$select public.preview_accounting_period_close('f1777777-7777-4777-8777-000000000203')$$,
  '42501', null,
  'dealer A finance cannot preview dealer B periods'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"f1777777-7777-4777-8777-000000000013","role":"authenticated"}',
  true
);
select set_config('request.jwt.claim.sub', 'f1777777-7777-4777-8777-000000000013', true);
select is(
  public.preview_accounting_period_close('f1777777-7777-4777-8777-000000000203')->>'period_id',
  'f1777777-7777-4777-8777-000000000203',
  'dealer B finance can preview its own period without seeing dealer A data'
);
select throws_ok(
  $$select public.preview_accounting_period_close('f1777777-7777-4777-8777-000000000201')$$,
  '42501', null,
  'dealer B finance cannot preview dealer A periods'
);

reset role;
select * from finish();
rollback;
