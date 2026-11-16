create extension if not exists pgtap with schema extensions;

begin;
select plan(15);

insert into public.dealers (id, name, slug, status)
values ('c8111111-1111-4111-8111-000000000001', 'Period close A', 'period-close-a', 'active');

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('c8111111-1111-4111-8111-000000000001', 1, 'active', 'Period close A', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'c8111111-1111-4111-8111-000000000011', 'authenticated', 'authenticated', 'period-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Period Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8111111-1111-4111-8111-000000000012', 'authenticated', 'authenticated', 'period-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Period Sales"}', now(), now());
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c8111111-1111-4111-8111-000000000001', role = 'finance'
where id = 'c8111111-1111-4111-8111-000000000011';
update public.profiles set dealer_id = 'c8111111-1111-4111-8111-000000000001', role = 'sales'
where id = 'c8111111-1111-4111-8111-000000000012';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('c8111111-1111-4111-8111-000000000101', 'c8111111-1111-4111-8111-000000000001', '1100', 'Caja', 'asset'),
  ('c8111111-1111-4111-8111-000000000102', 'c8111111-1111-4111-8111-000000000001', '4100', 'Ingresos', 'income'),
  ('c8111111-1111-4111-8111-000000000103', 'c8111111-1111-4111-8111-000000000001', '1200', 'CxC', 'asset'),
  ('c8111111-1111-4111-8111-000000000104', 'c8111111-1111-4111-8111-000000000001', '2100', 'CxP', 'liability'),
  ('c8111111-1111-4111-8111-000000000105', 'c8111111-1111-4111-8111-000000000001', '1110', 'Banco', 'asset'),
  ('c8111111-1111-4111-8111-000000000106', 'c8111111-1111-4111-8111-000000000001', '1300', 'Inventario', 'asset');

insert into public.accounting_periods (id, dealer_id, name, starts_on, ends_on, status)
values
  ('c8111111-1111-4111-8111-000000000201', 'c8111111-1111-4111-8111-000000000001', '2026 abierto', '2026-01-01', '2026-12-31', 'open'),
  ('c8111111-1111-4111-8111-000000000202', 'c8111111-1111-4111-8111-000000000001', '2027 con borrador', '2027-01-01', '2027-12-31', 'open'),
  ('c8111111-1111-4111-8111-000000000203', 'c8111111-1111-4111-8111-000000000001', '2028 sin snapshot', '2028-01-01', '2028-12-31', 'open');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
values
  ('c8111111-1111-4111-8111-000000000001', 'sale_credit', 'accounts_receivable', 'c8111111-1111-4111-8111-000000000103'),
  ('c8111111-1111-4111-8111-000000000001', 'purchase_credit', 'accounts_payable', 'c8111111-1111-4111-8111-000000000104'),
  ('c8111111-1111-4111-8111-000000000001', 'transfer', 'cash', 'c8111111-1111-4111-8111-000000000101'),
  ('c8111111-1111-4111-8111-000000000001', 'transfer', 'bank', 'c8111111-1111-4111-8111-000000000105'),
  ('c8111111-1111-4111-8111-000000000001', 'purchase_credit', 'inventory', 'c8111111-1111-4111-8111-000000000106');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.import_accounting_auxiliaries(
  'c8111111-1111-4111-8111-000000000001', null, 'c8111111-1111-4111-8111-000000000201', '2026-12-31',
  '[
    {"role":"accounts_receivable","reference":"AR-0","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"accounts_payable","reference":"AP-0","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"cash","reference":"CASH-0","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"bank","reference":"BANK-0","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"inventory","reference":"INV-0","amount":"0","currency":"DOP","exchange_rate":null}
  ]'::jsonb,
  'period-close-aux-2026'
);
reset role;

insert into public.journal_entries (id, dealer_id, entry_date, description)
values ('c8111111-1111-4111-8111-000000000301', 'c8111111-1111-4111-8111-000000000001', '2027-01-01', 'Borrador del período');
insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, base_debit, base_credit)
values
  ('c8111111-1111-4111-8111-000000000001', 'c8111111-1111-4111-8111-000000000301', 'c8111111-1111-4111-8111-000000000101', 10, 0, 10, 0),
  ('c8111111-1111-4111-8111-000000000001', 'c8111111-1111-4111-8111-000000000301', 'c8111111-1111-4111-8111-000000000102', 0, 10, 0, 10);

