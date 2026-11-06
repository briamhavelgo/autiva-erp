create extension if not exists pgtap with schema extensions;

begin;
select plan(18);
select has_table('public', 'lead_activities', 'lead activity history exists');

insert into public.dealers (id, name, slug, status, plan) values
  ('f1111111-1111-4111-8111-111111111111', 'CRM Activity A', 'crm-activity-a', 'active', 'pro'),
  ('f2222222-2222-4222-8222-222222222222', 'CRM Activity B', 'crm-activity-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f1111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'crm-activity-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Seller A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f1111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'crm-activity-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Seller B"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f1111111-1111-4111-8111-111111111112', 'authenticated', 'authenticated', 'crm-activity-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Finance User"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f2222222-2222-4222-8222-222222222220', 'authenticated', 'authenticated', 'crm-activity-other@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Seller Other Dealer"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f1111111-1111-4111-8111-111111111111', role = 'sales'
where id in ('f1111111-1111-4111-8111-111111111110', 'f1111111-1111-4111-8111-111111111111');
update public.profiles set dealer_id = 'f1111111-1111-4111-8111-111111111111', role = 'finance'
where id = 'f1111111-1111-4111-8111-111111111112';
update public.profiles set dealer_id = 'f2222222-2222-4222-8222-222222222222', role = 'sales'
where id = 'f2222222-2222-4222-8222-222222222220';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.leads (id, dealer_id, name, assigned_to)
values ('f1111111-1111-4111-8111-111111111100', 'f1111111-1111-4111-8111-111111111111', 'Activity Lead', null);

set local role anon;
select throws_ok(
  $$select * from public.lead_activities$$,
  '42501', null, 'anonymous users cannot read activity'
);
select throws_ok(
  $$insert into public.lead_activities (dealer_id, lead_id, activity_type, note)
    values ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-111111111100', 'note', 'Anon')$$,
  '42501', null, 'anonymous users cannot add notes'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f1111111-1111-4111-8111-111111111110', true);
select results_eq(
  $$insert into public.lead_activities (dealer_id, lead_id, activity_type, note)
    values ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-111111111100', 'note', 'Primera llamada')
    returning note$$,
  array['Primera llamada']::text[],
  'seller A can add a note to the dealer lead'
);
select results_eq(
  $$update public.leads set stage = 'contacted', assigned_to = 'f1111111-1111-4111-8111-111111111111'
    where id = 'f1111111-1111-4111-8111-111111111100' returning stage::text$$,
  array['contacted']::text[],
  'seller A can change lead stage and assignee'
);
select is(
  (select count(*) from public.lead_activities where lead_id = 'f1111111-1111-4111-8111-111111111100'),
  3::bigint, 'stage and assignee changes are recorded atomically with the note'
);
select is(
  (select actor_id from public.lead_activities where lead_id = 'f1111111-1111-4111-8111-111111111100' and activity_type = 'note'),
  'f1111111-1111-4111-8111-111111111110'::uuid, 'note author is the authenticated seller'
);
select is(
  (select count(*) from public.lead_activities where lead_id = 'f1111111-1111-4111-8111-111111111100' and activity_type in ('stage_changed', 'assignment_changed') and actor_id = 'f1111111-1111-4111-8111-111111111110' and created_at is not null),
  2::bigint, 'triggered activities keep author and timestamp'
);

select set_config('request.jwt.claim.sub', 'f1111111-1111-4111-8111-111111111111', true);
select is(
  (select count(*) from public.lead_activities where lead_id = 'f1111111-1111-4111-8111-111111111100' and activity_type = 'note' and actor_id = 'f1111111-1111-4111-8111-111111111110'),
  1::bigint, 'seller B can read seller A note in the same dealer'
);
select is(
  (select count(*) from public.lead_activities where lead_id = 'f1111111-1111-4111-8111-111111111100' and activity_type in ('stage_changed', 'assignment_changed') and actor_id = 'f1111111-1111-4111-8111-111111111110'),
  2::bigint, 'seller B can read stage and assignee changes made by seller A'
);
select results_eq(
  $$insert into public.lead_activities (dealer_id, lead_id, activity_type, note)
    values ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-111111111100', 'note', 'Seguimiento de vendedor B')
    returning note$$,
  array['Seguimiento de vendedor B']::text[],
  'seller B can add a note to a colleague lead'
);
select throws_ok(
  $$update public.lead_activities set note = 'edited' where lead_id = 'f1111111-1111-4111-8111-111111111100'$$,
  '42501', null, 'activity cannot be updated'
);
select throws_ok(
  $$delete from public.lead_activities where lead_id = 'f1111111-1111-4111-8111-111111111100'$$,
  '42501', null, 'activity cannot be deleted'
);

select set_config('request.jwt.claim.sub', 'f2222222-2222-4222-8222-222222222220', true);
select is(
  (select count(*) from public.lead_activities where lead_id = 'f1111111-1111-4111-8111-111111111100'),
  0::bigint, 'another dealer cannot read activity'
);
select throws_ok(
  $$update public.lead_activities set note = 'cross-dealer edit' where lead_id = 'f1111111-1111-4111-8111-111111111100'$$,
  '42501', null, 'another dealer cannot edit activity'
);

select set_config('request.jwt.claim.sub', 'f1111111-1111-4111-8111-111111111112', true);
select is(
  (select count(*) from public.lead_activities where lead_id = 'f1111111-1111-4111-8111-111111111100'),
  0::bigint, 'non-CRM role cannot read activity'
);
select throws_ok(
  $$insert into public.lead_activities (dealer_id, lead_id, activity_type, note)
    values ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-111111111100', 'note', 'No CRM access')$$,
  '42501', null, 'non-CRM role cannot add notes'
);

select set_config('request.jwt.claim.sub', 'f1111111-1111-4111-8111-111111111110', true);
select throws_ok(
  $$insert into public.lead_activities (dealer_id, lead_id, activity_type, note)
    values ('f1111111-1111-4111-8111-111111111111', 'f1111111-1111-4111-8111-111111111100', 'stage_changed', null)$$,
  '42501', null, 'users cannot forge trigger-generated activity'
);

select * from finish();
rollback;
