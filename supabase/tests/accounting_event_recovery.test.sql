create extension if not exists pgtap with schema extensions;

begin;
select plan(37);

select ok(
  to_regprocedure('public.recover_failed_accounting_events(uuid,integer)') is not null,
  'manual batch recovery RPC exists'
);

insert into public.dealers (id, name, slug, status)
values
  ('d2290000-0000-4000-8000-000000000001', 'Recovery A', 'recovery-a', 'active'),
  ('d2290000-0000-4000-8000-000000000002', 'Recovery B', 'recovery-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'd2290000-0000-4000-8000-000000000901',
  'authenticated', 'authenticated', 'recovery-finance@example.test', '', now(),
  '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}',
  '{"full_name":"Recovery Finance"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'd2290000-0000-4000-8000-000000000001', role = 'finance'
where id = 'd2290000-0000-4000-8000-000000000901';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('d2290000-0000-4000-8000-000000000001', 1, 'active', 'Recovery A', '229000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('d2290000-0000-4000-8000-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('d2290000-0000-4000-8000-000000000101', 'd2290000-0000-4000-8000-000000000001', '1100', 'CxC', 'asset'),
  ('d2290000-0000-4000-8000-000000000102', 'd2290000-0000-4000-8000-000000000001', '4100', 'Intereses', 'income');

select public.enqueue_accounting_event('d2290000-0000-4000-8000-000000000001', 'interest_income', 'recovery_test', 'd2290000-0000-4000-8000-000000000201', '2026-06-01', 'Recoverable one', '{"accounts_receivable":100,"interest_income":100}', 'DOP', 1, '{}'::jsonb);
select public.enqueue_accounting_event('d2290000-0000-4000-8000-000000000001', 'interest_income', 'recovery_test', 'd2290000-0000-4000-8000-000000000202', '2026-06-02', 'Recoverable two', '{"accounts_receivable":100,"interest_income":100}', 'DOP', 1, '{}'::jsonb);
select public.enqueue_accounting_event('d2290000-0000-4000-8000-000000000001', 'interest_income', 'recovery_test', 'd2290000-0000-4000-8000-000000000203', '2027-06-03', 'Still outside period', '{"accounts_receivable":100,"interest_income":100}', 'DOP', 1, '{}'::jsonb);
select public.enqueue_accounting_event('d2290000-0000-4000-8000-000000000002', 'interest_income', 'recovery_test', 'd2290000-0000-4000-8000-000000000204', '2026-06-04', 'Other dealer', '{"accounts_receivable":100,"interest_income":100}', 'DOP', 1, '{}'::jsonb);
select public.enqueue_accounting_event('d2290000-0000-4000-8000-000000000001', 'interest_income', 'recovery_test_pending', 'd2290000-0000-4000-8000-000000000205', '2026-06-05', 'Pending', '{"accounts_receivable":100,"interest_income":100}', 'DOP', 1, '{}'::jsonb);
select public.enqueue_accounting_event('d2290000-0000-4000-8000-000000000001', 'interest_income', 'recovery_rule_test', 'd2290000-0000-4000-8000-000000000206', '2026-06-06', 'Rule recovery', '{"accounts_receivable":100,"interest_income":100}', 'DOP', 1, '{}'::jsonb);

select is(
  public.process_accounting_event((select id from public.accounting_event_outbox where source_type = 'recovery_rule_test' and source_id = 'd2290000-0000-4000-8000-000000000206')),
  null::uuid,
  'event without posting rules remains unposted'
);
select ok(
  (select last_error like '%No hay reglas contables para el evento interest_income%'
   from public.accounting_event_outbox
   where source_type = 'recovery_rule_test' and source_id = 'd2290000-0000-4000-8000-000000000206'),
  'event records the missing_rule failure'
);

select public.process_accounting_event(id)
from public.accounting_event_outbox
where source_type = 'recovery_test'
  and dealer_id = 'd2290000-0000-4000-8000-000000000001';

select public.process_accounting_event(id)
from public.accounting_event_outbox
where source_id = 'd2290000-0000-4000-8000-000000000204';

update public.accounting_event_outbox
set attempts = 5
where source_type = 'recovery_test'
  and dealer_id = 'd2290000-0000-4000-8000-000000000001';

alter table public.accounting_event_outbox
  disable trigger accounting_event_outbox_updated_at;

update public.accounting_event_outbox
set created_at = case source_id
      when 'd2290000-0000-4000-8000-000000000203' then '2026-01-01 00:00:00+00'::timestamptz
      when 'd2290000-0000-4000-8000-000000000201' then '2026-01-02 00:00:00+00'::timestamptz
      when 'd2290000-0000-4000-8000-000000000202' then '2026-01-03 00:00:00+00'::timestamptz
    end,
    updated_at = case source_id
      when 'd2290000-0000-4000-8000-000000000203' then '2026-01-01 00:00:00+00'::timestamptz
      when 'd2290000-0000-4000-8000-000000000201' then '2026-01-02 00:00:00+00'::timestamptz
      when 'd2290000-0000-4000-8000-000000000202' then '2026-01-03 00:00:00+00'::timestamptz
    end
where source_type = 'recovery_test'
  and dealer_id = 'd2290000-0000-4000-8000-000000000001';

alter table public.accounting_event_outbox
  enable trigger accounting_event_outbox_updated_at;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d2290000-0000-4000-8000-000000000901","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'd2290000-0000-4000-8000-000000000901', true);
select is(
  public.save_accounting_posting_rules(
    'd2290000-0000-4000-8000-000000000001',
    '[
      {"event_type":"interest_income","role":"accounts_receivable","account_id":"d2290000-0000-4000-8000-000000000101"},
      {"event_type":"interest_income","role":"interest_income","account_id":"d2290000-0000-4000-8000-000000000102"}
    ]'::jsonb
  ),
  2,
  'finance saves valid rules for the missing-rule event'
);
reset role;

