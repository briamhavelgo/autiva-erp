create extension if not exists pgtap with schema extensions;

begin;
select plan(10);

insert into public.dealers (id, name, slug, status)
values ('c8111111-1111-4111-8111-000000000001', 'Period close A', 'period-close-a', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'c8111111-1111-4111-8111-000000000011', 'authenticated', 'authenticated', 'period-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Period Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8111111-1111-4111-8111-000000000012', 'authenticated', 'authenticated', 'period-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Period Sales"}', now(), now());
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c8111111-1111-4111-8111-000000000001', role = 'finance'
where id = 'c8111111-1111-4111-8111-000000000011';
update public.profiles set dealer_id = 'c8111111-1111-4111-8111-000000000001', role = 'sales'
where id = 'c8111111-1111-4111-8111-000000000012';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('c8111111-1111-4111-8111-000000000101', 'c8111111-1111-4111-8111-000000000001', '1100', 'Caja', 'asset'),
  ('c8111111-1111-4111-8111-000000000102', 'c8111111-1111-4111-8111-000000000001', '4100', 'Ingresos', 'income');

insert into public.accounting_periods (id, dealer_id, name, starts_on, ends_on, status)
values
  ('c8111111-1111-4111-8111-000000000201', 'c8111111-1111-4111-8111-000000000001', '2026 abierto', '2026-01-01', '2026-12-31', 'open'),
  ('c8111111-1111-4111-8111-000000000202', 'c8111111-1111-4111-8111-000000000001', '2027 con borrador', '2027-01-01', '2027-12-31', 'open');

insert into public.journal_entries (id, dealer_id, entry_date, description)
values ('c8111111-1111-4111-8111-000000000301', 'c8111111-1111-4111-8111-000000000001', '2027-01-01', 'Borrador del período');
insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, base_debit, base_credit)
values
  ('c8111111-1111-4111-8111-000000000001', 'c8111111-1111-4111-8111-000000000301', 'c8111111-1111-4111-8111-000000000101', 10, 0, 10, 0),
  ('c8111111-1111-4111-8111-000000000001', 'c8111111-1111-4111-8111-000000000301', 'c8111111-1111-4111-8111-000000000102', 0, 10, 0, 10);

select has_column('public', 'accounting_periods', 'close_reason', 'periods keep the close reason');
select has_column('public', 'accounting_periods', 'reopen_reason', 'periods keep the reopen reason');
select ok(
  has_function_privilege('service_role', 'public.close_accounting_period(uuid,text)', 'EXECUTE'),
  'service_role can close periods'
);
select ok(
  not has_function_privilege('anon', 'public.close_accounting_period(uuid,text)', 'EXECUTE'),
  'anonymous users cannot close periods'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c8111111-1111-4111-8111-000000000011","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c8111111-1111-4111-8111-000000000011', true);

select lives_ok(
  $$select public.close_accounting_period('c8111111-1111-4111-8111-000000000201', 'Cierre de prueba')$$,
  'finance can close an empty period'
);
select is(
  (select status from public.accounting_periods where id = 'c8111111-1111-4111-8111-000000000201'),
  'closed',
  'the close persists the closed status'
);
select lives_ok(
  $$select public.reopen_accounting_period('c8111111-1111-4111-8111-000000000201', 'Reapertura de prueba')$$,
  'finance can reopen a period with a reason'
);
select is(
  (select closed_at from public.accounting_periods where id = 'c8111111-1111-4111-8111-000000000201'),
  null,
  'reopening clears the close timestamp'
);
select throws_ok(
  $$select public.close_accounting_period('c8111111-1111-4111-8111-000000000202', 'Cierre con borrador')$$,
  '23514', null,
  'a period with draft entries cannot close'
);

select set_config('request.jwt.claims', '{"sub":"c8111111-1111-4111-8111-000000000012","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c8111111-1111-4111-8111-000000000012', true);
select throws_ok(
  $$select public.close_accounting_period('c8111111-1111-4111-8111-000000000201', 'Intento de ventas')$$,
  '42501', null,
  'a sales role cannot close periods'
);

select * from finish();
rollback;
