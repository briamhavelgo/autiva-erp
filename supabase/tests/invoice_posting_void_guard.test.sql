create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

select plan(65);

select ok(has_function_privilege('service_role',
  'public.cancel_invoice_transaction(uuid, uuid, uuid, smallint, text)', 'execute'),
  'invoice cancellation RPC keeps service-role access');
select ok(has_function_privilege('service_role',
  'public.cancel_sale_order_with_initial_payment(uuid, uuid, uuid)', 'execute'),
  'sale-order cancellation RPC keeps service-role access');
select ok(has_function_privilege('service_role',
  'public.void_supplier_tax_document(uuid, uuid, uuid, text)', 'execute'),
  'supplier document void RPC keeps service-role access');
select ok(has_function_privilege('service_role',
  'public.void_supplier_payable_payment(uuid, uuid, uuid, text)', 'execute'),
  'supplier payment void RPC keeps service-role access');
select ok(has_function_privilege('service_role',
  'public.void_receivable_payment(uuid, uuid, uuid, text)', 'execute'),
  'collection void RPC keeps service-role access');
select ok(not has_function_privilege('service_role',
  'public.cancel_invoice_transaction_unlocked(uuid, uuid, uuid, smallint, text)', 'execute'),
  'invoice unlocked implementation is not an exposed RPC');
select ok(not has_function_privilege('service_role',
  'public.cancel_sale_order_with_initial_payment_unlocked(uuid, uuid, uuid)', 'execute'),
  'sale-order unlocked implementation is not an exposed RPC');
select ok(not has_function_privilege('service_role',
  'public.void_supplier_tax_document_unlocked(uuid, uuid, uuid, text)', 'execute'),
  'supplier document unlocked implementation is not an exposed RPC');
select ok(not has_function_privilege('service_role',
  'public.void_supplier_payable_payment_unlocked(uuid, uuid, uuid, text)', 'execute'),
  'supplier payment unlocked implementation is not an exposed RPC');
select ok(not has_function_privilege('service_role',
  'public.void_receivable_payment_unlocked(uuid, uuid, uuid, text)', 'execute'),
  'collection unlocked implementation is not an exposed RPC');

create temp table iv_ids as
select
  gen_random_uuid() as dealer_id,
  gen_random_uuid() as ar_id,
  gen_random_uuid() as income_id,
  gen_random_uuid() as tax_id,
  gen_random_uuid() as first_invoice_id,
  gen_random_uuid() as second_invoice_id,
  gen_random_uuid() as collection_payment_id,
  gen_random_uuid() as supplier_payment_id,
  gen_random_uuid() as supplier_payable_id,
  gen_random_uuid() as supplier_document_id,
  gen_random_uuid() as actor_id,
  gen_random_uuid() as supplier_id,
  gen_random_uuid() as payable_account_id,
  gen_random_uuid() as bank_account_id,
  gen_random_uuid() as bank_account_account_id,
  gen_random_uuid() as supplier_advance_account_id,
  gen_random_uuid() as advance_id,
  gen_random_uuid() as advance_payable_id,
  gen_random_uuid() as advance_application_payment_id,
  gen_random_uuid() as race_payable_id,
  gen_random_uuid() as race_existing_payment_id,
  gen_random_uuid() as race_new_payment_id;

insert into public.dealers (id, name, slug, status)
select dealer_id, 'Invoice post void race', 'ipv-' || dealer_id::text, 'active' from iv_ids;
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select '00000000-0000-0000-0000-000000000000', actor_id, 'authenticated', 'authenticated',
  'ipv-' || dealer_id::text || '@example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Race finance"}', now(), now()
