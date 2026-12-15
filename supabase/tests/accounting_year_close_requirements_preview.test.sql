create extension if not exists pgtap with schema extensions;

begin;
select plan(9);

insert into public.dealers (id, name, slug, status)
values ('c1777777-7777-4777-8777-000000000001', 'Annual close requirements', 'annual-close-requirements', 'active');

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name,
   effective_from, approved_at, approver_name, approver_function, evidence_reference)
values
  ('c1777777-7777-4777-8777-000000000001', 1, 'active', 'Annual close requirements', '000000001',
   'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'pgTAP fixture');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('c1777777-7777-4777-8777-000000000101', 'c1777777-7777-4777-8777-000000000001', '1100', 'Caja', 'asset'),
  ('c1777777-7777-4777-8777-000000000102', 'c1777777-7777-4777-8777-000000000001', '1200', 'CxC', 'asset'),
  ('c1777777-7777-4777-8777-000000000103', 'c1777777-7777-4777-8777-000000000001', '2100', 'CxP', 'liability'),
  ('c1777777-7777-4777-8777-000000000104', 'c1777777-7777-4777-8777-000000000001', '1110', 'Banco', 'asset'),
  ('c1777777-7777-4777-8777-000000000105', 'c1777777-7777-4777-8777-000000000001', '1300', 'Inventario', 'asset'),
  ('c1777777-7777-4777-8777-000000000106', 'c1777777-7777-4777-8777-000000000001', '4100', 'Ingresos', 'income'),
  ('c1777777-7777-4777-8777-000000000107', 'c1777777-7777-4777-8777-000000000001', '5100', 'Gastos', 'expense'),
  ('c1777777-7777-4777-8777-000000000108', 'c1777777-7777-4777-8777-000000000001', '3100', 'Resultado', 'equity');

insert into public.accounting_periods (id, dealer_id, name, starts_on, ends_on, status, is_adjustment)
values
  ('c1777777-7777-4777-8777-000000000201', 'c1777777-7777-4777-8777-000000000001', 'Enero 2026', '2026-01-01', '2026-01-31', 'open', false),
  ('c1777777-7777-4777-8777-000000000202', 'c1777777-7777-4777-8777-000000000001', 'Febrero 2026', '2026-02-01', '2026-02-28', 'open', false),
  ('c1777777-7777-4777-8777-000000000203', 'c1777777-7777-4777-8777-000000000001', 'Ajuste 2026', '2026-12-01', '2026-12-31', 'open', true);

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
values
  ('c1777777-7777-4777-8777-000000000001', 'sale_credit', 'accounts_receivable', 'c1777777-7777-4777-8777-000000000102'),
  ('c1777777-7777-4777-8777-000000000001', 'purchase_credit', 'accounts_payable', 'c1777777-7777-4777-8777-000000000103'),
  ('c1777777-7777-4777-8777-000000000001', 'transfer', 'cash', 'c1777777-7777-4777-8777-000000000101'),
  ('c1777777-7777-4777-8777-000000000001', 'transfer', 'bank', 'c1777777-7777-4777-8777-000000000104'),
  ('c1777777-7777-4777-8777-000000000001', 'purchase_credit', 'inventory', 'c1777777-7777-4777-8777-000000000105');

insert into public.journal_entries (id, dealer_id, entry_date, description)
values
  ('c1777777-7777-4777-8777-000000000301', 'c1777777-7777-4777-8777-000000000001', '2026-01-15', 'Income for year close'),
  ('c1777777-7777-4777-8777-000000000302', 'c1777777-7777-4777-8777-000000000001', '2026-01-16', 'Expense for year close');

insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, base_debit, base_credit)
values
  ('c1777777-7777-4777-8777-000000000001', 'c1777777-7777-4777-8777-000000000301', 'c1777777-7777-4777-8777-000000000108', 100, 0, 100, 0),
  ('c1777777-7777-4777-8777-000000000001', 'c1777777-7777-4777-8777-000000000301', 'c1777777-7777-4777-8777-000000000106', 0, 100, 0, 100),
  ('c1777777-7777-4777-8777-000000000001', 'c1777777-7777-4777-8777-000000000302', 'c1777777-7777-4777-8777-000000000107', 40, 0, 40, 0),
  ('c1777777-7777-4777-8777-000000000001', 'c1777777-7777-4777-8777-000000000302', 'c1777777-7777-4777-8777-000000000108', 0, 40, 0, 40);

