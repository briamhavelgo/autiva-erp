-- Concurrency and immutability guards for sale-order vehicles and the accounting core.
--
-- These tests need real overlapping sessions, so the fixture is committed and
-- every run uses fresh UUIDs. Posted entries cannot be deleted by design, so
-- local runs accumulate test rows; CI starts from a clean database. dblink
-- opens the second connection; it is only used by `supabase test db` locally.
create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

create temp table cg_ids as
select
  gen_random_uuid() as dealer_id,
  gen_random_uuid() as customer_id,
  gen_random_uuid() as vehicle_id,
  gen_random_uuid() as order_a_id,
  gen_random_uuid() as order_b_id,
  gen_random_uuid() as asset_account_id,
  gen_random_uuid() as income_account_id,
  gen_random_uuid() as period_id,
  gen_random_uuid() as source_id;

insert into public.dealers (id, name, slug, status)
select dealer_id, 'Concurrency guards test', 'cg-' || dealer_id::text, 'active'
from cg_ids;

insert into public.customers (id, dealer_id, full_name)
select customer_id, dealer_id, 'Cliente sintético de concurrencia'
from cg_ids;

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status)
select
  vehicle_id,
  dealer_id,
  'CG-' || substr(replace(vehicle_id::text, '-', ''), 1, 10),
  substr('CG' || replace(vehicle_id::text, '-', ''), 1, 17),
  'Toyota',
  'Corolla',
  'available'
from cg_ids;

insert into public.accounting_accounts (id, dealer_id, code, name, type)
select asset_account_id, dealer_id, '1100', 'Caja', 'asset'::public.accounting_account_type
from cg_ids
union all
select income_account_id, dealer_id, '4100', 'Ingresos', 'income'::public.accounting_account_type
from cg_ids;

insert into public.accounting_periods (id, dealer_id, name, starts_on, ends_on, status)
select period_id, dealer_id, '2026', '2026-01-01', '2026-12-31', 'open'
from cg_ids;

create temp table cg_outcomes (
  label text primary key,
  did_error boolean not null,
  sqlstate text,
  message text
);

-- Local Supabase defaults: postgres/postgres. The non-loopback container
-- address makes pg_hba force password auth, which dblink requires because the
-- local `postgres` role is not a superuser.
create function pg_temp.cg_conn(p_app text) returns text
language sql stable
as $$
  select format(
    'host=%s port=%s dbname=%s user=%s password=postgres application_name=%s',
    coalesce(host(inet_server_addr()), '127.0.0.1'),
    coalesce(inet_server_port(), 5432),
    current_database(),
    current_user,
    p_app
  )
$$;

-- Bounded wait for the exact blocking state. The sleep is only a retry
-- interval; overlap is proven by the ungranted lock, not by elapsed time.
create function pg_temp.cg_wait_until_blocked(p_app text) returns boolean
language plpgsql
as $$
declare
  v_attempt integer;
begin
  for v_attempt in 1..300 loop
    if exists (
      select 1
      from pg_locks l
      join pg_stat_activity a on a.pid = l.pid
      where a.application_name = p_app
        and not l.granted
    ) then
      return true;
    end if;
    perform pg_sleep(0.01);
  end loop;
  return false;
end;
$$;

create function pg_temp.cg_capture_result(p_conn text, p_label text) returns void
language plpgsql
as $$
declare
  v_id uuid;
begin
  begin
    select t.id into v_id
    from dblink_get_result(p_conn) as t(id uuid);
    insert into cg_outcomes (label, did_error, message)
    values (p_label, false, v_id::text);
  exception when others then
    insert into cg_outcomes (label, did_error, sqlstate, message)
    values (p_label, true, SQLSTATE, SQLERRM);
  end;
end;
$$;

select set_config('request.jwt.claims', '{"role":"service_role"}', false);

select plan(51);

-- ---------------------------------------------------------------------------
-- 1. Two sessions create an active order for the same vehicle.
-- ---------------------------------------------------------------------------
select is(dblink_connect('cg_sale_a', pg_temp.cg_conn('cg_sale_a')), 'OK',
  'dblink opens the first sale session');
select is(dblink_connect('cg_sale_b', pg_temp.cg_conn('cg_sale_b')), 'OK',
  'dblink opens the second sale session');

