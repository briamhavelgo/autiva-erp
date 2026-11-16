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
  gen_random_uuid() as sale_first_vehicle_id,
  gen_random_uuid() as activation_first_vehicle_id,
  gen_random_uuid() as support_vehicle_id,
  gen_random_uuid() as support_purchase_order_id,
  gen_random_uuid() as support_document_id,
  gen_random_uuid() as fee_policy_actor_id,
  gen_random_uuid() as fee_policy_v1_id,
  gen_random_uuid() as fee_policy_v2_id,
  gen_random_uuid() as fee_policy_v3_id,
  gen_random_uuid() as order_a_id,
  gen_random_uuid() as order_b_id,
  gen_random_uuid() as asset_account_id,
  gen_random_uuid() as income_account_id,
  gen_random_uuid() as period_id,
  gen_random_uuid() as source_id;

insert into public.dealers (id, name, slug, status)
select dealer_id, 'Concurrency guards test', 'cg-' || dealer_id::text, 'active'
from cg_ids;

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
select dealer_id, 1, 'active', 'Concurrency guards test', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test'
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

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  '00000000-0000-0000-0000-000000000000',
  fee_policy_actor_id,
  'authenticated',
  'authenticated',
  'cg-' || replace(fee_policy_actor_id::text, '-', '') || '@example.test',
  '',
  now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}',
  '{"full_name":"Concurrency QA"}',
  now(),
  now()
from cg_ids;
select set_config('autiva.bypass_profile_trigger', 'true', false);
update public.profiles
set dealer_id = (select dealer_id from cg_ids), role = 'owner'
where id = (select fee_policy_actor_id from cg_ids);
select set_config('autiva.bypass_profile_trigger', 'false', false);

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, source, status)
select sale_first_vehicle_id, dealer_id,
  'CG-RACE-S-' || substr(replace(sale_first_vehicle_id::text, '-', ''), 1, 8),
  'CG' || substr(replace(sale_first_vehicle_id::text, '-', ''), 1, 15),
  'Honda', 'Fit', 'import', 'available'::public.vehicle_status
from cg_ids
union all
select activation_first_vehicle_id, dealer_id,
  'CG-RACE-A-' || substr(replace(activation_first_vehicle_id::text, '-', ''), 1, 8),
  'CG' || substr(replace(activation_first_vehicle_id::text, '-', ''), 1, 15),
  'Nissan', 'Note', 'import', 'available'::public.vehicle_status
from cg_ids;
insert into public.vehicles (
  id, dealer_id, stock_no, vin, make, model, source, status, purchase_price, purchase_currency
)
select
  support_vehicle_id, dealer_id,
  'CG-RACE-D-' || substr(replace(support_vehicle_id::text, '-', ''), 1, 8),
  'CG' || substr(replace(support_vehicle_id::text, '-', ''), 1, 15),
  'Ford', 'Focus', 'dealer_purchase', 'available'::public.vehicle_status,
  0.19, 'DOP'::public.currency
from cg_ids;

insert into public.purchase_orders (id, dealer_id, po_no, currency)
select support_purchase_order_id, dealer_id,
  'CG-RACE-PO-' || substr(replace(support_purchase_order_id::text, '-', ''), 1, 8),
  'DOP'::public.currency
from cg_ids;
insert into public.purchase_order_items (
  dealer_id, purchase_order_id, vehicle_id, description, amount, itbis, currency
)
select dealer_id, support_purchase_order_id, support_vehicle_id,
  'Precio de compra sintético', 0.01, 0.18, 'DOP'::public.currency
from cg_ids;

insert into storage.objects (bucket_id, name, metadata)
select
  'tax-documents',
  dealer_id::text || '/sale-fee-policy/concurrency-approval.pdf',
  '{"mimetype":"application/pdf","size":128}'::jsonb
from cg_ids;
insert into storage.objects (bucket_id, name, metadata)
select
  'tax-documents',
  dealer_id::text || '/purchases/CG-RACE-PO/support.pdf',
  '{"mimetype":"application/pdf","size":128}'::jsonb
