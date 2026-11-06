create extension if not exists pgtap with schema extensions;

begin;
select plan(29);

select has_table('public', 'dealer_lead_stages', 'dealer pipeline stages table exists');
select col_type_is('public', 'leads', 'stage', 'text', 'lead stage keys are text');
select col_type_is('public', 'lead_activities', 'old_stage', 'text', 'history stage keys are text');
select has_column('public', 'lead_activities', 'reason', 'stage history can keep a loss reason');

insert into public.dealers (id, name, slug, status, plan) values
  ('f3111111-1111-4111-8111-111111111111', 'Pipeline A', 'pipeline-a', 'active', 'pro'),
  ('f3222222-2222-4222-8222-222222222222', 'Pipeline B', 'pipeline-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f3111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'crm-pipeline-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Pipeline Manager"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f3111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', 'crm-pipeline-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Pipeline Seller"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f3111111-1111-4111-8111-111111111112', 'authenticated', 'authenticated', 'crm-pipeline-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Pipeline Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f3222222-2222-4222-8222-222222222220', 'authenticated', 'authenticated', 'crm-pipeline-other@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Other Dealer Seller"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f3111111-1111-4111-8111-111111111111', role = 'manager'
where id = 'f3111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'f3111111-1111-4111-8111-111111111111', role = 'sales'
where id = 'f3111111-1111-4111-8111-111111111111';
update public.profiles set dealer_id = 'f3111111-1111-4111-8111-111111111111', role = 'finance'
where id = 'f3111111-1111-4111-8111-111111111112';
update public.profiles set dealer_id = 'f3222222-2222-4222-8222-222222222222', role = 'sales'
where id = 'f3222222-2222-4222-8222-222222222220';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.leads (id, dealer_id, name)
values ('f3111111-1111-4111-8111-111111111100', 'f3111111-1111-4111-8111-111111111111', 'Pipeline Lead');

select is(
  (select count(*) from public.dealer_lead_stages where dealer_id = 'f3111111-1111-4111-8111-111111111111'),
  7::bigint, 'a dealer receives the seven default stages'
);
select results_eq(
  $$select stage_key || ':' || category from public.dealer_lead_stages
    where dealer_id = 'f3111111-1111-4111-8111-111111111111' order by sort_order$$,
  array['new:open', 'contacted:open', 'qualified:open', 'proposal:open', 'negotiation:open', 'won:won', 'lost:lost']::text[],
  'default stage keys and outcome categories remain stable'
);
insert into public.dealers (id, name, slug, status)
values ('f3333333-3333-4333-8333-333333333333', 'New Pipeline Dealer', 'pipeline-new', 'active');
select is(
  (select count(*) from public.dealer_lead_stages where dealer_id = 'f3333333-3333-4333-8333-333333333333'),
  7::bigint, 'new dealers are seeded with the default stages'
);

set local role anon;
select throws_ok(
  $$select * from public.dealer_lead_stages$$,
  '42501', null, 'anonymous users cannot read pipeline stages'
);
select throws_ok(
  $$insert into public.dealer_lead_stages (dealer_id, stage_key, label, category, sort_order)
    values ('f3111111-1111-4111-8111-111111111111', 'anon-stage', 'Anon', 'open', 80)$$,
  '42501', null, 'anonymous users cannot add pipeline stages'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f3111111-1111-4111-8111-111111111110', true);
select is(
  (select count(*) from public.dealer_lead_stages where dealer_id = 'f3111111-1111-4111-8111-111111111111'),
  7::bigint, 'a manager can read the dealer pipeline'
);
select results_eq(
  $$insert into public.dealer_lead_stages (dealer_id, stage_key, label, category, sort_order)
    values ('f3111111-1111-4111-8111-111111111111', 'custom-test', 'Prueba', 'open', 80)
    returning stage_key$$,
  array['custom-test']::text[], 'a manager can add a custom stage'
);
select results_eq(
  $$update public.dealer_lead_stages set label = 'Prueba de manejo', sort_order = 81
    where dealer_id = 'f3111111-1111-4111-8111-111111111111' and stage_key = 'custom-test'
    returning label || ':' || sort_order$$,
  array['Prueba de manejo:81']::text[], 'a manager can rename and reorder a stage'
);
select throws_ok(
  $$update public.dealer_lead_stages set category = 'won'
    where dealer_id = 'f3111111-1111-4111-8111-111111111111' and stage_key = 'custom-test'$$,
  '42501', null, 'the stage outcome category is immutable'
);
select results_eq(
  $$insert into public.leads (dealer_id, name, stage)
    values ('f3111111-1111-4111-8111-111111111111', 'Custom Stage Lead', 'custom-test')
    returning stage$$,
  array['custom-test']::text[], 'a lead can use a dealer custom stage'
);
select throws_ok(
  $$delete from public.dealer_lead_stages
    where dealer_id = 'f3111111-1111-4111-8111-111111111111' and stage_key = 'custom-test'$$,
  '23503', null, 'a stage with leads cannot be deleted'
);
select results_eq(
  $$insert into public.dealer_lead_stages (dealer_id, stage_key, label, category, sort_order)
    values ('f3111111-1111-4111-8111-111111111111', 'custom-empty', 'Etapa vacía', 'open', 90)
    returning stage_key$$,
  array['custom-empty']::text[], 'manager can create an unused custom stage'
);
select results_eq(
  $$delete from public.dealer_lead_stages
    where dealer_id = 'f3111111-1111-4111-8111-111111111111' and stage_key = 'custom-empty'
    returning stage_key$$,
  array['custom-empty']::text[], 'an unused custom stage can be deleted'
);

select set_config('request.jwt.claim.sub', 'f3111111-1111-4111-8111-111111111111', true);
select throws_ok(
  $$insert into public.dealer_lead_stages (dealer_id, stage_key, label, category, sort_order)
    values ('f3111111-1111-4111-8111-111111111111', 'sales-stage', 'No permitida', 'open', 90)$$,
  '42501', null, 'sales users cannot configure stages'
);
with changed as (
  update public.dealer_lead_stages set label = 'No permitida'
  where dealer_id = 'f3111111-1111-4111-8111-111111111111' and stage_key = 'new'
  returning stage_key
)
select is(
  (select count(*) from changed),
  0::bigint, 'sales users cannot edit stage configuration'
);
with deleted as (
  delete from public.dealer_lead_stages
  where dealer_id = 'f3111111-1111-4111-8111-111111111111' and stage_key = 'proposal'
  returning stage_key
)
select is(
  (select count(*) from deleted),
  0::bigint, 'sales users cannot delete stages'
);
select is(
  (select count(*) from public.dealer_lead_stages where dealer_id = 'f3222222-2222-4222-8222-222222222222'),
  0::bigint, 'a seller cannot read another dealer pipeline'
);
select throws_ok(
  $$update public.leads set stage = 'lost' where id = 'f3111111-1111-4111-8111-111111111100'$$,
  '23514', null, 'moving a lead to lost requires a reason'
);
select results_eq(
  $$update public.leads set stage = 'lost', lost_reason = 'Compró en otro concesionario'
    where id = 'f3111111-1111-4111-8111-111111111100' returning stage$$,
  array['lost']::text[], 'a seller can mark a lead lost with a reason'
);
select is(
  (select reason from public.lead_activities where lead_id = 'f3111111-1111-4111-8111-111111111100' and new_stage = 'lost'),
  'Compró en otro concesionario', 'the loss reason is kept in append-only stage history'
);
select results_eq(
  $$update public.leads set stage = 'won' where id = 'f3111111-1111-4111-8111-111111111100' returning stage$$,
  array['won']::text[], 'a lead can be moved from lost to won'
);
select ok(
  (select won_at is not null and lost_reason is null from public.leads where id = 'f3111111-1111-4111-8111-111111111100'),
  'a won lead has a win timestamp and no active loss reason'
);
select results_eq(
  $$update public.leads set stage = 'contacted' where id = 'f3111111-1111-4111-8111-111111111100' returning stage$$,
  array['contacted']::text[], 'a won lead can be reopened to an open stage'
);
select ok(
  (select won_at is null and lost_reason is null from public.leads where id = 'f3111111-1111-4111-8111-111111111100'),
  'reopening clears the current outcome fields'
);

select set_config('request.jwt.claim.sub', 'f3111111-1111-4111-8111-111111111112', true);
select is(
  (select count(*) from public.dealer_lead_stages where dealer_id = 'f3111111-1111-4111-8111-111111111111'),
  8::bigint, 'tenant members can read stage labels without CRM write permission'
);

select * from finish();
rollback;
