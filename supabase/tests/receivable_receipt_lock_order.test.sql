create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

-- Pruebas de concurrencia deterministas con `dblink` para el protocolo común de locks entre recibos de CxC,
-- cobros/anulaciones legacy y transferencias entre bancos y cajas.
select plan(39);

create temp table rl_ids as
select
  gen_random_uuid() as dealer_id,
  gen_random_uuid() as actor_id,
  gen_random_uuid() as ar_id,
  gen_random_uuid() as bank_acct_id,
  gen_random_uuid() as cash_acct_id,
  gen_random_uuid() as itbis_acct_id,
  gen_random_uuid() as bank_id,
  gen_random_uuid() as cash_id,
  gen_random_uuid() as receivable_id,
  gen_random_uuid() as amort_1_id,
  gen_random_uuid() as receipt_1_id,
  gen_random_uuid() as pay_1a_id,
  gen_random_uuid() as pay_1b_id,
  gen_random_uuid() as receipt_2_id,
  gen_random_uuid() as pay_2a_id,
  gen_random_uuid() as pay_2b_id,
  gen_random_uuid() as receipt_3_id,
  gen_random_uuid() as pay_3_id,
  gen_random_uuid() as pay_legacy_id,
  gen_random_uuid() as receipt_4_id,
  gen_random_uuid() as receipt_5_id,
  gen_random_uuid() as pay_5_id,
  gen_random_uuid() as receipt_7a_id,
  gen_random_uuid() as receipt_7b_id,
  gen_random_uuid() as pay_7a_id,
  gen_random_uuid() as pay_7b_id,
  gen_random_uuid() as pay_7c_id;

insert into public.dealers (id, name, slug, status)
select dealer_id, 'Lock Order', 'rl-' || dealer_id::text, 'active' from rl_ids;

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  '00000000-0000-0000-0000-000000000000', actor_id, 'authenticated', 'authenticated',
  'rl-' || actor_id::text || '@example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas Concurrencia"}', now(), now()
from rl_ids;

begin;
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles p
set dealer_id = i.dealer_id, role = 'finance'
from rl_ids i
where p.id = i.actor_id;
select set_config('autiva.bypass_profile_trigger', 'false', true);
commit;

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
select dealer_id, 1, 'active', 'Lock Order', '000000002', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test'
from rl_ids;

insert into public.accounting_accounts (id, dealer_id, code, name, type)
select ar_id, dealer_id, '1200', 'CxC', 'asset'::public.accounting_account_type from rl_ids
union all select bank_acct_id, dealer_id, '1101', 'Banco', 'asset'::public.accounting_account_type from rl_ids
union all select cash_acct_id, dealer_id, '1102', 'Caja', 'asset'::public.accounting_account_type from rl_ids
union all select itbis_acct_id, dealer_id, '1400', 'ITBIS', 'asset'::public.accounting_account_type from rl_ids;

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
select dealer_id, '2026', '2026-01-01', '2026-12-31', 'open' from rl_ids;

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
select dealer_id, 'customer_collection', 'bank', bank_acct_id from rl_ids
union all select dealer_id, 'customer_collection', 'accounts_receivable', ar_id from rl_ids
union all select dealer_id, 'customer_collection', 'tax_receivable', itbis_acct_id from rl_ids
union all select dealer_id, 'transfer', 'bank', bank_acct_id from rl_ids
union all select dealer_id, 'transfer', 'cash', cash_acct_id from rl_ids;

insert into public.bank_accounts (id, dealer_id, name, currency, balance, accounting_account_id, is_active)
select bank_id, dealer_id, 'Banco Concurrencia', 'DOP', 1000, bank_acct_id, true from rl_ids;

insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, open_at, accounting_account_id)
select cash_id, dealer_id, 'Caja Concurrencia', 'DOP', 500, 500, now(), cash_acct_id from rl_ids;

insert into public.receivables (id, dealer_id, description, principal, interest, total, currency, status, start_date, term_months, next_due_date)
select receivable_id, dealer_id, 'CxC concurrencia', 1000, 0, 1000, 'DOP', 'active', '2099-01-01', 1, '2099-02-01' from rl_ids;

