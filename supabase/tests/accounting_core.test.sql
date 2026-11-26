create extension if not exists pgtap with schema extensions;

begin;
select plan(36);

insert into public.dealers (id, name, slug, status)
values
  ('e6111111-1111-4111-8111-000000000001', 'Accounting A', 'accounting-a', 'active'),
  ('e6222222-2222-4222-8222-000000000002', 'Accounting B', 'accounting-b', 'active');

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values
  ('e6111111-1111-4111-8111-000000000001', 1, 'active', 'Accounting A', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test'),
  ('e6222222-2222-4222-8222-000000000002', 1, 'active', 'Accounting B', '000000002', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  'e6111111-1111-4111-8111-000000000901',
  'authenticated', 'authenticated', 'accounting-sales@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Accounting Sales"}', now(), now()
), (
  '00000000-0000-0000-0000-000000000000',
  'e6111111-1111-4111-8111-000000000902',
  'authenticated', 'authenticated', 'accounting-finance@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Accounting Finance"}', now(), now()
), (
  '00000000-0000-0000-0000-000000000000',
  'e6111111-1111-4111-8111-000000000903',
  'authenticated', 'authenticated', 'accounting-viewer@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Accounting Viewer"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'e6111111-1111-4111-8111-000000000001', role = 'sales'
where id = 'e6111111-1111-4111-8111-000000000901';
update public.profiles
set dealer_id = 'e6111111-1111-4111-8111-000000000001', role = 'finance'
where id = 'e6111111-1111-4111-8111-000000000902';
update public.profiles
set dealer_id = 'e6111111-1111-4111-8111-000000000001', role = 'viewer'
where id = 'e6111111-1111-4111-8111-000000000903';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('e6111111-1111-4111-8111-000000000101', 'e6111111-1111-4111-8111-000000000001', '1100', 'Caja', 'asset'),
  ('e6111111-1111-4111-8111-000000000102', 'e6111111-1111-4111-8111-000000000001', '4100', 'Ingresos', 'income'),
  ('e6111111-1111-4111-8111-000000000103', 'e6111111-1111-4111-8111-000000000001', '1199', 'Cuenta inactiva', 'asset'),
  ('e6111111-1111-4111-8111-000000000104', 'e6111111-1111-4111-8111-000000000001', '2000', 'Pasivos', 'liability'),
  ('e6111111-1111-4111-8111-000000000105', 'e6111111-1111-4111-8111-000000000001', '2100', 'Cuentas por pagar', 'liability'),
  ('e6111111-1111-4111-8111-000000000106', 'e6111111-1111-4111-8111-000000000001', '3000', 'Patrimonio A', 'equity'),
  ('e6111111-1111-4111-8111-000000000107', 'e6111111-1111-4111-8111-000000000001', '3001', 'Patrimonio B', 'equity'),
  ('e6222222-2222-4222-8222-000000000101', 'e6222222-2222-4222-8222-000000000002', '1100', 'Caja B', 'asset');

update public.accounting_accounts set is_active = false
where id = 'e6111111-1111-4111-8111-000000000103';
update public.accounting_accounts set parent_id = 'e6111111-1111-4111-8111-000000000104'
where id = 'e6111111-1111-4111-8111-000000000105';

insert into public.accounting_periods (id, dealer_id, name, starts_on, ends_on, status)
values
  ('e6111111-1111-4111-8111-000000000201', 'e6111111-1111-4111-8111-000000000001', '2026', '2026-01-01', '2026-12-31', 'open'),
  ('e6111111-1111-4111-8111-000000000202', 'e6111111-1111-4111-8111-000000000001', '2025', '2025-01-01', '2025-12-31', 'closed');

select has_table('public', 'accounting_accounts', 'accounts table exists');
select has_table('public', 'accounting_periods', 'periods table exists');
select has_table('public', 'journal_entries', 'journal entries table exists');
select has_table('public', 'journal_lines', 'journal lines table exists');

select ok(
  not has_table_privilege('authenticated', 'public.journal_entries', 'INSERT'),
  'authenticated users cannot insert journal entries directly'
);
select ok(
  not has_function_privilege('anon', 'public.post_journal_entry(uuid)', 'EXECUTE'),
  'anonymous users cannot post journal entries'
);

select lives_ok(
  $$update public.accounting_accounts set parent_id = 'e6111111-1111-4111-8111-000000000107'
    where id = 'e6111111-1111-4111-8111-000000000106'$$,
  'a parent link can be established'
);
select throws_ok(
  $$update public.accounting_accounts set parent_id = 'e6111111-1111-4111-8111-000000000106'
    where id = 'e6111111-1111-4111-8111-000000000107'$$,
  '23514', null,
  'an account hierarchy cannot create a cycle'
);

select throws_ok(
  $$insert into public.accounting_periods (dealer_id, name, starts_on, ends_on)
    values ('e6111111-1111-4111-8111-000000000001', 'Solapado', '2026-06-01', '2026-12-31')$$,
  '23P01', null,
  'overlapping accounting periods are rejected'
);

insert into public.journal_entries (id, dealer_id, entry_date, description)
values ('e6111111-1111-4111-8111-000000000301', 'e6111111-1111-4111-8111-000000000001', '2026-03-01', 'Cuadre sintético');

select throws_ok(
  $$insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit)
    values ('e6111111-1111-4111-8111-000000000001', 'e6111111-1111-4111-8111-000000000301',
            'e6111111-1111-4111-8111-000000000101', -1, 0)$$,
  '23514', null,
  'negative journal amounts are rejected'
);
select throws_ok(
  $$insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit)
    values ('e6111111-1111-4111-8111-000000000001', 'e6111111-1111-4111-8111-000000000301',
            'e6111111-1111-4111-8111-000000000101', 0, 0)$$,
  '23514', null,
  'empty journal lines are rejected'
);
select throws_ok(
  $$insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit)
    values ('e6111111-1111-4111-8111-000000000001', 'e6111111-1111-4111-8111-000000000301',
            'e6111111-1111-4111-8111-000000000101', 'NaN', 0)$$,
  '23514', null,
  'NaN journal amounts are rejected'
);
select throws_ok(
  $$insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit)
    values ('e6111111-1111-4111-8111-000000000001', 'e6111111-1111-4111-8111-000000000301',
            'e6111111-1111-4111-8111-000000000101', 'Infinity', 0)$$,
  '22003', null,
  'infinite journal amounts are rejected'
);
select throws_ok(
  $$insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, base_debit, base_credit)
    values ('e6111111-1111-4111-8111-000000000001', 'e6111111-1111-4111-8111-000000000301',
            'e6222222-2222-4222-8222-000000000101', 10, 0, 10, 0)$$,
  '23503', null,
  'a journal line cannot use another dealer account'
);

