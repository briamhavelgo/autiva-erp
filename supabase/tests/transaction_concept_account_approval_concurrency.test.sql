-- dblink needs committed fixtures. Setup is atomic; runtime SQL errors are
-- captured, both sessions are closed independently, then only our rows are removed.
-- A killed coordinator cannot run SQL teardown; its committed UUID fixture may remain.
create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

select plan(25);

create temp table tca_ids as
select
  gen_random_uuid() as dealer_id,
  gen_random_uuid() as owner_id,
  gen_random_uuid() as finance_id,
  gen_random_uuid() as viewer_id,
  gen_random_uuid() as original_account_id,
  gen_random_uuid() as proposed_account_id,
  gen_random_uuid() as concept_revoke_id,
  gen_random_uuid() as concept_approve_id,
  gen_random_uuid() as proposal_revoke_id,
  gen_random_uuid() as proposal_approve_id;

create temp table tca_checks (
  ordinal integer primary key,
  passed boolean not null,
  label text not null,
  detail text
);
create temp table tca_outcomes (
  label text primary key,
  did_error boolean not null,
  sqlstate text,
  result text
);
create temp table tca_errors (
  scope text not null,
  detail text not null
);

create function pg_temp.tca_check(p_ordinal integer, p_passed boolean, p_label text, p_detail text default null)
returns void language sql
as $$
  insert into tca_checks values (p_ordinal, coalesce(p_passed, false), p_label, p_detail)
$$;

create function pg_temp.tca_conn(p_app text) returns text
language sql stable
as $$
  select format(
    'host=%s port=%s dbname=%s user=%s password=postgres application_name=%s',
    coalesce(host(inet_server_addr()), '127.0.0.1'),
    coalesce(inet_server_port(), 5432),
    current_database(), current_user, p_app
  )
$$;

create function pg_temp.tca_wait_blocked_by(p_app text, p_blocker text) returns boolean
language plpgsql
as $$
declare
  v_deadline timestamptz := clock_timestamp() + interval '10 seconds';
begin
  loop
    if exists (
      select 1
      from pg_stat_activity waiting
      join pg_stat_activity blocker
        on blocker.pid = any(pg_blocking_pids(waiting.pid))
      where waiting.application_name = p_app
        and blocker.application_name = p_blocker
    ) then
      return true;
    end if;
    if clock_timestamp() >= v_deadline then
      return false;
    end if;
    perform pg_sleep(0.01);
  end loop;
end;
$$;

create function pg_temp.tca_capture(p_conn text, p_label text) returns void
language plpgsql
as $$
declare
  v_result text;
begin
  begin
    select t.result into v_result
    from dblink_get_result(p_conn) as t(result text);
    insert into tca_outcomes (label, did_error, result)
    values (p_label, false, v_result);
  exception
  when query_canceled then
    insert into tca_outcomes (label, did_error, sqlstate, result)
    values (p_label, true, sqlstate, sqlerrm);
  when others then
    insert into tca_outcomes (label, did_error, sqlstate, result)
    values (p_label, true, sqlstate, sqlerrm);
  end;
  perform 1 from dblink_get_result(p_conn, false) as t(result text);
end;
$$;

create function pg_temp.tca_close(p_conn text, p_pending boolean) returns void
language plpgsql
as $$
begin
  if p_conn = any(coalesce(dblink_get_connections(), array[]::text[])) then
    if p_pending then
      begin
        if dblink_is_busy(p_conn) = 1 then
          perform dblink_cancel_query(p_conn);
        end if;
      exception
      when query_canceled then
        insert into tca_errors values (p_conn || ' cancel', sqlstate || ': ' || sqlerrm);
      when others then
        insert into tca_errors values (p_conn || ' cancel', sqlstate || ': ' || sqlerrm);
      end;
      begin
        perform 1 from dblink_get_result(p_conn, false) as t(result text);
        perform 1 from dblink_get_result(p_conn, false) as t(result text);
      exception
      when query_canceled then
        insert into tca_errors values (p_conn || ' drain', sqlstate || ': ' || sqlerrm);
      when others then
        insert into tca_errors values (p_conn || ' drain', sqlstate || ': ' || sqlerrm);
      end;
    end if;
    begin
      perform dblink_disconnect(p_conn);
    exception
    when query_canceled then
      insert into tca_errors values (p_conn || ' disconnect', sqlstate || ': ' || sqlerrm);
    when others then
      insert into tca_errors values (p_conn || ' disconnect', sqlstate || ': ' || sqlerrm);
    end;
  end if;
end;
$$;

