create extension if not exists pgtap with schema extensions;

begin;
select plan(9);

insert into public.dealers (id, name, slug, status)
values
  ('ea111111-1111-4111-8111-000000000001', 'Synthetic Close A', 'synthetic-close-a', 'active'),
  ('eb222222-2222-4222-8222-000000000002', 'Synthetic Close B', 'synthetic-close-b', 'active');

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values
  ('ea111111-1111-4111-8111-000000000001', 1, 'active', 'Synthetic A', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'Test fixture', 'Test fixture', 'synthetic pgTAP only'),
  ('eb222222-2222-4222-8222-000000000002', 1, 'active', 'Synthetic B', '000000002', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'Test fixture', 'Test fixture', 'synthetic pgTAP only');

insert into public.accounting_periods (id, dealer_id, name, starts_on, ends_on, status)
values
  ('ea111111-1111-4111-8111-000000000101', 'ea111111-1111-4111-8111-000000000001', '2026', '2026-01-01', '2026-12-31', 'open'),
  ('eb222222-2222-4222-8222-000000000102', 'eb222222-2222-4222-8222-000000000002', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('ea111111-1111-4111-8111-000000000201', 'ea111111-1111-4111-8111-000000000001', '1200', 'A CxC', 'asset'),
  ('ea111111-1111-4111-8111-000000000202', 'ea111111-1111-4111-8111-000000000001', '2100', 'A CxP', 'liability'),
  ('ea111111-1111-4111-8111-000000000203', 'ea111111-1111-4111-8111-000000000001', '1100', 'A Caja', 'asset'),
  ('ea111111-1111-4111-8111-000000000204', 'ea111111-1111-4111-8111-000000000001', '1110', 'A Banco', 'asset'),
  ('ea111111-1111-4111-8111-000000000205', 'ea111111-1111-4111-8111-000000000001', '1300', 'A Inventario', 'asset'),
  ('ea111111-1111-4111-8111-000000000206', 'ea111111-1111-4111-8111-000000000001', '3100', 'A Capital', 'equity'),
  ('eb222222-2222-4222-8222-000000000201', 'eb222222-2222-4222-8222-000000000002', '1200', 'B CxC', 'asset'),
  ('eb222222-2222-4222-8222-000000000202', 'eb222222-2222-4222-8222-000000000002', '2100', 'B CxP', 'liability'),
  ('eb222222-2222-4222-8222-000000000203', 'eb222222-2222-4222-8222-000000000002', '1100', 'B Caja', 'asset'),
  ('eb222222-2222-4222-8222-000000000204', 'eb222222-2222-4222-8222-000000000002', '1110', 'B Banco', 'asset'),
  ('eb222222-2222-4222-8222-000000000205', 'eb222222-2222-4222-8222-000000000002', '1300', 'B Inventario', 'asset'),
  ('eb222222-2222-4222-8222-000000000206', 'eb222222-2222-4222-8222-000000000002', '3100', 'B Capital', 'equity');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
values
  ('ea111111-1111-4111-8111-000000000001', 'sale_credit', 'accounts_receivable', 'ea111111-1111-4111-8111-000000000201'),
  ('ea111111-1111-4111-8111-000000000001', 'purchase_credit', 'accounts_payable', 'ea111111-1111-4111-8111-000000000202'),
  ('ea111111-1111-4111-8111-000000000001', 'transfer', 'cash', 'ea111111-1111-4111-8111-000000000203'),
  ('ea111111-1111-4111-8111-000000000001', 'transfer', 'bank', 'ea111111-1111-4111-8111-000000000204'),
  ('ea111111-1111-4111-8111-000000000001', 'purchase_credit', 'inventory', 'ea111111-1111-4111-8111-000000000205'),
  ('eb222222-2222-4222-8222-000000000002', 'sale_credit', 'accounts_receivable', 'eb222222-2222-4222-8222-000000000201'),
  ('eb222222-2222-4222-8222-000000000002', 'purchase_credit', 'accounts_payable', 'eb222222-2222-4222-8222-000000000202'),
  ('eb222222-2222-4222-8222-000000000002', 'transfer', 'cash', 'eb222222-2222-4222-8222-000000000203'),
  ('eb222222-2222-4222-8222-000000000002', 'transfer', 'bank', 'eb222222-2222-4222-8222-000000000204'),
  ('eb222222-2222-4222-8222-000000000002', 'purchase_credit', 'inventory', 'eb222222-2222-4222-8222-000000000205');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select lives_ok(
  $$select public.import_accounting_auxiliaries(
    'ea111111-1111-4111-8111-000000000001', null, 'ea111111-1111-4111-8111-000000000101', '2026-12-31',
    '[
      {"role":"accounts_receivable","reference":"A-AR-0","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"accounts_payable","reference":"A-AP-0","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"cash","reference":"A-CASH-0","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"bank","reference":"A-BANK-0","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"inventory","reference":"A-INV-0","amount":"0","currency":"DOP","exchange_rate":null}
    ]'::jsonb, 'two-dealer-a-auxiliary'
  )$$,
  'dealer A keeps an independent zero-balance snapshot'
);
select lives_ok(
  $$select public.import_accounting_auxiliaries(
    'eb222222-2222-4222-8222-000000000002', null, 'eb222222-2222-4222-8222-000000000102', '2026-12-31',
    '[
      {"role":"accounts_receivable","reference":"B-AR-0","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"accounts_payable","reference":"B-AP-0","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"cash","reference":"B-CASH-0","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"bank","reference":"B-BANK-0","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"inventory","reference":"B-INV-0","amount":"0","currency":"DOP","exchange_rate":null}
    ]'::jsonb, 'two-dealer-b-auxiliary'
  )$$,
  'dealer B keeps a separate zero-balance snapshot'
);
select is(
  (select count(*) from public.accounting_auxiliary_import_lines where dealer_id = 'ea111111-1111-4111-8111-000000000001'),
  5::bigint,
  'dealer A snapshot contains only dealer A lines'
);
select is(
  (select count(*) from public.accounting_auxiliary_import_lines where dealer_id = 'eb222222-2222-4222-8222-000000000002'),
  5::bigint,
  'dealer B snapshot contains only dealer B lines'
);
select is(
  (select count(*) from public.accounting_auxiliary_imports
   where (dealer_id = 'ea111111-1111-4111-8111-000000000001' and period_id = 'ea111111-1111-4111-8111-000000000101')
      or (dealer_id = 'eb222222-2222-4222-8222-000000000002' and period_id = 'eb222222-2222-4222-8222-000000000102')),
  2::bigint,
  'each dealer owns one independent period snapshot'
);

