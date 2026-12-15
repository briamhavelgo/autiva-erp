create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

select plan(10);

create temp table vc_conc_ids as
select
  gen_random_uuid() as dealer_id,
  gen_random_uuid() as actor_id,
  gen_random_uuid() as supplier_id,
  gen_random_uuid() as po_id,
  gen_random_uuid() as vehicle_id,
  gen_random_uuid() as doc_id,
  gen_random_uuid() as doc2_id,
  gen_random_uuid() as doc_entry_id,
  gen_random_uuid() as doc2_entry_id,
  gen_random_uuid() as doc_outbox_id,
  gen_random_uuid() as doc2_outbox_id,
  gen_random_uuid() as comp1_id,
  gen_random_uuid() as comp2_id,
  gen_random_uuid() as comp3_id,
  gen_random_uuid() as inv_acc_id,
  gen_random_uuid() as ap_acc_id,
  gen_random_uuid() as period_id;

insert into public.dealers (id, name, slug, status)
select dealer_id, 'VC Concurrency', 'vc-conc-' || dealer_id::text, 'active' from vc_conc_ids;

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  '00000000-0000-0000-0000-000000000000', actor_id, 'authenticated', 'authenticated',
  'vc-conc-' || actor_id::text || '@test.local', 'hash', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
from vc_conc_ids;

delete from public.profiles where id in (select actor_id from vc_conc_ids);
insert into public.profiles (id, dealer_id, role, full_name, is_active)
select actor_id, dealer_id, 'finance', 'Finance QA', true from vc_conc_ids;

insert into public.accounting_accounts (id, dealer_id, code, name, type)
select inv_acc_id, dealer_id, '1300', 'Inventario', 'asset'::public.accounting_account_type from vc_conc_ids
union all
select ap_acc_id, dealer_id, '2100', 'CxP', 'liability'::public.accounting_account_type from vc_conc_ids;

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name,
   effective_from, approved_at, approver_name, approver_function, evidence_reference)
select dealer_id, 1, 'active', 'VC Concurrency', '000000015', 'niif_pymes', 'NIIF para Pymes',
  current_date, now(), 'QA', 'QA', 'vcc-test'
from vc_conc_ids;

insert into public.accounting_periods (id, dealer_id, name, starts_on, ends_on, status)
select period_id, dealer_id, '2026', '2026-01-01'::date, '2026-12-31'::date, 'open' from vc_conc_ids;

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
select dealer_id, 'purchase_credit', 'inventory', inv_acc_id from vc_conc_ids
union all
select dealer_id, 'purchase_credit', 'accounts_payable', ap_acc_id from vc_conc_ids;

insert into public.suppliers (id, dealer_id, name)
select supplier_id, dealer_id, 'Proveedor QA' from vc_conc_ids;

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, year, status, purchase_currency, purchase_price)
select vehicle_id, dealer_id, 'STK-VCC-1', '1HGBH41JXMN109186', 'Toyota', 'Corolla', 2024, 'available', 'DOP', 100000 from vc_conc_ids;

insert into public.purchase_orders (id, dealer_id, supplier_id, po_no, currency, subtotal, status)
select po_id, dealer_id, supplier_id, 'PO-VCC-1', 'DOP', 1000, 'received' from vc_conc_ids;

insert into public.purchase_order_items (dealer_id, purchase_order_id, vehicle_id, description, amount, currency)
select dealer_id, po_id, vehicle_id, 'Flete', 1000, 'DOP' from vc_conc_ids;

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, purchase_order_id, supplier_name, supplier_document_type,
  supplier_document_enc, supplier_document_hash, ncf, source_file_path, source_mime,
  issue_date, expense_type, currency, exchange_rate, amount_goods, document_kind
)
select doc_id, dealer_id, supplier_id, po_id, 'Proveedor QA', 1, 'enc', 'hash-1', 'B0100000001', '606/1.pdf', 'application/pdf', '2026-05-01'::date, 2, 'DOP'::public.currency, 1, 1000, 'invoice' from vc_conc_ids
union all
select doc2_id, dealer_id, supplier_id, po_id, 'Proveedor QA', 1, 'enc', 'hash-2', 'B0100000002', '606/2.pdf', 'application/pdf', '2026-05-02'::date, 2, 'DOP'::public.currency, 1, 1000, 'invoice' from vc_conc_ids;

update public.accounting_event_outbox o
set
  amounts = '{"inventory": 1000}'::jsonb,
  currency = 'DOP'::public.currency,
  metadata = jsonb_build_object('purchase_order_id', i.po_id, 'supplier_id', i.supplier_id, 'document_kind', 'invoice', 'vehicle_id', i.vehicle_id)
from vc_conc_ids i
where o.dealer_id = i.dealer_id
  and o.event_type = 'purchase_credit'
  and o.source_type = 'supplier_tax_document'
  and o.source_id in (i.doc_id, i.doc2_id);

