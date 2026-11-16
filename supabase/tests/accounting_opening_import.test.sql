create extension if not exists pgtap with schema extensions;

begin;
select plan(11);

insert into public.dealers (id, name, slug, status)
values
  ('f9444444-4444-4444-8444-000000000001', 'Opening import A', 'opening-import-a', 'active'),
  ('f9444444-4444-4444-8444-000000000002', 'Opening import B', 'opening-import-b', 'active'),
  ('f9444444-4444-4444-8444-000000000003', 'Opening import C', 'opening-import-c', 'active');

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values
  ('f9444444-4444-4444-8444-000000000001', 1, 'active', 'Opening import A', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test'),
  ('f9444444-4444-4444-8444-000000000002', 1, 'active', 'Opening import B', '000000002', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test'),
  ('f9444444-4444-4444-8444-000000000003', 1, 'active', 'Opening import C', '000000003', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values
  ('f9444444-4444-4444-8444-000000000001', '2026', '2026-01-01', '2026-12-31', 'open'),
  ('f9444444-4444-4444-8444-000000000003', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('f9444444-4444-4444-8444-000000000101', 'f9444444-4444-4444-8444-000000000001', '1100', 'Caja', 'asset'),
  ('f9444444-4444-4444-8444-000000000102', 'f9444444-4444-4444-8444-000000000001', '3100', 'Capital', 'equity'),
  ('f9444444-4444-4444-8444-000000000103', 'f9444444-4444-4444-8444-000000000002', '1100', 'Caja B', 'asset'),
  ('f9444444-4444-4444-8444-000000000104', 'f9444444-4444-4444-8444-000000000002', '3100', 'Capital B', 'equity'),
  ('f9444444-4444-4444-8444-000000000105', 'f9444444-4444-4444-8444-000000000003', '1100', 'Caja C', 'asset'),
  ('f9444444-4444-4444-8444-000000000106', 'f9444444-4444-4444-8444-000000000003', '3100', 'Capital C', 'equity');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select lives_ok(
  $$select public.import_accounting_opening(
    'f9444444-4444-4444-8444-000000000001', null, '2026-01-01',
    '[{"account_id":"f9444444-4444-4444-8444-000000000101","debit":1000,"credit":0,"currency":"DOP"},
      {"account_id":"f9444444-4444-4444-8444-000000000102","debit":0,"credit":1000,"currency":"DOP"}]'::jsonb,
    'opening-import-a-0001'
  )$$,
  'a balanced opening imports'
);
select is(
  (select status from public.journal_entries where source_type = 'opening_import' and source_id = (
    substr(md5('opening-import-a-0001'),1,8)||'-'||substr(md5('opening-import-a-0001'),9,4)||'-'||
    substr(md5('opening-import-a-0001'),13,4)||'-'||substr(md5('opening-import-a-0001'),17,4)||'-'||
    substr(md5('opening-import-a-0001'),21,12))::uuid),
  'posted',
  'the imported opening is posted'
);
select is(
  public.import_accounting_opening(
    'f9444444-4444-4444-8444-000000000001', null, '2026-01-01',
    '[{"account_id":"f9444444-4444-4444-8444-000000000101","debit":1000,"credit":0,"currency":"DOP"},
      {"account_id":"f9444444-4444-4444-8444-000000000102","debit":0,"credit":1000,"currency":"DOP"}]'::jsonb,
    'opening-import-a-0001'
  ),
  (select id from public.journal_entries where source_type = 'opening_import' and source_id = (
    substr(md5('opening-import-a-0001'),1,8)||'-'||substr(md5('opening-import-a-0001'),9,4)||'-'||
    substr(md5('opening-import-a-0001'),13,4)||'-'||substr(md5('opening-import-a-0001'),17,4)||'-'||
    substr(md5('opening-import-a-0001'),21,12))::uuid),
  'the same idempotency key returns the existing opening'
);
select is(
  (select count(*) from public.journal_lines where entry_id = (
    select id from public.journal_entries where source_type = 'opening_import' and source_id = (
      substr(md5('opening-import-a-0001'),1,8)||'-'||substr(md5('opening-import-a-0001'),9,4)||'-'||
      substr(md5('opening-import-a-0001'),13,4)||'-'||substr(md5('opening-import-a-0001'),17,4)||'-'||
      substr(md5('opening-import-a-0001'),21,12))::uuid)),
  2::bigint,
  'the imported opening keeps one entry with two lines'
);
select lives_ok(
  $$select public.import_accounting_opening(
    'f9444444-4444-4444-8444-000000000003', null, '2026-01-01',
    '[{"account_id":"f9444444-4444-4444-8444-000000000105","debit":4000,"credit":0,"currency":"DOP"},
      {"account_id":"f9444444-4444-4444-8444-000000000106","debit":0,"credit":100,"currency":"USD","exchange_rate":40}]'::jsonb,
    'opening-import-c-0001'
  )$$,
  'a mixed-currency opening balances by base-currency totals'
);
select is(
  (select sum(l.base_debit) - sum(l.base_credit)
   from public.journal_lines l
   join public.journal_entries e on e.id = l.entry_id
   where e.dealer_id = 'f9444444-4444-4444-8444-000000000003' and e.source_type = 'opening_import'),
  0::numeric,
  'the mixed-currency opening stores balanced base amounts'
);
select throws_ok(
  $$select public.import_accounting_opening(
    'f9444444-4444-4444-8444-000000000002', null, '2026-01-01',
    '[{"account_id":"f9444444-4444-4444-8444-000000000103","debit":1000,"credit":0,"currency":"DOP"},
      {"account_id":"f9444444-4444-4444-8444-000000000104","debit":0,"credit":900,"currency":"DOP"}]'::jsonb,
    'opening-import-b-0001'
  )$$,
  '23514', null,
  'an unbalanced opening is rejected'
);
select throws_ok(
  $$select public.import_accounting_opening(
    'f9444444-4444-4444-8444-000000000002', null, '2026-01-01',
    '[{"account_id":"f9444444-4444-4444-8444-000000000101","debit":1000,"credit":0,"currency":"DOP"},
      {"account_id":"f9444444-4444-4444-8444-000000000104","debit":0,"credit":1000,"currency":"DOP"}]'::jsonb,
    'opening-import-b-0002'
  )$$,
  '23514', null,
  'an opening cannot use another dealer account'
);
select throws_ok(
  $$select public.import_accounting_opening(
    'f9444444-4444-4444-8444-000000000001', null, '2026-01-01',
    '[{"account_id":"f9444444-4444-4444-8444-000000000101","debit":1000,"credit":0,"currency":"DOP"},
      {"account_id":"f9444444-4444-4444-8444-000000000102","debit":0,"credit":1000,"currency":"DOP"}]'::jsonb,
    'opening-import-a-0002'
  )$$,
  '23505', null,
  'a second opening for the same dealer is rejected'
);
select throws_ok(
  $$insert into public.journal_entries (dealer_id, entry_date, description, source_type, source_id)
    values (
      'f9444444-4444-4444-8444-000000000001',
      '2026-01-01',
      'Concurrent duplicate opening',
      'opening_import',
      'f9444444-4444-4444-8444-000000000099'
    )$$,
  '23505', null,
  'the database rejects a second opening even when its idempotency key differs'
);

reset role;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
select throws_ok(
  $$select public.import_accounting_opening(
    'f9444444-4444-4444-8444-000000000002', null, '2026-01-01',
    '[{"account_id":"f9444444-4444-4444-8444-000000000103","debit":1000,"credit":0,"currency":"DOP"},
      {"account_id":"f9444444-4444-4444-8444-000000000104","debit":0,"credit":1000,"currency":"DOP"}]'::jsonb,
    'opening-import-b-0003'
  )$$,
  '42501', null,
  'authenticated cannot import an opening'
);

select * from finish();
rollback;