from iv_ids;
select set_config('autiva.bypass_profile_trigger', 'true', false);
update public.profiles p
set dealer_id = i.dealer_id, role = 'finance'
from iv_ids i where p.id = i.actor_id;
select set_config('autiva.bypass_profile_trigger', 'false', false);
insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
select dealer_id, 1, 'active', 'Invoice post void race', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test'
from iv_ids;
insert into public.accounting_accounts (id, dealer_id, code, name, type)
select ar_id, dealer_id, '1200', 'CxC', 'asset'::public.accounting_account_type from iv_ids
union all select income_id, dealer_id, '4100', 'Ingresos', 'income'::public.accounting_account_type from iv_ids
union all select tax_id, dealer_id, '2200', 'ITBIS por pagar', 'liability'::public.accounting_account_type from iv_ids
union all select payable_account_id, dealer_id, '2100', 'CxP', 'liability'::public.accounting_account_type from iv_ids
union all select bank_account_account_id, dealer_id, '1100', 'Banco', 'asset'::public.accounting_account_type from iv_ids
union all select supplier_advance_account_id, dealer_id, '1250', 'Anticipos proveedores', 'asset'::public.accounting_account_type from iv_ids;
insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
select dealer_id, 'Race period', current_date - 1, current_date + 1, 'open' from iv_ids;
insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
select dealer_id, 'sale_credit', 'accounts_receivable', ar_id from iv_ids
union all select dealer_id, 'sale_credit', 'sales_revenue', income_id from iv_ids
union all select dealer_id, 'sale_credit', 'tax_payable', tax_id from iv_ids;

insert into public.suppliers (id, dealer_id, name)
select supplier_id, dealer_id, 'Race supplier' from iv_ids;
insert into public.bank_accounts (id, dealer_id, name, currency, balance, accounting_account_id, is_active)
select bank_account_id, dealer_id, 'Race bank', 'DOP', 10000, bank_account_account_id, true from iv_ids;
insert into public.payables (id, dealer_id, supplier_id, amount, currency, status)
select supplier_payable_id, dealer_id, supplier_id, 100, 'DOP'::public.currency, 'open'::public.payable_status from iv_ids
union all select advance_payable_id, dealer_id, supplier_id, 1000, 'DOP'::public.currency, 'open'::public.payable_status from iv_ids
union all select race_payable_id, dealer_id, supplier_id, 1000, 'DOP'::public.currency, 'open'::public.payable_status from iv_ids;
insert into public.payments (id, dealer_id, amount, method, date)
select collection_payment_id, dealer_id, 100, 'cash', current_date from iv_ids;
insert into public.payments (id, dealer_id, payable_id, amount, method, date)
select supplier_payment_id, dealer_id, supplier_payable_id, 100, 'cash', current_date from iv_ids;
insert into public.supplier_tax_documents (
  id, dealer_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, source_file_path, source_mime, issue_date,
  expense_type, currency, exchange_rate, amount_goods
)
select supplier_document_id, dealer_id, 'Supplier race', 1, 'race-enc', 'race-hash',
  'B0100000999', 'dealer/606/race.pdf', 'application/pdf', current_date,
  1, 'DOP', 1, 100
from iv_ids;
insert into public.accounting_event_outbox (
  dealer_id, event_type, source_type, source_id, entry_date, description, amounts
)
select dealer_id, 'customer_collection', 'payment_collection',
  collection_payment_id, current_date, 'Race collection', '{"cash":100}'
from iv_ids;

-- Both source events start failed because their entry date has no open period.
insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name, subtotal, itbis, total, currency, issue_date)
select first_invoice_id, dealer_id, 'IPV-FIRST', 'B01'::public.ncf_type, 'B0100000091', 'Cliente', 100, 0, 100, 'DOP'::public.currency, current_date - 10 from iv_ids
union all
select second_invoice_id, dealer_id, 'IPV-SECOND', 'B01'::public.ncf_type, 'B0100000092', 'Cliente', 100, 0, 100, 'DOP'::public.currency, current_date - 10 from iv_ids;
update public.accounting_event_outbox
set entry_date = current_date
where dealer_id = (select dealer_id from iv_ids)
  and source_type = 'invoice_revenue'
  and source_id in (select first_invoice_id from iv_ids union all select second_invoice_id from iv_ids);

create function pg_temp.iv_conn(p_app text) returns text
language sql stable
as $$
  select format(
    'host=%s port=%s dbname=%s user=%s password=postgres application_name=%s',
    coalesce(host(inet_server_addr()), '127.0.0.1'),
    coalesce(inet_server_port(), 5432),
    current_database(), current_user, p_app
  )
$$;

create function pg_temp.iv_wait_for_advisory(p_app text, p_dealer_id uuid) returns boolean
language plpgsql
as $$
declare
  v_attempt integer;
  v_key bigint := hashtextextended(p_dealer_id::text || ':posting', 0);
begin
  for v_attempt in 1..300 loop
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