select is(
  (select dblink_exec('cg_sale_a', format($sql$
    begin;
    insert into public.sale_orders (
      id, dealer_id, order_no, customer_id, vehicle_id, status,
      sale_price, sale_currency, subtotal, itbis, total, sale_type
    ) values (%L, %L, 'OV-CG-A', %L, %L, 'draft', 100000, 'DOP', 100000, 0, 100000, 'cash')
  $sql$, i.order_a_id, i.dealer_id, i.customer_id, i.vehicle_id))
  from cg_ids i),
  'INSERT 0 1',
  'the first session inserts an uncommitted active order'
);

select is(
  (select dblink_send_query('cg_sale_b', format($sql$
    insert into public.sale_orders (
      id, dealer_id, order_no, customer_id, vehicle_id, status,
      sale_price, sale_currency, subtotal, itbis, total, sale_type
    ) values (%L, %L, 'OV-CG-B', %L, %L, 'draft', 100000, 'DOP', 100000, 0, 100000, 'cash')
    returning id
  $sql$, i.order_b_id, i.dealer_id, i.customer_id, i.vehicle_id))
  from cg_ids i),
  1,
  'the second session dispatches a concurrent order insert'
);

select ok(pg_temp.cg_wait_until_blocked('cg_sale_b'),
  'the second sale insert is blocked by the first session lock');

select is(dblink_exec('cg_sale_a', 'commit'), 'COMMIT',
  'the first session commits its order');

select pg_temp.cg_capture_result('cg_sale_b', 'sale_b');

select ok((select did_error from cg_outcomes where label = 'sale_b'),
  'the second concurrent order fails');
select is((select sqlstate from cg_outcomes where label = 'sale_b'), '23514',
  'the failure is the vehicle guard check violation');
select ok(
  (select message from cg_outcomes where label = 'sale_b') like '%ya tiene una orden de venta activa%',
  'the failure names the active-order guard'
);
select is(
  (select count(*)::int
   from public.sale_orders o
   where o.dealer_id = (select dealer_id from cg_ids)
     and o.vehicle_id = (select vehicle_id from cg_ids)
     and o.status <> 'cancelled'),
  1,
  'exactly one active order remains for the vehicle'
);
select is(
  (select count(*)::int
   from public.sale_orders o
   where o.dealer_id = (select dealer_id from cg_ids)
     and o.order_no = 'OV-CG-B'),
  0,
  'the losing session leaves no sale order behind'
);

select dblink_disconnect('cg_sale_a');
select dblink_disconnect('cg_sale_b');

-- ---------------------------------------------------------------------------
-- 2a. Two sessions post the same source: the unique source index wins once.
-- ---------------------------------------------------------------------------
select is(dblink_connect('cg_acc_a', pg_temp.cg_conn('cg_acc_a')), 'OK',
  'dblink opens the first accounting session');
select is(dblink_connect('cg_acc_b', pg_temp.cg_conn('cg_acc_b')), 'OK',
  'dblink opens the second accounting session');

select is(dblink_exec('cg_acc_a', $$set request.jwt.claims = '{"role":"service_role"}'$$), 'SET',
  'the first accounting session runs as service_role');
select is(dblink_exec('cg_acc_b', $$set request.jwt.claims = '{"role":"service_role"}'$$), 'SET',
  'the second accounting session runs as service_role');

select is(dblink_exec('cg_acc_a', 'begin'), 'BEGIN',
  'the first accounting session starts its transaction');

select isnt(
  (select t.id
   from cg_ids i,
     dblink('cg_acc_a', format($sql$select public.create_journal_entry(%L, %L::jsonb)$sql$,
       i.dealer_id,
       jsonb_build_object(
         'entry_date', '2026-03-01',
         'description', 'Origen sintético concurrente',
         'source_type', 'concurrency_test',
         'source_id', i.source_id,
         'lines', jsonb_build_array(
           jsonb_build_object('account_id', i.asset_account_id, 'debit', 100, 'credit', 0),
           jsonb_build_object('account_id', i.income_account_id, 'debit', 0, 'credit', 100)
         )
       )
     )) as t(id uuid)),
  null::uuid,
  'the first session creates an uncommitted journal entry'
);

select is(
  (select dblink_send_query('cg_acc_b', format($sql$select public.create_journal_entry(%L, %L::jsonb)$sql$,
    i.dealer_id,
    jsonb_build_object(
      'entry_date', '2026-03-01',
      'description', 'Origen sintético concurrente B',
      'source_type', 'concurrency_test',
      'source_id', i.source_id,
      'lines', jsonb_build_array(
        jsonb_build_object('account_id', i.asset_account_id, 'debit', 100, 'credit', 0),
        jsonb_build_object('account_id', i.income_account_id, 'debit', 0, 'credit', 100)
      )
    )
  )) from cg_ids i),
  1,
  'the second session dispatches the same source'
);

