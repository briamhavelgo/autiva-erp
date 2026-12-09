create extension if not exists pgtap with schema extensions;

begin;
select plan(42);

insert into public.dealers (id, name, slug, status)
values
  ('f7111111-1111-4111-8111-000000000001', 'Catalog A', 'catalog-a', 'active'),
  ('f7222222-2222-4222-8222-000000000002', 'Catalog B', 'catalog-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  'f7111111-1111-4111-8111-000000000901',
  'authenticated', 'authenticated', 'catalog-finance@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Catalog Finance"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'f7111111-1111-4111-8111-000000000001', role = 'finance'
where id = 'f7111111-1111-4111-8111-000000000901';
select set_config('autiva.bypass_profile_trigger', 'false', true);

-- Legacy accounts created without the new classification columns.
insert into public.accounting_accounts (id, dealer_id, code, name, type, is_postable)
values
  ('f7111111-1111-4111-8111-000000000101', 'f7111111-1111-4111-8111-000000000001', '1000', 'Activo existente', 'asset', false),
  ('f7222222-2222-4222-8222-000000000101', 'f7222222-2222-4222-8222-000000000002', 'BCODE', 'Cuenta de otro dealer', 'asset', true);
insert into public.accounting_accounts (id, dealer_id, code, name, type, is_postable, parent_id)
values
  ('f7111111-1111-4111-8111-000000000102', 'f7111111-1111-4111-8111-000000000001', '1000.1', 'Caja existente', 'asset', true, 'f7111111-1111-4111-8111-000000000101');

select has_column('public', 'accounting_accounts', 'level', 'accounts keep their hierarchy level');
select has_column('public', 'accounting_accounts', 'category', 'accounts keep the control/auxiliar category');
select has_column('public', 'accounting_accounts', 'group_key', 'accounts keep the group key');
select ok(
  has_function_privilege('service_role', 'public.import_accounting_accounts(uuid,jsonb)', 'EXECUTE'),
  'service_role can import catalogs'
);
select ok(
  not has_function_privilege('authenticated', 'public.import_accounting_accounts(uuid,jsonb)', 'EXECUTE'),
  'authenticated users cannot call the catalog import directly'
);
select ok(
  not has_function_privilege('anon', 'public.import_accounting_accounts(uuid,jsonb)', 'EXECUTE'),
  'anonymous users cannot call the catalog import'
);
select ok(
  not has_table_privilege('authenticated', 'public.accounting_accounts', 'INSERT'),
  'authenticated users cannot insert accounting accounts directly'
);

select is(
  (select group_key from public.accounting_accounts where id = 'f7111111-1111-4111-8111-000000000101'),
  'asset',
  'legacy accounts derive the group from their type'
);
select is(
  (select level from public.accounting_accounts where id = 'f7111111-1111-4111-8111-000000000102'),
  2,
  'legacy child accounts derive their level from the parent'
);
select is(
  (select category from public.accounting_accounts where id = 'f7111111-1111-4111-8111-000000000101'),
  'control',
  'non-postable legacy accounts are control accounts'
);

select throws_ok(
  $$insert into public.accounting_accounts (dealer_id, code, name, type, group_key)
    values ('f7111111-1111-4111-8111-000000000001', 'BADGROUP', 'Grupo incoherente', 'expense', 'income')$$,
  '23514', null,
  'a group that contradicts the account type is rejected'
);
select throws_ok(
  $$insert into public.accounting_accounts (dealer_id, code, name, type, category)
    values ('f7111111-1111-4111-8111-000000000001', 'BADSGROUP', 'Categoría inválida', 'asset', 'mixta')$$,
  '23514', null,
  'an invalid category is rejected'
);
select throws_ok(
  $$insert into public.accounting_accounts (dealer_id, code, name, type, level)
    values ('f7111111-1111-4111-8111-000000000001', 'BADLEVEL', 'Nivel inválido', 'asset', 0)$$,
  '23514', null,
  'a level lower than one is rejected'
);
select throws_ok(
  $$insert into public.accounting_accounts (dealer_id, code, name, type, group_key)
    values ('f7111111-1111-4111-8111-000000000001', 'BADGROUP2', 'Grupo inválido', 'asset', 'otro')$$,
  '23514', null,
  'an unknown group key is rejected'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select is(
  public.import_accounting_accounts(
    'f7111111-1111-4111-8111-000000000001',
    '[
      {"identifier":"1","name":"Activo","group_key":"asset","level":1,"category":"control","is_postable":false,"parent_identifier":null},
      {"identifier":"1.1","name":"Caja y bancos","group_key":"asset","level":2,"category":"control","is_postable":false,"parent_identifier":"1"},
      {"identifier":"1.1.01","name":"Caja general","group_key":"asset","level":3,"category":"auxiliar","is_postable":true,"parent_identifier":"1.1"},
      {"identifier":"2","name":"Pasivo","group_key":"liability","level":1,"category":"control","is_postable":false,"parent_identifier":null},
      {"identifier":"3","name":"Patrimonio","group_key":"equity","level":1,"category":"control","is_postable":false,"parent_identifier":null},
      {"identifier":"4","name":"Ingresos","group_key":"income","level":1,"category":"control","is_postable":false,"parent_identifier":null},
      {"identifier":"5","name":"Gastos","group_key":"expense","level":1,"category":"control","is_postable":false,"parent_identifier":null},
      {"identifier":"9","name":"Cuentas de orden","group_key":"order","level":1,"category":"control","is_postable":false,"parent_identifier":null}
    ]'::jsonb
  ),
  8,
  'a complete catalog is inserted in one call'
);
select is(
  (select count(*) from public.accounting_accounts where dealer_id = 'f7111111-1111-4111-8111-000000000001'),
  10::bigint,
  'the import adds accounts without deleting the existing ones'
);
select is(
  (select group_key from public.accounting_accounts
   where dealer_id = 'f7111111-1111-4111-8111-000000000001' and code = '9'),
  'order',
  'order accounts keep their group without changing the type enum'
);
select is(
  (select type from public.accounting_accounts
   where dealer_id = 'f7111111-1111-4111-8111-000000000001' and code = '9'),
  'asset'::public.accounting_account_type,
  'order accounts use the technical type placeholder'
);
select is(
  (select parent.code from public.accounting_accounts child
   join public.accounting_accounts parent
     on parent.id = child.parent_id and parent.dealer_id = child.dealer_id
   where child.dealer_id = 'f7111111-1111-4111-8111-000000000001' and child.code = '1.1.01'),
  '1.1',
  'the imported parent link resolves inside the same dealer'
);
select is(
  (select level::text || '|' || category || '|' || is_postable::text
   from public.accounting_accounts
   where dealer_id = 'f7111111-1111-4111-8111-000000000001' and code = '1.1.01'),
  '3|auxiliar|true',
  'the imported level, category and postable flag are persisted'
);

select throws_ok(
  $$select public.import_accounting_accounts(
    'f7111111-1111-4111-8111-000000000001',
    '[{"identifier":"1","name":"Activo repetido","group_key":"asset","level":1,"category":"control","is_postable":false,"parent_identifier":null}]'::jsonb)$$,
  '23505', null,
  'an identifier that already exists is rejected'
);
select is(
  (select count(*) from public.accounting_accounts where dealer_id = 'f7111111-1111-4111-8111-000000000001'),
  10::bigint,
  'a rejected duplicate leaves the catalog unchanged'
);
select throws_ok(
  $$select public.import_accounting_accounts(
    'f7111111-1111-4111-8111-000000000001',
    '[{"identifier":"D1","name":"Duplicado A","group_key":"asset","level":1,"category":"control","is_postable":false,"parent_identifier":null},
      {"identifier":"D1","name":"Duplicado B","group_key":"asset","level":1,"category":"control","is_postable":false,"parent_identifier":null}]'::jsonb)$$,
  '23505', null,
  'an identifier repeated inside the payload is rejected'
);
select throws_ok(
  $$select public.import_accounting_accounts(
    'f7111111-1111-4111-8111-000000000001',
    '[{"identifier":"N1","name":"Sin padre","group_key":"asset","level":2,"category":"control","is_postable":false,"parent_identifier":"NOPE"}]'::jsonb)$$,
  '23503', null,
  'a parent that does not exist in the dealer is rejected'
);
select throws_ok(
  $$select public.import_accounting_accounts(
    'f7111111-1111-4111-8111-000000000001',
    '[{"identifier":"CROSS-GROUP","name":"Hija de grupo distinto","group_key":"income","level":2,"category":"auxiliar","is_postable":true,"parent_identifier":"1000"}]'::jsonb)$$,
  '23514', null,
  'an existing parent from another group is rejected'
);
select is(
  (select count(*) from public.accounting_accounts where dealer_id = 'f7111111-1111-4111-8111-000000000001'),
  10::bigint,
  'rejecting a mismatched existing parent does not write any account'
);
select throws_ok(
  $$select public.import_accounting_accounts(
    'f7111111-1111-4111-8111-000000000001',
    '[{"identifier":"ORDER-ROOT","name":"Raíz orden","group_key":"order","level":1,"category":"control","is_postable":false,"parent_identifier":null},
      {"identifier":"ORDER-CROSS-GROUP","name":"Hija de otro grupo","group_key":"asset","level":2,"category":"auxiliar","is_postable":true,"parent_identifier":"ORDER-ROOT"}]'::jsonb)$$,
  '23514', null,
  'a CSV parent in the order group cannot parent an account from another group'
);
select is(
  (select count(*) from public.accounting_accounts where dealer_id = 'f7111111-1111-4111-8111-000000000001'),
  10::bigint,
  'rejecting a mismatched CSV parent does not partially write its root'
);
select throws_ok(
  $$select public.import_accounting_accounts(
    'f7111111-1111-4111-8111-000000000001',
    '[{"identifier":"A1","name":"Válida","group_key":"asset","level":1,"category":"control","is_postable":false,"parent_identifier":null},
      {"identifier":"A2","name":"Inválida","group_key":"asset","level":2,"category":"control","is_postable":false,"parent_identifier":"NOPE"}]'::jsonb)$$,
  '23503', null,
  'one invalid row aborts the whole catalog'
);
select is(
  (select count(*) from public.accounting_accounts where dealer_id = 'f7111111-1111-4111-8111-000000000001'),
  10::bigint,
  'the aborted catalog is not partially inserted'
);
select throws_ok(
  $$select public.import_accounting_accounts(
    'f7111111-1111-4111-8111-000000000001',
    '[{"identifier":"L2","name":"Nivel incoherente","group_key":"asset","level":3,"category":"control","is_postable":false,"parent_identifier":"1"}]'::jsonb)$$,
  '23514', null,
  'a level that does not follow its parent is rejected'
);
select throws_ok(
  $$select public.import_accounting_accounts(
    'f7111111-1111-4111-8111-000000000001',
    '[{"identifier":"T1","name":"Raíz con padre","group_key":"asset","level":1,"category":"control","is_postable":false,"parent_identifier":"1"}]'::jsonb)$$,
  '23514', null,
  'a level one account cannot declare a parent'
);
select throws_ok(
  $$select public.import_accounting_accounts(
    'f7111111-1111-4111-8111-000000000001',
    '[{"identifier":"T2","name":"Hija sin padre","group_key":"asset","level":2,"category":"control","is_postable":false,"parent_identifier":null}]'::jsonb)$$,
  '23514', null,
  'a child account requires a parent'
);
select throws_ok(
  $$select public.import_accounting_accounts(
    'f7111111-1111-4111-8111-000000000001',
    '[{"identifier":"T3","name":"Su propio padre","group_key":"asset","level":2,"category":"control","is_postable":false,"parent_identifier":"T3"}]'::jsonb)$$,
  '23514', null,
  'an account cannot be its own parent'
);
select throws_ok(
  $$select public.import_accounting_accounts(
    'f7111111-1111-4111-8111-000000000001',
    '[{"identifier":"G1","name":"Grupo inválido","group_key":"inversiones","level":1,"category":"control","is_postable":false,"parent_identifier":null}]'::jsonb)$$,
  '22023', null,
  'an invalid group is rejected'
);
select throws_ok(
  $$select public.import_accounting_accounts(
    'f7111111-1111-4111-8111-000000000001',
    '[{"identifier":"C1","name":"Categoría inválida","group_key":"asset","level":1,"category":"mixta","is_postable":false,"parent_identifier":null}]'::jsonb)$$,
  '22023', null,
  'an invalid category is rejected'
);
select throws_ok(
  $$select public.import_accounting_accounts(
    'f7111111-1111-4111-8111-000000000001',
    '[{"identifier":"P1","name":"Tipo inválido","group_key":"asset","level":1,"category":"control","is_postable":"true","parent_identifier":null}]'::jsonb)$$,
  '22023', null,
  'a non boolean postable flag is rejected'
);
select throws_ok(
  $$select public.import_accounting_accounts('f7111111-1111-4111-8111-000000000001', '[]'::jsonb)$$,
  '22023', null,
  'an empty catalog is rejected'
);
select throws_ok(
  $$select public.import_accounting_accounts('f7111111-1111-4111-8111-000000000001', '{}'::jsonb)$$,
  '22023', null,
  'a payload that is not an array is rejected'
);
select throws_ok(
  $$select public.import_accounting_accounts(
    'f7111111-1111-4111-8111-000000000001',
    '[{"identifier":"B1","name":"Padre ajeno","group_key":"asset","level":2,"category":"control","is_postable":false,"parent_identifier":"BCODE"}]'::jsonb)$$,
  '23503', null,
  'a parent account from another dealer is rejected'
);
select throws_ok(
  $$update public.accounting_accounts
    set parent_id = (select id from public.accounting_accounts
                     where dealer_id = 'f7111111-1111-4111-8111-000000000001' and code = '1.1.01')
    where dealer_id = 'f7111111-1111-4111-8111-000000000001' and code = '1.1'$$,
  '23514', null,
  'moving a parent below its own descendant is rejected'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f7111111-1111-4111-8111-000000000901","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'f7111111-1111-4111-8111-000000000901', true);
select throws_ok(
  $$select public.import_accounting_accounts(
    'f7111111-1111-4111-8111-000000000001',
    '[{"identifier":"R1","name":"Sin permiso","group_key":"asset","level":1,"category":"control","is_postable":false,"parent_identifier":null}]'::jsonb)$$,
  '42501', null,
  'an authenticated finance user cannot execute the service import'
);

select * from finish();
rollback;
