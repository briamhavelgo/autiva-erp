create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

select plan(15);

create temp table cc_ids as
select
  gen_random_uuid() as dealer_id,
  gen_random_uuid() as cash_id,
  gen_random_uuid() as ar_id,
  gen_random_uuid() as ap_id,
  gen_random_uuid() as bank_id,
  gen_random_uuid() as inventory_id,
  gen_random_uuid() as income_id,
  gen_random_uuid() as expense_id,
  gen_random_uuid() as result_id,
  gen_random_uuid() as period_id,
  gen_random_uuid() as income_entry_id,
  gen_random_uuid() as expense_entry_id,
  gen_random_uuid() as income_source_id,
  gen_random_uuid() as expense_source_id,
  gen_random_uuid() as draft_entry_id,
  gen_random_uuid() as draft_source_id;

insert into public.dealers (id, name, slug, status)
select dealer_id, 'Close concurrency', 'cc-' || dealer_id::text, 'active' from cc_ids;

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
select dealer_id, 1, 'active', 'Close concurrency', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test'
from cc_ids;

insert into public.accounting_accounts (id, dealer_id, code, name, type)
select cash_id, dealer_id, '1100', 'Caja', 'asset'::public.accounting_account_type from cc_ids
union all select ar_id, dealer_id, '1200', 'CxC', 'asset'::public.accounting_account_type from cc_ids
union all select ap_id, dealer_id, '2100', 'CxP', 'liability'::public.accounting_account_type from cc_ids
union all select bank_id, dealer_id, '1110', 'Banco', 'asset'::public.accounting_account_type from cc_ids
union all select inventory_id, dealer_id, '1300', 'Inventario', 'asset'::public.accounting_account_type from cc_ids
union all select income_id, dealer_id, '4100', 'Ingresos', 'income'::public.accounting_account_type from cc_ids
union all select expense_id, dealer_id, '5100', 'Gastos', 'expense'::public.accounting_account_type from cc_ids
union all select result_id, dealer_id, '3100', 'Resultado', 'equity'::public.accounting_account_type from cc_ids;

insert into public.accounting_periods (id, dealer_id, name, starts_on, ends_on, status)
select period_id, dealer_id, '2026', '2026-01-01', '2026-12-31', 'open' from cc_ids;

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
select dealer_id, 'sale_credit', 'accounts_receivable', ar_id from cc_ids
union all select dealer_id, 'purchase_credit', 'accounts_payable', ap_id from cc_ids
union all select dealer_id, 'transfer', 'cash', cash_id from cc_ids
union all select dealer_id, 'transfer', 'bank', bank_id from cc_ids
union all select dealer_id, 'purchase_credit', 'inventory', inventory_id from cc_ids;

insert into public.journal_entries (id, dealer_id, entry_date, description, source_type, source_id)
select income_entry_id, dealer_id, '2026-06-01'::date, 'Ingreso cierre', 'test_income', income_source_id from cc_ids
union all
select expense_entry_id, dealer_id, '2026-06-02'::date, 'Gasto cierre', 'test_expense', expense_source_id from cc_ids;

insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit)
select dealer_id, income_entry_id, cash_id, 1000, 0, 'DOP'::public.currency, 1000, 0 from cc_ids
union all select dealer_id, income_entry_id, income_id, 0, 1000, 'DOP'::public.currency, 0, 1000 from cc_ids
union all select dealer_id, expense_entry_id, expense_id, 800, 0, 'DOP'::public.currency, 800, 0 from cc_ids
union all select dealer_id, expense_entry_id, cash_id, 0, 800, 'DOP'::public.currency, 0, 800 from cc_ids;

update public.journal_entries e set status = 'posted', posted_at = now()
from cc_ids i where e.id in (i.income_entry_id, i.expense_entry_id);

create function pg_temp.cc_conn(p_app text) returns text
language sql stable
as $$
  select format(
    'host=%s port=%s dbname=%s user=%s password=postgres application_name=%s',
    coalesce(host(inet_server_addr()), '127.0.0.1'),
    coalesce(inet_server_port(), 5432),
    current_database(), current_user, p_app
  )
$$;

