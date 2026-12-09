begin;
select plan(10);

insert into public.dealers (id, name, slug, status)
values ('e8111111-1111-4111-8111-000000000001', 'Catalog Part 2', 'catalog-part-2', 'active');

select lives_ok(
  $$select set_config('role', 'service_role', true);
    select public.import_accounting_accounts(
      'e8111111-1111-4111-8111-000000000001',
      '[
        {"identifier":"1","name":"Activo","group_key":"asset","level":1,"category":"control","is_postable":false,"parent_identifier":null,"is_current":true,"cash_flow_category":"none"},
        {"identifier":"1100","name":"Banco","group_key":"asset","level":2,"category":"auxiliar","is_postable":true,"parent_identifier":"1","is_current":true,"cash_flow_category":"cash"},
        {"identifier":"1500","name":"Mobiliario","group_key":"asset","level":2,"category":"auxiliar","is_postable":true,"parent_identifier":"1","is_current":false,"cash_flow_category":"investing"},
        {"identifier":"5","name":"Costo","group_key":"cost","level":1,"category":"control","is_postable":false,"parent_identifier":null,"cash_flow_category":"operating"},
        {"identifier":"5100","name":"Costo de vehículos","group_key":"cost","level":2,"category":"auxiliar","is_postable":true,"parent_identifier":"5","cash_flow_category":"operating"},
        {"identifier":"8","name":"Orden","group_key":"order","level":1,"category":"control","is_postable":false,"parent_identifier":null,"cash_flow_category":"none"}
      ]'::jsonb
    )$$,
  'import_accounting_accounts supports cost, order, is_current and cash_flow_category'
);

select is(
  (select group_key || ':' || type::text from public.accounting_accounts where dealer_id = 'e8111111-1111-4111-8111-000000000001' and code = '5100'),
  'cost:expense',
  'cost accounts store group_key=cost and type=expense'
);

select is(
  (select is_current from public.accounting_accounts where dealer_id = 'e8111111-1111-4111-8111-000000000001' and code = '1500'),
  false,
  'non-current asset preserves is_current=false'
);

select is(
  (select is_current from public.accounting_accounts where dealer_id = 'e8111111-1111-4111-8111-000000000001' and code = '5100'),
  null,
  'non-balance account stores is_current=null'
);

select lives_ok(
  $$select public.clone_accounting_account(
      'e8111111-1111-4111-8111-000000000001',
      null,
      (select id from public.accounting_accounts where dealer_id = 'e8111111-1111-4111-8111-000000000001' and code = '1500'),
      '1501',
      'Equipos'
    )$$,
  'clone_accounting_account creates a sibling copy'
);

select is(
  (select group_key || ':' || coalesce(is_current::text, 'null') || ':' || cash_flow_category
   from public.accounting_accounts
   where dealer_id = 'e8111111-1111-4111-8111-000000000001' and code = '1501'),
  'asset:false:investing',
  'cloned account preserves group_key, is_current and cash_flow_category'
);

select throws_ok(
  $$insert into public.accounting_accounts (dealer_id, code, name, type, group_key, is_current)
    values ('e8111111-1111-4111-8111-000000000001', '5200', 'Gasto con corriente', 'expense', 'expense', true)$$,
  '23514',
  null,
  'non-asset/liability accounts reject non-null is_current'
);

insert into public.journal_entries (id, dealer_id, entry_date, description)
values ('e8111111-1111-4111-8111-000000000201', 'e8111111-1111-4111-8111-000000000001', '2026-04-01', 'Mov');
insert into public.journal_lines (dealer_id, entry_id, account_id, debit, base_debit)
values (
  'e8111111-1111-4111-8111-000000000001',
  'e8111111-1111-4111-8111-000000000201',
  (select id from public.accounting_accounts where dealer_id = 'e8111111-1111-4111-8111-000000000001' and code = '1500'),
  100,
  100
);

select lives_ok(
  $$update public.accounting_accounts set cash_flow_category = 'operating', is_current = true
    where dealer_id = 'e8111111-1111-4111-8111-000000000001' and code = '1500'$$,
  'cash_flow_category and is_current can still be updated after movements'
);

select throws_ok(
  $$update public.accounting_accounts set group_key = 'order'
    where dealer_id = 'e8111111-1111-4111-8111-000000000001' and code = '1500'$$,
  '23514',
  'No se puede cambiar el grupo de una cuenta con movimientos.',
  'group_key cannot change after movements'
);

select ok(
  not has_function_privilege('authenticated', 'public.clone_accounting_account(uuid, uuid, uuid, text, text)', 'EXECUTE'),
  'authenticated cannot execute clone_accounting_account directly'
);

select * from finish();
rollback;
