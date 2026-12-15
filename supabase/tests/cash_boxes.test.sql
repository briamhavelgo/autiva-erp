create extension if not exists pgtap with schema extensions;

begin;
select plan(31);

insert into public.dealers (id, name, slug, status)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'Caja test', 'caja-test', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',
  'authenticated', 'authenticated', 'caja-finance@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Caja Finance"}', now(), now()
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', role = 'finance'
where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002';

insert into public.bank_accounts (id, dealer_id, name, currency, balance)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000010', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'Banco DOP', 'DOP', 500),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000011', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'Banco USD', 'USD', 0);

insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, open_at)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000020', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'Caja principal', 'DOP', 100, 100, now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000021', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'Caja cerrada', 'DOP', 50, 50, now()),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000022', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'Caja inactiva', 'DOP', 0, 0, now());

update public.cash_boxes set closed_at = now() where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000021';
update public.cash_boxes set is_active = false where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000022';

-- transfer_funds exige cuenta contable (o regla de transferencia) en cada extremo; sin ella
-- rechaza la transferencia antes de validar el resto, y las pruebas de abajo no llegarían
-- a lo que verifican.
insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000050', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', '1101', 'Caja principal', 'asset'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000051', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', '1102', 'Banco DOP', 'asset'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000052', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', '1103', 'Banco USD', 'asset');
update public.cash_boxes set accounting_account_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000050' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020';
update public.bank_accounts set accounting_account_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000051' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000010';
update public.bank_accounts set accounting_account_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000052' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000011';
-- Y un perfil contable activo con un período abierto, porque la transferencia contabiliza su asiento.
insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name,
   effective_from, approved_at, approver_name, approver_function, evidence_reference)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 1, 'active', 'Caja test', '000000001',
   'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');
insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'Caja test', current_date - 365, current_date + 365, 'open');

insert into public.receivables (id, dealer_id, description, principal, interest, total, currency, status)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000030', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'CxC caja', 200, 0, 200, 'DOP', 'active');

insert into public.amortizations (id, dealer_id, receivable_id, due_date, amount, currency, status)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000031', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000030', '2026-11-01', 200, 'DOP', 'pending');

insert into public.payables (id, dealer_id, description, amount, currency, status)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000040', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'CxP caja', 100, 'DOP', 'open');

