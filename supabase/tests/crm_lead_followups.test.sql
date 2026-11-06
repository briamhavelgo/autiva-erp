create extension if not exists pgtap with schema extensions;

begin;
select plan(24);

select has_table('public', 'lead_followups', 'CRM follow-ups table exists');
select col_type_is('public', 'lead_followups', 'scheduled_at', 'timestamp with time zone', 'follow-up times store timezone-aware instants');
select is(
  (select relrowsecurity from pg_class where oid = 'public.lead_followups'::regclass),
  true, 'row level security is enabled'
);

insert into public.dealers (id, name, slug, status, plan) values
  ('f4111111-1111-4111-8111-111111111111', 'Followup A', 'followup-a', 'active', 'pro'),
  ('f4222222-2222-4222-8222-222222222222', 'Followup B', 'followup-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f4111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'crm-followup-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Follow-up Manager"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f4111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'crm-followup-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Follow-up Seller"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f4111111-1111-4111-8111-111111111112', 'authenticated', 'authenticated', 'crm-followup-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Follow-up Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f4222222-2222-4222-8222-222222222220', 'authenticated', 'authenticated', 'crm-followup-other@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Other Dealer Seller"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f4111111-1111-4111-8111-111111111111', role = 'manager'
where id = 'f4111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'f4111111-1111-4111-8111-111111111111', role = 'sales'
where id = 'f4111111-1111-4111-8111-111111111111';
update public.profiles set dealer_id = 'f4111111-1111-4111-8111-111111111111', role = 'finance'
where id = 'f4111111-1111-4111-8111-111111111112';
update public.profiles set dealer_id = 'f4222222-2222-4222-8222-222222222222', role = 'sales'
where id = 'f4222222-2222-4222-8222-222222222220';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.leads (id, dealer_id, name) values
  ('f4111111-1111-4111-8111-111111111100', 'f4111111-1111-4111-8111-111111111111', 'Follow-up Lead A'),
  ('f4222222-2222-4222-8222-222222222200', 'f4222222-2222-4222-8222-222222222222', 'Follow-up Lead B');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f4111111-1111-4111-8111-111111111111', true);

select results_eq(
  $$insert into public.lead_followups (dealer_id, lead_id, followup_type, assigned_to, scheduled_at, note)
    values ('f4111111-1111-4111-8111-111111111111', 'f4111111-1111-4111-8111-111111111100', 'call', 'f4111111-1111-4111-8111-111111111111', '2026-11-10T15:00:00Z', 'Confirmar interés')
    returning status$$,
  array['pending']::text[], 'a seller can create a pending follow-up for a dealer lead'
);
select is(
  (select created_by from public.lead_followups where lead_id = 'f4111111-1111-4111-8111-111111111100'),
  'f4111111-1111-4111-8111-111111111111'::uuid, 'the creator is bound to the authenticated user'
);
select is(
  (select count(*) from public.lead_followups where dealer_id = 'f4111111-1111-4111-8111-111111111111'),
  1::bigint, 'a seller can read dealer follow-ups'
);
select throws_ok(
  $$insert into public.lead_followups (dealer_id, lead_id, followup_type, assigned_to, scheduled_at)
    values ('f4111111-1111-4111-8111-111111111111', 'f4222222-2222-4222-8222-222222222200', 'call', 'f4111111-1111-4111-8111-111111111111', '2026-11-10T15:00:00Z')$$,
  '42501', null, 'a seller cannot create a follow-up for another dealer lead'
);
select throws_ok(
  $$insert into public.lead_followups (dealer_id, lead_id, followup_type, assigned_to, scheduled_at)
    values ('f4111111-1111-4111-8111-111111111111', 'f4111111-1111-4111-8111-111111111100', 'call', 'f4222222-2222-4222-8222-222222222220', '2026-11-10T15:00:00Z')$$,
  '42501', null, 'a follow-up cannot be assigned outside its dealer'
);
select throws_ok(
  $$insert into public.lead_followups (dealer_id, lead_id, followup_type, assigned_to, scheduled_at)
    values ('f4111111-1111-4111-8111-111111111111', 'f4111111-1111-4111-8111-111111111100', 'call', 'f4111111-1111-4111-8111-111111111112', '2026-11-10T15:00:00Z')$$,
  '42501', null, 'a follow-up cannot be assigned to a non-CRM dealer role'
);
select throws_ok(
  $$insert into public.lead_followups (dealer_id, lead_id, followup_type, assigned_to, scheduled_at)
    values ('f4111111-1111-4111-8111-111111111111', 'f4111111-1111-4111-8111-111111111100', 'email', 'f4111111-1111-4111-8111-111111111111', '2026-11-10T15:00:00Z')$$,
  '23514', null, 'unsupported follow-up types are rejected'
);

select results_eq(
  $$update public.lead_followups set scheduled_at = '2026-11-11T15:00:00Z'
    where lead_id = 'f4111111-1111-4111-8111-111111111100' and status = 'pending'
    returning scheduled_at::text$$,
  array['2026-11-11 15:00:00+00']::text[], 'a pending follow-up can be rescheduled'
);
select results_eq(
  $$update public.lead_followups set status = 'completed'
    where lead_id = 'f4111111-1111-4111-8111-111111111100'
    returning status$$,
  array['completed']::text[], 'a pending follow-up can be completed'
);
select ok(
  (select completed_at is not null and cancelled_at is null from public.lead_followups where lead_id = 'f4111111-1111-4111-8111-111111111100'),
  'completion is timestamped'
);
select throws_ok(
  $$update public.lead_followups set status = 'pending'
    where lead_id = 'f4111111-1111-4111-8111-111111111100'$$,
  '42501', null, 'completed follow-ups cannot be reopened'
);
select throws_ok(
  $$update public.lead_followups set scheduled_at = '2026-11-12T15:00:00Z'
    where lead_id = 'f4111111-1111-4111-8111-111111111100'$$,
  '42501', null, 'completed follow-ups cannot be rescheduled'
);
select results_eq(
  $$insert into public.lead_followups (dealer_id, lead_id, followup_type, assigned_to, scheduled_at)
    values ('f4111111-1111-4111-8111-111111111111', 'f4111111-1111-4111-8111-111111111100', 'visit', 'f4111111-1111-4111-8111-111111111111', '2026-11-13T15:00:00Z')
    returning status$$,
  array['pending']::text[], 'a second follow-up can be created for the lead'
);
select results_eq(
  $$update public.lead_followups set status = 'cancelled'
    where lead_id = 'f4111111-1111-4111-8111-111111111100' and status = 'pending'
    returning status$$,
  array['cancelled']::text[], 'a pending follow-up can be cancelled'
);
select ok(
  (select cancelled_at is not null and completed_at is null from public.lead_followups where status = 'cancelled' and lead_id = 'f4111111-1111-4111-8111-111111111100'),
  'cancellation is timestamped'
);

insert into public.lead_followups (dealer_id, lead_id, followup_type, assigned_to, scheduled_at)
  values ('f4111111-1111-4111-8111-111111111111', 'f4111111-1111-4111-8111-111111111100', 'task', 'f4111111-1111-4111-8111-111111111111', '2026-11-14T15:00:00Z');
update public.leads
set archived_at = now(), archived_by = 'f4111111-1111-4111-8111-111111111111'
where id = 'f4111111-1111-4111-8111-111111111100';
select throws_ok(
  $$update public.lead_followups set status = 'completed'
    where lead_id = 'f4111111-1111-4111-8111-111111111100' and status = 'pending'$$,
  '42501', null, 'follow-ups for archived leads cannot be changed'
);

select set_config('request.jwt.claim.sub', 'f4222222-2222-4222-8222-222222222220', true);
select is(
  (select count(*) from public.lead_followups where dealer_id = 'f4111111-1111-4111-8111-111111111111'),
  0::bigint, 'a seller cannot read another dealer follow-ups'
);

select set_config('request.jwt.claim.sub', 'f4111111-1111-4111-8111-111111111112', true);
select is(
  (select count(*) from public.lead_followups where dealer_id = 'f4111111-1111-4111-8111-111111111111'),
  0::bigint, 'non-CRM dealer roles cannot read follow-ups'
);
select throws_ok(
  $$insert into public.lead_followups (dealer_id, lead_id, followup_type, assigned_to, scheduled_at)
    values ('f4111111-1111-4111-8111-111111111111', 'f4111111-1111-4111-8111-111111111100', 'task', 'f4111111-1111-4111-8111-111111111111', '2026-11-14T15:00:00Z')$$,
  '42501', null, 'non-CRM dealer roles cannot create follow-ups'
);

set local role anon;
select throws_ok($$select * from public.lead_followups$$, '42501', null, 'anonymous users cannot read follow-ups');
select is(
  has_table_privilege('authenticated', 'public.lead_followups', 'DELETE'),
  false, 'authenticated users cannot physically delete follow-ups'
);

select * from finish();
rollback;