insert into public.amortizations (id, dealer_id, receivable_id, due_date, amount, currency, status)
select amort_1_id, dealer_id, receivable_id, '2099-02-01', 1000, 'DOP', 'pending' from rl_ids;

create function pg_temp.rl_conn(p_app text) returns text
language sql stable
as $$
  select format(
    'host=%s port=%s dbname=%s user=%s password=postgres application_name=%s',
    coalesce(host(inet_server_addr()), '127.0.0.1'),
    coalesce(inet_server_port(), 5432),
    current_database(), current_user, p_app
  )
$$;

create function pg_temp.rl_wait_until_blocked(p_app text) returns boolean
language plpgsql
as $$
declare v_attempt integer;
begin
  for v_attempt in 1..400 loop
    if exists (
      select 1 from pg_locks l join pg_stat_activity a on a.pid = l.pid
      where a.application_name = p_app and not l.granted
    ) then return true; end if;
    perform pg_sleep(0.01);
  end loop;
  return false;
end;
$$;

create temp table rl_results (
  step text primary key,
  res_json jsonb,
  res_ok integer,
  err_state text,
  err_msg text
);

-- ---------------------------------------------------------------------------
-- Escenario 1: `transfer_funds` (banco -> caja) vs `record_receivable_receipt` (caja + banco)
-- ---------------------------------------------------------------------------
select is(dblink_connect('rl1_a', pg_temp.rl_conn('rl1_a')), 'OK', 'escenario 1 sesión A conecta');
select is(dblink_connect('rl1_b', pg_temp.rl_conn('rl1_b')), 'OK', 'escenario 1 sesión B conecta');
select is(dblink_exec('rl1_a', 'set request.jwt.claims = ''{"role":"service_role"}''; set lock_timeout = ''10s''; begin;'), 'BEGIN', 'escenario 1 sesión A inicia');
select is(dblink_exec('rl1_b', 'set request.jwt.claims = ''{"role":"service_role"}''; set lock_timeout = ''10s''; begin;'), 'BEGIN', 'escenario 1 sesión B inicia');

-- Simula el prefijo de `transfer_funds`: advisory del dealer antes de T5a.
-- Si el fixture retiene solo el banco, fabrica una inversión contra el recibo.
select dblink_exec('rl1_a', (
  select format(
    'do $do$ begin perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(%L::text || '':posting'', 0)); end $do$',
    i.dealer_id
  ) from rl_ids i
));

-- A retiene T5a (bank_id) tras el advisory, como hace `transfer_funds`.
select is(
  (select t.ok from rl_ids i, dblink('rl1_a', format('select 1 from public.bank_accounts where id = %L for update', i.bank_id)) as t(ok integer)),
  1,
  'sesión A retiene lock T5a sobre banco'
);

-- B espera el advisory del dealer antes de llegar a bloquear sus cuentas.
select is(
  (select dblink_send_query('rl1_b', format(
    $sql$select public.record_receivable_receipt(%L, %L, %L, %L, %L, '2026-10-02', 'Conc 1', 0, %L::jsonb)$sql$,
    i.dealer_id, i.actor_id, i.receipt_1_id, i.receivable_id, i.amort_1_id,
    jsonb_build_array(
      jsonb_build_object('payment_id', i.pay_1a_id, 'method', 'cash', 'amount', 100, 'cash_box_id', i.cash_id),
      jsonb_build_object('payment_id', i.pay_1b_id, 'method', 'transfer', 'amount', 150, 'bank_account_id', i.bank_id, 'reference', 'R1')
    )::text
  )) from rl_ids i),
  1,
  'sesión B despacha recibo mixto'
);
 select ok(pg_temp.rl_wait_until_blocked('rl1_b'), 'recibo mixto espera advisory del dealer antes de las cuentas');

