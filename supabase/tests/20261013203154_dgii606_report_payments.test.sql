create extension if not exists pgtap with schema extensions;

begin;
select plan(23);

insert into public.dealers (id, name, slug, status)
values
  ('dddddddd-dddd-4ddd-8ddd-ddddddddddd1', '606 payment test A', '606-payment-a', 'active'),
  ('dddddddd-dddd-4ddd-8ddd-ddddddddddd3', '606 payment test B', '606-payment-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2', 'authenticated', 'authenticated', '606-payment-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"606 Finance A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd4', 'authenticated', 'authenticated', '606-payment-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"606 Finance B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', role = 'finance'
where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2';
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd3', role = 'finance'
where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd4';

insert into public.suppliers (id, dealer_id, name)
values ('dddddddd-dddd-4ddd-8ddd-ddddddddddd5', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', '606 Supplier');

insert into public.payables (id, dealer_id, supplier_id, description, amount, currency, status)
values ('dddddddd-dddd-4ddd-8ddd-ddddddddddd7', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd5', 'Supplier invoice', 100, 'DOP', 'open');

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_goods, source_file_path,
  source_mime, currency, exchange_rate, default_payment_form, created_by
) values (
  'dddddddd-dddd-4ddd-8ddd-ddddddddddd6', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
  'dddddddd-dddd-4ddd-8ddd-ddddddddddd5', '606 Supplier', 1, 'enc-606-test', 'hash-606-test',
  'B0100000001', '2026-09-01', 2, 100,
  'dddddddd-dddd-4ddd-8ddd-ddddddddddd1/606-doc/source.pdf', 'application/pdf', 'DOP', 1, 4,
  'dddddddd-dddd-4ddd-8ddd-ddddddddddd2'
);

insert into public.supplier_tax_606_reports (
  id, dealer_id, period, format_version, sha256, record_count, file_path, generated_by
) values
  ('dddddddd-dddd-4ddd-8ddd-000000000010', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', '202609', 'DGII-606-2026-02', repeat('a', 64), 1, 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1/606/dddddddd-dddd-4ddd-8ddd-000000000010.txt', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2'),
  ('dddddddd-dddd-4ddd-8ddd-000000000011', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd3', '202609', 'DGII-606-2026-02', repeat('b', 64), 1, 'dddddddd-dddd-4ddd-8ddd-ddddddddddd3/606/dddddddd-dddd-4ddd-8ddd-000000000011.txt', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd4');

select ok((select relrowsecurity from pg_class where oid = 'public.supplier_tax_606_reports'::regclass), '606 report history has RLS');
select ok(has_table_privilege('authenticated', 'public.supplier_tax_606_reports', 'select'), 'authenticated can read report history through tenant RLS');
select ok(not has_table_privilege('anon', 'public.supplier_tax_606_reports', 'select'), 'anonymous users cannot read report history');
select ok(not has_table_privilege('authenticated', 'public.supplier_tax_606_reports', 'insert,update,delete'), 'report mutations stay in checked server actions');
select ok((select not public from storage.buckets where id = 'tax-documents'), '606 report artifacts use the private tax bucket');
select ok((select allowed_mime_types @> array['text/plain'] from storage.buckets where id = 'tax-documents'), 'private tax bucket accepts 606 TXT artifacts');
select ok(not has_function_privilege('authenticated', 'public.record_supplier_payable_payment(uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint, numeric, numeric, smallint, numeric, uuid, uuid, text)', 'execute'), 'authenticated users cannot call the service payment RPC directly');
select ok(not has_function_privilege('authenticated', 'public.void_supplier_payable_payment(uuid, uuid, uuid, text)', 'execute'), 'authenticated users cannot call the service void RPC directly');

set local role authenticated;
set local request.jwt.claim.sub = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2';
select is((select count(*) from public.supplier_tax_606_reports), 1::bigint, 'dealer A sees one report');
select is((select count(*) from public.supplier_tax_606_reports where dealer_id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd3'), 0::bigint, 'dealer A cannot see dealer B report');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(
  public.record_supplier_payable_payment(
    'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2',
    'dddddddd-dddd-4ddd-8ddd-ddddddddddd8', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd7',
    40, '2026-09-10', 'transfer', 'First installment', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd6',
    2::smallint, 1::numeric, 0::numeric, null::smallint, 0::numeric
  ),
  'dddddddd-dddd-4ddd-8ddd-ddddddddddd8'::uuid,
  'first partial payment is recorded atomically'
);
select is((select count(*) from public.payments where payable_id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd7' and record_status = 'active'), 1::bigint, 'first payment creates one finance payment');
select is((select count(*) from public.supplier_tax_document_payments where document_id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd6' and record_status = 'active'), 1::bigint, 'first payment creates one linked 606 event');
select is((
  select public.record_supplier_payable_payment(
    'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2',
    'dddddddd-dddd-4ddd-8ddd-ddddddddddd8', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd7',
    40, '2026-09-10', 'transfer', 'First installment', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd6',
    2::smallint, 1::numeric, 0::numeric, null::smallint, 0::numeric
  )
), 'dddddddd-dddd-4ddd-8ddd-ddddddddddd8'::uuid, 'retry with the same payment key returns the existing payment');
select throws_ok(
  $$select public.record_supplier_payable_payment('dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd9', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd7', 51, '2026-09-12', 'transfer', 'Over balance', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd6', 2::smallint, 1::numeric, 10::numeric, null::smallint, 0::numeric)$$,
  '23514', null, 'payment cannot exceed the payable balance'
);
select is(
  public.record_supplier_payable_payment(
    'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2',
    'dddddddd-dddd-4ddd-8ddd-ddddddddddd9', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd7',
    50, '2026-09-15', 'transfer', 'Final payment', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd6',
    2::smallint, 1::numeric, 10::numeric, null::smallint, 0::numeric
  ),
  'dddddddd-dddd-4ddd-8ddd-ddddddddddd9'::uuid,
  'second payment counts the manually recorded withholding toward settlement'
);
select is((select status::text from public.payables where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd7'), 'paid', 'full paid amount plus retention settles the payable');
select is((select count(*) from public.payments where payable_id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd7' and record_status = 'active'), 2::bigint, 'idempotent retry does not duplicate finance payments');
select is((select count(*) from public.supplier_tax_document_payments where document_id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd6' and record_status = 'active'), 2::bigint, 'each finance payment has exactly one active fiscal event');
select is((select count(*) from public.transactions where dealer_id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'), 0::bigint, 'supplier payment recording does not create a cash or bank transaction');

select public.void_supplier_payable_payment('dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd9', 'Duplicate entered');
select is((select status::text from public.payables where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd7'), 'open', 'voiding the final payment reopens the payable');
select is((select record_status from public.payments where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd9'), 'voided', 'voiding updates the finance payment');
select is((select record_status from public.supplier_tax_document_payments where payment_id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd9'), 'voided', 'voiding updates the linked 606 event');

select * from finish();
rollback;