create extension if not exists pgtap with schema extensions;

begin;
select plan(4);

insert into public.dealers (id, name, slug, status)
values ('c9444444-4444-4444-8444-000000000001', 'Opening A', 'opening-a', 'active');

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('c9444444-4444-4444-8444-000000000001', 1, 'active', 'Opening A', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('c9444444-4444-4444-8444-000000000101', 'c9444444-4444-4444-8444-000000000001', '1100', 'Caja apertura', 'asset'),
  ('c9444444-4444-4444-8444-000000000102', 'c9444444-4444-4444-8444-000000000001', '3100', 'Capital apertura', 'equity');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('c9444444-4444-4444-8444-000000000001', 'Apertura 2026', '2026-01-01', '2026-12-31', 'open');

insert into public.journal_entries (id, dealer_id, entry_date, description, source_type, source_id, created_by)
values ('c9444444-4444-4444-8444-000000000201', 'c9444444-4444-4444-8444-000000000001', '2026-01-01', 'Apertura sintética', 'opening', 'c9444444-4444-4444-8444-000000000202', null);

insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit)
values
  ('c9444444-4444-4444-8444-000000000001', 'c9444444-4444-4444-8444-000000000201', 'c9444444-4444-4444-8444-000000000101', 1000, 0, 'DOP', 1000, 0),
  ('c9444444-4444-4444-8444-000000000001', 'c9444444-4444-4444-8444-000000000201', 'c9444444-4444-4444-8444-000000000102', 0, 1000, 'DOP', 0, 1000);

update public.journal_entries set status = 'posted', posted_at = now()
where id = 'c9444444-4444-4444-8444-000000000201';

select is(
  (select sum(debit) from public.journal_lines where entry_id = 'c9444444-4444-4444-8444-000000000201'),
  1000::numeric,
  'opening entry debits cash'
);
select is(
  (select sum(credit) from public.journal_lines where entry_id = 'c9444444-4444-4444-8444-000000000201'),
  1000::numeric,
  'opening entry credits equity'
);
select is(
  (select count(*) from public.journal_entries where source_type = 'opening' and dealer_id = 'c9444444-4444-4444-8444-000000000001'),
  1::bigint,
  'one synthetic opening entry exists'
);
select is(
  (select sum(base_debit) - sum(base_credit) from public.journal_lines where entry_id = 'c9444444-4444-4444-8444-000000000201'),
  0::numeric,
  'opening entry is balanced in base currency'
);

select * from finish();
rollback;
