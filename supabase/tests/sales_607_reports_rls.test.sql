create extension if not exists pgtap with schema extensions;

begin;
select plan(14);

insert into public.dealers (id, name, slug, status)
values
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', '607 report test A', '607-report-a', 'active'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3', '607 report test B', '607-report-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', 'authenticated', 'authenticated', '607-report-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"607 Finance A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4', 'authenticated', 'authenticated', '607-report-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"607 Finance B"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5', 'authenticated', 'authenticated', '607-report-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"607 Viewer A"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', role = 'finance'
where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2';
update public.profiles set dealer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3', role = 'finance'
where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4';
update public.profiles set dealer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', role = 'viewer'
where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5';

insert into public.sales_tax_607_reports (
  id, dealer_id, period, format_version, sha256, record_count, file_path, generated_by
) values
  ('eeeeeeee-eeee-4eee-8eee-000000000010', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', '202609', 'DGII-607-2026-02', repeat('a', 64), 1, 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1/607/eeeeeeee-eeee-4eee-8eee-000000000010.txt', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2'),
  ('eeeeeeee-eeee-4eee-8eee-000000000011', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3', '202609', 'DGII-607-2026-02', repeat('b', 64), 1, 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3/607/eeeeeeee-eeee-4eee-8eee-000000000011.txt', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4');

select ok((select relrowsecurity from pg_class where oid = 'public.sales_tax_607_reports'::regclass), '607 report history has RLS');
select ok(has_table_privilege('authenticated', 'public.sales_tax_607_reports', 'select'), 'authenticated can read 607 report history through tenant RLS');
select ok(not has_table_privilege('anon', 'public.sales_tax_607_reports', 'select'), 'anonymous users cannot read 607 report history');
select ok(not has_table_privilege('authenticated', 'public.sales_tax_607_reports', 'insert,update,delete'), '607 report mutations stay in checked server actions');
select ok((select not public from storage.buckets where id = 'tax-documents'), '607 report artifacts use the private tax bucket');
select ok((select allowed_mime_types @> array['text/plain'] from storage.buckets where id = 'tax-documents'), 'private tax bucket accepts 607 TXT artifacts');

select throws_ok(
  $$insert into public.sales_tax_607_reports (id, dealer_id, period, format_version, sha256, record_count, file_path)
    values ('eeeeeeee-eeee-4eee-8eee-000000000012', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', '202609', 'DGII-607-2026-02', repeat('c', 64), 1, 'wrong/path.txt')$$,
  '23514', null, '607 stored file path must live under the dealer 607 prefix'
);
select throws_ok(
  $$insert into public.sales_tax_607_reports (id, dealer_id, period, format_version, sha256, record_count, file_path)
    values ('eeeeeeee-eeee-4eee-8eee-000000000013', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', '202609', 'DGII-607-2026-02', repeat('c', 64), 0, 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1/607/eeeeeeee-eeee-4eee-8eee-000000000013.txt')$$,
  '23514', null, '607 reports must contain at least one detail row'
);
select lives_ok(
  $$update public.sales_tax_607_reports
    set receipt_file_path = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1/607/eeeeeeee-eeee-4eee-8eee-000000000010/receipt-123e4567-e89b-12d3-a456-426614174000.pdf'
    where id = 'eeeeeeee-eeee-4eee-8eee-000000000010'$$,
  '607 receipt files accept the per-upload uuid suffix written by the app'
);
select throws_ok(
  $$update public.sales_tax_607_reports
    set receipt_file_path = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1/607/eeeeeeee-eeee-4eee-8eee-000000000010/receipt-123e4567.exe'
    where id = 'eeeeeeee-eeee-4eee-8eee-000000000010'$$,
  '23514', null, '607 receipt files must be pdf, jpg or png'
);

set local role authenticated;
set local request.jwt.claim.sub = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2';
select is((select count(*) from public.sales_tax_607_reports), 1::bigint, 'dealer A finance sees one 607 report');
select is((select count(*) from public.sales_tax_607_reports where dealer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3'), 0::bigint, 'dealer A cannot see dealer B 607 report');

set local request.jwt.claim.sub = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5';
select is((select count(*) from public.sales_tax_607_reports), 0::bigint, 'viewer role cannot read 607 report history');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select ok((select count(*) from public.sales_tax_607_reports where dealer_id in ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3')) = 2, 'service role reads both dealers reports for archival');

select * from finish();
rollback;