create function pg_temp.iv_drain(p_conn text) returns integer
language plpgsql
as $$
begin
  while dblink_is_busy(p_conn) = 1 loop
    perform pg_sleep(0.01);
  end loop;
  -- Each async statement returns one rowset; this final empty fetch clears it.
  perform t.result from dblink_get_result(p_conn, false) as t(result text);
  return dblink_is_busy(p_conn);
end;
$$;

select is(dblink_connect('iv_cancel_first', pg_temp.iv_conn('iv_cancel_first')), 'OK', 'cancel-first session connects');
select is(dblink_connect('iv_post_first', pg_temp.iv_conn('iv_post_first')), 'OK', 'post-first session connects');
select is(dblink_exec('iv_cancel_first', 'set request.jwt.claims = ''{"role":"service_role"}'''), 'SET', 'cancel-first uses service role');
select is(dblink_exec('iv_post_first', 'set request.jwt.claims = ''{"role":"service_role"}'''), 'SET', 'post-first uses service role');
create temp table iv_original_claims as
select current_setting('request.jwt.claims', true) as claims;
select set_config('request.jwt.claims', '{"role":"service_role"}', false);

-- Cancellation takes the posting lock through its real RPC before locking the
-- invoice. The late original must wait, then observe the committed state.
select is(dblink_exec('iv_cancel_first', 'begin'), 'BEGIN', 'cancel-first transaction starts');
select is(
  (select t.result from iv_ids i, dblink('iv_cancel_first', format(
    'select public.cancel_invoice_transaction(%L, %L, null, 1::smallint, %L)',
    i.dealer_id, i.first_invoice_id, 'cancel wins'
  )) as t(result text)),
  'B0100000091',
  'cancel-first marks invoice cancelled while holding posting lock'
);
select is(dblink_exec('iv_post_first', 'begin'), 'BEGIN', 'late post transaction starts');
select is(
  (select dblink_send_query('iv_post_first', format(
    'select public.process_accounting_event(%L)::text',
    e.id
  )) from public.accounting_event_outbox e join iv_ids i on i.dealer_id = e.dealer_id
  where e.event_type <> 'source_reversal'
    and e.source_type = 'invoice_revenue' and e.source_id = i.first_invoice_id),
  1,
  'late post is dispatched'
);
select ok(pg_temp.iv_wait_for_advisory('iv_post_first', (select dealer_id from iv_ids)),
  'late post waits on this dealer advisory lock');
select is(dblink_exec('iv_cancel_first', 'commit'), 'COMMIT', 'cancellation commits first');
select is(
  (select t.entry_id from dblink_get_result('iv_post_first') as t(entry_id uuid)),
  null::uuid,
  'late original returns no journal entry'
);
select is(pg_temp.iv_drain('iv_post_first'), 0, 'late-post dblink results are drained');
select is(dblink_exec('iv_post_first', 'commit'), 'COMMIT', 'late-post transaction closes');
select is(
  (select status from public.accounting_event_outbox e join iv_ids i using (dealer_id)
   where e.event_type <> 'source_reversal'
     and e.source_type = 'invoice_revenue' and e.source_id = i.first_invoice_id),
  'failed',
  'late original remains retryable but failed'
);
select ok(
  (select last_error from public.accounting_event_outbox e join iv_ids i using (dealer_id)
   where e.event_type <> 'source_reversal'
     and e.source_type = 'invoice_revenue' and e.source_id = i.first_invoice_id)
    like '%No se contabiliza un origen anulado o inexistente.%',
  'invoice retry records the source-state guard error'
);
select is(
  (select count(*) from public.journal_entries e join iv_ids i using (dealer_id)
   where e.source_type = 'invoice_revenue' and e.source_id = i.first_invoice_id),
  0::bigint,
  'cancelled invoice has no late original journal'
);
select is(
  (select status from public.accounting_event_outbox e join iv_ids i using (dealer_id)
   where e.event_type = 'source_reversal' and e.source_type = 'invoice_revenue' and e.source_id = i.first_invoice_id),
  'processed',
  'no-op reversal event remains terminal in the outbox'
);
select is(
  (select processed_entry_id from public.accounting_event_outbox e join iv_ids i using (dealer_id)
   where e.event_type = 'source_reversal' and e.source_type = 'invoice_revenue' and e.source_id = i.first_invoice_id),
  null::uuid,
  'no-op reversal has no fabricated journal entry ID'
);