insert into public.vehicle_cost_components (id, dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization, validation_status)
select comp1_id, dealer_id, vehicle_id, 'freight', 600, 'DOP'::public.currency, 600, 'capitalize', 'pending' from vc_conc_ids
union all select comp2_id, dealer_id, vehicle_id, 'freight', 600, 'DOP'::public.currency, 600, 'capitalize', 'pending' from vc_conc_ids
union all select comp3_id, dealer_id, vehicle_id, 'freight', 400, 'DOP'::public.currency, 400, 'capitalize', 'pending' from vc_conc_ids;

create function pg_temp.vcc_conn(p_app text) returns text
language sql stable
as $$
  select format(
    'host=%s port=%s dbname=%s user=%s password=postgres application_name=%s',
    coalesce(host(inet_server_addr()), '127.0.0.1'),
    coalesce(inet_server_port(), 5432),
    current_database(), current_user, p_app
  )
$$;

create function pg_temp.vcc_wait_blocked(p_app text) returns boolean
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

select is(dblink_connect('vcc_a', pg_temp.vcc_conn('vcc_a')), 'OK', 'session A connects');
select is(dblink_connect('vcc_b', pg_temp.vcc_conn('vcc_b')), 'OK', 'session B connects');
select dblink_exec('vcc_a', 'set request.jwt.claims = ''{"role":"service_role"}''');
select dblink_exec('vcc_b', 'set request.jwt.claims = ''{"role":"service_role"}''');
select dblink_exec('vcc_b', 'set lock_timeout = ''5s''');

-- Race 1: two allocations competing for 1000 DOP balance (600 + 600)
select is(dblink_exec('vcc_a', 'begin'), 'BEGIN', 'session A begins');
select 1 from dblink('vcc_a', format(
  'select 1 from pg_advisory_xact_lock(hashtextextended(%L, 0))',
  (select dealer_id::text || ':posting' from vc_conc_ids)
)) as t(ok integer);

select isnt(
  (select t.res from vc_conc_ids i, dblink('vcc_a', format(
    'select public.validate_vehicle_cost_component(%L, %L, %L, %L, %L, null, null, %L, true)',
    i.dealer_id, i.actor_id, i.comp1_id, i.vehicle_id, 'capitalize', i.doc_id
  )) as t(res jsonb)),
  null::jsonb,
  'session A allocates 600 against 1000 balance'
);

select is(
  (select dblink_send_query('vcc_b', format(
    'select public.validate_vehicle_cost_component(%L, %L, %L, %L, %L, null, null, %L, true)',
    i.dealer_id, i.actor_id, i.comp2_id, i.vehicle_id, 'capitalize', i.doc_id
  )) from vc_conc_ids i),
  1,
  'session B attempts second 600 allocation while A holds lock'
);
select ok(pg_temp.vcc_wait_blocked('vcc_b'), 'session B waits on dealer posting lock');
select is(dblink_exec('vcc_a', 'commit'), 'COMMIT', 'session A commits');

create temp table vcc_r1 (res text, err text);
do $$
declare v_res text;
begin
  select t.res into v_res from dblink_get_result('vcc_b', false) as t(res text);
  insert into vcc_r1 values (v_res, dblink_error_message('vcc_b'));
  perform 1 from dblink_get_result('vcc_b', false) as t(res text);
end $$;

select ok(
  (select res is null and err is not null from vcc_r1),
  'session B is rejected without overallocation'
);

-- Race 2: validate_vehicle_cost_component vs void_supplier_tax_document on doc2
select dblink_exec('vcc_a', 'begin');
select 1 from dblink('vcc_a', format(
  'select 1 from pg_advisory_xact_lock(hashtextextended(%L, 0))',
  (select dealer_id::text || ':posting' from vc_conc_ids)
)) as t(ok integer);
select isnt(
  (select t.res from vc_conc_ids i, dblink('vcc_a', format(
    'select public.validate_vehicle_cost_component(%L, %L, %L, %L, %L, null, null, %L, true)',
    i.dealer_id, i.actor_id, i.comp3_id, i.vehicle_id, 'capitalize', i.doc2_id
  )) as t(res jsonb)),
  null::jsonb,
  'session A links comp3 to doc2'
);
select dblink_send_query('vcc_b', format(
  'select public.void_supplier_tax_document(%L, %L, %L, %L)',
  i.dealer_id, i.doc2_id, i.actor_id, 'Anular concurrente'
)) from vc_conc_ids i;
select dblink_exec('vcc_a', 'commit');

do $$
declare v_res text;
begin
  select t.res into v_res from dblink_get_result('vcc_b', false) as t(res text);
  perform 1 from dblink_get_result('vcc_b', false) as t(res text);
end $$;

select is(
  (select record_status from public.supplier_tax_documents where id = (select doc2_id from vc_conc_ids)),
  'active',
  'doc2 remains active when linked concurrently'
);

select dblink_disconnect('vcc_a');
select dblink_disconnect('vcc_b');
select * from finish();