select has_column('public', 'accounting_periods', 'close_reason', 'periods keep the close reason');
select has_column('public', 'accounting_periods', 'reopen_reason', 'periods keep the reopen reason');
select ok(
  has_function_privilege('service_role', 'public.close_accounting_period(uuid,text)', 'EXECUTE'),
  'service_role can close periods'
);
select ok(
  not has_function_privilege('anon', 'public.close_accounting_period(uuid,text)', 'EXECUTE'),
  'anonymous users cannot close periods'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c8111111-1111-4111-8111-000000000011","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c8111111-1111-4111-8111-000000000011', true);

select lives_ok(
  $$select public.close_accounting_period('c8111111-1111-4111-8111-000000000201', 'Cierre de prueba')$$,
  'finance can close an empty period'
);
select is(
  (select status from public.accounting_periods where id = 'c8111111-1111-4111-8111-000000000201'),
  'closed',
  'the close persists the closed status'
);
select lives_ok(
  $$select public.reopen_accounting_period('c8111111-1111-4111-8111-000000000201', 'Reapertura de prueba')$$,
  'finance can reopen a period with a reason'
);
select is(
  (select closed_at from public.accounting_periods where id = 'c8111111-1111-4111-8111-000000000201'),
  null,
  'reopening clears the close timestamp'
);
reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
update public.accounting_posting_rules
set account_id = 'c8111111-1111-4111-8111-000000000103'
where dealer_id = 'c8111111-1111-4111-8111-000000000001' and role = 'cash';
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c8111111-1111-4111-8111-000000000011","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c8111111-1111-4111-8111-000000000011', true);
select throws_ok(
  $$select public.close_accounting_period('c8111111-1111-4111-8111-000000000201', 'Cuenta duplicada')$$,
  '23514', null,
  'one GL account cannot represent multiple auxiliary roles'
);
reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
update public.accounting_posting_rules
set account_id = 'c8111111-1111-4111-8111-000000000101'
where dealer_id = 'c8111111-1111-4111-8111-000000000001' and role = 'cash';
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c8111111-1111-4111-8111-000000000011","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c8111111-1111-4111-8111-000000000011', true);
select throws_ok(
  $$select public.close_accounting_period('c8111111-1111-4111-8111-000000000203', 'Cierre sin snapshot')$$,
  '23514', null,
  'a period without auxiliary snapshots cannot close'
);
select throws_ok(
  $$select public.close_accounting_period('c8111111-1111-4111-8111-000000000202', 'Cierre con borrador')$$,
  '23514', null,
  'a period with draft entries cannot close'
);

reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into public.journal_entries (id, dealer_id, entry_date, description)
values ('c8111111-1111-4111-8111-000000000302', 'c8111111-1111-4111-8111-000000000001', '2026-06-01', 'Diferencia de un centavo');
insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, base_debit, base_credit)
values
  ('c8111111-1111-4111-8111-000000000001', 'c8111111-1111-4111-8111-000000000302', 'c8111111-1111-4111-8111-000000000103', 0.01, 0, 0.01, 0),
  ('c8111111-1111-4111-8111-000000000001', 'c8111111-1111-4111-8111-000000000302', 'c8111111-1111-4111-8111-000000000102', 0, 0.01, 0, 0.01);
select lives_ok(
  $$select public.post_journal_entry('c8111111-1111-4111-8111-000000000302')$$,
  'a balanced one-cent entry can be posted for the reconciliation test'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c8111111-1111-4111-8111-000000000011","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c8111111-1111-4111-8111-000000000011', true);
select throws_ok(
  $$select public.close_accounting_period('c8111111-1111-4111-8111-000000000201', 'Cierre con diferencia')$$,
  '23514', null,
  'a one-cent control difference blocks closing with zero tolerance'
);
select is(
  (select status from public.accounting_periods where id = 'c8111111-1111-4111-8111-000000000201'),
  'open',
  'a failed reconciliation leaves the period open'
);

select set_config('request.jwt.claims', '{"sub":"c8111111-1111-4111-8111-000000000012","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c8111111-1111-4111-8111-000000000012', true);
select throws_ok(
  $$select public.close_accounting_period('c8111111-1111-4111-8111-000000000201', 'Intento de ventas')$$,
  '42501', null,
  'a sales role cannot close periods'
);

select * from finish();
rollback;