-- Let the actual processor take and hold the posting lock. Cancellation must
-- wait before taking the invoice FOR UPDATE lock, then reverse the committed
-- original. No test-side advisory lock is acquired.
select is(dblink_exec('iv_cancel_first', 'begin'), 'BEGIN', 'post-first transaction starts');
select isnt(
  (select t.entry_id from iv_ids i, dblink('iv_cancel_first', format(
    'select public.process_accounting_event(e.id)::text from public.accounting_event_outbox e where e.dealer_id = %L and e.event_type <> %L and e.source_type = %L and e.source_id = %L',
    i.dealer_id, 'source_reversal', 'invoice_revenue', i.second_invoice_id
  )) as t(entry_id uuid)),
  null::uuid,
  'original posts while owning the lock'
);
select is(dblink_exec('iv_post_first', 'begin'), 'BEGIN', 'cancellation transaction starts');
select is(
  (select dblink_send_query('iv_post_first', format(
    'select public.cancel_invoice_transaction(%L, %L, null, 1::smallint, %L)',
    i.dealer_id, i.second_invoice_id, 'post wins'
  )) from iv_ids i),
  1,
  'cancellation is dispatched'
);
select ok(pg_temp.iv_wait_for_advisory('iv_post_first', (select dealer_id from iv_ids)),
  'cancellation waits on this dealer advisory lock');
select is(dblink_exec('iv_cancel_first', 'commit'), 'COMMIT', 'original posting commits first');
select is(
  (select t.result from dblink_get_result('iv_post_first') as t(result text)),
  'B0100000092',
  'cancellation completes after posting'
);
select is(pg_temp.iv_drain('iv_post_first'), 0, 'cancellation dblink results are drained');
select is(dblink_exec('iv_post_first', 'commit'), 'COMMIT', 'cancellation transaction closes');
select is(
  (select status from public.journal_entries e join iv_ids i using (dealer_id)
   where e.source_type = 'invoice_revenue' and e.source_id = i.second_invoice_id and e.reversal_of is null),
  'reversed',
  'post-first original is reversed'
);
select is(
  (select status from public.journal_entries e join iv_ids i using (dealer_id)
   where e.source_type = 'invoice_revenue:reversal' and e.source_id = i.second_invoice_id),
  'posted',
  'post-first cancellation creates a real reversal'
);

-- Voided collection, supplier payment, and supplier document events cannot be
-- posted by direct retry/recovery either.
update public.payments p
set record_status = 'voided', void_reason = 'Test void', voided_at = now()
from iv_ids i
where p.id = i.collection_payment_id;
select is(
  public.process_accounting_event((select e.id from public.accounting_event_outbox e join iv_ids i
    on e.dealer_id = i.dealer_id and e.source_id = i.collection_payment_id
   where e.event_type <> 'source_reversal' and e.source_type = 'payment_collection')),
  null::uuid,
  'voided collection retry is rejected'
);
select ok(
  (select e.last_error from public.accounting_event_outbox e join iv_ids i
    on e.dealer_id = i.dealer_id and e.source_id = i.collection_payment_id
   where e.event_type <> 'source_reversal' and e.source_type = 'payment_collection')
    like '%No se contabiliza un origen anulado o inexistente.%',
  'collection retry records the source-state guard error'
);
select is(
  (select count(*) from public.journal_entries e join iv_ids i using (dealer_id)
   where e.source_type = 'payment_collection' and e.source_id = i.collection_payment_id),
  0::bigint,
  'voided collection has no journal entry'
);

update public.payments p
set record_status = 'voided', void_reason = 'Test void', voided_at = now()
from iv_ids i
where p.id = i.supplier_payment_id;
select is(
  public.process_accounting_event((select e.id from public.accounting_event_outbox e join iv_ids i
    on e.dealer_id = i.dealer_id and e.source_id = i.supplier_payment_id
   where e.event_type <> 'source_reversal' and e.source_type = 'payment_supplier')),
  null::uuid,
  'voided supplier payment retry is rejected'
);
select ok(
  (select e.last_error from public.accounting_event_outbox e join iv_ids i
    on e.dealer_id = i.dealer_id and e.source_id = i.supplier_payment_id
   where e.event_type <> 'source_reversal' and e.source_type = 'payment_supplier')
    like '%No se contabiliza un origen anulado o inexistente.%',
  'supplier payment retry records the source-state guard error'
);
select is(
  (select count(*) from public.journal_entries e join iv_ids i using (dealer_id)
   where e.source_type = 'payment_supplier' and e.source_id = i.supplier_payment_id),
  0::bigint,
  'voided supplier payment has no journal entry'
);

