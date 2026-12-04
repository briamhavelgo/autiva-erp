create extension if not exists pgtap with schema extensions;

begin;
select plan(9);

insert into public.dealers (id, name, slug, status)
values
  ('d4999999-9999-4999-8999-000000000001', 'IT-1 Dealer', 'it1-dealer', 'active'),
  ('d4999999-9999-4999-8999-000000000002', 'IT-1 Other Dealer', 'it1-other-dealer', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'd4999999-9999-4999-8999-000000000011',
   'authenticated', 'authenticated', 'it1-manager@example.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'd4999999-9999-4999-8999-000000000012',
   'authenticated', 'authenticated', 'it1-sales@example.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'd4999999-9999-4999-8999-000000000013',
   'authenticated', 'authenticated', 'it1-finance@example.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'd4999999-9999-4999-8999-000000000014',
   'authenticated', 'authenticated', 'it1-other-manager@example.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'd4999999-9999-4999-8999-000000000001', role = 'manager'
where id = 'd4999999-9999-4999-8999-000000000011';
update public.profiles set dealer_id = 'd4999999-9999-4999-8999-000000000001', role = 'sales'
where id = 'd4999999-9999-4999-8999-000000000012';
update public.profiles set dealer_id = 'd4999999-9999-4999-8999-000000000001', role = 'finance'
where id = 'd4999999-9999-4999-8999-000000000013';
update public.profiles set dealer_id = 'd4999999-9999-4999-8999-000000000002', role = 'manager'
where id = 'd4999999-9999-4999-8999-000000000014';
select set_config('autiva.bypass_profile_trigger', 'false', true);

set local role authenticated;

-- Gerente del dealer
select set_config('request.jwt.claims', '{"sub":"d4999999-9999-4999-8999-000000000011","role":"authenticated"}', true);
select lives_ok(
  $$insert into public.tax_period_balances (dealer_id, period, itbis_credit_balance, updated_by)
    values ('d4999999-9999-4999-8999-000000000001', '202611', 1500, 'd4999999-9999-4999-8999-000000000011')$$,
  'a manager can save the ITBIS credit balance'
);
select lives_ok(
  $$update public.tax_period_balances set itbis_credit_balance = 2500, updated_by = 'd4999999-9999-4999-8999-000000000011'
    where dealer_id = 'd4999999-9999-4999-8999-000000000001' and period = '202611'$$,
  'a manager can update the ITBIS credit balance'
);
select is(
  (select itbis_credit_balance from public.tax_period_balances
   where dealer_id = 'd4999999-9999-4999-8999-000000000001' and period = '202611'),
  2500.00::numeric,
  'the manager update was applied'
);
select throws_ok(
  $$insert into public.tax_period_balances (dealer_id, period, itbis_credit_balance, updated_by)
    values ('d4999999-9999-4999-8999-000000000001', '202612', 10, 'd4999999-9999-4999-8999-000000000013')$$,
  '42501', null,
  'a manager cannot record the balance as updated by another user'
);

-- Gerente de otro dealer
select set_config('request.jwt.claims', '{"sub":"d4999999-9999-4999-8999-000000000014","role":"authenticated"}', true);
select throws_ok(
  $$insert into public.tax_period_balances (dealer_id, period, itbis_credit_balance, updated_by)
    values ('d4999999-9999-4999-8999-000000000001', '202612', 10, 'd4999999-9999-4999-8999-000000000014')$$,
  '42501', null,
  'a manager of another dealer cannot write to this dealer'
);

-- Ventas
select set_config('request.jwt.claims', '{"sub":"d4999999-9999-4999-8999-000000000012","role":"authenticated"}', true);
select throws_ok(
  $$insert into public.tax_period_balances (dealer_id, period, itbis_credit_balance, updated_by)
    values ('d4999999-9999-4999-8999-000000000001', '202612', 10, 'd4999999-9999-4999-8999-000000000012')$$,
  '42501', null,
  'a sales user cannot save the balance'
);
select lives_ok(
  $$update public.tax_period_balances set itbis_credit_balance = 1
    where dealer_id = 'd4999999-9999-4999-8999-000000000001' and period = '202611'$$,
  'a sales user update is silently filtered by RLS'
);

-- Finanzas sigue pudiendo
select set_config('request.jwt.claims', '{"sub":"d4999999-9999-4999-8999-000000000013","role":"authenticated"}', true);
select is(
  (select itbis_credit_balance from public.tax_period_balances
   where dealer_id = 'd4999999-9999-4999-8999-000000000001' and period = '202611'),
  2500.00::numeric,
  'the sales update did not change the balance'
);
select lives_ok(
  $$insert into public.tax_period_balances (dealer_id, period, itbis_credit_balance, updated_by)
    values ('d4999999-9999-4999-8999-000000000001', '202612', 700, 'd4999999-9999-4999-8999-000000000013')$$,
  'finance can still save the balance'
);

select * from finish();
rollback;