insert into public.journal_entries (id, dealer_id, entry_date, description, source_type, source_id)
values
  ('e6111111-1111-4111-8111-000000000311', 'e6111111-1111-4111-8111-000000000001', '2026-03-01', 'Origen único', 'test', 'e6111111-1111-4111-8111-000000000801');
select throws_ok(
  $$insert into public.journal_entries (dealer_id, entry_date, description, source_type, source_id)
    values ('e6111111-1111-4111-8111-000000000001', '2026-03-01', 'Origen repetido', 'test', 'e6111111-1111-4111-8111-000000000801')$$,
  '23505', null,
  'the same source cannot be journalized twice'
);

insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, base_debit, base_credit)
values
  ('e6111111-1111-4111-8111-000000000001', 'e6111111-1111-4111-8111-000000000301', 'e6111111-1111-4111-8111-000000000101', 100, 0, 100, 0),
  ('e6111111-1111-4111-8111-000000000001', 'e6111111-1111-4111-8111-000000000301', 'e6111111-1111-4111-8111-000000000102', 0, 100, 0, 100);

insert into public.journal_entries (id, dealer_id, entry_date, description)
values
  ('e6111111-1111-4111-8111-000000000302', 'e6111111-1111-4111-8111-000000000001', '2026-03-02', 'Descuadre');
insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, base_debit, base_credit)
values
  ('e6111111-1111-4111-8111-000000000001', 'e6111111-1111-4111-8111-000000000302', 'e6111111-1111-4111-8111-000000000101', 100, 0, 100, 0),
  ('e6111111-1111-4111-8111-000000000001', 'e6111111-1111-4111-8111-000000000302', 'e6111111-1111-4111-8111-000000000102', 0, 99.99, 0, 99.99);

insert into public.journal_entries (id, dealer_id, entry_date, description)
values
  ('e6111111-1111-4111-8111-000000000303', 'e6111111-1111-4111-8111-000000000001', '2026-03-03', 'Cuenta inactiva'),
  ('e6111111-1111-4111-8111-000000000304', 'e6111111-1111-4111-8111-000000000001', '2026-03-04', 'Cuenta padre'),
  ('e6111111-1111-4111-8111-000000000305', 'e6111111-1111-4111-8111-000000000001', '2025-06-01', 'Período cerrado'),
  ('e6111111-1111-4111-8111-000000000306', 'e6111111-1111-4111-8111-000000000001', '2026-04-01', 'Rol ajeno');
insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, base_debit, base_credit)
values
  ('e6111111-1111-4111-8111-000000000001', 'e6111111-1111-4111-8111-000000000303', 'e6111111-1111-4111-8111-000000000103', 10, 0, 10, 0),
  ('e6111111-1111-4111-8111-000000000001', 'e6111111-1111-4111-8111-000000000303', 'e6111111-1111-4111-8111-000000000102', 0, 10, 0, 10),
  ('e6111111-1111-4111-8111-000000000001', 'e6111111-1111-4111-8111-000000000304', 'e6111111-1111-4111-8111-000000000104', 10, 0, 10, 0),
  ('e6111111-1111-4111-8111-000000000001', 'e6111111-1111-4111-8111-000000000304', 'e6111111-1111-4111-8111-000000000102', 0, 10, 0, 10),
  ('e6111111-1111-4111-8111-000000000001', 'e6111111-1111-4111-8111-000000000305', 'e6111111-1111-4111-8111-000000000101', 10, 0, 10, 0),
  ('e6111111-1111-4111-8111-000000000001', 'e6111111-1111-4111-8111-000000000305', 'e6111111-1111-4111-8111-000000000102', 0, 10, 0, 10),
  ('e6111111-1111-4111-8111-000000000001', 'e6111111-1111-4111-8111-000000000306', 'e6111111-1111-4111-8111-000000000101', 10, 0, 10, 0),
  ('e6111111-1111-4111-8111-000000000001', 'e6111111-1111-4111-8111-000000000306', 'e6111111-1111-4111-8111-000000000102', 0, 10, 0, 10);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select lives_ok(
  $$select public.post_journal_entry('e6111111-1111-4111-8111-000000000301')$$,
  'a balanced entry can be posted'
);
select is(
  (select status from public.journal_entries where id = 'e6111111-1111-4111-8111-000000000301'),
  'posted',
  'posting persists the posted status'
);

select throws_ok(
  $$update public.journal_entries set description = 'Alterado' where id = 'e6111111-1111-4111-8111-000000000301'$$,
  '23514', null,
  'a posted entry cannot be edited'
);
select throws_ok(
  $$delete from public.journal_entries where id = 'e6111111-1111-4111-8111-000000000301'$$,
  '23514', null,
  'a posted entry cannot be deleted'
);
select throws_ok(
  $$delete from public.journal_lines where entry_id = 'e6111111-1111-4111-8111-000000000301'$$,
  '23514', null,
  'posted journal lines cannot be deleted'
);
select throws_ok(
  $$insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, base_debit, base_credit)
    values ('e6111111-1111-4111-8111-000000000001', 'e6111111-1111-4111-8111-000000000301',
            'e6111111-1111-4111-8111-000000000101', 1, 0, 1, 0)$$,
  '23514', null,
  'new lines cannot be added to a posted entry'
);

select throws_ok(
  $$select public.post_journal_entry('e6111111-1111-4111-8111-000000000302')$$,
  '23514', null,
  'an unbalanced entry cannot be posted'
);
select throws_ok(
  $$select public.post_journal_entry('e6111111-1111-4111-8111-000000000303')$$,
  '23514', null,
  'an inactive account cannot be posted'
);
select throws_ok(
  $$select public.post_journal_entry('e6111111-1111-4111-8111-000000000304')$$,
  '23514', null,
  'an account with children cannot be posted'
);
select throws_ok(
  $$select public.post_journal_entry('e6111111-1111-4111-8111-000000000305')$$,
  '23514', null,
  'a closed period rejects posting'
);

select lives_ok(
  $$select public.reverse_journal_entry('e6111111-1111-4111-8111-000000000301', '2026-03-02', 'Error de captura')$$,
  'a posted entry can be reversed once'
);
select is(
  (select status from public.journal_entries where id = 'e6111111-1111-4111-8111-000000000301'),
  'reversed',
  'the original entry is marked reversed'
);
select is(
  (select debit from public.journal_lines where entry_id = (select id from public.journal_entries where reversal_of = 'e6111111-1111-4111-8111-000000000301') and account_id = 'e6111111-1111-4111-8111-000000000101'),
  0::numeric,
  'the reversal mirrors the original debit as a credit'
);
select throws_ok(
  $$select public.reverse_journal_entry('e6111111-1111-4111-8111-000000000301', '2026-03-03', 'Segundo reverso')$$,
  '23514', null,
  'a second reversal is rejected'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e6111111-1111-4111-8111-000000000901","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'e6111111-1111-4111-8111-000000000901', true);
select throws_ok(
  $$select public.post_journal_entry('e6111111-1111-4111-8111-000000000306')$$,
  '42501', null,
  'a non-finance role cannot post entries'
);
select is(
  (select count(*)::int from public.journal_entries),
  0,
  'sales cannot read journal entries'
);
select is(
  (select count(*)::int from public.journal_lines),
  0,
  'sales cannot read journal lines'
);

reset role;
select set_config('request.jwt.claims', '{"sub":"e6111111-1111-4111-8111-000000000902","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'e6111111-1111-4111-8111-000000000902', true);
set local role authenticated;
select ok(
  (select count(*) > 0 from public.journal_entries),
  'finance can read journal entries'
);
select ok(
  (select count(*) > 0 from public.journal_lines),
  'finance can read journal lines'
);

reset role;
select set_config('request.jwt.claims', '{"sub":"e6111111-1111-4111-8111-000000000903","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'e6111111-1111-4111-8111-000000000903', true);
set local role authenticated;
select ok(
  (select count(*) > 0 from public.journal_entries),
  'read-only viewers can read journal entries'
);
select ok(
  (select count(*) > 0 from public.journal_lines),
  'read-only viewers can read journal lines'
);

select * from finish();
rollback;
