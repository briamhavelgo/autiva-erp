begin;
select plan(17);

select ok(
  not has_table_privilege('authenticated', 'public.accounting_accounts', 'UPDATE'),
  'authenticated users cannot update accounts directly'
);

insert into public.dealers (id, name, slug, status)
values ('e7333333-3333-4333-8333-000000000001', 'Account guards', 'account-guards', 'active');

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('e7333333-3333-4333-8333-000000000001', 1, 'active', 'Account guards', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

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

-- Desactivar una cuenta en uso
insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('e7333333-3333-4333-8333-000000000111', 'e7333333-3333-4333-8333-000000000001', '1110', 'Cuenta de un banco', 'asset'),
  ('e7333333-3333-4333-8333-000000000112', 'e7333333-3333-4333-8333-000000000001', '1120', 'Cuenta de una caja', 'asset'),
  ('e7333333-3333-4333-8333-000000000113', 'e7333333-3333-4333-8333-000000000001', '6110', 'Ajuste de una caja', 'expense'),
  ('e7333333-3333-4333-8333-000000000114', 'e7333333-3333-4333-8333-000000000001', '1130', 'Cuenta con saldo', 'asset'),
  ('e7333333-3333-4333-8333-000000000115', 'e7333333-3333-4333-8333-000000000001', '4110', 'Contrapartida', 'income'),
  ('e7333333-3333-4333-8333-000000000116', 'e7333333-3333-4333-8333-000000000001', '1140', 'Cuenta compensada', 'asset'),
  ('e7333333-3333-4333-8333-000000000117', 'e7333333-3333-4333-8333-000000000001', '1150', 'Cuenta con borrador', 'asset');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('e7333333-3333-4333-8333-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.bank_accounts (id, dealer_id, name, currency, accounting_account_id)
values ('e7333333-3333-4333-8333-000000000301', 'e7333333-3333-4333-8333-000000000001', 'Banco', 'DOP',
        'e7333333-3333-4333-8333-000000000111');
insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, open_at, accounting_account_id, adjustment_account_id)
values ('e7333333-3333-4333-8333-000000000302', 'e7333333-3333-4333-8333-000000000001', 'Caja', 'DOP', 0, 0, now(),
        'e7333333-3333-4333-8333-000000000112', 'e7333333-3333-4333-8333-000000000113');

select throws_ok(
  $$update public.accounting_accounts set is_active = false where id = 'e7333333-3333-4333-8333-000000000111'$$,
  '23514', 'No se puede desactivar una cuenta contable ligada a un banco o a una caja.',
  'the accounting account of a bank cannot be deactivated'
);
select throws_ok(
  $$update public.accounting_accounts set is_active = false where id = 'e7333333-3333-4333-8333-000000000112'$$,
  '23514', 'No se puede desactivar una cuenta contable ligada a un banco o a una caja.',
  'the accounting account of a cash box cannot be deactivated'
);
select throws_ok(
  $$update public.accounting_accounts set is_active = false where id = 'e7333333-3333-4333-8333-000000000113'$$,
  '23514', 'No se puede desactivar una cuenta contable ligada a un banco o a una caja.',
  'the adjustment account of a cash box cannot be deactivated'
);

-- Asiento publicado: la cuenta 1130 queda con saldo 100 y la 1140 con saldo cero.
insert into public.journal_entries (id, dealer_id, entry_date, description)
values
  ('e7333333-3333-4333-8333-000000000202', 'e7333333-3333-4333-8333-000000000001', '2026-03-02', 'Cobro'),
  ('e7333333-3333-4333-8333-000000000203', 'e7333333-3333-4333-8333-000000000001', '2026-03-03', 'Ida y vuelta'),
  ('e7333333-3333-4333-8333-000000000204', 'e7333333-3333-4333-8333-000000000001', '2026-03-04', 'Borrador');
insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, base_debit, base_credit)
values
  ('e7333333-3333-4333-8333-000000000001', 'e7333333-3333-4333-8333-000000000202', 'e7333333-3333-4333-8333-000000000114', 100, 0, 100, 0),
  ('e7333333-3333-4333-8333-000000000001', 'e7333333-3333-4333-8333-000000000202', 'e7333333-3333-4333-8333-000000000115', 0, 100, 0, 100),
  ('e7333333-3333-4333-8333-000000000001', 'e7333333-3333-4333-8333-000000000203', 'e7333333-3333-4333-8333-000000000116', 50, 0, 50, 0),
  ('e7333333-3333-4333-8333-000000000001', 'e7333333-3333-4333-8333-000000000203', 'e7333333-3333-4333-8333-000000000116', 0, 50, 0, 50),
  ('e7333333-3333-4333-8333-000000000001', 'e7333333-3333-4333-8333-000000000204', 'e7333333-3333-4333-8333-000000000117', 70, 0, 70, 0),
  ('e7333333-3333-4333-8333-000000000001', 'e7333333-3333-4333-8333-000000000204', 'e7333333-3333-4333-8333-000000000115', 0, 70, 0, 70);
