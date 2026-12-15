create extension if not exists pgtap with schema extensions;

begin;
select plan(17);

select has_table('public', 'dealer_accounting_profiles', 'dealer accounting profiles exist');
select has_column('public', 'dealer_accounting_profiles', 'framework_code', 'framework is configurable');
select has_column('public', 'dealer_accounting_profiles', 'document_number', 'legal entity document is stored');
select has_column('public', 'dealer_accounting_profiles', 'effective_from', 'active profile has an effective date');
select has_function('public', 'has_active_accounting_profile', array['uuid'], 'active profile lookup exists');
select ok(not has_table_privilege('authenticated', 'public.dealer_accounting_profiles', 'INSERT'), 'direct authenticated inserts are disabled');

insert into public.dealers (id, name, slug, status) values
  ('c1111111-1111-4111-8111-111111111111', 'Accounting A', 'accounting-a', 'active'),
  ('c1111111-1111-4111-8111-111111111112', 'Accounting B', 'accounting-b', 'active');
update public.dealers set setup_completed_at = now()
where id in ('c1111111-1111-4111-8111-111111111111', 'c1111111-1111-4111-8111-111111111112');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change, phone_change_token,
  email_change_token_current, reauthentication_token, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values
  ('00000000-0000-0000-0000-000000000000', 'c1111111-1111-4111-8111-111111111199',
   'authenticated', 'authenticated', 'accounting-owner@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Accounting Owner"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c1111111-1111-4111-8111-111111111198',
   'authenticated', 'authenticated', 'accounting-finance@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Accounting Finance"}', now(), now());
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c1111111-1111-4111-8111-111111111111', role = 'owner'
where id = 'c1111111-1111-4111-8111-111111111199';
update public.profiles set dealer_id = 'c1111111-1111-4111-8111-111111111111', role = 'finance'
where id = 'c1111111-1111-4111-8111-111111111198';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_accounting_profiles
  (id, dealer_id, version, legal_name, document_type, document_number, framework_code, framework_name, framework_reference, framework_version, created_by)
values
  ('c1111111-1111-4111-8111-111111111201', 'c1111111-1111-4111-8111-111111111111', 1, 'Accounting A SRL', 'rnc', '131000001', 'niif_pymes', 'NIIF para Pymes', 'IASB', '2026', 'c1111111-1111-4111-8111-111111111199'),
  ('c1111111-1111-4111-8111-111111111202', 'c1111111-1111-4111-8111-111111111111', 2, 'Accounting A SRL', 'rnc', '131000001', 'base_fiscal_local', 'Base fiscal local', 'DGII', '2026', 'c1111111-1111-4111-8111-111111111199'),
  ('c1111111-1111-4111-8111-111111111203', 'c1111111-1111-4111-8111-111111111111', 3, 'Accounting A SRL', 'rnc', '131000001', 'niif_completas', 'NIIF completas', 'IASB', '2026', 'c1111111-1111-4111-8111-111111111199');

select throws_ok(
  $$insert into public.dealer_accounting_profiles
    (dealer_id, version, status, legal_name, document_number, framework_code, framework_name)
    values ('c1111111-1111-4111-8111-111111111112', 1, 'active', 'Accounting B SRL', '131000002', 'niif_pymes', 'NIIF para Pymes')$$,
  '23514', null, 'an active profile requires approver, evidence and effective date');
select throws_ok(
  $$insert into public.dealer_accounting_profiles
    (dealer_id, version, legal_name, document_number, framework_code, framework_name, base_currency)
    values ('c1111111-1111-4111-8111-111111111112', 1, 'Accounting B SRL', '131000002', 'niif_pymes', 'NIIF para Pymes', 'USD')$$,
  '23514', null, 'base currency is restricted to DOP');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select lives_ok(
  $$select public.activate_dealer_accounting_profile('c1111111-1111-4111-8111-111111111201',
    'c1111111-1111-4111-8111-111111111199', 'Contadora Externa', 'Contadora', 'evidencia-qa', current_date)$$,
  'owner activates the draft profile');
select is(
  (select status from public.dealer_accounting_profiles where id = 'c1111111-1111-4111-8111-111111111201'),
  'active', 'the activated profile is active');
select ok(public.has_active_accounting_profile('c1111111-1111-4111-8111-111111111111'), 'the dealer has an active profile');
select lives_ok(
  $$select public.activate_dealer_accounting_profile('c1111111-1111-4111-8111-111111111202',
    'c1111111-1111-4111-8111-111111111199', 'Contadora Externa', 'Contadora', 'evidencia-qa-2', current_date)$$,
  'owner activates a newer version');
select is(
  (select status from public.dealer_accounting_profiles where id = 'c1111111-1111-4111-8111-111111111201'),
  'retired', 'the previous active version is retired');
select throws_ok(
  $$select public.activate_dealer_accounting_profile('c1111111-1111-4111-8111-111111111203',
    'c1111111-1111-4111-8111-111111111198', 'Finanzas', 'Finanzas', 'evidencia-finanzas', current_date)$$,
  '42501', null, 'finance cannot approve its own accounting profile');
select throws_ok(
  $$select public.activate_dealer_accounting_profile('c1111111-1111-4111-8111-111111111203',
    'c1111111-1111-4111-8111-111111111199', 'Contadora Externa', 'Contadora', 'evidencia-futura', current_date + 1)$$,
  '23514', null, 'a future effective date cannot retire the current active profile');

reset role;
select throws_ok(
  $$insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
    values ('c1111111-1111-4111-8111-111111111112', '2026', '2026-01-01', '2026-12-31', 'open')$$,
  '23514', 'El dealer no tiene un perfil contable activo; no se puede abrir ni cerrar períodos.',
  'periods are blocked without an active profile');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('c1111111-1111-4111-8111-111111111211', 'c1111111-1111-4111-8111-111111111112', '1000', 'Caja B', 'asset'),
  ('c1111111-1111-4111-8111-111111111212', 'c1111111-1111-4111-8111-111111111112', '4000', 'Ingresos B', 'income');
alter table public.accounting_periods disable trigger accounting_periods_require_active_profile;
insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('c1111111-1111-4111-8111-111111111112', 'Fixture sin perfil', '2000-01-01', '9999-12-31', 'open');
alter table public.accounting_periods enable trigger accounting_periods_require_active_profile;
insert into public.journal_entries (id, dealer_id, entry_date, description, source_type, source_id)
values ('c1111111-1111-4111-8111-111111111213', 'c1111111-1111-4111-8111-111111111112',
  current_date, 'Sin perfil', 'test', gen_random_uuid());
insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, base_debit, base_credit)
values
  ('c1111111-1111-4111-8111-111111111112', 'c1111111-1111-4111-8111-111111111213',
   'c1111111-1111-4111-8111-111111111211', 10, 0, 10, 0),
  ('c1111111-1111-4111-8111-111111111112', 'c1111111-1111-4111-8111-111111111213',
   'c1111111-1111-4111-8111-111111111212', 0, 10, 0, 10);
select throws_ok(
  $$select public.post_journal_entry('c1111111-1111-4111-8111-111111111213')$$,
  '23514', 'El dealer no tiene un perfil contable activo; no se puede contabilizar.',
  'posting is blocked without an active profile');

select * from finish();
rollback;
