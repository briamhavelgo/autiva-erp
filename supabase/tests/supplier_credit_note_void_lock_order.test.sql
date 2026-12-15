create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

select plan(27);

create temp table scvl_ids as
select
  'c16f0000-0000-4000-8000-000000000001'::uuid as dealer_id,
  'c16f0000-0000-4000-8000-000000000010'::uuid as actor_id,
  'c16f0000-0000-4000-8000-000000000301'::uuid as supplier_id,
  'c16f0000-0000-4000-8000-000000000401'::uuid as invoice_id,
  'c16f0000-0000-4000-8000-000000000402'::uuid as credit_note_id,
  'c16f0000-0000-4000-8000-000000000501'::uuid as payment_id,
  'c16f0000-0000-4000-8000-000000000101'::uuid as inventory_account_id,
  'c16f0000-0000-4000-8000-000000000102'::uuid as payable_account_id,
  'c16f0000-0000-4000-8000-000000000103'::uuid as tax_account_id,
  'c16f0000-0000-4000-8000-000000000104'::uuid as expense_account_id;

insert into public.dealers (id, name, slug, status)
select dealer_id, 'Credit void lock order', 'credit-void-lock-order', 'active' from scvl_ids;
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select '00000000-0000-0000-0000-000000000000', actor_id, 'authenticated', 'authenticated',
  'credit-void-lock-order@example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Credit void lock order"}', now(), now()
from scvl_ids;
select set_config('autiva.bypass_profile_trigger', 'true', false);
update public.profiles p set dealer_id = i.dealer_id, role = 'finance'
from scvl_ids i where p.id = i.actor_id;
select set_config('autiva.bypass_profile_trigger', 'false', false);

insert into public.dealer_accounting_profiles (
  dealer_id, version, status, legal_name, document_number, framework_code,
  framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference
)
select dealer_id, 1, 'active', 'Credit void lock order', '000000001',
  'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'dblink lock-order test'
from scvl_ids;
insert into public.accounting_accounts (id, dealer_id, code, name, type)
select inventory_account_id, dealer_id, '1200', 'Inventario', 'asset'::public.accounting_account_type from scvl_ids
union all select payable_account_id, dealer_id, '2100', 'CxP', 'liability'::public.accounting_account_type from scvl_ids
union all select tax_account_id, dealer_id, '1300', 'ITBIS adelantado', 'asset'::public.accounting_account_type from scvl_ids
union all select expense_account_id, dealer_id, '6100', 'Gasto de servicios', 'expense'::public.accounting_account_type from scvl_ids;
insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
select dealer_id, 'Credit void lock order', current_date - 1, current_date + 1, 'open' from scvl_ids;
insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
select dealer_id, 'purchase_credit', 'accounts_payable', payable_account_id from scvl_ids
union all select dealer_id, 'purchase_credit', 'tax_receivable', tax_account_id from scvl_ids
union all select dealer_id, 'purchase_credit', 'inventory', inventory_account_id from scvl_ids
union all select dealer_id, 'supplier_credit_note', 'accounts_payable', payable_account_id from scvl_ids
union all select dealer_id, 'supplier_credit_note', 'tax_receivable', tax_account_id from scvl_ids
union all select dealer_id, 'supplier_credit_note', 'inventory', inventory_account_id from scvl_ids;
insert into public.suppliers (id, dealer_id, name)
select supplier_id, dealer_id, 'Credit void lock supplier' from scvl_ids;

create temp table scvl_original_claims as
select current_setting('request.jwt.claims', true) as claims;
set request.jwt.claims = '{"role":"service_role"}';
insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_services, amount_goods,
  itbis_facturado, source_file_path, source_mime, currency, exchange_rate,
  default_payment_form, created_by, expense_account_id, due_date, payment_mode
)
select invoice_id, dealer_id, supplier_id, 'Credit void lock supplier', 1, 'invoice-enc',
  'invoice-hash', 'B0100009010', current_date, 2, 100, 0, 18,
  'test/invoice.pdf', 'application/pdf', 'DOP', 1, 4, actor_id, expense_account_id,
  current_date + 30, 'credit'
from scvl_ids;
insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, modified_ncf, issue_date, expense_type, amount_services,
  amount_goods, itbis_facturado, source_file_path, source_mime, currency, exchange_rate,
  default_payment_form, created_by, expense_account_id
)
select credit_note_id, dealer_id, supplier_id, 'Credit void lock supplier', 1, 'credit-enc',
  'credit-hash', 'B0400009010', 'B0100009010', current_date, 2, 10, 0, 1.8,
  'test/credit-note.pdf', 'application/pdf', 'DOP', 1, 4, actor_id, expense_account_id