select lives_ok(
  $$select public.process_accounting_event((select id from public.accounting_event_outbox where source_type = 'recovery_rule_test' and source_id = 'd2290000-0000-4000-8000-000000000206'))$$,
  'the same event posts after finance saves its rules'
);
select is(
  (select count(*) from public.journal_entries where source_type = 'recovery_rule_test' and source_id = 'd2290000-0000-4000-8000-000000000206'),
  1::bigint,
  'the recovered event creates one journal entry'
);
select lives_ok(
  $$select public.process_accounting_event((select id from public.accounting_event_outbox where source_type = 'recovery_rule_test' and source_id = 'd2290000-0000-4000-8000-000000000206'))$$,
  'retrying the recovered event succeeds'
);
select is(
  (select count(*) from public.journal_entries where source_type = 'recovery_rule_test' and source_id = 'd2290000-0000-4000-8000-000000000206'),
  1::bigint,
  'retry does not duplicate its journal entry'
);

select ok(not has_function_privilege('anon', 'public.recover_failed_accounting_events(uuid,integer)', 'EXECUTE'), 'anon cannot call batch recovery');
select ok(not has_function_privilege('authenticated', 'public.recover_failed_accounting_events(uuid,integer)', 'EXECUTE'), 'authenticated cannot call batch recovery');
select ok(not exists (
  select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.oid = 'public.recover_failed_accounting_events(uuid,integer)'::regprocedure
    and a.grantee = 0 and a.privilege_type = 'EXECUTE'
), 'PUBLIC has no direct EXECUTE grant');
select ok(has_function_privilege('service_role', 'public.recover_failed_accounting_events(uuid,integer)', 'EXECUTE'), 'service_role can call batch recovery');

create temporary table recovery_first_result as
select public.recover_failed_accounting_events('d2290000-0000-4000-8000-000000000001', 1) as result;