create function pg_temp.cc_wait_until_blocked(p_app text) returns boolean
language plpgsql
as $$
declare v_attempt integer;
begin
  for v_attempt in 1..300 loop
    if exists (
      select 1 from pg_locks l join pg_stat_activity a on a.pid = l.pid
      where a.application_name = p_app and not l.granted
    ) then return true; end if;
    perform pg_sleep(0.01);
  end loop;
  return false;
end;
$$;

select set_config('request.jwt.claims', '{"role":"service_role"}', false);
select public.import_accounting_auxiliaries(
  (select dealer_id from cc_ids),
  null,
  (select period_id from cc_ids),
  '2026-12-31',
  '[
    {"role":"accounts_receivable","reference":"AR-0","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"accounts_payable","reference":"AP-0","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"cash","reference":"CASH-0","amount":"200","currency":"DOP","exchange_rate":null},
    {"role":"bank","reference":"BANK-0","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"inventory","reference":"INV-0","amount":"0","currency":"DOP","exchange_rate":null}
  ]'::jsonb,
  'close-concurrency-aux'
);
select is(dblink_connect('cc_a', pg_temp.cc_conn('cc_a')), 'OK', 'close session connects');
select is(dblink_connect('cc_b', pg_temp.cc_conn('cc_b')), 'OK', 'posting session connects');
select is(dblink_exec('cc_a', 'set request.jwt.claims = ''{"role":"service_role"}'''), 'SET', 'close session is service_role');
select is(dblink_exec('cc_b', 'set request.jwt.claims = ''{"role":"service_role"}'''), 'SET', 'posting session is service_role');
select is(dblink_exec('cc_a', 'begin'), 'BEGIN', 'close session starts');

select is(
  (select t.ok from cc_ids i, dblink('cc_a', format(
    'select 1 from pg_advisory_xact_lock(hashtextextended(%L, 0))',
    i.dealer_id::text || ':posting'
  )) as t(ok integer)),
  1,
  'close session holds the posting lock'
);

select isnt(
  (select t.id from cc_ids i, dblink('cc_a', format(
    'select public.close_accounting_year(%L, 2026, %L, %L)',
    i.dealer_id, i.result_id, 'Cierre concurrente'
  )) as t(id uuid)),
  null::uuid,
  'close session creates the result entry while holding the lock'
);

select is(dblink_exec('cc_b', 'begin'), 'BEGIN', 'posting session starts');
select is(
  (select dblink_exec('cc_b', format($sql$
    insert into public.journal_entries (id, dealer_id, entry_date, description, source_type, source_id)
    values (%L, %L, '2026-06-03'::date, 'Posting concurrente', 'concurrent_posting', %L);
    insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit)
    values
      (%L, %L, %L, 100, 0, 'DOP', 100, 0),
      (%L, %L, %L, 0, 100, 'DOP', 0, 100);
  $sql$, i.draft_entry_id, i.dealer_id, i.draft_source_id,
      i.dealer_id, i.draft_entry_id, i.cash_id,
      i.dealer_id, i.draft_entry_id, i.income_id))
  from cc_ids i),
  'INSERT 0 2',
  'posting session inserts an uncommitted draft'
);

select is(
  (select dblink_send_query('cc_b', format('select public.post_journal_entry(%L)', i.draft_entry_id)) from cc_ids i),
  1,
  'posting session dispatches the post'
);
select ok(pg_temp.cc_wait_until_blocked('cc_b'), 'posting waits for the close transaction lock');
select is(dblink_exec('cc_a', 'commit'), 'COMMIT', 'close session commits');

create temp table cc_result (id uuid, error text);
do $$
declare v_id uuid;
begin
  begin
    select t.id into v_id from dblink_get_result('cc_b') as t(id uuid);
    insert into cc_result values (v_id, null);
  exception when others then
    insert into cc_result values (null, SQLERRM);
  end;
end $$;

select ok((select error is not null from cc_result), 'posting fails after the close commits');
select is(
  (select p.status from public.accounting_periods p join cc_ids i on i.period_id = p.id),
  'closed',
  'the period is closed'
);
select is(
  (select count(*) from public.journal_entries e join cc_ids i on i.dealer_id = e.dealer_id where e.source_type = 'year_close'),
  1::bigint,
  'the annual result entry exists exactly once'
);

select dblink_disconnect('cc_a');
select dblink_disconnect('cc_b');
select * from finish();