-- A completa `transfer_funds` (banco -> caja) tomando cash_id (T5b) y confirma
select is(
  (select dblink_exec('rl1_a', format(
    'do $do$ begin perform public.transfer_funds(%L, %L, %L, null, null, %L, 200, ''2026-10-02'', ''T1'', 1); end $do$',
    i.dealer_id, i.actor_id, i.bank_id, i.cash_id
  )) from rl_ids i),
  'DO',
  'transferencia banco->caja completa sin deadlock'
);
select is(dblink_exec('rl1_a', 'commit'), 'COMMIT', 'sesión A confirma');

do $$
declare v_res jsonb;
begin
  begin
    select t.res into v_res from dblink_get_result('rl1_b') as t(res jsonb);
    insert into rl_results (step, res_json) values ('s1_b', v_res);
  exception when others then
    insert into rl_results (step, err_state, err_msg) values ('s1_b', SQLSTATE, SQLERRM);
  end;
  loop
    perform 1 from dblink_get_result('rl1_b', false) as d(x text);
    exit when not found;
  end loop;
end $$;

select is(dblink_exec('rl1_b', 'commit'), 'COMMIT', 'sesión B confirma tras desbloquearse');
select is((select err_state from rl_results where step = 's1_b'), null::text, 'recibo mixto finaliza sin error ni deadlock');
select is((select balance from public.bank_accounts b join rl_ids i on i.bank_id = b.id), 950.00::numeric, 'banco refleja -200 transferencia + 150 recibo');
select is((select balance from public.cash_boxes c join rl_ids i on i.cash_id = c.id), 800.00::numeric, 'caja refleja +200 transferencia + 100 recibo');
select dblink_disconnect('rl1_a');
select dblink_disconnect('rl1_b');

-- ---------------------------------------------------------------------------
-- Escenario 2: Orden opuesto (`record_receivable_receipt` primero vs `transfer_funds` caja -> banco)
-- ---------------------------------------------------------------------------
select is(dblink_connect('rl2_a', pg_temp.rl_conn('rl2_a')), 'OK', 'escenario 2 sesión A conecta');
select is(dblink_connect('rl2_b', pg_temp.rl_conn('rl2_b')), 'OK', 'escenario 2 sesión B conecta');
select dblink_exec('rl2_a', 'set request.jwt.claims = ''{"role":"service_role"}''; set lock_timeout = ''10s''; begin;');
select dblink_exec('rl2_b', 'set request.jwt.claims = ''{"role":"service_role"}''; set lock_timeout = ''10s''; begin;');

select is(
  (select (t.res ->> 'created')::boolean from rl_ids i, dblink('rl2_a', format(
    $sql$select public.record_receivable_receipt(%L, %L, %L, %L, %L, '2026-10-03', 'Conc 2', 0, %L::jsonb)$sql$,
    i.dealer_id, i.actor_id, i.receipt_2_id, i.receivable_id, i.amort_1_id,
    jsonb_build_array(
      jsonb_build_object('payment_id', i.pay_2a_id, 'method', 'cash', 'amount', 50, 'cash_box_id', i.cash_id),
      jsonb_build_object('payment_id', i.pay_2b_id, 'method', 'transfer', 'amount', 50, 'bank_account_id', i.bank_id, 'reference', 'R2')
    )::text
  )) as t(res jsonb)),
  true,
  'sesión A registra recibo mixto sin confirmar'
);

select dblink_send_query('rl2_b', (select format(
  'select 1 from public.transfer_funds(%L, %L, null, %L, %L, null, 100, ''2026-10-03'', ''T2'', 1)',
  i.dealer_id, i.actor_id, i.cash_id, i.bank_id
) from rl_ids i));
select ok(pg_temp.rl_wait_until_blocked('rl2_b'), 'transferencia caja->banco espera orden T5a->T5b');
select dblink_exec('rl2_a', 'commit');

do $$
declare v_ok integer;
begin
  begin
    select t.ok into v_ok from dblink_get_result('rl2_b') as t(ok integer);
    insert into rl_results (step, res_ok) values ('s2_b', v_ok);
  exception when others then
    insert into rl_results (step, err_state, err_msg) values ('s2_b', SQLSTATE, SQLERRM);
  end;
  loop
    perform 1 from dblink_get_result('rl2_b', false) as d(x text);
    exit when not found;
  end loop;