-- Commit only a complete fixture: a failed setup cannot leave partial rows visible to dblink.
begin;
insert into public.dealers (id, name, slug, status)
select dealer_id, 'Concept approval concurrency', 'tca-' || dealer_id::text, 'active'
from tca_ids;

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  '00000000-0000-0000-0000-000000000000', user_id, 'authenticated', 'authenticated',
  user_id::text || '@tca.example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{}', now(), now()
from tca_ids
cross join lateral (values (owner_id), (finance_id), (viewer_id)) as users(user_id);

select set_config('autiva.bypass_profile_trigger', 'true', false);
update public.profiles p
set dealer_id = i.dealer_id,
    role = case p.id when i.owner_id then 'owner'::public.user_role
                      when i.finance_id then 'finance'::public.user_role
                      else 'viewer'::public.user_role end
from tca_ids i
where p.id in (i.owner_id, i.finance_id, i.viewer_id);
select set_config('autiva.bypass_profile_trigger', 'false', false);

insert into public.accounting_accounts (id, dealer_id, code, name, type)
select original_account_id, dealer_id, 'TCA-1', 'Cuenta original', 'asset'::public.accounting_account_type
from tca_ids
union all
select proposed_account_id, dealer_id, 'TCA-2', 'Cuenta propuesta', 'asset'::public.accounting_account_type
from tca_ids;

insert into public.transaction_concepts (id, dealer_id, name, scope, direction, account_id)
select concept_revoke_id, dealer_id, 'Revocación concurrente', 'gasto', 'salida', original_account_id
from tca_ids
union all
select concept_approve_id, dealer_id, 'Aprobación concurrente', 'gasto', 'salida', original_account_id
from tca_ids;

insert into public.transaction_concept_approvers (dealer_id, profile_id, designated_by)
select dealer_id, viewer_id, owner_id from tca_ids;

insert into public.transaction_concept_proposals
  (id, dealer_id, concept_id, proposed_account_id, proposed_by)
select proposal_revoke_id, dealer_id, concept_revoke_id, proposed_account_id, finance_id
from tca_ids
union all
select proposal_approve_id, dealer_id, concept_approve_id, proposed_account_id, finance_id
from tca_ids;
commit;

do $$
declare
  i record;
  v_count integer;
  v_ok integer;
  v_sqlstate text;
  v_message text;
  v_approve_pending boolean := false;
  v_revoke_pending boolean := false;