from scvl_ids;
create temp table scvl_payable as
select p.id as payable_id, i.*
from scvl_ids i
join public.payables p on p.dealer_id = i.dealer_id and p.supplier_tax_document_id = i.invoice_id;
select is((select count(*)::integer from scvl_payable), 1,
  'el fixture confirmado tiene factura y payable reales');

create function pg_temp.scvl_conn(p_app text) returns text
language sql stable
as $$
  select format(
    'host=%s port=%s dbname=%s user=%s password=postgres application_name=%s',
    coalesce(host(inet_server_addr()), '127.0.0.1'),
    coalesce(inet_server_port(), 5432),
    current_database(), current_user, p_app
  )
$$;
create function pg_temp.scvl_wait_for_advisory(p_app text, p_dealer_id uuid) returns boolean
language plpgsql
as $$
declare
  v_attempt integer;
  v_key bigint := hashtextextended(p_dealer_id::text || ':posting', 0);
begin
  for v_attempt in 1..1000 loop
    if exists (
      select 1 from pg_locks l join pg_stat_activity a on a.pid = l.pid
      where a.application_name = p_app and not l.granted
        and l.locktype = 'advisory' and l.objsubid = 1
        and l.classid::bigint = ((v_key >> 32) & 4294967295)
        and l.objid::bigint = (v_key & 4294967295)
    ) then return true; end if;
    perform pg_sleep(0.01);
  end loop;
  return false;
end;
$$;
create function pg_temp.scvl_row_is_free(p_conn text, p_table text, p_id uuid) returns boolean
language plpgsql
as $$
begin
  if p_table not in ('supplier_tax_documents', 'payables') then
    raise exception 'unsupported probe table';
  end if;
  perform t.id from dblink(p_conn, format(
    'select id from public.%I where id = %L::uuid for update nowait', p_table, p_id
  )) as t(id uuid);
  return true;
exception when others then
  return false;
end;
$$;
create function pg_temp.scvl_wait_for_result(p_conn text) returns boolean
language plpgsql
as $$
declare v_attempt integer;
begin
  for v_attempt in 1..2000 loop
    if dblink_is_busy(p_conn) = 0 then return true; end if;
    perform pg_sleep(0.01);
  end loop;
  return false;
end;
$$;
create temp table scvl_apply_result (
  did_error boolean not null,
  sqlstate text,
  message text
);
create function pg_temp.scvl_capture_apply(p_conn text) returns void
language plpgsql
as $$
declare v_payment_id uuid;
begin
  begin
    select t.payment_id into v_payment_id
    from dblink_get_result(p_conn) as t(payment_id uuid);
    insert into scvl_apply_result (did_error, message)
    values (false, v_payment_id::text);
  exception when others then
    insert into scvl_apply_result (did_error, sqlstate, message)
    values (true, sqlstate, sqlerrm);
  end;
  perform 1 from dblink_get_result(p_conn, false) as t(payment_id uuid);
end;
$$;

select is(dblink_connect('scvl_void', pg_temp.scvl_conn('scvl_void')), 'OK', 'sesión void conecta');
select is(dblink_connect('scvl_apply', pg_temp.scvl_conn('scvl_apply')), 'OK', 'sesión apply conecta');
select is(dblink_connect('scvl_probe', pg_temp.scvl_conn('scvl_probe')), 'OK', 'sesión probe conecta');
select is(dblink_exec('scvl_void', 'set request.jwt.claims = ''{"role":"service_role"}'''), 'SET', 'void usa service_role');
select is(dblink_exec('scvl_void', 'set lock_timeout = ''10s'''), 'SET', 'void tiene lock_timeout');
select is(dblink_exec('scvl_void', 'set statement_timeout = ''20s'''), 'SET', 'void tiene statement_timeout');
select is(dblink_exec('scvl_apply', 'set request.jwt.claims = ''{"role":"service_role"}'''), 'SET', 'apply usa service_role');
select is(dblink_exec('scvl_apply', 'set lock_timeout = ''10s'''), 'SET', 'apply tiene lock_timeout');
select is(dblink_exec('scvl_apply', 'set statement_timeout = ''20s'''), 'SET', 'apply tiene statement_timeout');
select is(dblink_exec('scvl_probe', 'set statement_timeout = ''10s'''), 'SET', 'probe tiene statement_timeout');