from cg_ids;
insert into public.purchase_order_support_documents (
  id, dealer_id, purchase_order_id, support_type, reference,
  source_file_path, source_mime, created_by
)
select support_document_id, dealer_id, support_purchase_order_id,
  'purchase_agreement', 'CG-RACE-SUPPORT',
  dealer_id::text || '/purchases/CG-RACE-PO/support.pdf',
  'application/pdf', fee_policy_actor_id
from cg_ids;

insert into public.dealer_sale_fee_policy_versions (
  id, dealer_id, version, status, rules, created_by, activated_at,
  approver_name, approver_function, approval_date, evidence_reference,
  evidence_file_path, activated_by
)
select
  fee_policy_v1_id, dealer_id, 1, 'active',
  '{
    "schema_version":2,"proposal_reference":["F-01","F-02"],
    "review_status":"pending_professional_review","concept_origin_mapping":"complete",
    "effective":false,"origin_rules":{"purchase":"local","import":"imported","dealer_purchase":"dealer_purchase"},
    "rules":{
      "imported":{"proposal":"informational"},
      "local":{"proposal":"no_automatic_charge"},
      "dealer_purchase":{"proposal":"included","requirements":["supporting_evidence","agreed_price"]},
      "additional":{"proposal":"additional","requirements":["reason","finance_approval"],"currently_blocked":true}
    }
  }'::jsonb,
  fee_policy_actor_id, now(), 'QA declarado', 'Owner', current_date,
  'CG-POLICY-V1', dealer_id::text || '/sale-fee-policy/concurrency-approval.pdf',
  fee_policy_actor_id
from cg_ids;

insert into public.dealer_sale_fee_policy_versions (
  id, dealer_id, version, status, rules, created_by
)
select fee_policy_v2_id, dealer_id, 2, 'draft',
  '{
    "schema_version":2,"proposal_reference":["F-01","F-02"],
    "review_status":"pending_professional_review","concept_origin_mapping":"complete",
    "effective":false,"origin_rules":{"purchase":"local","import":"imported","dealer_purchase":"dealer_purchase"},
    "rules":{
      "imported":{"proposal":"informational"},
      "local":{"proposal":"no_automatic_charge"},
      "dealer_purchase":{"proposal":"included","requirements":["supporting_evidence","agreed_price"]},
      "additional":{"proposal":"additional","requirements":["reason","finance_approval"],"currently_blocked":true}
    }
  }'::jsonb,
  fee_policy_actor_id
from cg_ids
union all
select fee_policy_v3_id, dealer_id, 3, 'draft',
  '{
    "schema_version":2,"proposal_reference":["F-01","F-02"],
    "review_status":"pending_professional_review","concept_origin_mapping":"complete",
    "effective":false,"origin_rules":{"purchase":"local","import":"imported","dealer_purchase":"dealer_purchase"},
    "rules":{
      "imported":{"proposal":"informational"},
      "local":{"proposal":"no_automatic_charge"},
      "dealer_purchase":{"proposal":"included","requirements":["supporting_evidence","agreed_price"]},
      "additional":{"proposal":"additional","requirements":["reason","finance_approval"],"currently_blocked":true}
    }
  }'::jsonb,
  fee_policy_actor_id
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

create function pg_temp.cg_wait_blocked_by(p_app text, p_blocker_app text) returns boolean
language plpgsql
as $$
declare
  v_attempt integer;
