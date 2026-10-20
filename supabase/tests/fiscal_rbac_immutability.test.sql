create extension if not exists pgtap with schema extensions;

begin;
select plan(22);

insert into public.dealers (id, name, slug, status)
values ('dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'RBAC fiscal tenant', 'rbac-fiscal-tenant', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2', 'authenticated', 'authenticated', 'rbac-owner@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RBAC Owner"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd4', 'authenticated', 'authenticated', 'rbac-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RBAC Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd6', 'authenticated', 'authenticated', 'rbac-mechanic@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RBAC Mechanic"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd8', 'authenticated', 'authenticated', 'rbac-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RBAC Viewer"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', role = 'owner', full_name = 'RBAC Owner' where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2';
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', role = 'finance', full_name = 'RBAC Finance' where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd4';
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', role = 'mechanic', full_name = 'RBAC Mechanic' where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd6';
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', role = 'viewer', full_name = 'RBAC Viewer' where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd8';

insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name, subtotal, itbis, total)
values ('dddddddd-dddd-4ddd-8ddd-000000000001', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'INV-RBAC-1', 'B01', 'B0100000001', 'Cliente RBAC', 100, 18, 118);
insert into public.invoice_lines (id, dealer_id, invoice_id, description, qty, unit_price, amount, itbis)
values ('dddddddd-dddd-4ddd-8ddd-000000000002', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'Servicio', 1, 100, 100, 18);

-- 1. Fiscal ledgers are read-only for authenticated users.
select ok(has_table_privilege('authenticated', 'public.invoices', 'select'), 'authenticated can read invoices');
select ok(not has_table_privilege('authenticated', 'public.invoices', 'insert,update,delete'), 'invoices reject direct writes');
select ok(not has_table_privilege('authenticated', 'public.invoice_lines', 'insert,update,delete'), 'invoice lines reject direct writes');
select ok(not has_table_privilege('authenticated', 'public.payments', 'insert,update,delete'), 'payments reject direct writes');
select ok(not has_table_privilege('authenticated', 'public.receivables', 'insert,update,delete'), 'receivables reject direct writes');
select ok(not has_table_privilege('authenticated', 'public.amortizations', 'insert,update,delete'), 'amortizations reject direct writes');
select ok(not has_table_privilege('authenticated', 'public.ecf_transmissions', 'insert,update,delete'), 'e-CF transmissions reject direct writes');
select ok(not has_table_privilege('authenticated', 'public.fiscal_artifacts', 'insert,update,delete'), 'fiscal artifacts reject direct writes');
select ok(not has_table_privilege('authenticated', 'public.supplier_tax_documents', 'insert,update,delete'), '606 documents reject direct writes');
select ok(not has_table_privilege('authenticated', 'public.sales_tax_607_reports', 'insert,update,delete'), '607 reports reject direct writes');
select ok(not has_table_privilege('authenticated', 'public.ecf_adjustment_ledger', 'insert,update,delete'), 'the adjustment ledger rejects direct writes');

-- 2. Even an owner cannot mutate an issued invoice through PostgREST.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2', 'role', 'authenticated')::text, true);
select throws_ok(
  $$update public.invoices set total = 1 where id = 'dddddddd-dddd-4ddd-8ddd-000000000001'$$,
  '42501', null, 'an owner cannot update an issued invoice'
);
select throws_ok(
  $$delete from public.invoices where id = 'dddddddd-dddd-4ddd-8ddd-000000000001'$$,
  '42501', null, 'an owner cannot delete an issued invoice'
);
select throws_ok(
  $$update public.invoice_lines set amount = 1 where id = 'dddddddd-dddd-4ddd-8ddd-000000000002'$$,
  '42501', null, 'an owner cannot update an invoice line'
);
select throws_ok(
  $$delete from public.invoice_lines where id = 'dddddddd-dddd-4ddd-8ddd-000000000002'$$,
  '42501', null, 'an owner cannot delete an invoice line'
);
reset role;

-- 3. Service role keeps the cancellation/emission path available.
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select lives_ok(
  $$update public.invoices set notes = notes where id = 'dddddddd-dddd-4ddd-8ddd-000000000001'$$,
  'service_role can still update an invoice for the cancellation flow'
);
reset role;

-- 4. Finance writes are role-scoped, not viewer/mechanic-scoped.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd6', 'role', 'authenticated')::text, true);
select throws_ok(
  $$insert into public.payables (dealer_id, description, amount)
    values ('dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'Mecánico no puede', 100)$$,
  '42501', null, 'a mechanic cannot create a payable'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd4', 'role', 'authenticated')::text, true);
select lives_ok(
  $$insert into public.payables (id, dealer_id, description, amount)
    values ('dddddddd-dddd-4ddd-8ddd-000000000003', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'Finanzas sí puede', 100)$$,
  'finance can create a payable'
);
reset role;

-- 5. Profile edits are self-service or owner/admin.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd8', 'role', 'authenticated')::text, true);
select lives_ok(
  $$update public.profiles set full_name = 'HACKED' where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2'$$,
  'a viewer update affects no rows'
);
select is(
  (select full_name from public.profiles where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2'),
  'RBAC Owner',
  'a viewer cannot update the owner profile'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2', 'role', 'authenticated')::text, true);
select lives_ok(
  $$update public.profiles set full_name = 'RBAC Owner' where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2'$$,
  'an owner can still update their own profile'
);
select is(
  (select full_name from public.profiles where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2'),
  'RBAC Owner',
  'the owner profile keeps the written value'
);
reset role;

select * from finish();
rollback;
