create extension if not exists pgtap with schema extensions;

begin;
select plan(9);

insert into public.dealers (id, name, slug, status, plan) values
  ('c3700000-0000-4000-8000-000000000001', 'CRM access A', 'crm-access-a', 'active', 'pro'),
  ('c3700000-0000-4000-8000-000000000002', 'CRM access B', 'crm-access-b', 'active', 'pro'),
  ('c3700000-0000-4000-8000-000000000003', 'CRM access starter', 'crm-access-starter', 'active', 'starter');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'c3710000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'crm-access-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CRM Access Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c3710000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'crm-access-other@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CRM Access Other"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c3710000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'crm-access-starter@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CRM Access Starter"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c3710000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'crm-access-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CRM Access Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c3710000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'crm-access-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"CRM Access Viewer"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c3700000-0000-4000-8000-000000000001', role = 'sales'
where id = 'c3710000-0000-4000-8000-000000000001';
update public.profiles set dealer_id = 'c3700000-0000-4000-8000-000000000002', role = 'sales'
where id = 'c3710000-0000-4000-8000-000000000002';
update public.profiles set dealer_id = 'c3700000-0000-4000-8000-000000000003', role = 'sales'
where id = 'c3710000-0000-4000-8000-000000000003';
update public.profiles set dealer_id = 'c3700000-0000-4000-8000-000000000001', role = 'finance'
where id = 'c3710000-0000-4000-8000-000000000004';
update public.profiles set dealer_id = 'c3700000-0000-4000-8000-000000000001', role = 'viewer'
where id = 'c3710000-0000-4000-8000-000000000005';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.notifications (id, dealer_id, type, title, body, app, dedupe_key) values
  ('c3720000-0000-4000-8000-000000000001', 'c3700000-0000-4000-8000-000000000001', 'crm-agreement-due', 'CRM A', 'original body', 'crm', 'crm-a'),
  ('c3720000-0000-4000-8000-000000000002', 'c3700000-0000-4000-8000-000000000002', 'crm-agreement-due', 'CRM B', 'other dealer', 'crm', 'crm-b'),
  ('c3720000-0000-4000-8000-000000000003', 'c3700000-0000-4000-8000-000000000001', 'cxc_overdue', 'ERP A', 'owner only', 'erp', 'erp-a'),
  ('c3720000-0000-4000-8000-000000000004', 'c3700000-0000-4000-8000-000000000003', 'crm-agreement-due', 'CRM starter', 'plan gated', 'crm', 'crm-starter');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'c3710000-0000-4000-8000-000000000001', true);

select results_eq(
  $$select title from public.notifications where id = 'c3720000-0000-4000-8000-000000000001'$$,
  array['CRM A']::text[],
  'sales con plan pro lee notificaciones CRM de su dealer'
);
select is_empty(
  $$select id from public.notifications where dealer_id = 'c3700000-0000-4000-8000-000000000002'$$,
  'sales no lee notificaciones de otro dealer'
);
select is_empty(
  $$select id from public.notifications where app = 'erp'$$,
  'sales no lee notificaciones ERP'
);
select results_eq(
  $$update public.notifications set read_at = '2026-11-21T00:00:00Z' where id = 'c3720000-0000-4000-8000-000000000001' returning read_at::text$$,
  array['2026-11-21 00:00:00+00']::text[],
  'sales puede marcar como leída una notificación CRM'
);
select throws_ok(
  $$update public.notifications set body = 'modified' where id = 'c3720000-0000-4000-8000-000000000001'$$,
  '42501', null,
  'sales no puede editar el cuerpo'
);
select throws_ok(
  $$update public.notifications set title = 'modified' where id = 'c3720000-0000-4000-8000-000000000001'$$,
  '42501', null,
  'sales no puede editar el título'
);

select set_config('request.jwt.claim.sub', 'c3710000-0000-4000-8000-000000000003', true);
select is_empty(
  $$select id from public.notifications where app = 'crm'$$,
  'sales sin plan pro no ve notificaciones CRM'
);
select set_config('request.jwt.claim.sub', 'c3710000-0000-4000-8000-000000000004', true);
select is_empty(
  $$select id from public.notifications where app = 'crm'$$,
  'finance no ve notificaciones CRM'
);
select set_config('request.jwt.claim.sub', 'c3710000-0000-4000-8000-000000000005', true);
select is_empty(
  $$select id from public.notifications where app = 'crm'$$,
  'viewer no ve notificaciones CRM'
);

select * from finish();
rollback;
