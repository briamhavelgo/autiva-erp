-- dblink sessions need a committed fixture; all fixture identifiers are generated per run.
create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

select plan(17);

create temporary table pcsc_ids as
select
  gen_random_uuid() as dealer_id,
  gen_random_uuid() as finance_id,
  gen_random_uuid() as owner_id,
  gen_random_uuid() as accounting_account_id,
  gen_random_uuid() as cash_box_id,
  gen_random_uuid() as submission_id;

create temporary table pcsc_checks (
  ordinal integer primary key,
  passed boolean not null,
  label text not null,
  detail text
);
create temporary table pcsc_errors (scope text not null, detail text not null);
create temporary table pcsc_results (session_name text primary key, voucher_id uuid);

create function pg_temp.pcsc_check(p_ordinal integer, p_passed boolean, p_label text, p_detail text default null)
returns void language sql
as $$ insert into pcsc_checks values (p_ordinal, coalesce(p_passed, false), p_label, p_detail) $$;

create function pg_temp.pcsc_conn(p_app text) returns text
language sql stable
as $$
  select format(
    'host=%s port=%s dbname=%s user=%s password=postgres application_name=%s',
    coalesce(host(inet_server_addr()), '127.0.0.1'),
    coalesce(inet_server_port(), 5432),
    current_database(), current_user, p_app
  )
$$;

create function pg_temp.pcsc_wait_blocked(p_waiter text, p_blocker text) returns boolean
language plpgsql
as $$
declare v_deadline timestamptz := clock_timestamp() + interval '8 seconds';
begin
  loop
    if exists (
      select 1
      from pg_stat_activity waiting
      join pg_stat_activity blocker on blocker.pid = any(pg_blocking_pids(waiting.pid))
      where waiting.application_name = p_waiter and blocker.application_name = p_blocker
    ) then
      return true;
    end if;
    if clock_timestamp() >= v_deadline then return false; end if;
    perform pg_sleep(0.01);
  end loop;
end;
$$;

create function pg_temp.pcsc_close(p_conn text, p_may_be_busy boolean) returns void
language plpgsql
as $$
begin
  if p_conn = any(coalesce(dblink_get_connections(), array[]::text[])) then
    if p_may_be_busy then
      if dblink_is_busy(p_conn) = 1 then
        begin
          perform dblink_cancel_query(p_conn);
        exception when others then
          insert into pcsc_errors values (p_conn || ' cancel', sqlstate || ': ' || sqlerrm);
        end;
      end if;
      begin
        perform 1 from dblink_get_result(p_conn, false) as t(value text);
        perform 1 from dblink_get_result(p_conn, false) as t(value text);
      exception when others then
        insert into pcsc_errors values (p_conn || ' drain', sqlstate || ': ' || sqlerrm);
      end;
    end if;
    begin
      perform dblink_exec(p_conn, 'rollback');
    exception when others then
      insert into pcsc_errors values (p_conn || ' rollback', sqlstate || ': ' || sqlerrm);
    end;
    begin
      perform dblink_disconnect(p_conn);
    exception when others then
      insert into pcsc_errors values (p_conn || ' disconnect', sqlstate || ': ' || sqlerrm);
    end;
  end if;
end;
$$;

-- Commit only this test's fixture so both independent sessions can see it.
begin;
insert into public.dealers (id, name, slug, status)
select dealer_id, 'Petty cash submission concurrency', 'pcsc-' || dealer_id::text, 'active' from pcsc_ids;
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select '00000000-0000-0000-0000-000000000000', user_id, 'authenticated', 'authenticated',
       user_id::text || '@pcsc.test', '', now(), '', '', '', '', '', '', '',
       '{"provider":"email","providers":["email"]}', '{}', now(), now()
from pcsc_ids
cross join lateral (values (finance_id), (owner_id)) as users(user_id);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles p
set dealer_id = i.dealer_id,
    role = case p.id when i.finance_id then 'finance'::public.user_role else 'owner'::public.user_role end
from pcsc_ids i
where p.id in (i.finance_id, i.owner_id);
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.accounting_accounts (id, dealer_id, code, name, type)
select accounting_account_id, dealer_id, 'PCSC-1', 'Caja chica concurrente',
       'asset'::public.accounting_account_type
from pcsc_ids;
insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name,
   effective_from, approved_at, approver_name, approver_function, evidence_reference)
select dealer_id, 1, 'active', 'Petty cash submission concurrency', '000000005',
       'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test'
