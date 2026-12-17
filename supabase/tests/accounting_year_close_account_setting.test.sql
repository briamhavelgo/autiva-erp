begin;
select plan(27);

insert into public.dealers (id, name, slug, status) values
  ('f7111111-1111-4111-8111-000000000001', 'Close setting A', 'close-setting-a', 'active'),
  ('f7111111-1111-4111-8111-000000000002', 'Close setting B', 'close-setting-b', 'active'),
  ('f7111111-1111-4111-8111-000000000003', 'Close setting C', 'close-setting-c', 'active');

insert into public.accounting_accounts (id, dealer_id, code, name, type, is_active, is_postable, parent_id) values
  ('f7111111-1111-4111-8111-000000000101', 'f7111111-1111-4111-8111-000000000001', '3100', 'Padre equity A', 'equity', true, true, null),
  ('f7111111-1111-4111-8111-000000000102', 'f7111111-1111-4111-8111-000000000001', '3110', 'Resultado A hoja', 'equity', true, true, 'f7111111-1111-4111-8111-000000000101'),
  ('f7111111-1111-4111-8111-000000000103', 'f7111111-1111-4111-8111-000000000001', '4100', 'Ingreso A', 'income', true, true, null),
  ('f7111111-1111-4111-8111-000000000104', 'f7111111-1111-4111-8111-000000000001', '3120', 'Inactivo A', 'equity', false, true, null),
  ('f7111111-1111-4111-8111-000000000105', 'f7111111-1111-4111-8111-000000000001', '3130', 'No imputable A', 'equity', true, false, null),
  ('f7111111-1111-4111-8111-000000000106', 'f7111111-1111-4111-8111-000000000001', '3140', 'Resultado alterno A', 'equity', true, true, null),
  ('f7111111-1111-4111-8111-000000000201', 'f7111111-1111-4111-8111-000000000002', '3100', 'Resultado B', 'equity', true, true, null),
  ('f7111111-1111-4111-8111-000000000301', 'f7111111-1111-4111-8111-000000000003', '4100', 'Ingreso C', 'income', true, true, null);

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name,
   effective_from, approved_at, approver_name, approver_function, evidence_reference, default_result_account_id)
values
  ('f7111111-1111-4111-8111-000000000001', 1, 'active', 'Close setting A', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'A', 'f7111111-1111-4111-8111-000000000102'),
  ('f7111111-1111-4111-8111-000000000002', 1, 'active', 'Close setting B', '000000002', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'B', 'f7111111-1111-4111-8111-000000000201'),
  ('f7111111-1111-4111-8111-000000000003', 1, 'active', 'Close setting C', '000000003', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'C', 'f7111111-1111-4111-8111-000000000301');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status) values
  ('f7111111-1111-4111-8111-000000000001', '2026', '2026-01-01', '2026-12-31', 'open'),
  ('f7111111-1111-4111-8111-000000000002', '2026', '2026-01-01', '2026-12-31', 'open'),
  ('f7111111-1111-4111-8111-000000000003', '2026', '2026-01-01', '2026-12-31', 'open');

-- Runtime setting invariants only. The migration backfill is verified against
-- an actual pre-migration fixture by scripts in supabase/tests/migrations.
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select is(
  (select default_result_account_id from public.dealer_accounting_settings where dealer_id = 'f7111111-1111-4111-8111-000000000001'),
  null::uuid,
  'a profile created after migration does not invent a selection'
);

select public.set_dealer_year_close_result_account('f7111111-1111-4111-8111-000000000002', null);