end $$;
select dblink_exec('rl2_b', 'commit');
select is((select err_state from rl_results where step = 's2_b'), null::text, 'transferencia caja->banco completa sin deadlock');
select dblink_disconnect('rl2_a');
select dblink_disconnect('rl2_b');

-- ---------------------------------------------------------------------------
-- Escenario 3: Reintento idempotente concurrente del mismo recibo
-- ---------------------------------------------------------------------------
select dblink_connect('rl3_a', pg_temp.rl_conn('rl3_a'));
select dblink_connect('rl3_b', pg_temp.rl_conn('rl3_b'));
select dblink_exec('rl3_a', 'set request.jwt.claims = ''{"role":"service_role"}''; set lock_timeout = ''10s''; begin;');
select dblink_exec('rl3_b', 'set request.jwt.claims = ''{"role":"service_role"}''; set lock_timeout = ''10s''; begin;');

select is(
  (select (t.res ->> 'created')::boolean from rl_ids i, dblink('rl3_a', format(
    $sql$select public.record_receivable_receipt(%L, %L, %L, %L, %L, '2026-10-04', 'Conc 3', 0, %L::jsonb)$sql$,
    i.dealer_id, i.actor_id, i.receipt_3_id, i.receivable_id, i.amort_1_id,
    jsonb_build_array(jsonb_build_object('payment_id', i.pay_3_id, 'method', 'other', 'amount', 40))::text
  )) as t(res jsonb)),
  true,
  'sesión A crea recibo 3'
);
select dblink_send_query('rl3_b', (select format(
  $sql$select public.record_receivable_receipt(%L, %L, %L, %L, %L, '2026-10-04', 'Conc 3', 0, %L::jsonb)$sql$,
  i.dealer_id, i.actor_id, i.receipt_3_id, i.receivable_id, i.amort_1_id,
  jsonb_build_array(jsonb_build_object('payment_id', i.pay_3_id, 'method', 'other', 'amount', 40))::text
) from rl_ids i));
select ok(pg_temp.rl_wait_until_blocked('rl3_b'), 'reintento concurrente espera T1a');
select dblink_exec('rl3_a', 'commit');
do $$
declare v_res jsonb;
begin
  begin
    select t.res into v_res from dblink_get_result('rl3_b') as t(res jsonb);
    insert into rl_results (step, res_json) values ('s3_b', v_res);
  exception when others then
    insert into rl_results (step, err_state, err_msg) values ('s3_b', SQLSTATE, SQLERRM);
  end;
  loop
    perform 1 from dblink_get_result('rl3_b', false) as d(x text);
    exit when not found;
  end loop;
end $$;
select dblink_exec('rl3_b', 'commit');
select is((select (res_json ->> 'created')::boolean from rl_results where step = 's3_b'), false, 'segundo reintento concurrente reporta created=false');
select is((select count(*) from public.payments p join rl_ids i on p.receipt_id = i.receipt_3_id), 1::bigint, 'sin filas duplicadas');
select dblink_disconnect('rl3_a');
select dblink_disconnect('rl3_b');

-- ---------------------------------------------------------------------------
-- Escenario 4: Cobro legacy (`record_receivable_payment`) vs recibo compartiendo `payment_id`
-- ---------------------------------------------------------------------------
select dblink_connect('rl4_a', pg_temp.rl_conn('rl4_a'));
select dblink_connect('rl4_b', pg_temp.rl_conn('rl4_b'));
select dblink_exec('rl4_a', 'set request.jwt.claims = ''{"role":"service_role"}''; set lock_timeout = ''10s''; begin;');
select dblink_exec('rl4_b', 'set request.jwt.claims = ''{"role":"service_role"}''; set lock_timeout = ''10s''; begin;');