select ok(pg_temp.cg_wait_until_blocked('cg_acc_b'),
  'the second journal insert is blocked by the first session lock');

select is(dblink_exec('cg_acc_a', 'commit'), 'COMMIT',
  'the first accounting session commits');

select pg_temp.cg_capture_result('cg_acc_b', 'acc_b');

select ok((select did_error from cg_outcomes where label = 'acc_b'),
  'the second concurrent journal entry fails');
select is((select sqlstate from cg_outcomes where label = 'acc_b'), '23505',
  'the failure is the unique source violation');
select ok(
  (select message from cg_outcomes where label = 'acc_b') like '%journal_entries_source_unique%',
  'the failure names the unique source index'
);
select is(
  (select count(*)::int
   from public.journal_entries e
   where e.dealer_id = (select dealer_id from cg_ids)
     and e.source_id = (select source_id from cg_ids)
     and e.reversal_of is null),
  1,
  'exactly one journal entry exists for the source'
);
select is(
  (select count(*)::int
   from public.journal_lines l
   join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
   where e.dealer_id = (select dealer_id from cg_ids)
     and e.source_id = (select source_id from cg_ids)),
  2,
  'the winning entry keeps its two lines with no partial duplicate'
);

select dblink_disconnect('cg_acc_a');
select dblink_disconnect('cg_acc_b');

-- ---------------------------------------------------------------------------
-- 2b. Two sessions post the same draft entry: only one state transition.
-- ---------------------------------------------------------------------------
select is(dblink_connect('cg_post_a', pg_temp.cg_conn('cg_post_a')), 'OK',
  'dblink opens the first posting session');
select is(dblink_connect('cg_post_b', pg_temp.cg_conn('cg_post_b')), 'OK',
  'dblink opens the second posting session');

select is(dblink_exec('cg_post_a', $$set request.jwt.claims = '{"role":"service_role"}'$$), 'SET',
  'the first posting session runs as service_role');
select is(dblink_exec('cg_post_b', $$set request.jwt.claims = '{"role":"service_role"}'$$), 'SET',
  'the second posting session runs as service_role');

select is(dblink_exec('cg_post_a', 'begin'), 'BEGIN',
  'the first posting session starts its transaction');

select isnt(
  (select t.id
   from cg_ids i,
     public.journal_entries e,
     dblink('cg_post_a', format('select public.post_journal_entry(%L)', e.id)) as t(id uuid)
   where e.dealer_id = i.dealer_id
     and e.source_id = i.source_id
     and e.reversal_of is null),
  null::uuid,
  'the first session posts the uncommitted entry'
);

select is(
  (select dblink_send_query('cg_post_b', format('select public.post_journal_entry(%L)', e.id))
   from cg_ids i, public.journal_entries e
   where e.dealer_id = i.dealer_id
     and e.source_id = i.source_id
     and e.reversal_of is null),
  1,
  'the second session dispatches the same posting'
);

select ok(pg_temp.cg_wait_until_blocked('cg_post_b'),
  'the second posting waits on the first session row lock');

select is(dblink_exec('cg_post_a', 'commit'), 'COMMIT',
  'the first posting session commits');

select pg_temp.cg_capture_result('cg_post_b', 'post_b');

select ok((select did_error from cg_outcomes where label = 'post_b'),
  'the second concurrent posting fails');
select is((select sqlstate from cg_outcomes where label = 'post_b'), '23514',
  'the failure is the posted-state check');
select ok(
  (select message from cg_outcomes where label = 'post_b') like '%Solo un asiento en borrador%',
  'the failure names the draft-only posting rule'
);
select is(
  (select status::text
   from public.journal_entries e
   where e.dealer_id = (select dealer_id from cg_ids)
     and e.source_id = (select source_id from cg_ids)
     and e.reversal_of is null),
  'posted',
  'the entry is posted exactly once'
);
select is(
  (select count(*)::int
   from public.journal_entries e
   where e.dealer_id = (select dealer_id from cg_ids)
     and e.source_id = (select source_id from cg_ids)
     and e.reversal_of is null),
  1,
  'posting the same source did not create another entry'
);

select dblink_disconnect('cg_post_a');
select dblink_disconnect('cg_post_b');