begin
  for v_attempt in 1..300 loop
    if exists (
      select 1
      from pg_stat_activity waiting
      join pg_stat_activity blocker
        on blocker.pid = any(pg_blocking_pids(waiting.pid))
      where waiting.application_name = p_app
        and blocker.application_name = p_blocker_app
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
  perform 1 from dblink_get_result(p_conn, false) as t(id uuid);
end;
$$;

create function pg_temp.cg_capture_text_result(p_conn text, p_label text) returns void
language plpgsql
as $$
declare
  v_result text;
begin
  begin
    select t.result into v_result
    from dblink_get_result(p_conn) as t(result text);
    insert into cg_outcomes (label, did_error, message)
    values (p_label, false, v_result);
  exception when others then
    insert into cg_outcomes (label, did_error, sqlstate, message)
    values (p_label, true, SQLSTATE, SQLERRM);
  end;
  perform 1 from dblink_get_result(p_conn, false) as t(result text);
end;
$$;

create function pg_temp.cg_sale_sql(
  p_order_no text,
  p_vehicle_id uuid,
  p_policy_id uuid,
  p_fee_mode text default 'informational'
)
returns text
language sql stable
as $$
  select format($remote$
    select public.create_sale_order_with_initial_payment_and_fees(
      %L::uuid, %L::uuid,
      jsonb_build_object(
        'order_no', %L,
        'customer_id', %L::uuid,
        'vehicle_id', %L::uuid,
        'sale_currency', 'DOP',
        'sale_type', 'financed',
        'sale_price', 100,
        'subtotal', 100,
        'itbis', 0,
        'total', 100,
        'down_payment', 0,
        'financed_amount', 100,
        'fee_policy_id', %L::uuid,
        'expected_vehicle_updated_at', (
          select v.updated_at from public.vehicles v where v.id = %L::uuid
        )
      ),
      null, null, null, null,
      jsonb_build_array(jsonb_build_object(
        'concept', 'placa', 'amount', 10, 'currency', 'DOP',
        'mode', %L, 'base_amount', 10
      ))
    )
  $remote$,
    i.dealer_id, i.fee_policy_actor_id, p_order_no, i.customer_id,
    p_vehicle_id, p_policy_id, p_vehicle_id, p_fee_mode
  )
  from cg_ids i
$$;

create function pg_temp.cg_activate_sql(p_policy_id uuid)
returns text
language sql stable
as $$
  select format($remote$
    select public.activate_dealer_sale_fee_policy(
      %L::uuid, %L::uuid, %L::uuid,
      'QA declarado', 'Owner', current_date,
      'CG-POLICY-ACTIVATION', %L
    )::text as result
  $remote$,
    i.dealer_id, i.fee_policy_actor_id, p_policy_id,
    i.dealer_id::text || '/sale-fee-policy/concurrency-approval.pdf'
  )
  from cg_ids i
$$;

select set_config('request.jwt.claims', '{"role":"service_role"}', false);

select plan(99);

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
  (select message from cg_outcomes where label = 'sale_b') like '%ya tiene una orden de venta abierta%',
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
-- 1b. Activation and sale serialize on the dealer row in either lock order.
-- ---------------------------------------------------------------------------
select is(dblink_connect('cg_fee_sale_a', pg_temp.cg_conn('cg_fee_sale_a')), 'OK',
  'dblink opens the sale-first fee-policy session');
select is(dblink_connect('cg_fee_activate_a', pg_temp.cg_conn('cg_fee_activate_a')), 'OK',
  'dblink opens the waiting activation session');
select is(dblink_exec('cg_fee_sale_a', $$set request.jwt.claims = '{"role":"service_role"}'$$), 'SET',
  'sale-first session runs as service_role');
select is(dblink_exec('cg_fee_activate_a', $$set request.jwt.claims = '{"role":"service_role"}'$$), 'SET',
  'waiting activation session runs as service_role');
select is(dblink_exec('cg_fee_sale_a', 'begin'), 'BEGIN',
  'sale-first session begins a transaction that retains the dealer lock');

select isnt(
  (select t.id
   from cg_ids i,
     dblink('cg_fee_sale_a', pg_temp.cg_sale_sql(
       'CG-RACE-SALE-FIRST', i.sale_first_vehicle_id, i.fee_policy_v1_id
     )) as t(id uuid)),
  null::uuid,
  'sale-first session creates an order under the current policy'
);
select is(
  (select dblink_send_query('cg_fee_activate_a', pg_temp.cg_activate_sql(i.fee_policy_v2_id))
   from cg_ids i),
  1,
  'activation dispatches while the first sale retains its lock'
);
select ok(pg_temp.cg_wait_blocked_by('cg_fee_activate_a', 'cg_fee_sale_a'),
  'activation is blocked by the in-flight sale transaction');
select is(
  (select status from public.dealer_sale_fee_policy_versions
   where id = (select fee_policy_v1_id from cg_ids)),
  'active',
  'the prior policy stays active until the sale commits'
);
select is(dblink_exec('cg_fee_sale_a', 'commit'), 'COMMIT',
  'the sale commits before policy activation');
select pg_temp.cg_capture_text_result('cg_fee_activate_a', 'fee_activation_after_sale');
select is((select did_error from cg_outcomes where label = 'fee_activation_after_sale'),
  false,
  'activation proceeds after the sale commits');
select is(
  (select f.policy_version
   from public.sale_order_fees f
   join public.sale_orders o on o.id = f.sale_order_id
   where o.dealer_id = (select dealer_id from cg_ids)
     and o.order_no = 'CG-RACE-SALE-FIRST'
   limit 1),
  (select fee_policy_v1_id::text from cg_ids),
  'the completed sale records the policy version it validated under lock'
);
select is(
  (select id::text from public.dealer_sale_fee_policy_versions
   where dealer_id = (select dealer_id from cg_ids) and status = 'active'),
  (select fee_policy_v2_id::text from cg_ids),
  'the waiting activation becomes current only after the sale completes'
);
select is(dblink_disconnect('cg_fee_sale_a'), 'OK',
  'sale-first dblink session closes');
select is(dblink_disconnect('cg_fee_activate_a'), 'OK',
  'sale-first activation dblink session closes');

select is(dblink_connect('cg_fee_activate_b', pg_temp.cg_conn('cg_fee_activate_b')), 'OK',
  'dblink opens the activation-first session');
select is(dblink_connect('cg_fee_sale_b', pg_temp.cg_conn('cg_fee_sale_b')), 'OK',
  'dblink opens the sale with an old expected policy');
select is(dblink_exec('cg_fee_activate_b', $$set request.jwt.claims = '{"role":"service_role"}'$$), 'SET',
  'activation-first session runs as service_role');
select is(dblink_exec('cg_fee_sale_b', $$set request.jwt.claims = '{"role":"service_role"}'$$), 'SET',
  'stale sale session runs as service_role');
select is(dblink_exec('cg_fee_activate_b', 'begin'), 'BEGIN',
  'activation-first session begins a transaction');
select isnt(
  (select t.result
   from cg_ids i,
     dblink('cg_fee_activate_b', pg_temp.cg_activate_sql(i.fee_policy_v3_id)) as t(result text)),
  null::text,
  'activation obtains the dealer lock before the stale sale starts'
);
select is(dblink_exec('cg_fee_sale_b', 'begin'), 'BEGIN',
  'stale sale session begins a transaction');
select is(
  (select dblink_send_query('cg_fee_sale_b', pg_temp.cg_sale_sql(
    'CG-RACE-SALE-STALE', i.activation_first_vehicle_id, i.fee_policy_v2_id
  ))
   from cg_ids i),
  1,
  'stale sale dispatches while activation retains its lock'
);
select ok(pg_temp.cg_wait_blocked_by('cg_fee_sale_b', 'cg_fee_activate_b'),
  'the sale waits until the new policy is committed');
select is(dblink_exec('cg_fee_activate_b', 'commit'), 'COMMIT',
  'activation commits before the stale sale resumes');
select pg_temp.cg_capture_result('cg_fee_sale_b', 'fee_sale_with_stale_policy');
select ok((select did_error from cg_outcomes where label = 'fee_sale_with_stale_policy'),
  'sale using the superseded policy fails instead of creating an order');
select is((select sqlstate from cg_outcomes where label = 'fee_sale_with_stale_policy'),
  '40001',
  'sale using a superseded policy receives the retryable serialization error');
select ok(
  (select message from cg_outcomes where label = 'fee_sale_with_stale_policy')
    like '%política de cargos cambió%',
  'the stale-policy error asks the caller to recalculate the sale'
);
select is(
  (select count(*)::int from public.sale_orders
   where dealer_id = (select dealer_id from cg_ids)
     and order_no = 'CG-RACE-SALE-STALE'),
  0,
  'the rejected stale sale leaves no order behind'
);
select is(
  (select id::text from public.dealer_sale_fee_policy_versions
   where dealer_id = (select dealer_id from cg_ids) and status = 'active'),
  (select fee_policy_v3_id::text from cg_ids),
  'the newest policy is active after the activation-first race'
);
select is(dblink_exec('cg_fee_sale_b', 'rollback'), 'ROLLBACK',
  'the stale-sale transaction is cleared after rejection');
select is(dblink_disconnect('cg_fee_activate_b'), 'OK',
  'activation-first dblink session closes');
select is(dblink_disconnect('cg_fee_sale_b'), 'OK',
  'stale-sale dblink session closes');

select is(dblink_connect('cg_fee_support_sale', pg_temp.cg_conn('cg_fee_support_sale')), 'OK',
  'dblink opens the sale session for a dealer-purchase vehicle');
select is(dblink_connect('cg_fee_support_void', pg_temp.cg_conn('cg_fee_support_void')), 'OK',
  'dblink opens the concurrent support-void session');
select is(dblink_exec('cg_fee_support_sale', $$set request.jwt.claims = '{"role":"service_role"}'$$), 'SET',
  'dealer-purchase sale session runs as service_role');
select is(dblink_exec('cg_fee_support_void', $$set request.jwt.claims = '{"role":"service_role"}'$$), 'SET',
  'support-void session runs as service_role');
select is(dblink_exec('cg_fee_support_sale', 'begin'), 'BEGIN',
  'dealer-purchase sale begins a transaction');
select isnt(
  (select t.id
   from cg_ids i,
     dblink('cg_fee_support_sale', pg_temp.cg_sale_sql(
       'CG-RACE-SUPPORT-SALE', i.support_vehicle_id, i.fee_policy_v3_id, 'included'
     )) as t(id uuid)),
  null::uuid,
  'dealer-purchase sale validates the active support and creates an order'
);
select is(
  (select dblink_send_query('cg_fee_support_void', format($remote$
    update public.purchase_order_support_documents
    set status = 'voided',
        void_reason = 'Concurrent test',
        voided_at = clock_timestamp(),
        voided_by = %L::uuid
    where id = %L::uuid and status = 'active'
    returning id
  $remote$, i.fee_policy_actor_id, i.support_document_id))
   from cg_ids i),
  1,
  'the support void dispatches while the sale transaction is open'
);
select ok(pg_temp.cg_wait_blocked_by('cg_fee_support_void', 'cg_fee_support_sale'),
  'voiding support waits for the sale that validated it');
select is(
  (select status from public.purchase_order_support_documents
   where id = (select support_document_id from cg_ids)),
  'active',
  'support remains active while the validated sale is uncommitted'
);
select is(dblink_exec('cg_fee_support_sale', 'commit'), 'COMMIT',
  'the sale using the active support commits first');
select pg_temp.cg_capture_result('cg_fee_support_void', 'fee_support_void_after_sale');
select is((select did_error from cg_outcomes where label = 'fee_support_void_after_sale'),
  false,
  'support void proceeds after the sale commits');
select is(
  (select count(*)::int from public.sale_orders
   where dealer_id = (select dealer_id from cg_ids)
     and order_no = 'CG-RACE-SUPPORT-SALE'),
  1,
  'the sale validated before the void remains committed');
select is(
  (select status from public.purchase_order_support_documents
   where id = (select support_document_id from cg_ids)),
  'voided',
  'the support is voided after the serialized sale');
select is(dblink_disconnect('cg_fee_support_sale'), 'OK',
  'dealer-purchase sale dblink session closes');
select is(dblink_disconnect('cg_fee_support_void'), 'OK',
  'support-void dblink session closes');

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
