create extension if not exists pgtap with schema extensions;

begin;
select plan(10);

insert into public.dealers (id, name, slug, status)
values
  ('f1200000-0000-4000-8000-000000000001', 'Settlement totals A', 'settlement-totals-a', 'active'),
  ('f1200000-0000-4000-8000-000000000005', 'Settlement totals B', 'settlement-totals-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f1200000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'settlement-finance-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Settlement Finance A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f1200000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'settlement-viewer-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Settlement Viewer A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f1200000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'settlement-sales-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Settlement Sales A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f1200000-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'settlement-finance-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Settlement Finance B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f1200000-0000-4000-8000-000000000001', role = 'finance'
where id = 'f1200000-0000-4000-8000-000000000002';
update public.profiles set dealer_id = 'f1200000-0000-4000-8000-000000000001', role = 'viewer'
where id = 'f1200000-0000-4000-8000-000000000003';
update public.profiles set dealer_id = 'f1200000-0000-4000-8000-000000000001', role = 'sales'
where id = 'f1200000-0000-4000-8000-000000000004';
update public.profiles set dealer_id = 'f1200000-0000-4000-8000-000000000005', role = 'finance'
where id = 'f1200000-0000-4000-8000-000000000006';

insert into public.payables (id, dealer_id, description, amount, currency, status)
values
  ('f1200000-0000-4000-8000-000000000010', 'f1200000-0000-4000-8000-000000000001', 'Dealer A payable', 200, 'DOP', 'open'),
  ('f1200000-0000-4000-8000-000000000011', 'f1200000-0000-4000-8000-000000000005', 'Dealer B payable', 300, 'DOP', 'open');

insert into public.payments (
  id, dealer_id, payable_id, amount, currency, method, date, created_by,
  record_status, void_reason, voided_at
) values
  ('f1200000-0000-4000-8000-000000000020', 'f1200000-0000-4000-8000-000000000001', 'f1200000-0000-4000-8000-000000000010', 100, 'DOP', 'transfer', '2026-10-01', 'f1200000-0000-4000-8000-000000000002', 'active', null, null),
  ('f1200000-0000-4000-8000-000000000021', 'f1200000-0000-4000-8000-000000000001', 'f1200000-0000-4000-8000-000000000010', 20, 'DOP', 'transfer', '2026-10-02', 'f1200000-0000-4000-8000-000000000002', 'active', null, null),
  ('f1200000-0000-4000-8000-000000000022', 'f1200000-0000-4000-8000-000000000001', 'f1200000-0000-4000-8000-000000000010', 50, 'DOP', 'transfer', '2026-10-03', 'f1200000-0000-4000-8000-000000000002', 'voided', 'Reversed', now()),
  ('f1200000-0000-4000-8000-000000000023', 'f1200000-0000-4000-8000-000000000005', 'f1200000-0000-4000-8000-000000000011', 30, 'DOP', 'transfer', '2026-10-01', 'f1200000-0000-4000-8000-000000000006', 'active', null, null);

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_goods, source_file_path,
  source_mime, currency, exchange_rate, default_payment_form, created_by
) values
  ('f1200000-0000-4000-8000-000000000030', 'f1200000-0000-4000-8000-000000000001', 'Dealer A supplier', 1, 'enc-a', 'hash-a', 'B0100000101', '2026-09-01', 2, 200, 'f1200000-0000-4000-8000-000000000001/606-doc-a/source.pdf', 'application/pdf', 'DOP', 1, 4, 'f1200000-0000-4000-8000-000000000002'),
  ('f1200000-0000-4000-8000-000000000031', 'f1200000-0000-4000-8000-000000000001', 'Dealer A supplier', 1, 'enc-a', 'hash-a', 'B0100000102', '2026-09-02', 2, 200, 'f1200000-0000-4000-8000-000000000001/606-doc-b/source.pdf', 'application/pdf', 'DOP', 1, 4, 'f1200000-0000-4000-8000-000000000002'),
  ('f1200000-0000-4000-8000-000000000032', 'f1200000-0000-4000-8000-000000000005', 'Dealer B supplier', 1, 'enc-b', 'hash-b', 'B0100000201', '2026-09-03', 2, 200, 'f1200000-0000-4000-8000-000000000005/606-doc-c/source.pdf', 'application/pdf', 'DOP', 1, 4, 'f1200000-0000-4000-8000-000000000006');

insert into public.supplier_tax_document_payments (
  dealer_id, document_id, payment_id, paid_at, amount_paid, payment_form,
  itbis_retained, isr_retention_type, isr_retained, record_status, void_reason, voided_at, created_by
) values
  ('f1200000-0000-4000-8000-000000000001', 'f1200000-0000-4000-8000-000000000030', 'f1200000-0000-4000-8000-000000000020', '2026-10-01', 100, 4, 3, 1, 2, 'active', null, null, 'f1200000-0000-4000-8000-000000000002'),
  ('f1200000-0000-4000-8000-000000000001', 'f1200000-0000-4000-8000-000000000031', 'f1200000-0000-4000-8000-000000000021', '2026-10-02', 20, 4, 4, 1, 1, 'voided', 'Retention event reversed', now(), 'f1200000-0000-4000-8000-000000000002'),
  ('f1200000-0000-4000-8000-000000000005', 'f1200000-0000-4000-8000-000000000032', 'f1200000-0000-4000-8000-000000000023', '2026-10-01', 30, 4, 4, 1, 3, 'active', null, null, 'f1200000-0000-4000-8000-000000000006');

select ok(not has_function_privilege('anon', 'public.get_payable_settlement_totals()', 'execute'), 'anonymous users cannot call payable settlement totals');
select ok(has_function_privilege('authenticated', 'public.get_payable_settlement_totals()', 'execute'), 'authenticated users can call the checked summary RPC');

set local role authenticated;
set local request.jwt.claim.sub = 'f1200000-0000-4000-8000-000000000002';
select is((select settled_amount from public.get_payable_settlement_totals() where payable_id = 'f1200000-0000-4000-8000-000000000010'), 125::numeric, 'finance sees active payment amount plus active withholdings and excludes voided rows');
select is((select count(*) from public.get_payable_settlement_totals() where payable_id = 'f1200000-0000-4000-8000-000000000011'), 0::bigint, 'finance cannot see another dealer payable total');

set local request.jwt.claim.sub = 'f1200000-0000-4000-8000-000000000003';
select is((select count(*) from public.supplier_tax_document_payments), 0::bigint, 'viewer still cannot read fiscal payment events');
select is((select settled_amount from public.get_payable_settlement_totals() where payable_id = 'f1200000-0000-4000-8000-000000000010'), 125::numeric, 'viewer can read the gross settlement summary without tax details');
select is((select count(*) from public.get_payable_settlement_totals() where payable_id = 'f1200000-0000-4000-8000-000000000011'), 0::bigint, 'viewer cannot infer another dealer totals');

set local request.jwt.claim.sub = 'f1200000-0000-4000-8000-000000000004';
select is((select count(*) from public.get_payable_settlement_totals()), 0::bigint, 'sales role has no finance settlement summary');

set local request.jwt.claim.sub = 'f1200000-0000-4000-8000-000000000006';
select is((select settled_amount from public.get_payable_settlement_totals() where payable_id = 'f1200000-0000-4000-8000-000000000011'), 37::numeric, 'finance in another dealer only sees its own settlement total');
select is((select count(*) from public.get_payable_settlement_totals() where payable_id = 'f1200000-0000-4000-8000-000000000010'), 0::bigint, 'finance in another dealer cannot see dealer A totals');

select * from finish();
rollback;