-- ---------------------------------------------------------------------------
-- 3. A posted entry is immutable and can be reversed only once.
-- ---------------------------------------------------------------------------
select throws_ok(
  format('update public.journal_entries set description = %L where id = %L',
    'Alterado', (select id from public.journal_entries e
                 where e.dealer_id = (select dealer_id from cg_ids)
                   and e.source_id = (select source_id from cg_ids)
                   and e.reversal_of is null)),
  '23514', null,
  'a posted journal entry cannot be edited'
);

select throws_ok(
  format('delete from public.journal_entries where id = %L',
    (select id from public.journal_entries e
     where e.dealer_id = (select dealer_id from cg_ids)
       and e.source_id = (select source_id from cg_ids)
       and e.reversal_of is null)),
  '23514', null,
  'a posted journal entry cannot be deleted'
);

select throws_ok(
  format('update public.journal_lines set debit = debit + 1 where entry_id = %L',
    (select id from public.journal_entries e
     where e.dealer_id = (select dealer_id from cg_ids)
       and e.source_id = (select source_id from cg_ids)
       and e.reversal_of is null)),
  '23514', null,
  'posted journal lines cannot be edited'
);

select throws_ok(
  format('delete from public.journal_lines where entry_id = %L',
    (select id from public.journal_entries e
     where e.dealer_id = (select dealer_id from cg_ids)
       and e.source_id = (select source_id from cg_ids)
       and e.reversal_of is null)),
  '23514', null,
  'posted journal lines cannot be deleted'
);

select is(
  (select description
   from public.journal_entries e
   where e.dealer_id = (select dealer_id from cg_ids)
     and e.source_id = (select source_id from cg_ids)
     and e.reversal_of is null),
  'Origen sintético concurrente',
  'the rejected edits leave the posted entry intact'
);

select lives_ok(
  format('select public.reverse_journal_entry(%L, %L, %L)',
    (select id from public.journal_entries e
     where e.dealer_id = (select dealer_id from cg_ids)
       and e.source_id = (select source_id from cg_ids)
       and e.reversal_of is null),
    '2026-03-02',
    'Reverso sintético'),
  'a posted entry can be reversed once'
);

select is(
  (select status::text
   from public.journal_entries e
   where e.dealer_id = (select dealer_id from cg_ids)
     and e.source_id = (select source_id from cg_ids)
     and e.reversal_of is null),
  'reversed',
  'the original entry is marked reversed'
);

select is(
  (select count(*)::int
   from public.journal_lines l
   join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
   where e.dealer_id = (select dealer_id from cg_ids)
     and e.reversal_of = (select id from public.journal_entries o
                          where o.dealer_id = (select dealer_id from cg_ids)
                            and o.source_id = (select source_id from cg_ids)
                            and o.reversal_of is null)),
  2,
  'the reversal keeps both mirrored lines'
);

select is(
  (select l.debit
   from public.journal_lines l
   join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
   where e.dealer_id = (select dealer_id from cg_ids)
     and e.reversal_of = (select id from public.journal_entries o
                          where o.dealer_id = (select dealer_id from cg_ids)
                            and o.source_id = (select source_id from cg_ids)
                            and o.reversal_of is null)
     and l.account_id = (select asset_account_id from cg_ids)),
  0::numeric,
  'the reversal mirrors the original debit as a credit'
);

select is(
  (select l.credit
   from public.journal_lines l
   join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
   where e.dealer_id = (select dealer_id from cg_ids)
     and e.reversal_of = (select id from public.journal_entries o
                          where o.dealer_id = (select dealer_id from cg_ids)
                            and o.source_id = (select source_id from cg_ids)
                            and o.reversal_of is null)
     and l.account_id = (select asset_account_id from cg_ids)),
  100::numeric,
  'the reversal credit equals the original debit'
);

select throws_ok(
  format('select public.reverse_journal_entry(%L, %L, %L)',
    (select id from public.journal_entries e
     where e.dealer_id = (select dealer_id from cg_ids)
       and e.source_id = (select source_id from cg_ids)
       and e.reversal_of is null),
    '2026-03-03',
    'Segundo reverso sintético'),
  '23514', null,
  'a second reversal of the same entry is rejected'
);

select is(
  (select count(*)::int
   from public.journal_entries e
   where e.dealer_id = (select dealer_id from cg_ids)
     and e.reversal_of = (select id from public.journal_entries o
                          where o.dealer_id = (select dealer_id from cg_ids)
                            and o.source_id = (select source_id from cg_ids)
                            and o.reversal_of is null)),
  1,
  'exactly one reversal exists for the original entry'
);

select * from finish();
