begin;
select plan(6);

insert into public.dealers (id, name, slug)
values ('bbbbbbbb-0000-0000-0000-000000000001', 'Dealer BC', 'dealer-bc-test')
on conflict (id) do nothing;

insert into public.bank_accounts (id, dealer_id, name, currency)
values
  ('bbbbbbbb-0000-0000-0000-000000000010', 'bbbbbbbb-0000-0000-0000-000000000001', 'Banco DOP', 'DOP'),
  ('bbbbbbbb-0000-0000-0000-000000000011', 'bbbbbbbb-0000-0000-0000-000000000001', 'Banco USD', 'USD')
on conflict (id) do nothing;

-- Origin check in DOP
insert into public.transactions (id, dealer_id, bank_account_id, type, amount, currency, document_kind, document_number, counterparty, date)
values ('bbbbbbbb-0000-0000-0000-000000000020', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000010', 'expense', 10000, 'DOP', 'check', 'CHK-001', 'Proveedor', '2026-12-15');

-- 1. Valid bank_charge linked to check
insert into public.transactions (id, dealer_id, bank_account_id, type, amount, currency, document_kind, bank_charge_type, linked_transaction_id, date)
values ('bbbbbbbb-0000-0000-0000-000000000021', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000010', 'expense', 15, 'DOP', 'bank_charge', 'tax_015', 'bbbbbbbb-0000-0000-0000-000000000020', '2026-12-15');

select is(
  (select bank_charge_type from public.transactions where id = 'bbbbbbbb-0000-0000-0000-000000000021'),
  'tax_015',
  'bank_charge saves bank_charge_type and linked_transaction_id'
);

-- 2. Cannot set bank_charge_type on standard transaction
select throws_ok(
  $$
    insert into public.transactions (id, dealer_id, bank_account_id, type, amount, currency, document_kind, bank_charge_type, date)
    values ('bbbbbbbb-0000-0000-0000-000000000022', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000010', 'expense', 100, 'DOP', 'standard', 'bank_fee', '2026-12-15')
  $$,
  null,
  'bank_charge_type is rejected on non-bank_charge transactions'
);

-- 3. Cannot link bank_charge to another bank_charge
select throws_ok(
  $$
    insert into public.transactions (id, dealer_id, bank_account_id, type, amount, currency, document_kind, bank_charge_type, linked_transaction_id, date)
    values ('bbbbbbbb-0000-0000-0000-000000000023', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000010', 'expense', 10, 'DOP', 'bank_charge', 'other_charge', 'bbbbbbbb-0000-0000-0000-000000000021', '2026-12-15')
  $$,
  'Un cargo bancario solo se puede enlazar a un cheque o transferencia.',
  'bank_charge cannot link to another bank_charge'
);

-- 4. Cannot link bank_charge from different bank account
select throws_ok(
  $$
    insert into public.transactions (id, dealer_id, bank_account_id, type, amount, currency, document_kind, bank_charge_type, linked_transaction_id, date)
    values ('bbbbbbbb-0000-0000-0000-000000000024', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000011', 'expense', 15, 'USD', 'bank_charge', 'tax_015', 'bbbbbbbb-0000-0000-0000-000000000020', '2026-12-15')
  $$,
  'El cargo bancario debe pertenecer a la misma cuenta bancaria del cheque o transferencia.',
  'bank_charge cannot link to check/transfer from another bank account'
);

-- 5. Invalid bank_charge_type rejected
select throws_ok(
  $$
    insert into public.transactions (id, dealer_id, bank_account_id, type, amount, currency, document_kind, bank_charge_type, date)
    values ('bbbbbbbb-0000-0000-0000-000000000025', 'bbbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000010', 'expense', 15, 'DOP', 'bank_charge', 'invalid_type', '2026-12-15')
  $$,
  null,
  'Invalid bank_charge_type is rejected'
);

-- 6. bank_charge_type_accounts rejects invalid charge_type
select throws_ok(
  $$
    insert into public.bank_charge_type_accounts (dealer_id, charge_type, accounting_account_id)
    values ('bbbbbbbb-0000-0000-0000-000000000001', 'invalid_type', gen_random_uuid())
  $$,
  null,
  'bank_charge_type_accounts rejects invalid charge_type'
);

select * from finish();
rollback;
