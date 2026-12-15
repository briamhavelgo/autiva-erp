begin;
select plan(1);

insert into public.dealers (id, name, slug, status)
values ('da122222-2222-4222-8222-000000000001', 'Fiscal year boundary', 'fiscal-year-boundary', 'active');

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name,
   effective_from, approved_at, approver_name, approver_function, evidence_reference,
   fiscal_year_start_month)
values
  ('da122222-2222-4222-8222-000000000001', 1, 'active', 'Fiscal year boundary',
   '000000003', 'niif_pymes', 'NIIF para Pymes', '2026-01-01', now(), 'QA', 'QA',
   'test', 7);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select is(
  (
    select b.starts_on::text || '..' || b.ends_on::text
    from public.compute_fiscal_year_bounds(
      'da122222-2222-4222-8222-000000000001', extract(year from date '2027-06-30')::integer
    ) calendar_year
    cross join lateral public.compute_fiscal_year_bounds(
      'da122222-2222-4222-8222-000000000001',
      extract(year from date '2027-06-30')::integer
        - case when date '2027-06-30' < calendar_year.starts_on then 1 else 0 end
    ) b
  ),
  '2026-07-01..2027-06-30',
  'a June 2027 close belongs to the fiscal year starting July 2026'
);

select * from finish();
rollback;
