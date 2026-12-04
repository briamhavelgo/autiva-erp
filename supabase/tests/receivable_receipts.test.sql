create extension if not exists pgtap with schema extensions;

begin;
select plan(21);

insert into public.dealers (id, name, slug, status)
values
  ('eeeeeeee-eeee-4eee-8eee-000000000001', 'Receipt test A', 'receipt-test-a', 'active'),
  ('eeeeeeee-eeee-4eee-8eee-000000000003', 'Receipt test B', 'receipt-test-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-eeee-4eee-8eee-000000000002', 'authenticated', 'authenticated', 'receipt-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Receipt Finance A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-eeee-4eee-8eee-000000000004', 'authenticated', 'authenticated', 'receipt-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Receipt Finance B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'eeeeeeee-eeee-4eee-8eee-000000000001', role = 'finance'
where id = 'eeeeeeee-eeee-4eee-8eee-000000000002';
update public.profiles set dealer_id = 'eeeeeeee-eeee-4eee-8eee-000000000003', role = 'finance'
where id = 'eeeeeeee-eeee-4eee-8eee-000000000004';

insert into public.receivables (
  id, dealer_id, description, principal, interest, total, currency, status, start_date, term_months, next_due_date
) values (
  'eeeeeeee-eeee-4eee-8eee-000000000005', 'eeeeeeee-eeee-4eee-8eee-000000000001',
  'Financiamiento OV-TEST', 200, 0, 200, 'DOP', 'active', '2026-09-01', 2, '2026-10-01'
);

insert into public.amortizations (id, dealer_id, receivable_id, due_date, amount, currency, status)
values
  ('eeeeeeee-eeee-4eee-8eee-000000000006', 'eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000005', '2026-10-01', 100, 'DOP', 'pending'),
  ('eeeeeeee-eeee-4eee-8eee-000000000007', 'eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000005', '2026-11-01', 100, 'DOP', 'pending');

select ok(
  not has_function_privilege(
    'authenticated',
    'public.record_receivable_payment(uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text, uuid, uuid, text)',
    'execute'
  ),
  'authenticated users cannot call the receipt RPC directly'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select throws_ok(
  $$select public.record_receivable_payment('eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000004', 'eeeeeeee-eeee-4eee-8eee-000000000008', 'eeeeeeee-eeee-4eee-8eee-000000000005', null::uuid, 40, 0, 'cash', '2026-10-02', null)$$,
  '42501', null, 'actor from another dealer cannot record a receipt'
);
select is(
  public.record_receivable_payment(
    'eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000002',
    'eeeeeeee-eeee-4eee-8eee-000000000008', 'eeeeeeee-eeee-4eee-8eee-000000000005',
    null::uuid, 40, 0, 'cash', '2026-10-02', 'Abono'
  ),
  'eeeeeeee-eeee-4eee-8eee-000000000008'::uuid,
  'receipt applies to the oldest pending installment'
);
select is((select count(*) from public.payments where receivable_id = 'eeeeeeee-eeee-4eee-8eee-000000000005'), 1::bigint, 'receipt is stored in the finance payments ledger');
select is((select paid_amount from public.amortizations where id = 'eeeeeeee-eeee-4eee-8eee-000000000006'), 40::numeric, 'partial receipt accumulates on the installment');
select is(
  public.record_receivable_payment(
    'eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000002',
    'eeeeeeee-eeee-4eee-8eee-000000000008', 'eeeeeeee-eeee-4eee-8eee-000000000005',
    null::uuid, 40, 0, 'cash', '2026-10-02', 'Abono'
  ),
  'eeeeeeee-eeee-4eee-8eee-000000000008'::uuid,
  'retry with the same payment key returns the existing receipt'
);
select is((select count(*) from public.payments where receivable_id = 'eeeeeeee-eeee-4eee-8eee-000000000005'), 1::bigint, 'idempotent retry does not duplicate receipts');
select throws_ok(
  $$select public.record_receivable_payment('eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000002', 'eeeeeeee-eeee-4eee-8eee-000000000008', 'eeeeeeee-eeee-4eee-8eee-000000000005', null::uuid, 41, 0, 'cash', '2026-10-02', 'Abono')$$,
  '23505', null, 'same key with different data is rejected'
);
select throws_ok(
  $$select public.record_receivable_payment('eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000002', 'eeeeeeee-eeee-4eee-8eee-000000000010', 'eeeeeeee-eeee-4eee-8eee-000000000005', 'eeeeeeee-eeee-4eee-8eee-000000000007'::uuid, 101, 0, 'cash', '2026-10-15', null)$$,
  '23514', null, 'receipt cannot exceed the pending installment balance'
);
select is(
  public.record_receivable_payment(
    'eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000002',
    'eeeeeeee-eeee-4eee-8eee-000000000011', 'eeeeeeee-eeee-4eee-8eee-000000000005',
    'eeeeeeee-eeee-4eee-8eee-000000000006'::uuid, 50, 10, 'transfer', '2026-10-20', null
  ),
  'eeeeeeee-eeee-4eee-8eee-000000000011'::uuid,
  'receipt can target a specific installment'
);
select is((select status from public.amortizations where id = 'eeeeeeee-eeee-4eee-8eee-000000000006'), 'paid', 'installment closes when cash plus withheld ITBIS settles it');
select is((select paid_amount from public.amortizations where id = 'eeeeeeee-eeee-4eee-8eee-000000000006'), 100::numeric, 'withheld ITBIS counts toward the installment balance');
select is((select itbis_retained from public.payments where id = 'eeeeeeee-eeee-4eee-8eee-000000000011'), 10::numeric, 'receipt stores the ITBIS withheld by the customer');
select is((select itbis_retained from public.amortizations where id = 'eeeeeeee-eeee-4eee-8eee-000000000006'), 10::numeric, 'installment accumulates the withheld ITBIS for IT-1');
select is((select next_due_date from public.receivables where id = 'eeeeeeee-eeee-4eee-8eee-000000000005'), '2026-11-01'::date, 'receivable points to the next pending installment');
select is(
  public.record_receivable_payment(
    'eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000002',
    'eeeeeeee-eeee-4eee-8eee-000000000012', 'eeeeeeee-eeee-4eee-8eee-000000000005',
    'eeeeeeee-eeee-4eee-8eee-000000000007'::uuid, 100, 0, 'card', '2026-11-01', null
  ),
  'eeeeeeee-eeee-4eee-8eee-000000000012'::uuid,
  'final installment can be paid directly'
);
select is((select status::text from public.receivables where id = 'eeeeeeee-eeee-4eee-8eee-000000000005'), 'paid', 'receivable closes when every installment is paid');
select is((select next_due_date from public.receivables where id = 'eeeeeeee-eeee-4eee-8eee-000000000005'), null::date, 'settled receivable clears its next due date');
select throws_ok(
  $$select public.record_receivable_payment('eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000002', 'eeeeeeee-eeee-4eee-8eee-000000000013', 'eeeeeeee-eeee-4eee-8eee-000000000005', null::uuid, 10, 0, 'cash', '2026-11-02', null)$$,
  'P0002', null, 'settled receivables reject new receipts'
);
select is((select count(*) from public.transactions where dealer_id = 'eeeeeeee-eeee-4eee-8eee-000000000001'), 0::bigint, 'receipt recording does not create a cash or bank transaction');
select is((select count(*) from public.payments where receivable_id = 'eeeeeeee-eeee-4eee-8eee-000000000005'), 3::bigint, 'the ledger keeps one row per accepted receipt');

select * from finish();
rollback;
