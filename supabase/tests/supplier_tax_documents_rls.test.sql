create extension if not exists pgtap with schema extensions;

begin;
select plan(17);

insert into public.dealers (id, name, slug, status)
values
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', '606 rls test A', '606-rls-a', 'active'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3', '606 rls test B', '606-rls-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', 'authenticated', 'authenticated', '606-rls-finance-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"606 RLS Finance A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4', 'authenticated', 'authenticated', '606-rls-finance-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"606 RLS Finance B"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5', 'authenticated', 'authenticated', '606-rls-viewer-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"606 RLS Viewer A"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', role = 'finance'
where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2';
update public.profiles set dealer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3', role = 'finance'
where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4';
update public.profiles set dealer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', role = 'viewer'
where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5';

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_goods, source_file_path,
  source_mime, currency, exchange_rate, default_payment_form, created_by
) values
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee6', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'Proveedor A', 1, 'enc-a', 'hash-a', 'B0100000001', '2026-09-01', 2, 100, 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1/606-doc-a/source.pdf', 'application/pdf', 'DOP', 1, 4, 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee7', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3', 'Proveedor B', 1, 'enc-b', 'hash-b', 'B0100000002', '2026-09-02', 2, 200, 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3/606-doc-b/source.pdf', 'application/pdf', 'DOP', 1, 4, 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4');

insert into public.supplier_tax_document_payments (
  dealer_id, document_id, paid_at, amount_paid, payment_form, exchange_rate, itbis_retained, isr_retained, created_by
) values
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee6', '2026-09-10', 40, 2, 1, 3, 0, 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2');

select ok((select relrowsecurity from pg_class where oid = 'public.supplier_tax_documents'::regclass), 'supplier tax documents have RLS enabled');
select ok((select relrowsecurity from pg_class where oid = 'public.supplier_tax_document_payments'::regclass), 'supplier tax payment events have RLS enabled');
select ok(has_table_privilege('authenticated', 'public.supplier_tax_documents', 'select'), 'authenticated can read supplier tax documents through tenant RLS');
select ok(has_table_privilege('authenticated', 'public.supplier_tax_document_payments', 'select'), 'authenticated can read supplier tax payment events through tenant RLS');
select ok(not has_table_privilege('anon', 'public.supplier_tax_documents', 'select'), 'anonymous users cannot read supplier tax documents');
select ok(not has_table_privilege('anon', 'public.supplier_tax_document_payments', 'select'), 'anonymous users cannot read supplier tax payment events');
select ok(not has_table_privilege('authenticated', 'public.supplier_tax_documents', 'insert,update,delete'), 'supplier tax document writes stay in checked server actions');
select ok(not has_table_privilege('authenticated', 'public.supplier_tax_document_payments', 'insert,update,delete'), 'supplier tax payment writes stay in checked server actions');
select ok(has_table_privilege('service_role', 'public.supplier_tax_documents', 'insert,update,delete'), 'service role keeps full document access for server actions');
select ok(exists (
  select 1 from pg_policies
  where schemaname = 'public' and tablename = 'supplier_tax_documents'
    and policyname = 'supplier_tax_documents_select'
), 'supplier tax documents expose the tenant select policy');
select ok(exists (
  select 1 from pg_policies
  where schemaname = 'storage' and tablename = 'objects'
    and policyname in ('Tenant read tax documents', 'Tenant upload tax documents')
  having count(*) = 2
), 'private tax bucket exposes tenant read and upload storage policies');

set local role authenticated;
set local request.jwt.claim.sub = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2';
select is((select count(*) from public.supplier_tax_documents), 1::bigint, 'finance A sees only its own supplier tax document');
select is((select count(*) from public.supplier_tax_documents where dealer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3'), 0::bigint, 'finance A cannot see dealer B supplier documents');
select is((select count(*) from public.supplier_tax_document_payments), 1::bigint, 'finance A sees its own payment events');

set local request.jwt.claim.sub = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5';
select is((select count(*) from public.supplier_tax_documents), 0::bigint, 'viewer cannot read supplier tax documents');
select is((select count(*) from public.supplier_tax_document_payments), 0::bigint, 'viewer cannot read supplier tax payment events');

set local request.jwt.claim.sub = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4';
select is((select count(*) from public.supplier_tax_documents where dealer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'), 0::bigint, 'finance B cannot see dealer A supplier documents');

select * from finish();
rollback;