select lives_ok(
  $$select public.set_dealer_year_close_result_account('f7111111-1111-4111-8111-000000000001', 'f7111111-1111-4111-8111-000000000102')$$,
  'dealer can choose its active, postable equity leaf'
);
select is(
  (select default_result_account_id from public.dealer_accounting_settings where dealer_id = 'f7111111-1111-4111-8111-000000000001'),
  'f7111111-1111-4111-8111-000000000102'::uuid,
  'operational setting stores the selected account'
);
select throws_ok(
  $$select public.set_dealer_year_close_result_account('f7111111-1111-4111-8111-000000000001', 'f7111111-1111-4111-8111-000000000103')$$,
  '23514', null, 'income accounts cannot be selected'
);
select throws_ok(
  $$select public.set_dealer_year_close_result_account('f7111111-1111-4111-8111-000000000001', 'f7111111-1111-4111-8111-000000000201')$$,
  '23514', null, 'another dealer account cannot be selected'
);
select throws_ok(
  $$select public.set_dealer_year_close_result_account('f7111111-1111-4111-8111-000000000001', 'f7111111-1111-4111-8111-000000000104')$$,
  '23514', null, 'inactive accounts cannot be selected'
);
select throws_ok(
  $$select public.set_dealer_year_close_result_account('f7111111-1111-4111-8111-000000000001', 'f7111111-1111-4111-8111-000000000105')$$,
  '23514', null, 'non-postable accounts cannot be selected'
);
select throws_ok(
  $$select public.set_dealer_year_close_result_account('f7111111-1111-4111-8111-000000000001', 'f7111111-1111-4111-8111-000000000101')$$,
  '23514', null, 'accounts with children cannot be selected'
);
select is(
  public.preview_accounting_year_close('f7111111-1111-4111-8111-000000000002', 2026)->>'can_close',
  'false',
  'dealer B preview does not use dealer A selection'
);
select is(
  public.preview_accounting_year_close('f7111111-1111-4111-8111-000000000001', 2026)->>'result_account_id',
  'f7111111-1111-4111-8111-000000000102',
  'successful preview identifies the exact result account it used'
);
update public.dealer_accounting_settings
set default_result_account_id = 'f7111111-1111-4111-8111-000000000101'
where dealer_id = 'f7111111-1111-4111-8111-000000000001';
select is(
  public.preview_accounting_year_close('f7111111-1111-4111-8111-000000000001', 2026)->>'can_close',
  'false',
  'preview blocks a persisted account that is no longer a valid leaf'
);
select is(
  public.preview_accounting_year_close('f7111111-1111-4111-8111-000000000001', 2026)->'result_account_id',
  null,
  'blocked preview does not claim a result account'
);
select throws_ok(
  $$select public.close_accounting_year(
    'f7111111-1111-4111-8111-000000000001', 2026,
    'f7111111-1111-4111-8111-000000000102', 'Cuenta inválida persistida', null, false
  )$$,
  '23514', null, 'close refuses a persisted account that is no longer valid'
);
select public.set_dealer_year_close_result_account(
  'f7111111-1111-4111-8111-000000000001', 'f7111111-1111-4111-8111-000000000102'
);
select lives_ok(
  $$select public.set_dealer_year_close_result_account('f7111111-1111-4111-8111-000000000001', 'f7111111-1111-4111-8111-000000000106')$$,
  'a replacement result account can be selected'
);
select throws_ok(
  $$select public.close_accounting_year(
    'f7111111-1111-4111-8111-000000000001', 2026,
    'f7111111-1111-4111-8111-000000000102', 'Cierre con vista previa obsoleta', null, false
  )$$,
  '40001', null, 'close rejects an account that differs from the preview precondition'
);
select public.set_dealer_year_close_result_account(
  'f7111111-1111-4111-8111-000000000001', 'f7111111-1111-4111-8111-000000000102'
);
select throws_ok(
  $$select public.close_accounting_year(
    'f7111111-1111-4111-8111-000000000003', 2026,
    null, 'Cierre sin cuenta configurada', null, false
  )$$,
  '23514', null, 'close refuses to run without a configured valid account'
);
select ok(
  not has_function_privilege('public', 'public.set_dealer_year_close_result_account(uuid,uuid)', 'execute')
  and not has_function_privilege('anon', 'public.set_dealer_year_close_result_account(uuid,uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.set_dealer_year_close_result_account(uuid,uuid)', 'execute'),
  'selection RPC is unavailable to PUBLIC, anon, and authenticated'
);
select ok(
  has_function_privilege('service_role', 'public.set_dealer_year_close_result_account(uuid,uuid)', 'execute')
  and has_function_privilege('service_role', 'public.preview_accounting_year_close(uuid,integer)', 'execute')
  and has_function_privilege('service_role', 'public.close_accounting_year(uuid,integer,uuid,text,uuid,boolean)', 'execute')
  and has_function_privilege('service_role', 'public.import_accounting_auxiliaries(uuid,uuid,uuid,date,jsonb,text)', 'execute'),
  'selection, preview, close, and auxiliary RPCs are available to service_role'
);
select ok(
  has_table_privilege('authenticated', 'public.dealer_accounting_settings', 'select')
  and not has_table_privilege('authenticated', 'public.dealer_accounting_settings', 'insert,update,delete'),
  'authenticated can read settings but cannot modify them directly'
);
select ok(
  (select relrowsecurity from pg_class where oid = 'public.dealer_accounting_settings'::regclass)
  and exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'dealer_accounting_settings'
      and policyname = 'dealer_accounting_settings_select'
      and roles @> array['authenticated']::name[]
      and position('current_dealer_id' in coalesce(qual, '')) > 0
      and position('is_superadmin' in coalesce(qual, '')) > 0
  ),
  'settings have dealer-scoped authenticated read RLS'
);
reset role;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"f7111111-1111-4111-8111-000000000901"}', true);
set local role authenticated;
select is(
  (select count(*) from public.dealer_accounting_settings),
  0::bigint,
  'RLS hides settings from a user without dealer membership'
);
select throws_ok(
  $$select public.preview_accounting_year_close('f7111111-1111-4111-8111-000000000001', 2026)$$,
  '42501', null, 'authenticated cannot call preview directly'
);
select throws_ok(
  $$select public.close_accounting_year(
    'f7111111-1111-4111-8111-000000000001', 2026,
    'f7111111-1111-4111-8111-000000000102', 'No autorizado', null, false
  )$$,
  '42501', null, 'authenticated cannot call close directly'
);
select throws_ok(
  $$select public.import_accounting_auxiliaries(null, null, null, null, null, null)$$,
  '42501', null, 'authenticated cannot call auxiliary import directly'
);
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok(
  $$select public.preview_accounting_year_close('f7111111-1111-4111-8111-000000000001', 2026)$$,
  '42501', null, 'anon cannot call preview directly'
);
select throws_ok(
  $$select public.close_accounting_year(
    'f7111111-1111-4111-8111-000000000001', 2026,
    'f7111111-1111-4111-8111-000000000102', 'No autorizado', null, false
  )$$,
  '42501', null, 'anon cannot call close directly'
);
select throws_ok(
  $$select public.import_accounting_auxiliaries(null, null, null, null, null, null)$$,
  '42501', null, 'anon cannot call auxiliary import directly'
);
reset role;

select * from finish();
rollback;
