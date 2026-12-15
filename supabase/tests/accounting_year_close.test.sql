create extension if not exists pgtap with schema extensions;

begin;
select plan(6);

insert into public.dealers (id, name, slug, status)
values ('d9444444-4444-4444-8444-000000000001', 'Year close A', 'year-close-a', 'active');

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('d9444444-4444-4444-8444-000000000001', 1, 'active', 'Year close A', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('d9444444-4444-4444-8444-000000000101', 'd9444444-4444-4444-8444-000000000001', '1100', 'Caja', 'asset'),
  ('d9444444-4444-4444-8444-000000000105', 'd9444444-4444-4444-8444-000000000001', '1200', 'CxC', 'asset'),
  ('d9444444-4444-4444-8444-000000000106', 'd9444444-4444-4444-8444-000000000001', '2100', 'CxP', 'liability'),
  ('d9444444-4444-4444-8444-000000000107', 'd9444444-4444-4444-8444-000000000001', '1110', 'Banco', 'asset'),
  ('d9444444-4444-4444-8444-000000000108', 'd9444444-4444-4444-8444-000000000001', '1300', 'Inventario', 'asset'),
  ('d9444444-4444-4444-8444-000000000102', 'd9444444-4444-4444-8444-000000000001', '4100', 'Ingresos', 'income'),
  ('d9444444-4444-4444-8444-000000000103', 'd9444444-4444-4444-8444-000000000001', '5100', 'Gastos', 'expense'),
  ('d9444444-4444-4444-8444-000000000104', 'd9444444-4444-4444-8444-000000000001', '3100', 'Resultado', 'equity');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('d9444444-4444-4444-8444-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
values
  ('d9444444-4444-4444-8444-000000000001', 'sale_credit', 'accounts_receivable', 'd9444444-4444-4444-8444-000000000105'),
  ('d9444444-4444-4444-8444-000000000001', 'purchase_credit', 'accounts_payable', 'd9444444-4444-4444-8444-000000000106'),
  ('d9444444-4444-4444-8444-000000000001', 'transfer', 'cash', 'd9444444-4444-4444-8444-000000000101'),
  ('d9444444-4444-4444-8444-000000000001', 'transfer', 'bank', 'd9444444-4444-4444-8444-000000000107'),
  ('d9444444-4444-4444-8444-000000000001', 'purchase_credit', 'inventory', 'd9444444-4444-4444-8444-000000000108');

insert into public.journal_entries (id, dealer_id, entry_date, description, source_type, source_id)
values
  ('d9444444-4444-4444-8444-000000000201', 'd9444444-4444-4444-8444-000000000001', '2026-06-01', 'Ingreso sintético', 'test_income', 'd9444444-4444-4444-8444-000000000301'),
  ('d9444444-4444-4444-8444-000000000202', 'd9444444-4444-4444-8444-000000000001', '2026-06-02', 'Gasto sintético', 'test_expense', 'd9444444-4444-4444-8444-000000000302');

insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit)
values
  ('d9444444-4444-4444-8444-000000000001', 'd9444444-4444-4444-8444-000000000201', 'd9444444-4444-4444-8444-000000000101', 1000, 0, 'DOP', 1000, 0),
  ('d9444444-4444-4444-8444-000000000001', 'd9444444-4444-4444-8444-000000000201', 'd9444444-4444-4444-8444-000000000102', 0, 1000, 'DOP', 0, 1000),
  ('d9444444-4444-4444-8444-000000000001', 'd9444444-4444-4444-8444-000000000202', 'd9444444-4444-4444-8444-000000000103', 800, 0, 'DOP', 800, 0),
  ('d9444444-4444-4444-8444-000000000001', 'd9444444-4444-4444-8444-000000000202', 'd9444444-4444-4444-8444-000000000101', 0, 800, 'DOP', 0, 800);

update public.journal_entries
set status = 'posted', posted_at = now()
where id in ('d9444444-4444-4444-8444-000000000201', 'd9444444-4444-4444-8444-000000000202');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.set_dealer_year_close_result_account(
  'd9444444-4444-4444-8444-000000000001',
  'd9444444-4444-4444-8444-000000000104'
);
select public.import_accounting_auxiliaries(
  'd9444444-4444-4444-8444-000000000001',
  null,
  (select id from public.accounting_periods where dealer_id = 'd9444444-4444-4444-8444-000000000001'),
  '2026-12-31',
  '[
    {"role":"accounts_receivable","reference":"AR-0","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"accounts_payable","reference":"AP-0","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"cash","reference":"CASH-0","amount":"200","currency":"DOP","exchange_rate":null},
    {"role":"bank","reference":"BANK-0","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"inventory","reference":"INV-0","amount":"0","currency":"DOP","exchange_rate":null}
  ]'::jsonb,
  'year-close-aux-2026'
);
select lives_ok(
  $$select public.close_accounting_year(
    'd9444444-4444-4444-8444-000000000001', 2026, 'd9444444-4444-4444-8444-000000000104',
    'Cierre sintético 2026', null, true
  )$$,
  'annual close creates the result entry'
);
select is(
  (select status from public.accounting_periods where dealer_id = 'd9444444-4444-4444-8444-000000000001'),
  'closed',
  'annual close closes the periods'
);
select is(
  (select sum(credit - debit) from public.journal_lines l
   join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
   where e.source_type = 'year_close' and l.account_id = 'd9444444-4444-4444-8444-000000000104'),
  200::numeric,
  'the result account receives the net income'
);
select is(
  public.close_accounting_year(
    'd9444444-4444-4444-8444-000000000001', 2026, 'd9444444-4444-4444-8444-000000000104',
    'Cierre sintético 2026', null, true
  ),
  (select id from public.journal_entries where source_type = 'year_close' and dealer_id = 'd9444444-4444-4444-8444-000000000001'),
  'annual close is idempotent for the same year'
);
select throws_ok(
  $$select public.close_accounting_year(
    'd9444444-4444-4444-8444-000000000001', 2026, 'd9444444-4444-4444-8444-000000000104',
    '   ', null, true
  )$$,
  '22023', 'El motivo del cierre anual es obligatorio.',
  'annual close validates a blank reason before returning an existing close'
);
select is(
  (select count(*) from public.journal_entries where source_type = 'year_close' and dealer_id = 'd9444444-4444-4444-8444-000000000001'),
  1::bigint,
  'annual close creates one result entry'
);

select * from finish();
rollback;