select ok(
  not has_function_privilege('authenticated', 'public.close_cash_box(uuid, uuid, uuid, numeric, text)', 'execute'),
  'authenticated users cannot close cash boxes directly'
);
select ok(
  not has_function_privilege('authenticated', 'public.transfer_funds(uuid, uuid, uuid, uuid, uuid, uuid, numeric, date, text, numeric)', 'execute'),
  'authenticated users cannot transfer funds directly'
);
select ok(
  not has_function_privilege('authenticated', 'public.void_transaction(uuid, uuid, uuid, text)', 'execute'),
  'authenticated users cannot void transactions directly'
);
select is(
  has_table_privilege('authenticated', 'public.transactions', 'UPDATE'),
  false,
  'authenticated users cannot edit transactions'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select is(
  (select balance from public.cash_boxes where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020'),
  100::numeric,
  'cash box starts with its opening balance'
);

insert into public.transactions (dealer_id, cash_box_id, type, amount, currency, note, date)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020', 'income', 50, 'DOP', 'Venta', current_date);

select is(
  (select balance from public.cash_boxes where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020'),
  150::numeric,
  'income increases the cash box balance'
);

insert into public.transactions (dealer_id, cash_box_id, type, amount, currency, note, date)
values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020', 'expense', 30, 'DOP', 'Compra', current_date);

select is(
  (select balance from public.cash_boxes where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020'),
  120::numeric,
  'expense decreases the cash box balance'
);

select throws_ok(
  $$insert into public.transactions (dealer_id, cash_box_id, type, amount, currency)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000021', 'income', 10, 'DOP')$$,
  '23514', null, 'closed cash boxes reject movements'
);
select throws_ok(
  $$insert into public.transactions (dealer_id, cash_box_id, type, amount, currency)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000022', 'income', 10, 'DOP')$$,
  '23514', null, 'inactive cash boxes reject movements'
);
select throws_ok(
  $$insert into public.transactions (dealer_id, cash_box_id, type, amount, currency)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020', 'income', 10, 'USD')$$,
  '23514', null, 'movement currency must match the cash box'
);

select lives_ok(
  $$select public.transfer_funds(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',
    null, 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000010', null,
     20, current_date, 'Fondeo', null
  )$$,
  'transfer between a cash box and a bank succeeds'
);
select is(
  (select balance from public.cash_boxes where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020'),
  100::numeric,
  'transfer debits the origin cash box'
);
select is(
  (select balance from public.bank_accounts where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000010'),
  520::numeric,
  'transfer credits the destination bank'
);
select is(
  (select count(*) from public.transactions where dealer_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001' and category = 'Transferencia'),
  2::bigint,
  'transfer creates exactly two movements'
);
select throws_ok(
  $$select public.transfer_funds(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000010', null, 'aaaaaaaa-aaaa-4aaa-8aaa-000000000010', null,
     10, current_date, null, null
  )$$,
  '23514', null, 'transfer rejects the same source and destination'
);
select throws_ok(
  $$select public.transfer_funds(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000010', null, 'aaaaaaaa-aaaa-4aaa-8aaa-000000000011', null,
     10, current_date, null, null
  )$$,
  '23514', null, 'transfer rejects different currencies'
);

select is(
  (public.close_cash_box(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000020', 95, 'Faltante de prueba'
  )->>'difference')::numeric,
  -5::numeric,
  'closing computes the arqueo difference'
);
select is(
  (select balance from public.cash_boxes where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020'),
  95::numeric,
  'closing leaves the cash box at the counted amount'
);
select ok(
  (select closed_at is not null from public.cash_boxes where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020'),
  'closing marks the cash box as closed'
);
select is(
  (select difference from public.cash_box_audits where cash_box_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020' order by closed_at desc limit 1),
  -5::numeric,
  'arqueo stores the difference'
);
select throws_ok(
  $$insert into public.transactions (dealer_id, cash_box_id, type, amount, currency)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020', 'income', 10, 'DOP')$$,
  '23514', null, 'a box closed by arqueo rejects new movements'
);

select lives_ok(
  $$select public.open_cash_box(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000020'
  )$$,
  'a closed cash box can be reopened'
);
select throws_ok(
  $$select public.open_cash_box(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000020'
  )$$,
  '23514', null, 'an open cash box cannot be opened twice'
);

select lives_ok(
  $$select public.void_transaction(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',
    (select id from public.transactions where dealer_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001' and note = 'Compra' limit 1),
    'Compra duplicada'
  )$$,
  'an active movement can be voided while the box is open'
);
select is(
  (select balance from public.cash_boxes where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020'),
  125::numeric,
  'voiding a movement reverts its effect on the balance'
);

select lives_ok(
  $$select public.record_receivable_payment(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000050', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000030',
    null, 40, 0, 'cash', current_date, 'Abono en efectivo',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000020'
  )$$,
  'a cash receipt records its movement in the selected box'
);
select is(
  (select balance from public.cash_boxes where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020'),
  165::numeric,
  'cash receipt increases the box balance'
);
select is(
  (select count(*) from public.transactions where dealer_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001' and category = 'Cobros' and cash_box_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020'),
  1::bigint,
  'cash receipt stores exactly one income movement'
);

select lives_ok(
  $$select public.record_supplier_payable_payment(
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000051', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000040',
    25, current_date, 'cash', 'Pago en efectivo', null, null, null, 0, null, 0,
    'aaaaaaaa-aaaa-4aaa-8aaa-000000000020'
  )$$,
  'a cash supplier payment records its movement in the selected box'
);
select is(
  (select balance from public.cash_boxes where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020'),
  140::numeric,
  'cash supplier payment decreases the box balance'
);
select is(
  (select count(*) from public.transactions where dealer_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001' and category = 'Pagos' and cash_box_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020'),
  1::bigint,
  'cash supplier payment stores exactly one expense movement'
);

select * from finish();
rollback;
