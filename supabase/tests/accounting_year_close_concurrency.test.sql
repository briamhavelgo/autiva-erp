create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

select plan(13);

create temp table ycc_ids as
select
  gen_random_uuid() as dealer_id,
  gen_random_uuid() as cash_id,
  gen_random_uuid() as ar_id,
  gen_random_uuid() as ap_id,
  gen_random_uuid() as bank_id,
  gen_random_uuid() as inventory_id,
  gen_random_uuid() as income_id,
  gen_random_uuid() as equity_id,
  gen_random_uuid() as result_id,
  gen_random_uuid() as regular_period_id,
  gen_random_uuid() as adj_period_id,
  gen_random_uuid() as base_entry_id,
  gen_random_uuid() as base_source_id,
  gen_random_uuid() as adj_entry_id,
  gen_random_uuid() as adj_source_id,
  gen_random_uuid() as reg_entry_id,
  gen_random_uuid() as reg_source_id;

insert into public.dealers (id, name, slug, status)
select dealer_id, 'Year close concurrency', 'ycc-' || dealer_id::text, 'active' from ycc_ids;

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name,
   effective_from, approved_at, approver_name, approver_function, evidence_reference)
select dealer_id, 1, 'active', 'Year close concurrency', '000000002', 'niif_pymes', 'NIIF para Pymes',
  current_date, now(), 'QA', 'QA', 'ycc-test'
from ycc_ids;

insert into public.accounting_accounts (id, dealer_id, code, name, type)
select cash_id, dealer_id, '1100', 'Caja', 'asset'::public.accounting_account_type from ycc_ids
union all select ar_id, dealer_id, '1200', 'CxC', 'asset'::public.accounting_account_type from ycc_ids
union all select ap_id, dealer_id, '2100', 'CxP', 'liability'::public.accounting_account_type from ycc_ids
union all select bank_id, dealer_id, '1110', 'Banco', 'asset'::public.accounting_account_type from ycc_ids
union all select inventory_id, dealer_id, '1300', 'Inventario', 'asset'::public.accounting_account_type from ycc_ids
union all select income_id, dealer_id, '4100', 'Ingresos', 'income'::public.accounting_account_type from ycc_ids
union all select equity_id, dealer_id, '3110', 'Capital', 'equity'::public.accounting_account_type from ycc_ids
union all select result_id, dealer_id, '3100', 'Resultado', 'equity'::public.accounting_account_type from ycc_ids;

insert into public.accounting_periods (id, dealer_id, name, starts_on, ends_on, status, is_adjustment)
select regular_period_id, dealer_id, '2026 Regular', '2026-01-01'::date, '2026-12-31'::date, 'open', false from ycc_ids
union all
select adj_period_id, dealer_id, '2026 Ajuste', '2026-12-31'::date, '2026-12-31'::date, 'open', true from ycc_ids;

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
select dealer_id, 'sale_credit', 'accounts_receivable', ar_id from ycc_ids
union all select dealer_id, 'purchase_credit', 'accounts_payable', ap_id from ycc_ids
union all select dealer_id, 'transfer', 'cash', cash_id from ycc_ids
union all select dealer_id, 'transfer', 'bank', bank_id from ycc_ids
union all select dealer_id, 'purchase_credit', 'inventory', inventory_id from ycc_ids;

insert into public.journal_entries (id, dealer_id, entry_date, description, source_type, source_id)
select base_entry_id, dealer_id, '2026-06-01'::date, 'Base ingreso', 'test_income', base_source_id from ycc_ids;

insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit)
select dealer_id, base_entry_id, cash_id, 500, 0, 'DOP'::public.currency, 500, 0 from ycc_ids
union all select dealer_id, base_entry_id, income_id, 0, 500, 'DOP'::public.currency, 0, 500 from ycc_ids;

select set_config('request.jwt.claims', '{"role":"service_role"}', false);
select public.post_journal_entry(base_entry_id) from ycc_ids;
select public.set_dealer_year_close_result_account((select dealer_id from ycc_ids), (select result_id from ycc_ids));

select public.import_accounting_auxiliaries(
  (select dealer_id from ycc_ids),
  null,
  (select regular_period_id from ycc_ids),
  '2026-12-31',
  '[
    {"role":"accounts_receivable","reference":"AR-0","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"accounts_payable","reference":"AP-0","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"cash","reference":"CASH-0","amount":"500","currency":"DOP","exchange_rate":null},
    {"role":"bank","reference":"BANK-0","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"inventory","reference":"INV-0","amount":"0","currency":"DOP","exchange_rate":null}
  ]'::jsonb,
  'ycc-aux-2026'
);