select is(dblink_exec('scvl_void', 'begin'), 'BEGIN', 'void holder abre transacción');
select is(
  (select t.locked from scvl_ids i, dblink('scvl_void', format(
    'select pg_advisory_xact_lock(hashtextextended(%L::text || '':posting'', 0))::text',
    i.dealer_id
  )) as t(locked text)),
  ''::text,
  'void holder toma :posting antes de filas'
);
select is(
  (select dblink_send_query('scvl_apply', format(
    'select public.apply_supplier_credit_note(%L::uuid,%L::uuid,%L::uuid,%L::uuid,%L::uuid,1::numeric,current_date,%L::text)::text',
    dealer_id, actor_id, 'c16f0000-0000-4000-8000-000000000501'::uuid,
    credit_note_id, payable_id, 'lock order real fixture'
  )) from scvl_payable),
  1,
  'apply real de nota, payable y factura se despacha async'
);
select ok(pg_temp.scvl_wait_for_advisory('scvl_apply', (select dealer_id from scvl_ids)),
  'apply espera :posting');
select ok(pg_temp.scvl_row_is_free('scvl_probe', 'supplier_tax_documents',
  (select invoice_id from scvl_ids)), 'la factura sigue libre mientras apply espera');
select ok(pg_temp.scvl_row_is_free('scvl_probe', 'supplier_tax_documents',
  (select credit_note_id from scvl_ids)), 'la nota sigue libre mientras apply espera');
select ok(pg_temp.scvl_row_is_free('scvl_probe', 'payables',
  (select payable_id from scvl_payable)), 'el payable sigue libre mientras apply espera');

select is(dblink_exec('scvl_void', 'commit'), 'COMMIT', 'holder libera :posting con commit');
select ok(pg_temp.scvl_wait_for_result('scvl_apply'), 'apply termina tras liberar :posting');
select pg_temp.scvl_capture_apply('scvl_apply');
select is((select count(*)::integer from scvl_apply_result where not did_error), 1,
  'apply termina con éxito, no deadlock ni error remoto');
select is((select message from scvl_apply_result where not did_error),
  'c16f0000-0000-4000-8000-000000000501',
  'apply devuelve el id de pago esperado');
select is((select count(*)::integer from scvl_apply_result where did_error), 0,
  'no se oculta ningún SQLSTATE remoto');
select ok(
  (select d.record_status = 'active'
          and p.status = 'open'
          and exists (
            select 1 from public.payments x
            where x.id = i.payment_id and x.credit_note_id = i.credit_note_id
              and x.payable_id = p.id and x.amount = 1
          )
   from scvl_ids i
   join public.supplier_tax_documents d on d.dealer_id = i.dealer_id and d.id = i.invoice_id
   join public.payables p on p.dealer_id = i.dealer_id
     and p.id = (select payable_id from scvl_payable)),
  'la factura y payable permanecen activos y la aplicación válida queda registrada'
);

select is(dblink_disconnect('scvl_apply'), 'OK', 'sesión apply se limpia');
select is(dblink_disconnect('scvl_probe'), 'OK', 'sesión probe se limpia');
select is(dblink_disconnect('scvl_void'), 'OK', 'sesión void se limpia');
begin;
select pg_catalog.pg_advisory_xact_lock(
  pg_catalog.hashtextextended((select dealer_id::text from scvl_ids) || ':posting', 0)
);
alter table public.dealer_lead_stages disable trigger dealer_lead_stages_enforce_config;
alter table public.journal_entries disable trigger journal_entries_posted_no_delete;
alter table public.journal_lines disable trigger journal_lines_immutable;
delete from public.dealer_lead_stages where dealer_id = (select dealer_id from scvl_ids);
delete from public.accounting_event_outbox where dealer_id = (select dealer_id from scvl_ids);
delete from public.journal_lines where dealer_id = (select dealer_id from scvl_ids);
delete from public.journal_entries
where dealer_id = (select dealer_id from scvl_ids) and reversal_of is not null;
delete from public.journal_entries where dealer_id = (select dealer_id from scvl_ids);
delete from public.payments where dealer_id = (select dealer_id from scvl_ids);
alter table public.dealer_lead_stages enable trigger dealer_lead_stages_enforce_config;
delete from public.dealers where id = (select dealer_id from scvl_ids);
delete from auth.users where id = (select actor_id from scvl_ids);
alter table public.journal_lines enable trigger journal_lines_immutable;
alter table public.journal_entries enable trigger journal_entries_posted_no_delete;
commit;
do $$
declare v_claims text;
begin
  select claims into v_claims from pg_temp.scvl_original_claims;
  if v_claims is null then
    execute 'reset request.jwt.claims';
  else
    perform set_config('request.jwt.claims', v_claims, false);
  end if;
end;
$$;

select * from finish();
