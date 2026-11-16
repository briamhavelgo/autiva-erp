create extension if not exists pgtap with schema extensions;

begin;
select plan(18);

insert into public.dealers (id, name, slug, status)
values
  ('e5111111-1111-4111-8111-000000000001', 'Auxiliary A', 'auxiliary-a', 'active'),
  ('e5222222-2222-4222-8222-000000000002', 'Auxiliary B', 'auxiliary-b', 'active');

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values
  ('e5111111-1111-4111-8111-000000000001', 1, 'active', 'Synthetic A', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'Test fixture', 'Test fixture', 'synthetic pgTAP only'),
  ('e5222222-2222-4222-8222-000000000002', 1, 'active', 'Synthetic B', '000000002', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'Test fixture', 'Test fixture', 'synthetic pgTAP only');

insert into public.accounting_periods (id, dealer_id, name, starts_on, ends_on, status)
values
  ('e5111111-1111-4111-8111-000000000101', 'e5111111-1111-4111-8111-000000000001', '2026', '2026-01-01', '2026-12-31', 'open'),
  ('e5222222-2222-4222-8222-000000000102', 'e5222222-2222-4222-8222-000000000002', '2026', '2026-01-01', '2026-12-31', 'open');

select ok(
  to_regclass('public.accounting_auxiliary_imports') is not null,
  'auxiliary imports have a dealer-scoped snapshot header'
);
select ok(
  to_regclass('public.accounting_auxiliary_import_lines') is not null,
  'auxiliary snapshot rows retain source references and rates'
);
select ok(
  to_regprocedure('public.import_accounting_auxiliaries(uuid,uuid,uuid,date,jsonb,text)') is not null,
  'auxiliary snapshots use a controlled RPC'
);
select ok(
  has_function_privilege('service_role', 'public.import_accounting_auxiliaries(uuid,uuid,uuid,date,jsonb,text)', 'EXECUTE'),
  'only the server role can import snapshots'
);
select ok(
  not has_function_privilege('authenticated', 'public.import_accounting_auxiliaries(uuid,uuid,uuid,date,jsonb,text)', 'EXECUTE'),
  'authenticated users cannot call the import RPC directly'
);
select ok(
  not has_table_privilege('authenticated', 'public.accounting_auxiliary_imports', 'INSERT'),
  'authenticated users cannot write snapshot headers directly'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select lives_ok(
  $$select public.import_accounting_auxiliaries(
    'e5111111-1111-4111-8111-000000000001', null, 'e5111111-1111-4111-8111-000000000101', '2026-12-31',
    '[
      {"role":"accounts_receivable","reference":"AR-001","amount":"25.00","currency":"DOP","exchange_rate":null},
      {"role":"accounts_payable","reference":"AP-001","amount":"10.00","currency":"DOP","exchange_rate":null},
      {"role":"cash","reference":"CASH-001","amount":"0.00","currency":"DOP","exchange_rate":null},
      {"role":"bank","reference":"BANK-001","amount":"5.00","currency":"DOP","exchange_rate":null},
      {"role":"inventory","reference":"VIN-001","amount":"2.00","currency":"USD","exchange_rate":"40.000000"}
    ]'::jsonb,
    'auxiliary-import-a-2026'
  )$$,
  'a complete auxiliary snapshot imports atomically'
);
select is(
  (select count(*) from public.accounting_auxiliary_imports where dealer_id = 'e5111111-1111-4111-8111-000000000001'),
  1::bigint,
  'one import header is stored for the dealer and period'
);
select is(
  (select count(*) from public.accounting_auxiliary_import_lines where dealer_id = 'e5111111-1111-4111-8111-000000000001'),
  5::bigint,
  'all five auxiliary roles are retained'
);
select is(
  (select base_amount from public.accounting_auxiliary_import_lines
   where dealer_id = 'e5111111-1111-4111-8111-000000000001' and role = 'inventory'),
  80.00::numeric,
  'USD auxiliary balances use the supplied historical rate'
);
select is(
  public.import_accounting_auxiliaries(
    'e5111111-1111-4111-8111-000000000001', null, 'e5111111-1111-4111-8111-000000000101', '2026-12-31',
    '[
      {"role":"accounts_receivable","reference":"AR-001","amount":"25.00","currency":"DOP","exchange_rate":null},
      {"role":"accounts_payable","reference":"AP-001","amount":"10.00","currency":"DOP","exchange_rate":null},
      {"role":"cash","reference":"CASH-001","amount":"0.00","currency":"DOP","exchange_rate":null},
      {"role":"bank","reference":"BANK-001","amount":"5.00","currency":"DOP","exchange_rate":null},
      {"role":"inventory","reference":"VIN-001","amount":"2.00","currency":"USD","exchange_rate":"40.000000"}
    ]'::jsonb,
    'auxiliary-import-a-2026'
  ),
  (select id from public.accounting_auxiliary_imports where dealer_id = 'e5111111-1111-4111-8111-000000000001'),
  'the same file key is idempotent'
);
select lives_ok(
  $$select public.import_accounting_auxiliaries(
    'e5111111-1111-4111-8111-000000000001', null, 'e5111111-1111-4111-8111-000000000101', '2026-12-31',
    '[
      {"role":"accounts_receivable","reference":"AR-001","amount":"25.00","currency":"DOP","exchange_rate":null},
      {"role":"accounts_payable","reference":"AP-001","amount":"10.00","currency":"DOP","exchange_rate":null},
      {"role":"cash","reference":"CASH-001","amount":"0.00","currency":"DOP","exchange_rate":null},
      {"role":"bank","reference":"BANK-001","amount":"5.00","currency":"DOP","exchange_rate":null},
      {"role":"inventory","reference":"VIN-001","amount":"2.00","currency":"USD","exchange_rate":"40.000000"}
    ]'::jsonb,
    'auxiliary-import-a-other'
  )$$,
  'a corrected import creates a new snapshot version without replacing history'
);
select is(
  (select max(version) from public.accounting_auxiliary_imports where dealer_id = 'e5111111-1111-4111-8111-000000000001'),
  2,
  'the corrected snapshot is the next version'
);
select throws_ok(
  $$select public.import_accounting_auxiliaries(
    'e5222222-2222-4222-8222-000000000002', null, 'e5111111-1111-4111-8111-000000000101', '2026-12-31',
    '[
      {"role":"accounts_receivable","reference":"AR-001","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"accounts_payable","reference":"AP-001","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"cash","reference":"CASH-001","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"bank","reference":"BANK-001","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"inventory","reference":"VIN-001","amount":"0","currency":"DOP","exchange_rate":null}
    ]'::jsonb,
    'auxiliary-import-cross'
  )$$,
  '23514', null,
  'a dealer cannot import against another dealer period'
);
select throws_ok(
  $$select public.import_accounting_auxiliaries(
    'e5111111-1111-4111-8111-000000000001', null, 'e5111111-1111-4111-8111-000000000101', '2026-12-30',
    '[
      {"role":"accounts_receivable","reference":"AR-001","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"accounts_payable","reference":"AP-001","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"cash","reference":"CASH-001","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"bank","reference":"BANK-001","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"inventory","reference":"VIN-001","amount":"0","currency":"DOP","exchange_rate":null}
    ]'::jsonb,
    'auxiliary-import-wrong-date'
  )$$,
  '23514', null,
  'the cut date must be the period end'
);
select throws_ok(
  $$select public.import_accounting_auxiliaries(
    'e5222222-2222-4222-8222-000000000002', null, 'e5222222-2222-4222-8222-000000000102', '2026-12-31',
    '[
      {"role":"accounts_receivable","reference":"AR-001","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"accounts_receivable","reference":"AR-002","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"accounts_payable","reference":"AP-001","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"cash","reference":"CASH-001","amount":"0","currency":"DOP","exchange_rate":null},
      {"role":"bank","reference":"BANK-001","amount":"0","currency":"DOP","exchange_rate":null}
    ]'::jsonb,
    'auxiliary-import-missing-role'
  )$$,
  '23514', null,
  'all five auxiliary roles must be supplied, including zero balances'
);
select is(
  (select count(*) from public.accounting_auxiliary_imports where dealer_id = 'e5111111-1111-4111-8111-000000000001'),
  2::bigint,
  'rejected imports do not replace or partially alter either snapshot version'
);

reset role;
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  'e5222222-2222-4222-8222-000000000901',
  'authenticated', 'authenticated', 'auxiliary-b@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Auxiliary B"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'e5222222-2222-4222-8222-000000000002', role = 'finance'
where id = 'e5222222-2222-4222-8222-000000000901';
select set_config('autiva.bypass_profile_trigger', 'false', true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e5222222-2222-4222-8222-000000000901","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'e5222222-2222-4222-8222-000000000901', true);
select is(
  (select count(*) from public.accounting_auxiliary_imports),
  0::bigint,
  'another dealer cannot read the imported snapshot'
);

select * from finish();
rollback;