update public.journal_entries set status = 'posted', posted_at = now()
where id in ('e7333333-3333-4333-8333-000000000202', 'e7333333-3333-4333-8333-000000000203');

select throws_ok(
  $$update public.accounting_accounts set is_active = false where id = 'e7333333-3333-4333-8333-000000000114'$$,
  '23514', 'No se puede desactivar una cuenta con saldo distinto de cero.',
  'an account with a posted balance cannot be deactivated'
);
select lives_ok(
  $$update public.accounting_accounts set is_active = false where id = 'e7333333-3333-4333-8333-000000000116'$$,
  'an account whose posted movements net to zero can be deactivated'
);
select lives_ok(
  $$update public.accounting_accounts set is_active = false where id = 'e7333333-3333-4333-8333-000000000117'$$,
  'an account with only draft entries can be deactivated'
);

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('e7333333-3333-4333-8333-000000000118', 'e7333333-3333-4333-8333-000000000001', '6101', 'Comision usada por concepto', 'expense'),
  ('e7333333-3333-4333-8333-000000000119', 'e7333333-3333-4333-8333-000000000001', '6102', 'Cuenta en propuesta pendiente', 'expense'),
  ('e7333333-3333-4333-8333-000000000120', 'e7333333-3333-4333-8333-000000000001', '6103', 'Cuenta de concepto inactivo', 'expense');
insert into public.transaction_concepts (id, dealer_id, name, scope, direction, account_id, is_active)
values
  ('e7333333-3333-4333-8333-000000000401', 'e7333333-3333-4333-8333-000000000001', 'Concepto activo', 'banco', 'salida', 'e7333333-3333-4333-8333-000000000118', true),
  ('e7333333-3333-4333-8333-000000000402', 'e7333333-3333-4333-8333-000000000001', 'Concepto inactivo', 'banco', 'salida', 'e7333333-3333-4333-8333-000000000120', false);
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'e7333333-3333-4333-8333-000000000010', 'authenticated', 'authenticated',
  'guards-prop@example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Proponente"}', now(), now()
);
insert into public.transaction_concept_proposals (dealer_id, concept_id, proposed_account_id, status, proposed_by)
values ('e7333333-3333-4333-8333-000000000001', 'e7333333-3333-4333-8333-000000000401', 'e7333333-3333-4333-8333-000000000119', 'pending', 'e7333333-3333-4333-8333-000000000010');

select throws_ok(
  $$update public.accounting_accounts set is_active = false where id = 'e7333333-3333-4333-8333-000000000118'$$,
  '23514', 'No se puede desactivar una cuenta contable usada por un concepto activo o una propuesta pendiente.',
  'an account assigned to an active concept cannot be deactivated'
);
select throws_ok(
  $$update public.accounting_accounts set is_active = false where id = 'e7333333-3333-4333-8333-000000000119'$$,
  '23514', 'No se puede desactivar una cuenta contable usada por un concepto activo o una propuesta pendiente.',
  'an account in a pending concept proposal cannot be deactivated'
);
select lives_ok(
  $$update public.accounting_accounts set is_active = false where id = 'e7333333-3333-4333-8333-000000000120'$$,
  'an account only assigned to an inactive concept can be deactivated'
);

select * from finish();
rollback;