select public.void_supplier_tax_document(
  (select supplier_document_id from iv_ids),
  (select dealer_id from iv_ids),
  null,
  'Test void document'
);
select is(
  public.process_accounting_event((select e.id from public.accounting_event_outbox e join iv_ids i
    on e.dealer_id = i.dealer_id and e.source_id = i.supplier_document_id
   where e.event_type <> 'source_reversal' and e.source_type = 'supplier_tax_document')),
  null::uuid,
  'voided supplier document retry is rejected'
);
select ok(
  (select e.last_error from public.accounting_event_outbox e join iv_ids i
    on e.dealer_id = i.dealer_id and e.source_id = i.supplier_document_id
   where e.event_type <> 'source_reversal' and e.source_type = 'supplier_tax_document')
    like '%No se contabiliza un origen anulado o inexistente.%',
  'supplier document retry records the source-state guard error'
);
select is(
  (select count(*) from public.journal_entries e join iv_ids i using (dealer_id)
   where e.source_type = 'supplier_tax_document' and e.source_id = i.supplier_document_id),
  0::bigint,
  'voided supplier document has no journal entry'
);

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
select dealer_id, 'supplier_payment_withholding', 'accounts_payable', payable_account_id from iv_ids
union all select dealer_id, 'supplier_payment_withholding', 'bank', bank_account_account_id from iv_ids
union all select dealer_id, 'supplier_payment_withholding', 'withholding_payable', tax_id from iv_ids
union all select dealer_id, 'supplier_advance', 'supplier_advance', supplier_advance_account_id from iv_ids
union all select dealer_id, 'supplier_advance', 'bank', bank_account_account_id from iv_ids
union all select dealer_id, 'supplier_advance_application', 'accounts_payable', payable_account_id from iv_ids
union all select dealer_id, 'supplier_advance_application', 'supplier_advance', supplier_advance_account_id from iv_ids;

select is(
  public.record_supplier_advance(
    (select dealer_id from iv_ids), (select actor_id from iv_ids),
    (select advance_id from iv_ids), (select supplier_id from iv_ids),
    250, current_date, 'transfer', 'Advance posting test', 1, null,
    (select bank_account_id from iv_ids), 'ADV-LOCK'
  ),
  (select advance_id from iv_ids),
  'supplier advance operation succeeds with the shared lock'
);
select is(
  (select e.status from public.journal_entries e join iv_ids i using (dealer_id)
   where e.source_type = 'supplier_advance' and e.source_id = i.advance_id
     and e.reversal_of is null),
  'posted',
  'supplier_advance journal entry posts successfully'
);
select is(
  (select e.source_id from public.journal_entries e join iv_ids i using (dealer_id)
   where e.source_type = 'supplier_advance' and e.reversal_of is null),
  (select advance_id from iv_ids),
  'supplier_advance journal entry has the advance source ID'
);
select is(
  public.apply_supplier_advance(
    (select dealer_id from iv_ids), (select actor_id from iv_ids),
    (select advance_application_payment_id from iv_ids), (select advance_id from iv_ids),
    (select advance_payable_id from iv_ids), 100, current_date, 'Advance application test'
  ),
  (select advance_application_payment_id from iv_ids),
  'supplier advance application succeeds with the shared lock'
);
select is(
  (select e.status from public.accounting_event_outbox e join iv_ids i
    on e.dealer_id = i.dealer_id and e.source_id = i.advance_application_payment_id
   where e.event_type = 'supplier_advance_application' and e.source_type = 'payment_supplier'),
  'processed',
  'supplier_advance_application event posts successfully'
);
select ok(
  (select e.processed_entry_id is not null from public.accounting_event_outbox e join iv_ids i
    on e.dealer_id = i.dealer_id and e.source_id = i.advance_application_payment_id
   where e.event_type = 'supplier_advance_application' and e.source_type = 'payment_supplier'),
  'supplier_advance_application has a posted entry'
);

