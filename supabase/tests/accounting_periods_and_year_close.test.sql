begin;
select plan(9);

insert into public.dealers (id, name, slug, status)
values ('e8222222-2222-4222-8222-000000000001', 'Periods & Year Close', 'periods-year-close', 'active');

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference, fiscal_year_start_month)
values ('e8222222-2222-4222-8222-000000000001', 1, 'active', 'Periods & Year Close', '000000002', 'niif_pymes', 'NIIF para Pymes', '2026-01-01', now(), 'QA', 'QA', 'test', 4);

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('e8222222-2222-4222-8222-000000000101', 'e8222222-2222-4222-8222-000000000001', '1100', 'Banco', 'asset'),
  ('e8222222-2222-4222-8222-000000000102', 'e8222222-2222-4222-8222-000000000001', '3100', 'Resultado del ejercicio', 'equity'),
  ('e8222222-2222-4222-8222-000000000103', 'e8222222-2222-4222-8222-000000000001', '4100', 'Ventas', 'income'),
  ('e8222222-2222-4222-8222-000000000104', 'e8222222-2222-4222-8222-000000000001', '4190', 'Devoluciones en ventas', 'income'),
  ('e8222222-2222-4222-8222-000000000105', 'e8222222-2222-4222-8222-000000000001', '5100', 'Gastos generales', 'expense');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.set_dealer_year_close_result_account(
  'e8222222-2222-4222-8222-000000000001',
  'e8222222-2222-4222-8222-000000000102'
);

select is(
  public.generate_fiscal_year_periods('e8222222-2222-4222-8222-000000000001', null, 2026, true),
  13,
  'generate_fiscal_year_periods creates 12 monthly periods plus 1 adjustment period'
);

select is(
  (select min(starts_on)::text || '..' || max(ends_on)::text from public.accounting_periods where dealer_id = 'e8222222-2222-4222-8222-000000000001'),
  '2026-04-01..2027-03-31',
  'fiscal_year_start_month=4 generates periods from 2026-04-01 to 2027-03-31'
);

-- Importar apertura, reversarla y reimportar otra apertura sin bloqueo.
select lives_ok(
  $$select public.import_accounting_opening(
    'e8222222-2222-4222-8222-000000000001', null, '2026-04-01',
    '[{"account_id":"e8222222-2222-4222-8222-000000000101","debit":1000,"credit":0,"currency":"DOP","exchange_rate":1},
      {"account_id":"e8222222-2222-4222-8222-000000000102","debit":0,"credit":1000,"currency":"DOP","exchange_rate":1}]'::jsonb,
    'opening-key-123456'
  )$$,
  'initial opening import succeeds'
);

select lives_ok(
  $$select public.reverse_journal_entry(
    (select id from public.journal_entries where dealer_id = 'e8222222-2222-4222-8222-000000000001' and source_type = 'opening_import' and reversal_of is null limit 1),
    '2026-04-02',
    'Reemplazar apertura'
  )$$,
  'opening entry can be reversed'
);

select lives_ok(
  $$select public.import_accounting_opening(
    'e8222222-2222-4222-8222-000000000001', null, '2026-04-01',
    '[{"account_id":"e8222222-2222-4222-8222-000000000101","debit":2000,"credit":0,"currency":"DOP","exchange_rate":1},
      {"account_id":"e8222222-2222-4222-8222-000000000102","debit":0,"credit":2000,"currency":"DOP","exchange_rate":1}]'::jsonb,
    'opening-key-123456'
  )$$,
  'opening can be re-imported even with same idempotency key after reversal'
);

-- Asiento USD + contra-saldo en ingresos (devolución) dentro del año fiscal 2026 (2026-04-01 .. 2027-03-31).
insert into public.journal_entries (id, dealer_id, entry_date, description, source_type, source_id)
values ('e8222222-2222-4222-8222-000000000201', 'e8222222-2222-4222-8222-000000000001', '2027-02-15', 'Venta USD con devolución', 'manual_test', 'e8222222-2222-4222-8222-000000000301');

insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, exchange_rate)
values
  ('e8222222-2222-4222-8222-000000000001', 'e8222222-2222-4222-8222-000000000201', 'e8222222-2222-4222-8222-000000000101', 90, 0, 'USD', 5400, 0, 60),
  ('e8222222-2222-4222-8222-000000000001', 'e8222222-2222-4222-8222-000000000201', 'e8222222-2222-4222-8222-000000000104', 10, 0, 'USD', 600, 0, 60),
  ('e8222222-2222-4222-8222-000000000001', 'e8222222-2222-4222-8222-000000000201', 'e8222222-2222-4222-8222-000000000103', 0, 100, 'USD', 0, 6000, 60);

update public.journal_entries set status = 'posted', posted_at = now() where id = 'e8222222-2222-4222-8222-000000000201';

select is(
  (public.preview_accounting_year_close('e8222222-2222-4222-8222-000000000001', 2026)->>'net_income')::numeric,
  5400::numeric,
  'preview_accounting_year_close computes net_income in base DOP currency including contra-income'
);

select lives_ok(
  $$select public.close_accounting_year(
    'e8222222-2222-4222-8222-000000000001', 2026, 'e8222222-2222-4222-8222-000000000102',
    'Cierre fiscal 2026', null, false
  )$$,
  'close_accounting_year balances USD + contra-balance in DOP'
);

-- El período de ajuste del ejercicio cerrado admite solo cuentas de balance.
select throws_ok(
  $$select public.reverse_journal_entry(
    (select id from public.journal_entries where dealer_id = 'e8222222-2222-4222-8222-000000000001' and source_type = 'year_close' and reversal_of is null limit 1),
    '2027-03-31',
    'Ajuste previo al cierre'
  )$$,
  '23514',
  'Después del cierre anual, el período de ajuste solo admite cuentas de balance.',
  'a year close with income and expense accounts cannot be reversed into its closed fiscal year'
);

select ok(
  (with retried_close as materialized (
    select public.close_accounting_year(
      'e8222222-2222-4222-8222-000000000001', 2026, 'e8222222-2222-4222-8222-000000000102',
      'Segundo cierre fiscal 2026', null, false
    ) as id
  )
  select retried_close.id = (
      select id from public.journal_entries
      where dealer_id = 'e8222222-2222-4222-8222-000000000001'
        and source_type = 'year_close' and reversal_of is null and status = 'posted'
      limit 1
    )
    and (
      select count(*) from public.journal_entries
      where dealer_id = 'e8222222-2222-4222-8222-000000000001'
        and source_type = 'year_close' and reversal_of is null and status = 'posted'
    ) = 1
  from retried_close),
  're-running an active year close returns the existing entry without creating another'
);

select * from finish();
rollback;