insert into public.journal_entries (id, dealer_id, entry_date, description)
values ('ea111111-1111-4111-8111-000000000301', 'ea111111-1111-4111-8111-000000000001', '2026-06-01', 'Synthetic A: one cent');
insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, base_debit, base_credit)
values
  ('ea111111-1111-4111-8111-000000000001', 'ea111111-1111-4111-8111-000000000301', 'ea111111-1111-4111-8111-000000000201', 0.01, 0, 0.01, 0),
  ('ea111111-1111-4111-8111-000000000001', 'ea111111-1111-4111-8111-000000000301', 'ea111111-1111-4111-8111-000000000206', 0, 0.01, 0, 0.01);
select lives_ok(
  $$select public.post_journal_entry('ea111111-1111-4111-8111-000000000301')$$,
  'dealer A records an isolated one-cent control balance'
);
select throws_ok(
  $$select public.close_accounting_period('ea111111-1111-4111-8111-000000000101', 'Synthetic close A')$$,
  '23514', null,
  'dealer A close fails on its own reconciliation difference'
);
select lives_ok(
  $$select public.close_accounting_period('eb222222-2222-4222-8222-000000000102', 'Synthetic close B')$$,
  'dealer B closes against its own balanced snapshot'
);
select is(
  (select string_agg(dealer_id::text || ':' || status, '|' order by dealer_id)
   from public.accounting_periods
   where id in ('ea111111-1111-4111-8111-000000000101', 'eb222222-2222-4222-8222-000000000102')),
  'ea111111-1111-4111-8111-000000000001:open|eb222222-2222-4222-8222-000000000002:closed',
  'closing one dealer neither changes nor reads the other dealer period'
);

select * from finish();
rollback;