update public.journal_entries
set status = 'posted', posted_at = now()
where id in (
  'c1777777-7777-4777-8777-000000000301',
  'c1777777-7777-4777-8777-000000000302'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.set_dealer_year_close_result_account(
  'c1777777-7777-4777-8777-000000000001',
  'c1777777-7777-4777-8777-000000000108'
);
select public.import_accounting_auxiliaries(
  'c1777777-7777-4777-8777-000000000001', null, 'c1777777-7777-4777-8777-000000000201', '2026-01-31',
  '[
    {"role":"accounts_receivable","reference":"AR-JAN","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"accounts_payable","reference":"AP-JAN","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"cash","reference":"CASH-JAN","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"bank","reference":"BANK-JAN","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"inventory","reference":"INV-JAN","amount":"0","currency":"DOP","exchange_rate":null}
  ]'::jsonb,
  'annual-close-requirements-jan'
);
select public.import_accounting_auxiliaries(
  'c1777777-7777-4777-8777-000000000001', null, 'c1777777-7777-4777-8777-000000000202', '2026-02-28',
  '[
    {"role":"accounts_receivable","reference":"AR-FEB-V1","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"accounts_payable","reference":"AP-FEB-V1","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"cash","reference":"CASH-FEB-V1","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"bank","reference":"BANK-FEB-V1","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"inventory","reference":"INV-FEB-V1","amount":"0","currency":"DOP","exchange_rate":null}
  ]'::jsonb,
  'annual-close-requirements-feb-v1'
);
select public.import_accounting_auxiliaries(
  'c1777777-7777-4777-8777-000000000001', null, 'c1777777-7777-4777-8777-000000000202', '2026-02-28',
  '[
    {"role":"accounts_receivable","reference":"AR-FEB-V2","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"accounts_payable","reference":"AP-FEB-V2","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"cash","reference":"CASH-FEB-V2","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"bank","reference":"BANK-FEB-V2","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"inventory","reference":"INV-FEB-V2","amount":"1","currency":"DOP","exchange_rate":null}
  ]'::jsonb,
  'annual-close-requirements-feb-v2'
);

create function pg_temp.preview_year_close_requirements(
  p_dealer_id uuid,
  p_fiscal_year integer,
  p_result_account_id uuid,
  p_close_open_periods boolean
)
returns jsonb
language plpgsql
as $function$
declare
  v_preview jsonb;
begin
  if to_regprocedure('public.preview_accounting_year_close(uuid,integer,uuid,boolean)') is null then
    return null;
  end if;

  execute 'select public.preview_accounting_year_close($1, $2, $3, $4)'
    into v_preview
    using p_dealer_id, p_fiscal_year, p_result_account_id, p_close_open_periods;
  return v_preview;
end;
$function$;

create temporary table annual_preview_fixture as
select pg_temp.preview_year_close_requirements(
  'c1777777-7777-4777-8777-000000000001',
  2026,
  'c1777777-7777-4777-8777-000000000108',
  true
) as preview;

select ok(
  to_regprocedure('public.preview_accounting_year_close(uuid,integer,uuid,boolean)') is not null,
  'the annual preview overload accepts the expected result account and mass-close option'
);
select is(
  (select preview->>'can_close' from annual_preview_fixture),
  'false',
  'annual preview blocks the year when one selected regular period has an auxiliary mismatch'
);
select is(
  (select jsonb_array_length(preview->'period_closures') from annual_preview_fixture),
  2,
  'annual preview evaluates both affected regular periods and excludes the adjustment period'
);
select is(
  (select p->>'can_close'
   from annual_preview_fixture,
        jsonb_array_elements(coalesce(preview->'period_closures', '[]'::jsonb)) p
   where p->>'period_id' = 'c1777777-7777-4777-8777-000000000201'),
  'true',
  'the first regular period with matching auxiliaries remains eligible'
);
select is(
  (select p->>'can_close'
   from annual_preview_fixture,
        jsonb_array_elements(coalesce(preview->'period_closures', '[]'::jsonb)) p
   where p->>'period_id' = 'c1777777-7777-4777-8777-000000000202'),
  'false',
  'the later regular period with the latest mismatching snapshot blocks the mass close'
);
select is(
  (select r->>'status'
   from annual_preview_fixture,
        jsonb_array_elements(coalesce(preview->'period_closures', '[]'::jsonb)) p,
        jsonb_array_elements(coalesce(p->'requirements', '[]'::jsonb)) r
   where p->>'period_id' = 'c1777777-7777-4777-8777-000000000202'
     and r->>'id' = 'auxiliary:inventory'),
  'blocking',
  'the blocked period identifies inventory as the failed requirement'
);
select throws_ok(
  $$select public.close_accounting_year(
    'c1777777-7777-4777-8777-000000000001', 2026,
    'c1777777-7777-4777-8777-000000000108', 'Atomic annual close', null, true
  )$$,
  '23514', null,
  'the effective annual executor rejects the batch when a selected regular period fails'
);
select is(
  (select count(*) from public.journal_entries
   where dealer_id = 'c1777777-7777-4777-8777-000000000001'
     and source_type = 'year_close'),
  0::bigint,
  'a rejected annual close leaves no year-close journal entry'
);
select is(
  (select string_agg(id::text || ':' || status, '|' order by starts_on)
   from public.accounting_periods
   where id in (
     'c1777777-7777-4777-8777-000000000201',
     'c1777777-7777-4777-8777-000000000202',
     'c1777777-7777-4777-8777-000000000203'
   )),
  'c1777777-7777-4777-8777-000000000201:open|c1777777-7777-4777-8777-000000000202:open|c1777777-7777-4777-8777-000000000203:open',
  'rollback leaves both regular periods and the eligible adjustment period open'
);

select * from finish();
rollback;