begin
  begin
    perform set_config('lock_timeout', '5s', true);
    select * into i from tca_ids;

    perform pg_temp.tca_check(1,
      dblink_connect('tca_approve', pg_temp.tca_conn('tca_approve')) = 'OK',
      'approval session connects as the local test role');
    perform pg_temp.tca_check(2,
      dblink_connect('tca_revoke', pg_temp.tca_conn('tca_revoke')) = 'OK',
      'revocation session connects as the local test role');

    perform dblink_exec('tca_approve', 'set role authenticated');
    perform dblink_exec('tca_revoke', 'set role authenticated');
    perform dblink_exec('tca_approve', 'set statement_timeout = ''15s''');
    perform dblink_exec('tca_revoke', 'set statement_timeout = ''15s''');
    perform dblink_exec('tca_approve', 'set lock_timeout = ''12s''');
    perform dblink_exec('tca_revoke', 'set lock_timeout = ''12s''');
    perform dblink_exec('tca_approve', format(
      'set request.jwt.claims = %L',
      json_build_object('sub', i.viewer_id, 'role', 'authenticated')::text
    ));
    perform dblink_exec('tca_approve', format('set request.jwt.claim.sub = %L', i.viewer_id::text));
    perform dblink_exec('tca_revoke', format(
      'set request.jwt.claims = %L',
      json_build_object('sub', i.owner_id, 'role', 'authenticated')::text
    ));
    perform dblink_exec('tca_revoke', format('set request.jwt.claim.sub = %L', i.owner_id::text));

    -- Revocation locks the designation first; approval waits and sees it inactive after commit.
    perform pg_temp.tca_check(3,
      dblink_exec('tca_revoke', 'begin') = 'BEGIN', 'revocation transaction starts');
    select t.affected into v_count
    from dblink('tca_revoke', format($sql$
      with changed as (
        update public.transaction_concept_approvers
        set is_active = false
        where dealer_id = %L and profile_id = %L
        returning 1
      )
      select count(*)::integer from changed
    $sql$, i.dealer_id, i.viewer_id)) as t(affected integer);
    perform pg_temp.tca_check(4, v_count = 1,
      'owner revokes the dedicated designation in its open transaction', v_count::text);
    perform pg_temp.tca_check(5,
      dblink_exec('tca_approve', 'begin') = 'BEGIN', 'approval transaction starts');
    v_ok := dblink_send_query('tca_approve', format(
      'select (public.decide_transaction_concept_account(%L, %L) is null)::text',
      i.proposal_revoke_id, 'approved'
    ));
    v_approve_pending := v_ok = 1;
    perform pg_temp.tca_check(6, v_approve_pending, 'approval is dispatched asynchronously', v_ok::text);
    perform pg_temp.tca_check(7,
      pg_temp.tca_wait_blocked_by('tca_approve', 'tca_revoke'),
      'approval is blocked by the uncommitted revocation');
    perform pg_temp.tca_check(8,
      dblink_exec('tca_revoke', 'commit') = 'COMMIT', 'revocation commits first');
    perform pg_temp.tca_capture('tca_approve', 'revocation_wins');
    v_approve_pending := false;
    perform pg_temp.tca_check(9,
      (select sqlstate from tca_outcomes where label = 'revocation_wins') = '42501',
      'approval fails with permission denied after revocation commits',
      (select sqlstate from tca_outcomes where label = 'revocation_wins'));
    perform pg_temp.tca_check(10,
      dblink_exec('tca_approve', 'rollback') = 'ROLLBACK',
      'failed approval transaction is rolled back');
    perform pg_temp.tca_check(11,
      (select p.status from public.transaction_concept_proposals p where p.id = i.proposal_revoke_id) = 'pending',
      'the losing approval leaves its proposal pending');
    perform pg_temp.tca_check(12,
      (select c.account_id from public.transaction_concepts c where c.id = i.concept_revoke_id) = i.original_account_id,
      'the losing approval does not assign the proposed account');
    perform pg_temp.tca_check(13,
      (select a.is_active from public.transaction_concept_approvers a
       where a.dealer_id = i.dealer_id and a.profile_id = i.viewer_id) is false,
      'the committed revocation remains inactive');

    -- Then approval wins while holding its locks; the waiting revocation cannot revert its account.
    update public.transaction_concept_approvers a
    set is_active = true
    where a.dealer_id = i.dealer_id and a.profile_id = i.viewer_id;
    perform pg_temp.tca_check(14,
      dblink_exec('tca_approve', 'begin') = 'BEGIN', 'second approval transaction starts');
    v_ok := dblink_send_query('tca_approve', format(
      'select (public.decide_transaction_concept_account(%L, %L) is null)::text',
      i.proposal_approve_id, 'approved'
    ));
    v_approve_pending := v_ok = 1;
    perform pg_temp.tca_check(15, v_approve_pending, 'second approval is dispatched asynchronously', v_ok::text);
    perform pg_temp.tca_capture('tca_approve', 'approval_wins');
    v_approve_pending := false;
    perform pg_temp.tca_check(16,
      (select did_error from tca_outcomes where label = 'approval_wins') is false,
      'approval completes successfully while holding its transaction locks',
      (select format('sqlstate=%s, result=%s', sqlstate, result)
       from tca_outcomes where label = 'approval_wins'));
    perform pg_temp.tca_check(17,
      dblink_exec('tca_revoke', 'begin') = 'BEGIN', 'second revocation transaction starts');
    v_ok := dblink_send_query('tca_revoke', format($sql$
      with changed as (
        update public.transaction_concept_approvers
        set is_active = false
        where dealer_id = %L and profile_id = %L
        returning 1
      )
      select count(*)::integer::text from changed
    $sql$, i.dealer_id, i.viewer_id));
    v_revoke_pending := v_ok = 1;
    perform pg_temp.tca_check(18, v_revoke_pending, 'second revocation is dispatched asynchronously', v_ok::text);
    perform pg_temp.tca_check(19,
      pg_temp.tca_wait_blocked_by('tca_revoke', 'tca_approve'),
      'revocation is blocked by the uncommitted approval');
    perform pg_temp.tca_check(20,
      dblink_exec('tca_approve', 'commit') = 'COMMIT', 'approval commits first');
    perform pg_temp.tca_capture('tca_revoke', 'approval_wins_revoke');
    v_revoke_pending := false;
    perform pg_temp.tca_check(21,
      (select did_error from tca_outcomes where label = 'approval_wins_revoke') is false,
      'revocation succeeds after the approval commits',
      (select format('sqlstate=%s, result=%s', sqlstate, result)
       from tca_outcomes where label = 'approval_wins_revoke'));
    perform pg_temp.tca_check(22,
      dblink_exec('tca_revoke', 'commit') = 'COMMIT', 'second revocation commits');
    perform pg_temp.tca_check(23,
      (select p.status from public.transaction_concept_proposals p where p.id = i.proposal_approve_id) = 'approved',
      'the winning approval remains approved');
    perform pg_temp.tca_check(24,
      (select c.account_id from public.transaction_concepts c where c.id = i.concept_approve_id) = i.proposed_account_id,
      'the later revocation does not revert the approved account');
    perform pg_temp.tca_check(25,
      (select a.is_active from public.transaction_concept_approvers a
       where a.dealer_id = i.dealer_id and a.profile_id = i.viewer_id) is false,
      'the designation is inactive after the later revocation');
  exception
  when query_canceled then
    get stacked diagnostics v_sqlstate = returned_sqlstate, v_message = message_text;
    insert into tca_errors values ('test execution', v_sqlstate || ': ' || v_message);
  when others then
    get stacked diagnostics v_sqlstate = returned_sqlstate, v_message = message_text;
    insert into tca_errors values ('test execution', v_sqlstate || ': ' || v_message);
  end;

  -- Each connection is attempted independently, including after a partial connect or failed query.
  begin
    perform pg_temp.tca_close('tca_approve', v_approve_pending);
  exception
  when query_canceled then
    get stacked diagnostics v_sqlstate = returned_sqlstate, v_message = message_text;
    insert into tca_errors values ('tca_approve teardown', v_sqlstate || ': ' || v_message);
  when others then
    get stacked diagnostics v_sqlstate = returned_sqlstate, v_message = message_text;
    insert into tca_errors values ('tca_approve teardown', v_sqlstate || ': ' || v_message);
  end;
  begin
    perform pg_temp.tca_close('tca_revoke', v_revoke_pending);
  exception
  when query_canceled then
    get stacked diagnostics v_sqlstate = returned_sqlstate, v_message = message_text;
    insert into tca_errors values ('tca_revoke teardown', v_sqlstate || ': ' || v_message);
  when others then
    get stacked diagnostics v_sqlstate = returned_sqlstate, v_message = message_text;
    insert into tca_errors values ('tca_revoke teardown', v_sqlstate || ': ' || v_message);
  end;

  begin
    delete from public.transaction_concept_proposals where dealer_id = (select dealer_id from tca_ids);
    delete from public.transaction_concept_approvers where dealer_id = (select dealer_id from tca_ids);
    delete from public.transaction_concepts where dealer_id = (select dealer_id from tca_ids);
    delete from public.accounting_accounts where dealer_id = (select dealer_id from tca_ids);
    set local session_replication_role = replica;
    delete from public.lead_stages where dealer_id = (select dealer_id from tca_ids);
    delete from public.dealers where id = (select dealer_id from tca_ids);
    set local session_replication_role = origin;
  exception
  when query_canceled then
    get stacked diagnostics v_sqlstate = returned_sqlstate, v_message = message_text;
    insert into tca_errors values ('dealer cleanup', v_sqlstate || ': ' || v_message);
  when others then
    get stacked diagnostics v_sqlstate = returned_sqlstate, v_message = message_text;
    insert into tca_errors values ('dealer cleanup', v_sqlstate || ': ' || v_message);
  end;
  begin
    delete from auth.users where id in (
      (select owner_id from tca_ids),
      (select finance_id from tca_ids),
      (select viewer_id from tca_ids)
    );
  exception
  when query_canceled then
    get stacked diagnostics v_sqlstate = returned_sqlstate, v_message = message_text;
    insert into tca_errors values ('auth cleanup', v_sqlstate || ': ' || v_message);
  when others then
    get stacked diagnostics v_sqlstate = returned_sqlstate, v_message = message_text;
    insert into tca_errors values ('auth cleanup', v_sqlstate || ': ' || v_message);
  end;
end;
$$;

-- On a caught runtime error the protected subtransaction rolled back all check rows.
insert into tca_checks
select n, false, 'concurrency test aborted', string_agg(scope || ': ' || detail, '; ')
from generate_series(1, 25) n
cross join tca_errors
where not exists (select 1 from tca_checks)
group by n;

select ok(
  c.passed and not exists (select 1 from tca_errors),
  c.label || coalesce(': ' || c.detail, '') ||
    coalesce(' | cleanup/runtime: ' || (select string_agg(scope || ': ' || detail, '; ') from tca_errors), '')
)
from tca_checks c
order by c.ordinal;

select * from finish();