create function pg_temp.ycc_conn(p_app text) returns text
language sql stable
as $$
  select format(
    'host=%s port=%s dbname=%s user=%s password=postgres application_name=%s',
    coalesce(host(inet_server_addr()), '127.0.0.1'),
    coalesce(inet_server_port(), 5432),
    current_database(), current_user, p_app
  )
$$;

create function pg_temp.ycc_wait_blocked(p_app text) returns boolean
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

select is(dblink_connect('ycc_a', pg_temp.ycc_conn('ycc_a')), 'OK', 'session A connects');
select is(dblink_connect('ycc_b', pg_temp.ycc_conn('ycc_b')), 'OK', 'session B connects');
select dblink_exec('ycc_a', 'set request.jwt.claims = ''{"role":"service_role"}''');
select dblink_exec('ycc_b', 'set request.jwt.claims = ''{"role":"service_role"}''');
select dblink_exec('ycc_b', 'set lock_timeout = ''5s''');

-- Race 1: close_accounting_period vs reverse_journal_entry
select is(dblink_exec('ycc_a', 'begin'), 'BEGIN', 'period close session begins');
select is(
  (select t.ok from ycc_ids i, dblink('ycc_a', format(
    'select 1 from pg_advisory_xact_lock(hashtextextended(%L, 0))',
    i.dealer_id::text || ':posting'
  )) as t(ok integer)),
  1,
  'session A holds dealer posting advisory lock'
);
select is(
  (select t.ok from ycc_ids i, dblink('ycc_a', format(
    'select public.close_accounting_period(%L, %L)',
    i.regular_period_id, 'Cierre periodo concurrente'
  )) as t(ok text)),
  ''::text,
  'session A closes regular period under lock'
);
select is(
  (select dblink_send_query('ycc_b', format(
    'select public.reverse_journal_entry(%L, %L, %L)',
    i.base_entry_id, '2026-06-15'::date, 'Reverso concurrente'
  )) from ycc_ids i),
  1,
  'session B attempts reversal while period close holds lock'
);
select ok(pg_temp.ycc_wait_blocked('ycc_b'), 'reversal waits for dealer posting advisory lock');
select is(dblink_exec('ycc_a', 'commit'), 'COMMIT', 'period close commits');

create temp table ycc_rev_res (id text, err text);
do $$
declare v_id text;
begin
  select t.id into v_id from dblink_get_result('ycc_b', false) as t(id text);
  insert into ycc_rev_res values (v_id, dblink_error_message('ycc_b'));
  perform 1 from dblink_get_result('ycc_b', false) as t(id text);
end $$;

select ok(
  (select id is null and err is not null from ycc_rev_res),
  'reversal is rejected after period closes without partial entries'
);

-- Race 2: close_accounting_year vs adjustment balance-only posting
select dblink_exec('ycc_a', 'begin');
select 1 from dblink('ycc_a', format(
  'select 1 from pg_advisory_xact_lock(hashtextextended(%L, 0))',
  (select dealer_id::text || ':posting' from ycc_ids)
)) as t(ok integer);
select isnt(
  (select t.id from ycc_ids i, dblink('ycc_a', format(
    'select public.close_accounting_year(%L, 2026, %L, %L, null, false)',
    i.dealer_id, i.result_id, 'Cierre anual concurrente'
  )) as t(id uuid)),
  null::uuid,
  'session A closes fiscal year 2026'
);

select dblink_send_query('ycc_b', format($sql$
  do $adj$
  begin
    insert into public.journal_entries (id, dealer_id, entry_date, description, source_type, source_id)
    values (%L, %L, '2026-12-31'::date, 'Ajuste balance concurrente', 'manual_adjustment', %L);
    insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit)
    values
      (%L, %L, %L, 100, 0, 'DOP', 100, 0),
      (%L, %L, %L, 0, 100, 'DOP', 0, 100);
    perform public.post_journal_entry(%L);
  end
  $adj$;
$sql$, i.adj_entry_id, i.dealer_id, i.adj_source_id,
    i.dealer_id, i.adj_entry_id, i.cash_id,
    i.dealer_id, i.adj_entry_id, i.equity_id,
    i.adj_entry_id)) from ycc_ids i;

select ok(pg_temp.ycc_wait_blocked('ycc_b'), 'adjustment posting waits for year close lock');
select is(dblink_exec('ycc_a', 'commit'), 'COMMIT', 'year close commits');

do $$
declare v_status text;
begin
  select t.status into v_status from dblink_get_result('ycc_b', false) as t(status text);
  perform 1 from dblink_get_result('ycc_b', false) as t(status text);
end $$;

select is(
  (select status from public.journal_entries where id = (select adj_entry_id from ycc_ids)),
  'posted',
  'adjustment balance-only posting succeeds after year close'
);

select dblink_disconnect('ycc_a');
select dblink_disconnect('ycc_b');
select * from finish();
