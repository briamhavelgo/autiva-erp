create extension if not exists pgtap with schema extensions;

begin;
select plan(8);

insert into public.dealers (id, name, slug, status)
values
  ('f9444444-4444-4444-8444-000000000001', 'Opening import A', 'opening-import-a', 'active'),
  ('f9444444-4444-4444-8444-000000000002', 'Opening import B', 'opening-import-b', 'active');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('f9444444-4444-4444-8444-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('f9444444-4444-4444-8444-000000000101', 'f9444444-4444-4444-8444-000000000001', '1100', 'Caja', 'asset'),
  ('f9444444-4444-4444-8444-000000000102', 'f9444444-4444-4444-8444-000000000001', '3100', 'Capital', 'equity'),
  ('f9444444-4444-4444-8444-000000000103', 'f9444444-4444-4444-8444-000000000002', '1100', 'Caja B', 'asset'),
  ('f9444444-4444-4444-8444-000000000104', 'f9444444-4444-4444-8444-000000000002', '3100', 'Capital B', 'equity');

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