select is(
  (select t.id from rl_ids i, dblink('rl4_a', format(
    $sql$select public.record_receivable_payment(%L, %L, %L, %L, %L, 25, 0, 'other', '2026-10-05', 'Legacy')$sql$,
    i.dealer_id, i.actor_id, i.pay_legacy_id, i.receivable_id, i.amort_1_id
  )) as t(id uuid)),
  (select pay_legacy_id from rl_ids),
  'sesión A registra cobro legacy sin confirmar'
);
select dblink_send_query('rl4_b', (select format(
  $sql$select public.record_receivable_receipt(%L, %L, %L, %L, %L, '2026-10-05', 'Colisión', 0, %L::jsonb)$sql$,
  i.dealer_id, i.actor_id, i.receipt_4_id, i.receivable_id, i.amort_1_id,
  jsonb_build_array(jsonb_build_object('payment_id', i.pay_legacy_id, 'method', 'other', 'amount', 25))::text
) from rl_ids i));
select ok(pg_temp.rl_wait_until_blocked('rl4_b'), 'recibo con payment_id compartido espera T1b');
select dblink_exec('rl4_a', 'commit');
do $$
declare v_res jsonb;
begin
  begin
    select t.res into v_res from dblink_get_result('rl4_b') as t(res jsonb);
    insert into rl_results (step, res_json) values ('s4_b', v_res);
  exception when others then
    insert into rl_results (step, err_state, err_msg) values ('s4_b', SQLSTATE, SQLERRM);
  end;
  loop
    perform 1 from dblink_get_result('rl4_b', false) as d(x text);
    exit when not found;
  end loop;
end $$;
select dblink_exec('rl4_b', 'rollback');
select ok((select err_state = '23505' or err_msg ilike '%already recorded outside%' from rl_results where step = 's4_b'), 'recibo rechaza adoptar payment_id legacy concurrente');
select is((select receipt_id from public.payments p join rl_ids i on p.id = i.pay_legacy_id), null::uuid, 'el cobro legacy sigue sin receipt_id');
select dblink_disconnect('rl4_a');
select dblink_disconnect('rl4_b');

-- ---------------------------------------------------------------------------
-- Escenario 5: Anular recibo (`void_receivable_receipt`) vs anular transferencia (`void_transfer`)
-- ---------------------------------------------------------------------------
select dblink_connect('rl5_a', pg_temp.rl_conn('rl5_a'));
select dblink_connect('rl5_b', pg_temp.rl_conn('rl5_b'));
select dblink_exec('rl5_a', 'set request.jwt.claims = ''{"role":"service_role"}''; set lock_timeout = ''10s''; begin;');
select dblink_exec('rl5_b', 'set request.jwt.claims = ''{"role":"service_role"}''; set lock_timeout = ''10s''; begin;');

select is(
  (select dblink_exec('rl5_a', format(
    'do $do$ begin perform public.void_receivable_receipt(%L, %L, %L, ''Anular conc 1''); end $do$',
    i.dealer_id, i.actor_id, i.receipt_1_id
  )) from rl_ids i),
  'DO',
  'sesión A anula recibo 1 sin confirmar'
);
select dblink_send_query('rl5_b', (select format(
  'select 1 from public.void_transfer(%L, %L, %L, ''Anular trans T2'')',
  i.dealer_id, i.actor_id,
  (select t.transfer_group_id from public.transactions t where t.dealer_id = i.dealer_id and t.note = 'T2' limit 1)
) from rl_ids i));
select ok(pg_temp.rl_wait_until_blocked('rl5_b'), 'void_transfer espera T5a->T5b sin deadlock');
select dblink_exec('rl5_a', 'commit');
do $$
declare v_ok integer;
begin
  begin
    select t.ok into v_ok from dblink_get_result('rl5_b') as t(ok integer);
    insert into rl_results (step, res_ok) values ('s5_b', v_ok);
  exception when others then
    insert into rl_results (step, err_state, err_msg) values ('s5_b', SQLSTATE, SQLERRM);
  end;
  loop
    perform 1 from dblink_get_result('rl5_b', false) as d(x text);
    exit when not found;
  end loop;
end $$;
select dblink_exec('rl5_b', 'commit');
select is((select err_state from rl_results where step = 's5_b'), null::text, 'void_transfer completa sin deadlock');
select dblink_disconnect('rl5_a');
select dblink_disconnect('rl5_b');

