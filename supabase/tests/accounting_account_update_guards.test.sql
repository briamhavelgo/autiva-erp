begin;
select plan(8);

select ok(
  not has_table_privilege('authenticated', 'public.accounting_accounts', 'UPDATE'),
  'authenticated users cannot update accounts directly'
);

insert into public.dealers (id, name, slug, status)
values ('e7333333-3333-4333-8333-000000000001', 'Account guards', 'account-guards', 'active');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('e7333333-3333-4333-8333-000000000101', 'e7333333-3333-4333-8333-000000000001', '1000', 'Padre A', 'asset'),
  ('e7333333-3333-4333-8333-000000000102', 'e7333333-3333-4333-8333-000000000001', '1100', 'Cuenta editable', 'asset'),
  ('e7333333-3333-4333-8333-000000000103', 'e7333333-3333-4333-8333-000000000001', '1200', 'Cuenta con regla', 'asset'),
  ('e7333333-3333-4333-8333-000000000104', 'e7333333-3333-4333-8333-000000000001', '1300', 'Cuenta con movimientos', 'asset');

select lives_ok(
  $$update public.accounting_accounts set name = 'Renombrada' where id = 'e7333333-3333-4333-8333-000000000102'$$,
  'an account can be renamed'
);
select lives_ok(
  $$update public.accounting_accounts set parent_id = 'e7333333-3333-4333-8333-000000000101' where id = 'e7333333-3333-4333-8333-000000000102'$$,
  'an account can be moved to another parent'
);
select lives_ok(
  $$update public.accounting_accounts set is_active = false where id = 'e7333333-3333-4333-8333-000000000102'$$,
  'an account without a posting rule can be deactivated'
);
select lives_ok(
  $$update public.accounting_accounts set is_active = true where id = 'e7333333-3333-4333-8333-000000000102'$$,
  'an account can be reactivated'
);

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
values ('e7333333-3333-4333-8333-000000000001', 'sale_cash', 'cash', 'e7333333-3333-4333-8333-000000000103');
select throws_ok(
  $$update public.accounting_accounts set is_active = false where id = 'e7333333-3333-4333-8333-000000000103'$$,
  '23514', 'No se puede desactivar una cuenta usada por una regla de contabilización activa.',
  'an account used by a posting rule cannot be deactivated'
);

insert into public.journal_entries (id, dealer_id, entry_date, description)
values ('e7333333-3333-4333-8333-000000000201', 'e7333333-3333-4333-8333-000000000001', '2026-03-01', 'Movimiento de prueba');
insert into public.journal_lines (dealer_id, entry_id, account_id, debit, base_debit)
values ('e7333333-3333-4333-8333-000000000001', 'e7333333-3333-4333-8333-000000000201', 'e7333333-3333-4333-8333-000000000104', 10, 10);
select throws_ok(
  $$update public.accounting_accounts set code = '1301' where id = 'e7333333-3333-4333-8333-000000000104'$$,
  '23514', 'No se puede cambiar el código o tipo de una cuenta con movimientos.',
  'an account code cannot change after it has movements'
);
select throws_ok(
  $$update public.accounting_accounts set type = 'expense' where id = 'e7333333-3333-4333-8333-000000000104'$$,
  '23514', 'No se puede cambiar el código o tipo de una cuenta con movimientos.',
  'an account type cannot change after it has movements'
);

select * from finish();
rollback;
