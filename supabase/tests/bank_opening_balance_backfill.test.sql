create extension if not exists pgtap with schema extensions;

begin;
select plan(9);

insert into public.dealers (id, name, slug, status)
values ('d3888888-8888-4888-8888-000000000001', 'Opening Backfill', 'opening-backfill', 'active');

-- A: cuenta heredada, con saldo capturado a mano (1,000.00) y apertura 0.
-- B: cuenta cuyo saldo ya es la suma de sus movimientos.
-- C: cuenta creada con apertura 50.00 (como las que crea la pantalla).
insert into public.bank_accounts (id, dealer_id, name, currency, balance, opening_balance_cents)
values
  ('d3888888-8888-4888-8888-000000000101', 'd3888888-8888-4888-8888-000000000001', 'Heredada', 'DOP', 1000, 0),
  ('d3888888-8888-4888-8888-000000000102', 'd3888888-8888-4888-8888-000000000001', 'Al día', 'DOP', 0, 0),
  ('d3888888-8888-4888-8888-000000000103', 'd3888888-8888-4888-8888-000000000001', 'Con apertura', 'DOP', 50, 5000);

insert into public.transactions (id, dealer_id, bank_account_id, type, amount, currency, date, origin_type)
values
  ('d3888888-8888-4888-8888-000000000201', 'd3888888-8888-4888-8888-000000000001',
   'd3888888-8888-4888-8888-000000000101', 'income', 200, 'DOP', current_date, 'manual'),
  ('d3888888-8888-4888-8888-000000000202', 'd3888888-8888-4888-8888-000000000001',
   'd3888888-8888-4888-8888-000000000101', 'expense', 50, 'DOP', current_date, 'manual'),
  ('d3888888-8888-4888-8888-000000000203', 'd3888888-8888-4888-8888-000000000001',
   'd3888888-8888-4888-8888-000000000102', 'income', 300, 'DOP', current_date, 'manual'),
  ('d3888888-8888-4888-8888-000000000204', 'd3888888-8888-4888-8888-000000000001',
   'd3888888-8888-4888-8888-000000000103', 'income', 25, 'DOP', current_date, 'manual');
insert into public.transactions (id, dealer_id, bank_account_id, type, amount, currency, date, origin_type, record_status, void_reason, voided_at)
values ('d3888888-8888-4888-8888-000000000205', 'd3888888-8888-4888-8888-000000000001',
        'd3888888-8888-4888-8888-000000000101', 'income', 999, 'DOP', current_date, 'manual', 'voided', 'prueba', now());

select is(
  (select balance from public.bank_accounts where id = 'd3888888-8888-4888-8888-000000000101'),
  1150.00::numeric,
  'setup: the inherited account balance is 1,000 + 200 - 50 (the voided movement does not count)'
);

select cmp_ok(public.backfill_bank_opening_balances(), '>=', 1, 'the backfill reports the accounts it fixed');

select is(
  (select opening_balance_cents from public.bank_accounts where id = 'd3888888-8888-4888-8888-000000000101'),
  100000::bigint,
  'the inherited account gets an opening of balance minus its active movements'
);
select is(
  (select balance from public.bank_accounts where id = 'd3888888-8888-4888-8888-000000000101'),
  1150.00::numeric,
  'the inherited account balance does not change'
);
select is(
  (select opening_balance_cents from public.bank_accounts where id = 'd3888888-8888-4888-8888-000000000102'),
  0::bigint,
  'an account whose balance already matches its movements keeps opening 0'
);
select is(
  (select opening_balance_cents from public.bank_accounts where id = 'd3888888-8888-4888-8888-000000000103'),
  5000::bigint,
  'an account created with an opening keeps it'
);
select is(
  (select balance from public.bank_accounts where id = 'd3888888-8888-4888-8888-000000000103'),
  75.00::numeric,
  'the account with an opening keeps its balance'
);
select is(public.backfill_bank_opening_balances(), 0, 'running the backfill again changes nothing');

select ok(
  not has_function_privilege('authenticated', 'public.backfill_bank_opening_balances()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.backfill_bank_opening_balances()', 'EXECUTE'),
  'the backfill is not callable by app roles'
);

select * from finish();
rollback;
