create extension if not exists pgtap with schema extensions;

begin;
select plan(15);

insert into public.dealers (id, name, slug, status, plan) values
  ('e1111111-1111-4111-8111-111111111111', 'CRM Archive', 'crm-archive', 'active', 'pro'),
  ('e2222222-2222-4222-8222-222222222222', 'CRM Other', 'crm-other', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'e1111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'crm-archive-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CRM Seller"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e1111111-1111-4111-8111-111111111114', 'authenticated', 'authenticated', 'crm-archive-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CRM Manager"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e1111111-1111-4111-8111-111111111112', 'authenticated', 'authenticated', 'crm-archive-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CRM Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e1111111-1111-4111-8111-111111111113', 'authenticated', 'authenticated', 'crm-archive-inactive@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CRM Inactive"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e2222222-2222-4222-8222-222222222220', 'authenticated', 'authenticated', 'crm-other-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Other Dealer Seller"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'e1111111-1111-4111-8111-111111111111', role = 'sales'
where id = 'e1111111-1111-4111-8111-111111111110';
update public.profiles
set dealer_id = 'e1111111-1111-4111-8111-111111111111', role = 'manager'
where id = 'e1111111-1111-4111-8111-111111111114';
update public.profiles
set dealer_id = 'e1111111-1111-4111-8111-111111111111', role = 'finance'
where id = 'e1111111-1111-4111-8111-111111111112';
update public.profiles
set dealer_id = 'e1111111-1111-4111-8111-111111111111', role = 'sales', is_active = false
where id = 'e1111111-1111-4111-8111-111111111113';
update public.profiles
set dealer_id = 'e2222222-2222-4222-8222-222222222222', role = 'sales'
where id = 'e2222222-2222-4222-8222-222222222220';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.leads (id, dealer_id, name, phone, email, assigned_to)
values (
  'e1111111-1111-4111-8111-111111111120',
  'e1111111-1111-4111-8111-111111111111',
  'CRM Archive Lead', '+1 (809) 555-0123', ' SALES@Example.COM ',
  'e1111111-1111-4111-8111-111111111110'
);

select has_column('public', 'leads', 'archived_at', 'leads stores archive timestamp');
select has_column('public', 'leads', 'archived_by', 'leads stores archive actor');
select has_column('public', 'leads', 'phone_normalized', 'leads stores normalized phone for duplicate checks');
select has_column('public', 'leads', 'email_normalized', 'leads stores normalized email for duplicate checks');
select is(
  (select phone_normalized from public.leads where id = 'e1111111-1111-4111-8111-111111111120'),
  '18095550123'::text, 'phone normalization strips punctuation'
);
select is(
  (select email_normalized from public.leads where id = 'e1111111-1111-4111-8111-111111111120'),
  'sales@example.com'::text, 'email normalization trims spaces and lowercases'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'e1111111-1111-4111-8111-111111111110', true);
with changed as (
  update public.leads set assigned_to = 'e1111111-1111-4111-8111-111111111114'
  where id = 'e1111111-1111-4111-8111-111111111120'
  returning id
)
select is((select count(*) from changed), 1::bigint, 'lead can be assigned to another active CRM user in same dealer');

update public.leads
set archived_at = now(), archived_by = 'e1111111-1111-4111-8111-111111111114'
where id = 'e1111111-1111-4111-8111-111111111120';
select isnt(
  (select archived_at from public.leads where id = 'e1111111-1111-4111-8111-111111111120'),
  null::timestamptz, 'archive records a timestamp'
);
select is(
  (select archived_by from public.leads where id = 'e1111111-1111-4111-8111-111111111120'),
  'e1111111-1111-4111-8111-111111111110'::uuid, 'archive actor is fixed to the authenticated user'
);
update public.leads
set archived_at = null, archived_by = 'e1111111-1111-4111-8111-111111111114'
where id = 'e1111111-1111-4111-8111-111111111120';
select is(
  (select archived_at from public.leads where id = 'e1111111-1111-4111-8111-111111111120'),
  null::timestamptz, 'restoring clears the archive timestamp'
);
select is(
  (select archived_by from public.leads where id = 'e1111111-1111-4111-8111-111111111120'),
  null::uuid, 'restoring clears the archive actor'
);

select throws_ok(
  $$update public.leads set assigned_to = 'e2222222-2222-4222-8222-222222222220' where id = 'e1111111-1111-4111-8111-111111111120'$$,
  '23514', null, 'cannot assign a lead to a different dealer'
);
select throws_ok(
  $$update public.leads set assigned_to = 'e1111111-1111-4111-8111-111111111112' where id = 'e1111111-1111-4111-8111-111111111120'$$,
  '23514', null, 'cannot assign a lead to a non-CRM role'
);
select throws_ok(
  $$update public.leads set assigned_to = 'e1111111-1111-4111-8111-111111111113' where id = 'e1111111-1111-4111-8111-111111111120'$$,
  '23514', null, 'cannot assign a lead to an inactive user'
);
select throws_ok(
  $$delete from public.leads where id = 'e1111111-1111-4111-8111-111111111120'$$,
  '42501', null, 'authenticated users cannot physically delete leads'
);

select * from finish();
rollback;