-- ---------------------------------------------------------------------------
-- Escenario 6: Anular cobro legacy (`void_receivable_payment`) vs nuevo recibo en la misma cuenta
-- ---------------------------------------------------------------------------
select dblink_connect('rl6_a', pg_temp.rl_conn('rl6_a'));
select dblink_connect('rl6_b', pg_temp.rl_conn('rl6_b'));
select dblink_exec('rl6_a', 'set request.jwt.claims = ''{"role":"service_role"}''; set lock_timeout = ''10s''; begin;');
select dblink_exec('rl6_b', 'set request.jwt.claims = ''{"role":"service_role"}''; set lock_timeout = ''10s''; begin;');

select is(
  (select dblink_exec('rl6_a', format(
    'do $do$ begin perform public.void_receivable_payment(%L, %L, %L, ''Anular legacy''); end $do$',
    i.dealer_id, i.actor_id, i.pay_legacy_id
  )) from rl_ids i),
  'DO',
  'sesión A anula cobro legacy sin confirmar'
);
select dblink_send_query('rl6_b', (select format(
  $sql$select public.record_receivable_receipt(%L, %L, %L, %L, %L, '2026-10-06', 'Conc 5', 0, %L::jsonb)$sql$,
  i.dealer_id, i.actor_id, i.receipt_5_id, i.receivable_id, i.amort_1_id,
  jsonb_build_array(jsonb_build_object('payment_id', i.pay_5_id, 'method', 'other', 'amount', 15))::text
) from rl_ids i));
select ok(pg_temp.rl_wait_until_blocked('rl6_b'), 'nuevo recibo espera T2 sobre la misma cuenta');
select dblink_exec('rl6_a', 'commit');
do $$
declare v_res jsonb;
begin
  begin
    select t.res into v_res from dblink_get_result('rl6_b') as t(res jsonb);
    insert into rl_results (step, res_json) values ('s6_b', v_res);
  exception when others then
    insert into rl_results (step, err_state, err_msg) values ('s6_b', SQLSTATE, SQLERRM);
  end;
  loop
    perform 1 from dblink_get_result('rl6_b', false) as d(x text);
    exit when not found;
  end loop;
end $$;
select dblink_exec('rl6_b', 'commit');
select is((select err_state from rl_results where step = 's6_b'), null::text, 'nuevo recibo completa tras anular cobro legacy');
select is((select paid_amount from public.amortizations a join rl_ids i on a.id = i.amort_1_id), 155.00::numeric, 'saldo final exacto tras anulaciones y recibos concurrentes');
select is((select balance from public.bank_accounts b join rl_ids i on b.id = i.bank_id), 850.00::numeric, 'saldo bancario final exacto');
select is((select cash_boxes.balance from public.cash_boxes join rl_ids i on cash_boxes.id = i.cash_id), 750.00::numeric, 'saldo de caja final exacto');
select dblink_disconnect('rl6_a');
select dblink_disconnect('rl6_b');

-- ---------------------------------------------------------------------------
-- Escenario 7: Dos recibos distintos concurrentes con `payment_id` parcialmente solapados en orden opuesto
-- ---------------------------------------------------------------------------
select dblink_connect('rl7_a', pg_temp.rl_conn('rl7_a'));
select dblink_connect('rl7_b', pg_temp.rl_conn('rl7_b'));
select dblink_exec('rl7_a', 'set request.jwt.claims = ''{"role":"service_role"}''; set lock_timeout = ''10s''; begin;');
select dblink_exec('rl7_b', 'set request.jwt.claims = ''{"role":"service_role"}''; set lock_timeout = ''10s''; begin;');