from pcsc_ids;
insert into public.cash_boxes
  (id, dealer_id, name, currency, accounting_account_id, balance, opening_balance, is_active, open_at)
select cash_box_id, dealer_id, 'Caja chica concurrente', 'DOP', accounting_account_id,
       10000, 10000, true, now()
from pcsc_ids;
select set_config('request.jwt.claim.role', 'service_role', true);
select public.configure_petty_cash_box(
  (select dealer_id from pcsc_ids),
  (select owner_id from pcsc_ids),
  (select cash_box_id from pcsc_ids),
  (select finance_id from pcsc_ids),
  (select owner_id from pcsc_ids),
  10000, 2000, 3000, true
);
commit;

do $$
declare
  i record;
  v_sent integer;
  v_id uuid;
  v_sqlstate text;
  v_message text;
  v_a_pending boolean := false;
  v_b_pending boolean := false;
begin
  begin
    select * into i from pcsc_ids;
    perform pg_temp.pcsc_check(1, dblink_connect('pcsc_a', pg_temp.pcsc_conn('pcsc_a')) = 'OK',
      'first independent session connects');
    perform pg_temp.pcsc_check(2, dblink_connect('pcsc_b', pg_temp.pcsc_conn('pcsc_b')) = 'OK',
      'second independent session connects');
    perform pg_temp.pcsc_check(3, dblink_exec('pcsc_a', 'set request.jwt.claim.role = ''service_role''') = 'SET',
      'first session uses the authorized server role');
    perform pg_temp.pcsc_check(4, dblink_exec('pcsc_b', 'set request.jwt.claim.role = ''service_role''') = 'SET',
      'second session uses the authorized server role');
    perform dblink_exec('pcsc_a', 'set lock_timeout = ''12s''');
    perform dblink_exec('pcsc_b', 'set lock_timeout = ''12s''');
    perform dblink_exec('pcsc_a', 'set statement_timeout = ''20s''');
    perform dblink_exec('pcsc_b', 'set statement_timeout = ''20s''');
    perform pg_temp.pcsc_check(5, dblink_exec('pcsc_a', 'begin') = 'BEGIN',
      'first submission holds its transaction open');

    v_sent := dblink_send_query('pcsc_a', format($query$
      select public.create_petty_cash_disbursement(
        %L, %L, (select id from public.petty_cash_boxes where cash_box_id = %L),
        250, current_date, 'Proveedor concurrente', 'Token concurrente', %L
      )
    $query$, i.dealer_id, i.finance_id, i.cash_box_id, i.submission_id));
    v_a_pending := v_sent = 1;
    perform pg_temp.pcsc_check(6, v_a_pending, 'first keyed call is sent asynchronously', v_sent::text);
    insert into pcsc_results
    select 'a', result.voucher_id from dblink_get_result('pcsc_a') as result(voucher_id uuid);
    perform 1 from dblink_get_result('pcsc_a', false) as result(voucher_id uuid);
    v_a_pending := false;
    select voucher_id into v_id from pcsc_results where session_name = 'a';
    perform pg_temp.pcsc_check(7, v_id is not null, 'first call creates and returns a voucher');

    v_sent := dblink_send_query('pcsc_b', format($query$
      select public.create_petty_cash_disbursement(
        %L, %L, (select id from public.petty_cash_boxes where cash_box_id = %L),
        250, current_date, 'Proveedor concurrente', 'Token concurrente', %L
      )
    $query$, i.dealer_id, i.finance_id, i.cash_box_id, i.submission_id));
    v_b_pending := v_sent = 1;
    perform pg_temp.pcsc_check(8, v_b_pending, 'replay is dispatched asynchronously', v_sent::text);
    perform pg_temp.pcsc_check(9, pg_temp.pcsc_wait_blocked('pcsc_b', 'pcsc_a'),
      'replay waits on the in-flight submission transaction');
    perform pg_temp.pcsc_check(10, dblink_exec('pcsc_a', 'commit') = 'COMMIT',
      'first submission commits before replay resumes');

    insert into pcsc_results
    select 'b', result.voucher_id from dblink_get_result('pcsc_b') as result(voucher_id uuid);
    perform 1 from dblink_get_result('pcsc_b', false) as result(voucher_id uuid);
    v_b_pending := false;
    perform pg_temp.pcsc_check(11,
      (select a.voucher_id = b.voucher_id
       from pcsc_results a cross join pcsc_results b
       where a.session_name = 'a' and b.session_name = 'b'),
      'concurrent same-key call returns the first voucher id');
    perform pg_temp.pcsc_check(12,
      (select count(*) = 1 from public.petty_cash_disbursements d
       where d.dealer_id = i.dealer_id and d.description = 'Token concurrente'),
      'concurrent replay persists one voucher');
    perform pg_temp.pcsc_check(13,
      (select count(*) = 1 from public.transactions t
       where t.dealer_id = i.dealer_id and t.note = 'Vale caja chica: Token concurrente'),
      'concurrent replay persists one cash movement');
    perform pg_temp.pcsc_check(14,
      (select count(*) = 1
       from public.petty_cash_disbursements d
       join public.transactions t on t.id = d.transaction_id and t.dealer_id = d.dealer_id
       where d.dealer_id = i.dealer_id and d.description = 'Token concurrente'
         and t.amount = 250 and t.cash_box_id = i.cash_box_id),
      'the single movement belongs to the single voucher and its cash box');
    perform pg_temp.pcsc_check(15,
      (select c.balance = 9750 from public.cash_boxes c where c.id = i.cash_box_id),
      'cash balance is debited exactly once');
  exception
  when query_canceled then
    get stacked diagnostics v_sqlstate = returned_sqlstate, v_message = message_text;
    insert into pcsc_errors values ('concurrency execution', v_sqlstate || ': ' || v_message);
  when others then
    get stacked diagnostics v_sqlstate = returned_sqlstate, v_message = message_text;
    insert into pcsc_errors values ('concurrency execution', v_sqlstate || ': ' || v_message);
  end;

  begin
    perform pg_temp.pcsc_close('pcsc_a', v_a_pending);
  exception when others then
    get stacked diagnostics v_sqlstate = returned_sqlstate, v_message = message_text;
    insert into pcsc_errors values ('first session teardown', v_sqlstate || ': ' || v_message);
  end;
  begin
    perform pg_temp.pcsc_close('pcsc_b', v_b_pending);
  exception when others then
    get stacked diagnostics v_sqlstate = returned_sqlstate, v_message = message_text;
    insert into pcsc_errors values ('second session teardown', v_sqlstate || ': ' || v_message);
  end;
  perform pg_temp.pcsc_check(16,
    not ('pcsc_a' = any(coalesce(dblink_get_connections(), array[]::text[])))
    and not ('pcsc_b' = any(coalesce(dblink_get_connections(), array[]::text[]))),
    'both asynchronous sessions are closed');