select is(
  ((select result from recovery_first_result)->>'failed_at_start')::integer,
  3,
  'reports all failed events for the requested dealer at batch start'
);
select is(
  ((select result from recovery_first_result)->>'attempted')::integer,
  1,
  'attempt count is capped by the requested batch size'
);
select is(((select result from recovery_first_result)->>'recovered')::integer, 0, 'a permanent failure remains unrecovered');
select is(((select result from recovery_first_result)->>'still_failed')::integer, 3, 'counts remaining failed events after attempt');
select is(((select result from recovery_first_result)->>'not_attempted_limit')::integer, 2, 'distinguishes failures omitted by the batch limit');
select is(((select result from recovery_first_result)->>'skipped_concurrent')::integer, 0, 'reports no concurrent skips for an uncontended batch');
select is(((select result from recovery_first_result)->>'batch_limit')::integer, 1, 'reports the effective batch limit');

select is((select status from public.accounting_event_outbox where source_type = 'recovery_test_pending'), 'pending', 'pending events are untouched');
select is((select status from public.accounting_event_outbox where source_id = 'd2290000-0000-4000-8000-000000000204'), 'failed', 'another dealer remains untouched');
select is((select attempts from public.accounting_event_outbox where source_id = 'd2290000-0000-4000-8000-000000000204'), 1, 'another dealer failed event retains its attempt count');
select is((select attempts from public.accounting_event_outbox where source_id = 'd2290000-0000-4000-8000-000000000203'), 6, 'recovery preserves and increments exhausted attempts without resetting them');
select is((select count(*) from public.journal_entries where source_type = 'recovery_test'), 0::bigint, 'the permanent event does not create a journal entry');

create temporary table recovery_second_result as
select public.recover_failed_accounting_events('d2290000-0000-4000-8000-000000000001', 1) as result;
select is(((select result from recovery_second_result)->>'attempted')::integer, 1, 'a later call only attempts the remaining failed event');
select is(((select result from recovery_second_result)->>'recovered')::integer, 1, 'a later call gives the less-recently retried event a turn');
select is(((select result from recovery_second_result)->>'still_failed')::integer, 2, 'counts the permanent failure and remaining event');
select is((select attempts from public.accounting_event_outbox where source_id = 'd2290000-0000-4000-8000-000000000201'), 6, 'the recovered event preserves and increments its retry history');

create temporary table recovery_third_result as
select public.recover_failed_accounting_events('d2290000-0000-4000-8000-000000000001', 1) as result;
select is(((select result from recovery_third_result)->>'attempted')::integer, 1, 'the third batch attempts the last recoverable event');
select is(((select result from recovery_third_result)->>'recovered')::integer, 1, 'the third batch recovers the second recoverable event');
select is(((select result from recovery_third_result)->>'still_failed')::integer, 1, 'only the permanent failure remains after the third batch');
select is((select count(*) from public.journal_entries where source_type = 'recovery_test' and source_id = 'd2290000-0000-4000-8000-000000000201'), 1::bigint, 'the first recoverable origin keeps a single journal entry');
select is((select count(*) from public.journal_entries where source_type = 'recovery_test' and source_id = 'd2290000-0000-4000-8000-000000000202'), 1::bigint, 'the second recoverable origin has a single journal entry');

create temporary table recovery_fourth_result as
select public.recover_failed_accounting_events('d2290000-0000-4000-8000-000000000001', 1) as result;
select is(((select result from recovery_fourth_result)->>'attempted')::integer, 1, 'exhausting recoverables still attempts the permanent failure');
select is(((select result from recovery_fourth_result)->>'recovered')::integer, 0, 'recovered origins are not retried once resolved');
select is(((select result from recovery_fourth_result)->>'still_failed')::integer, 1, 'the permanent failure remains failed');
select is(
  (select count(*) from public.journal_entries
   where source_type = 'recovery_test'
     and source_id in ('d2290000-0000-4000-8000-000000000201', 'd2290000-0000-4000-8000-000000000202')),
  2::bigint,
  'retrying after the recoverables are exhausted does not duplicate the two origin entries'
);

select * from finish();
rollback;
