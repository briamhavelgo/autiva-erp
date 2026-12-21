create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

select plan(23);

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
  gen_random_uuid() as alternate_result_id,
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
union all select result_id, dealer_id, '3100', 'Resultado', 'equity'::public.accounting_account_type from cc_ids
union all select alternate_result_id, dealer_id, '3110', 'Resultado alterno', 'equity'::public.accounting_account_type from cc_ids;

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

-- Estas pruebas contabilizan como servicio: sin claim de rol se exige accounting.post.
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
select public.post_journal_entry(income_entry_id)
from cc_ids;
select public.post_journal_entry(expense_entry_id)
from cc_ids;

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
select public.set_dealer_year_close_result_account(
  (select dealer_id from cc_ids),
  (select result_id from cc_ids)
);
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
select dblink_exec('cc_b', 'set lock_timeout = ''5s''');
select is(dblink_exec('cc_b', 'begin'), 'BEGIN', 'posting transaction starts before the close lock');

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
    'select public.close_accounting_year(%L, 2026, %L, %L, null, true)',
    i.dealer_id, i.result_id, 'Cierre concurrente'
  )) as t(id uuid)),
  null::uuid,
  'close session creates the result entry while holding the lock'
);

select is(
  (select dblink_send_query('cc_b', format($sql$
    do $posting$
    begin
      insert into public.journal_entries (id, dealer_id, entry_date, description, source_type, source_id)
      values (%L, %L, '2026-06-03'::date, 'Posting concurrente', 'concurrent_posting', %L);
      insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit)
      values
        (%L, %L, %L, 100, 0, 'DOP', 100, 0),
        (%L, %L, %L, 0, 100, 'DOP', 0, 100);
      perform public.post_journal_entry(%L);
    end
    $posting$;
  $sql$, i.draft_entry_id, i.dealer_id, i.draft_source_id,
      i.dealer_id, i.draft_entry_id, i.cash_id,
      i.dealer_id, i.draft_entry_id, i.income_id,
      i.draft_entry_id)) from cc_ids i),
  1,
  'posting session asynchronously creates and posts while the close holds the lock'
);
select ok(pg_temp.cc_wait_until_blocked('cc_b'), 'posting waits for the close transaction lock');
select is(
  (select count(*) from public.journal_entries e join cc_ids i on e.id = i.draft_entry_id),
  0::bigint,
  'the in-flight draft remains invisible while posting waits'
);
select is(dblink_exec('cc_a', 'commit'), 'COMMIT', 'close session commits');

create temp table cc_result (status text, error text);
do $$
declare v_status text;
begin
  select t.status into v_status from dblink_get_result('cc_b', false) as t(status text);
  insert into cc_result values (v_status, dblink_error_message('cc_b'));
  perform 1 from dblink_get_result('cc_b', false) as t(status text);
end $$;
select dblink_exec('cc_b', 'rollback');

select ok(
  (select status is null and error like '%Se requiere exactamente un período de ajuste abierto para contabilizar en este año.%'
   from cc_result),
  'posting is rejected by the closed-year adjustment-period guard'
);
select is(
  (select p.status from public.accounting_periods p join cc_ids i on i.period_id = p.id),
  'closed',
  'the period is closed'
);
select ok(
  (select count(*) = 1
   from public.journal_entries e join cc_ids i on i.dealer_id = e.dealer_id
   where e.source_type = 'year_close')
  and not exists (select 1 from public.journal_entries e join cc_ids i on e.id = i.draft_entry_id),
  'the annual result exists once and the failed posting left no draft'
);

select is(dblink_exec('cc_a', 'begin'), 'BEGIN', 'configuration race session starts');
select dblink_connect('cc_c', pg_temp.cc_conn('cc_c'));
select dblink_exec('cc_c', 'set request.jwt.claims = ''{"role":"service_role"}''');
select is(
  (select t.ok from cc_ids i, dblink('cc_a', format(
    'select 1 from pg_advisory_xact_lock(hashtextextended(%L, 0))',
    i.dealer_id::text || ':posting'
  )) as t(ok integer)),
  1,
  'configuration race session holds the posting lock'
);
select is(
  (select dblink_send_query('cc_c', format(
    'select public.close_accounting_year(%L, 2026, %L, %L, null, false)',
    i.dealer_id, i.result_id, 'Cierre con vista previa concurrente'
  )) from cc_ids i),
  1,
  'close starts with the previewed account as precondition'
);
select ok(pg_temp.cc_wait_until_blocked('cc_c'), 'close waits before reading the selected account');
select is(
  (select t.ok from cc_ids i, dblink('cc_a', format(
    'select public.set_dealer_year_close_result_account(%L, %L)',
    i.dealer_id, i.alternate_result_id
  )) as t(ok text)),
  ''::text,
  'selection changes while holding the shared configuration lock'
);
select is(dblink_exec('cc_a', 'commit'), 'COMMIT', 'configuration change commits before waiting close resumes');

create temp table cc_stale_result (status text, message text);
do $$
declare v_status text;
begin
  select t.status into v_status from dblink_get_result('cc_c', false) as t(status text);
  insert into cc_stale_result values (v_status, dblink_error_message('cc_c'));
  perform 1 from dblink_get_result('cc_c', false) as t(status text);
end
$$;
select ok(
  (select status is null and message like '%La cuenta de resultado cambió; regenera la vista previa.%'
   from cc_stale_result),
  'close rejects the stale preview after the selection change'
);
select is(
  (select s.default_result_account_id
   from public.dealer_accounting_settings s join cc_ids i using (dealer_id)),
  (select alternate_result_id from cc_ids),
  'the serialized account change remains selected'
);

select dblink_disconnect('cc_a');
select dblink_disconnect('cc_b');
select dblink_disconnect('cc_c');
select * from finish();