end;
$$;

-- Delete only this run's committed fixture, after both remote sessions are gone.
do $$
declare v_sqlstate text; v_message text;
begin
  begin
    delete from public.petty_cash_disbursements
    where dealer_id = (select dealer_id from pcsc_ids);
    delete from public.transactions
    where dealer_id = (select dealer_id from pcsc_ids);
    -- Cascade cleanup must bypass only the default-stage delete guard for this fixture.
    alter table public.dealer_lead_stages
      disable trigger dealer_lead_stages_enforce_config;
    delete from public.dealers where id = (select dealer_id from pcsc_ids);
    alter table public.dealer_lead_stages
      enable trigger dealer_lead_stages_enforce_config;
    delete from auth.users where id in (
      (select finance_id from pcsc_ids), (select owner_id from pcsc_ids)
    );
    perform pg_temp.pcsc_check(17,
      not exists (select 1 from public.dealers where id = (select dealer_id from pcsc_ids))
      and not exists (select 1 from auth.users where id in (
        (select finance_id from pcsc_ids), (select owner_id from pcsc_ids)
      )),
      'only this test fixture is removed for safe reruns');
  exception when others then
    get stacked diagnostics v_sqlstate = returned_sqlstate, v_message = message_text;
    insert into pcsc_errors values ('fixture teardown', v_sqlstate || ': ' || v_message);
    insert into pcsc_checks values (17, false, 'only this test fixture is removed for safe reruns',
                                    v_sqlstate || ': ' || v_message)
    on conflict (ordinal) do update set passed = false, detail = excluded.detail;
  end;
end;
$$;

insert into pcsc_checks
select n, false, 'concurrency sequence aborted', null
from generate_series(1, 16) n
where not exists (select 1 from pcsc_checks c where c.ordinal = n);

select ok(c.passed and not exists (select 1 from pcsc_errors),
          c.label || coalesce(': ' || c.detail, '') ||
            coalesce(' | runtime: ' || (select string_agg(scope || ': ' || detail, '; ') from pcsc_errors), ''))
from pcsc_checks c
order by c.ordinal;

select * from finish();
