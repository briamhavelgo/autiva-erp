create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

select plan(12);

create temp table pc_lock_ids as
select gen_random_uuid() as dealer_id, gen_random_uuid() as cash_box_id,
  gen_random_uuid() as transaction_id, gen_random_uuid() as account_id,
  gen_random_uuid() as actor_id;

insert into public.dealers (id, name, slug, status)
select dealer_id, 'Petty lock race', 'petty-lock-' || dealer_id::text, 'active' from pc_lock_ids;

insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, is_active)
select cash_box_id, dealer_id, 'Race cash box', 'DOP', 0, 0, true from pc_lock_ids;

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select '00000000-0000-0000-0000-000000000000', actor_id, 'authenticated', 'authenticated',
  actor_id::text || '@petty-lock.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Petty lock actor"}', now(), now()
from pc_lock_ids;
begin;
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles p
set dealer_id = i.dealer_id, role = 'finance'::public.user_role, is_active = true
from pc_lock_ids i where p.id = i.actor_id;
select set_config('autiva.bypass_profile_trigger', 'false', true);
commit;

insert into public.accounting_accounts (id, dealer_id, code, name, type)
select account_id, dealer_id, '110102', 'Race petty cash', 'asset'::public.accounting_account_type
from pc_lock_ids;
update public.cash_boxes c
set accounting_account_id = i.account_id
from pc_lock_ids i where c.id = i.cash_box_id;

create function public.test_petty_cash_race_insert(p_dealer_id uuid, p_cash_box_id uuid, p_transaction_id uuid)
returns text
language plpgsql
as $$
begin
  insert into public.transactions (id, dealer_id, cash_box_id, type, amount, currency, date, origin_type)
  values (p_transaction_id, p_dealer_id, p_cash_box_id, 'expense', 1, 'DOP', current_date, 'manual');
  return 'inserted';
exception when others then
  return sqlstate;
end;
$$;

create function pg_temp.pc_lock_conn(p_application text)
returns text language sql stable as $$
  select format(
    'host=%s port=%s dbname=%s user=%s password=postgres application_name=%s',
    coalesce(host(inet_server_addr()), '127.0.0.1'),
    coalesce(inet_server_port(), 5432),
    current_database(), current_user, p_application
  )
$$;

select is(dblink_connect('pc_lock_holder', pg_temp.pc_lock_conn('pc_lock_holder')), 'OK',
  'posting lock holder connects');
select is(dblink_connect('pc_direct_insert', pg_temp.pc_lock_conn('pc_direct_insert')), 'OK',
  'direct cash insert session connects');
select is(dblink_exec('pc_lock_holder', 'begin'), 'BEGIN', 'configuration transaction starts');
select is(dblink_exec('pc_lock_holder', $$set request.jwt.claims = '{"role":"service_role"}'$$),
  'SET', 'configuration session uses the authorized server role');
select ok((
  select configured_id is not null
  from dblink(
    'pc_lock_holder',
    format(
      'select public.configure_petty_cash_box(%L::uuid, %L::uuid, %L::uuid, %L::uuid, null, 100, null, null, true)',
      (select dealer_id from pc_lock_ids),
      (select actor_id from pc_lock_ids),
      (select cash_box_id from pc_lock_ids),
      (select actor_id from pc_lock_ids)
    )
  ) as configured(configured_id uuid)
), 'the actual configuration RPC succeeds in the lock-holder transaction');
select is(
  (select held
   from dblink(
     'pc_lock_holder',
     format('select public.dealer_posting_lock_held(%L::uuid)', (select dealer_id from pc_lock_ids))
   ) as lock_state(held boolean)),
  true,
  'configure_petty_cash_box holds the dealer posting lock in its still-open transaction'
);
select is(dblink_exec('pc_direct_insert', 'set statement_timeout = ''5s'''), 'SET',
  'contending dblink session has a bounded statement timeout before its async insert');
select is(dblink_send_query(
  'pc_direct_insert',
  format(
    'select public.test_petty_cash_race_insert(%L::uuid, %L::uuid, %L::uuid)',
    (select dealer_id from pc_lock_ids),
    (select cash_box_id from pc_lock_ids),
    (select transaction_id from pc_lock_ids)
  )
), 1, 'cash insert is dispatched asynchronously while configuration holds the lock');
select is(
  (select result from dblink_get_result('pc_direct_insert', false) as inserted(result text)),
  '55P03',
  'direct cash insert fails fast and cannot pass an uncommitted petty classification check'
);
do $$ begin perform 1 from dblink_get_result('pc_direct_insert', false) as t(result text); end $$;

select is(dblink_exec('pc_lock_holder', 'commit'), 'COMMIT', 'configuration lock is released');
select is(
  (select result from dblink(
    'pc_direct_insert',
    format(
      'select public.test_petty_cash_race_insert(%L::uuid, %L::uuid, %L::uuid)',
      (select dealer_id from pc_lock_ids),
      (select cash_box_id from pc_lock_ids),
      (select transaction_id from pc_lock_ids)
    )
  ) as inserted(result text)),
  '23514',
  'retry after configuration commit sees petty classification and rejects an unauthorized insert'
);
select ok(
  strpos(
    pg_catalog.pg_get_functiondef(
      'public.configure_petty_cash_box(uuid,uuid,uuid,uuid,uuid,numeric,numeric,numeric,boolean)'::regprocedure
    ),
    'pg_advisory_xact_lock'
  ) < strpos(
    pg_catalog.pg_get_functiondef(
      'public.configure_petty_cash_box(uuid,uuid,uuid,uuid,uuid,numeric,numeric,numeric,boolean)'::regprocedure
    ),
    'from public.cash_boxes'
  ),
  'configure_petty_cash_box serializes before reading cash-box classification'
);

select dblink_disconnect('pc_lock_holder');
select dblink_disconnect('pc_direct_insert');
drop function public.test_petty_cash_race_insert(uuid, uuid, uuid);