insert into public.payments (id, dealer_id, payable_id, amount, method, date)
select race_existing_payment_id, dealer_id, race_payable_id, 100, 'transfer', current_date from iv_ids;
select is(dblink_exec('iv_cancel_first', 'begin'), 'BEGIN', 'payment registration transaction starts');
select is(
  (select t.payment_id from iv_ids i, dblink('iv_cancel_first', format(
    'select public.record_supplier_payable_payment(%L::uuid, %L::uuid, %L::uuid, %L::uuid, 50::numeric, current_date, %L::text, %L::text, null::uuid, null::smallint, 1::numeric, 0::numeric, null::smallint, 0::numeric, null::uuid, %L::uuid, %L::text)::text',
    i.dealer_id, i.actor_id, i.race_new_payment_id, i.race_payable_id,
    'transfer', 'Register/void race', i.bank_account_id, 'RACE-LOCK'
  )) as t(payment_id uuid)),
  (select race_new_payment_id from iv_ids),
  'payment registration completes while retaining the dealer lock'
);
select is(dblink_exec('iv_post_first', 'begin'), 'BEGIN', 'payment void transaction starts');
select is(
  (select dblink_send_query('iv_post_first', format(
    'select public.void_supplier_payable_payment(%L::uuid, %L::uuid, %L::uuid, %L::text)::text',
    i.dealer_id, i.actor_id, i.race_existing_payment_id, 'Cancel raced payment'
  )) from iv_ids i),
  1,
  'void of another payment on the same payable is dispatched'
);
select ok(pg_temp.iv_wait_for_advisory('iv_post_first', (select dealer_id from iv_ids)),
  'same-payable void waits on the exact dealer advisory lock');
select is(dblink_exec('iv_cancel_first', 'commit'), 'COMMIT', 'registration transaction commits');
select is(
  (select t.result from dblink_get_result('iv_post_first') as t(result text)),
  ''::text,
  'same-payable void completes after registration'
);
select is(pg_temp.iv_drain('iv_post_first'), 0, 'same-payable void dblink results are drained');
select is(dblink_exec('iv_post_first', 'commit'), 'COMMIT', 'same-payable void transaction commits');
select is(
  (select p.record_status from public.payments p join iv_ids i on p.id = i.race_existing_payment_id),
  'voided',
  'existing payment is voided after registration'
);
select is(
  (select e.status from public.journal_entries e join iv_ids i using (dealer_id)
   where e.source_type = 'payment_supplier' and e.source_id = i.race_new_payment_id and e.reversal_of is null),
  'posted',
  'new payment remains posted after the raced void'
);

select dblink_disconnect('iv_cancel_first');
select dblink_disconnect('iv_post_first');
-- Only this fixture's cascade bypasses immutable-row guards; named triggers are
-- restored in the same transaction.
begin;
alter table public.dealer_lead_stages disable trigger dealer_lead_stages_enforce_config;
alter table public.journal_entries disable trigger journal_entries_posted_no_delete;
alter table public.journal_lines disable trigger journal_lines_immutable;
delete from public.accounting_event_outbox where dealer_id = (select dealer_id from iv_ids);
delete from public.journal_lines where dealer_id = (select dealer_id from iv_ids);
delete from public.journal_entries
where dealer_id = (select dealer_id from iv_ids) and reversal_of is not null;
delete from public.journal_entries
where dealer_id = (select dealer_id from iv_ids);
delete from public.accounting_posting_rules where dealer_id = (select dealer_id from iv_ids);
delete from public.payments where dealer_id = (select dealer_id from iv_ids);
delete from public.supplier_advances where dealer_id = (select dealer_id from iv_ids);
delete from public.transactions where dealer_id = (select dealer_id from iv_ids);
delete from public.bank_accounts where dealer_id = (select dealer_id from iv_ids);
delete from public.accounting_accounts where dealer_id = (select dealer_id from iv_ids);
delete from public.dealers where id = (select dealer_id from iv_ids);
delete from auth.users where id = (select actor_id from iv_ids);
alter table public.journal_lines enable trigger journal_lines_immutable;
alter table public.journal_entries enable trigger journal_entries_posted_no_delete;
alter table public.dealer_lead_stages enable trigger dealer_lead_stages_enforce_config;
commit;
do $$
declare
  v_claims text;
begin
  select claims into v_claims from pg_temp.iv_original_claims;
  if v_claims is null then
    execute 'reset request.jwt.claims';
  else
    perform set_config('request.jwt.claims', v_claims, false);
  end if;
end;
$$;
select * from finish();