select is(
  (select (t.res ->> 'created')::boolean from rl_ids i, dblink('rl7_a', format(
    $sql$select public.record_receivable_receipt(%L, %L, %L, %L, %L, '2026-10-07', 'Conc 7a', 0, %L::jsonb)$sql$,
    i.dealer_id, i.actor_id, i.receipt_7a_id, i.receivable_id, i.amort_1_id,
    jsonb_build_array(
      jsonb_build_object('payment_id', i.pay_7b_id, 'method', 'other', 'amount', 10),
      jsonb_build_object('payment_id', i.pay_7a_id, 'method', 'other', 'amount', 10)
    )::text
  )) as t(res jsonb)),
  true,
  'sesión A registra recibo 7a sin confirmar'
);
select dblink_send_query('rl7_b', (select format(
  $sql$select public.record_receivable_receipt(%L, %L, %L, %L, %L, '2026-10-07', 'Conc 7b', 0, %L::jsonb)$sql$,
  i.dealer_id, i.actor_id, i.receipt_7b_id, i.receivable_id, i.amort_1_id,
  jsonb_build_array(
    jsonb_build_object('payment_id', i.pay_7a_id, 'method', 'other', 'amount', 10),
    jsonb_build_object('payment_id', i.pay_7c_id, 'method', 'other', 'amount', 10)
  )::text
) from rl_ids i));
select ok(pg_temp.rl_wait_until_blocked('rl7_b'), 'recibo 7b con payment_id compartido espera T1b en orden ascendente');
select dblink_exec('rl7_a', 'commit');
do $$
declare v_res jsonb;
begin
  begin
    select t.res into v_res from dblink_get_result('rl7_b') as t(res jsonb);
    insert into rl_results (step, res_json) values ('s7_b', v_res);
  exception when others then
    insert into rl_results (step, err_state, err_msg) values ('s7_b', SQLSTATE, SQLERRM);
  end;
  loop
    perform 1 from dblink_get_result('rl7_b', false) as d(x text);
    exit when not found;
  end loop;
end $$;
select dblink_exec('rl7_b', 'rollback');
select ok((select err_state = '23505' or err_msg ilike '%already recorded outside%' from rl_results where step = 's7_b'), 'recibo 7b rechaza colisión parcial concurrente sin deadlock');
select is((select count(*) from public.payments p join rl_ids i on p.id = i.pay_7c_id), 0::bigint, 'la línea no solapada del recibo rechazado no se guarda');
select dblink_disconnect('rl7_a');
select dblink_disconnect('rl7_b');

-- Remove only this committed concurrency fixture after all remote sessions drain.
begin;
select pg_catalog.pg_advisory_xact_lock(
  pg_catalog.hashtextextended((select dealer_id::text from rl_ids) || ':posting', 0)
);
alter table public.dealer_lead_stages disable trigger dealer_lead_stages_enforce_config;
alter table public.journal_entries disable trigger journal_entries_posted_no_delete;
alter table public.journal_lines disable trigger journal_lines_immutable;
delete from public.dealer_lead_stages where dealer_id = (select dealer_id from rl_ids);
delete from public.accounting_event_outbox where dealer_id = (select dealer_id from rl_ids);
delete from public.journal_lines where dealer_id = (select dealer_id from rl_ids);
delete from public.journal_entries
where dealer_id = (select dealer_id from rl_ids) and reversal_of is not null;
delete from public.journal_entries where dealer_id = (select dealer_id from rl_ids);
delete from public.accounting_posting_rules where dealer_id = (select dealer_id from rl_ids);
delete from public.payments where dealer_id = (select dealer_id from rl_ids);
delete from public.transactions where dealer_id = (select dealer_id from rl_ids);
delete from public.amortizations where dealer_id = (select dealer_id from rl_ids);
delete from public.receivables where dealer_id = (select dealer_id from rl_ids);
delete from public.cash_boxes where dealer_id = (select dealer_id from rl_ids);
delete from public.bank_accounts where dealer_id = (select dealer_id from rl_ids);
delete from public.accounting_periods where dealer_id = (select dealer_id from rl_ids);
delete from public.dealer_accounting_profiles where dealer_id = (select dealer_id from rl_ids);
delete from public.accounting_accounts where dealer_id = (select dealer_id from rl_ids);
alter table public.dealer_lead_stages enable trigger dealer_lead_stages_enforce_config;
delete from public.dealers where id = (select dealer_id from rl_ids);
delete from auth.users where id = (select actor_id from rl_ids);
alter table public.journal_lines enable trigger journal_lines_immutable;
alter table public.journal_entries enable trigger journal_entries_posted_no_delete;
commit;

select * from finish();
