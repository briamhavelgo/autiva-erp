create extension if not exists pgtap with schema extensions;

begin;
select plan(19);

insert into public.dealers (id, name, slug, status)
values
  ('f8444444-4444-4444-8444-444444444441', 'Fee policy A', 'fee-policy-a', 'active'),
  ('f8444444-4444-4444-8444-444444444442', 'Fee policy B', 'fee-policy-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f8444444-4444-4444-8444-444444444451', 'authenticated', 'authenticated', 'fee-owner-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Fee Owner A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f8444444-4444-4444-8444-444444444452', 'authenticated', 'authenticated', 'fee-manager-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Fee Manager A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f8444444-4444-4444-8444-444444444453', 'authenticated', 'authenticated', 'fee-owner-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Fee Owner B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f8444444-4444-4444-8444-444444444441', role = 'owner'
where id = 'f8444444-4444-4444-8444-444444444451';
update public.profiles set dealer_id = 'f8444444-4444-4444-8444-444444444441', role = 'manager'
where id = 'f8444444-4444-4444-8444-444444444452';
update public.profiles set dealer_id = 'f8444444-4444-4444-8444-444444444442', role = 'owner'
where id = 'f8444444-4444-4444-8444-444444444453';
select set_config('autiva.bypass_profile_trigger', 'false', true);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.dealer_sale_fee_policy_versions'::regclass),
  'fee policy versions have RLS enabled'
);
select ok(has_table_privilege('authenticated', 'public.dealer_sale_fee_policy_versions', 'select'), 'authenticated can read through tenant RLS');
select ok(not has_table_privilege('authenticated', 'public.dealer_sale_fee_policy_versions', 'insert'), 'authenticated cannot insert policy versions directly');
select ok(not has_table_privilege('authenticated', 'public.dealer_sale_fee_policy_versions', 'update'), 'authenticated cannot mutate policy versions directly');
select ok(not has_table_privilege('authenticated', 'public.dealer_sale_fee_policy_versions', 'delete'), 'authenticated cannot delete policy versions directly');
select ok(not has_table_privilege('anon', 'public.dealer_sale_fee_policy_versions', 'select'), 'anonymous users cannot read policy versions');
select ok(has_function_privilege('service_role', 'public.create_dealer_sale_fee_policy_draft(uuid, uuid, jsonb, date, date)', 'execute'), 'server role can create draft versions');
select ok(not has_function_privilege('authenticated', 'public.create_dealer_sale_fee_policy_draft(uuid, uuid, jsonb, date, date)', 'execute'), 'authenticated cannot call the server-only draft writer');
select ok(
  has_function_privilege('service_role', 'public.activate_dealer_sale_fee_policy(uuid,uuid,uuid,text,text,date,text,text)', 'execute'),
  'server role can activate policy versions'
);
select ok(
  not has_function_privilege('authenticated', 'public.activate_dealer_sale_fee_policy(uuid,uuid,uuid,text,text,date,text,text)', 'execute'),
  'authenticated cannot call the server-only activation RPC'
);

set local role service_role;
select set_config('request.jwt.claim.role', 'service_role', true);
select is(
  (public.create_dealer_sale_fee_policy_draft(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444451',
    '{"schema_version":1,"origin_rules":[]}'::jsonb,
    '2027-01-01',
    '2027-12-31'
  )->>'version')::integer,
  1,
  'first version is assigned atomically per dealer'
);
select is(
  (public.create_dealer_sale_fee_policy_draft(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444451',
    '{"schema_version":1,"origin_rules":[]}'::jsonb,
    null,
    null
  )->>'version')::integer,
  2,
  'each saved draft receives a new immutable version number'
);
select is(
  (public.create_dealer_sale_fee_policy_draft(
    'f8444444-4444-4444-8444-444444444442',
    'f8444444-4444-4444-8444-444444444453',
    '{"schema_version":1,"origin_rules":[]}'::jsonb,
    null,
    null
  )->>'version')::integer,
  1,
  'version numbering is isolated per dealer'
);
select throws_ok(
  $$select public.create_dealer_sale_fee_policy_draft(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444452',
    '{"schema_version":1,"origin_rules":[]}'::jsonb,
    null,
    null
  )$$,
  '42501',
  null,
  'non-owner cannot create a tenant policy draft'
);
reset role;
select throws_ok(
  $$insert into public.dealer_sale_fee_policy_versions (dealer_id, version, status, rules, created_by)
    values ('f8444444-4444-4444-8444-444444444441', 99, 'active', '{"schema_version":1}', 'f8444444-4444-4444-8444-444444444451')$$,
  '23514',
  null,
  'database rejects an active version without the activation evidence metadata'
);

set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', 'f8444444-4444-4444-8444-444444444451', true);
select is((select count(*) from public.dealer_sale_fee_policy_versions), 2::bigint, 'dealer A owner sees only its two drafts');
select throws_ok(
  $$insert into public.dealer_sale_fee_policy_versions (dealer_id, version, rules, created_by)
    values ('f8444444-4444-4444-8444-444444444441', 99, '{"schema_version":1}', 'f8444444-4444-4444-8444-444444444451')$$,
  '42501',
  null,
  'dealer owner cannot bypass the server-only draft writer'
);

select set_config('request.jwt.claim.sub', 'f8444444-4444-4444-8444-444444444453', true);
select is((select count(*) from public.dealer_sale_fee_policy_versions), 1::bigint, 'dealer B owner cannot see dealer A drafts');

select set_config('request.jwt.claim.sub', 'f8444444-4444-4444-8444-444444444452', true);
select is((select count(*) from public.dealer_sale_fee_policy_versions), 0::bigint, 'manager cannot read restricted fiscal policy drafts');

reset role;
select * from finish();
rollback;
