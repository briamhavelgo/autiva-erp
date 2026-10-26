create extension if not exists pgtap with schema extensions;

begin;
select plan(13);

insert into public.dealers (id, name, slug, status)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'Claims test A', 'claims-test-a', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000002', 'Claims test B', 'claims-test-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000010', 'authenticated', 'authenticated', 'claims-owner-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Claims Owner A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000011', 'authenticated', 'authenticated', 'claims-viewer-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Claims Viewer A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000012', 'authenticated', 'authenticated', 'claims-service-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Claims Service A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000013', 'authenticated', 'authenticated', 'claims-owner-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Claims Owner B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', role = 'owner'
where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000010';
update public.profiles set dealer_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', role = 'viewer'
where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000011';
update public.profiles set dealer_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', role = 'service'
where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000012';
update public.profiles set dealer_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002', role = 'owner'
where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000013';

insert into public.customers (id, dealer_id, full_name)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000020', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'Cliente reclamo A'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000021', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002', 'Cliente reclamo B');

insert into public.post_sale_claims (id, dealer_id, customer_id, category, status, description)
values (
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000030',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000020',
  'warranty', 'open', 'Reclamo inicial de garantía'
);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.post_sale_claims'::regclass),
  'post_sale_claims has RLS'
);
select ok(
  has_table_privilege('authenticated', 'public.post_sale_claims', 'select'),
  'authenticated can read claims through tenant RLS'
);
select ok(
  not has_table_privilege('anon', 'public.post_sale_claims', 'select'),
  'anonymous users cannot read claims'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000010', true);

select is(
  (select count(*) from public.post_sale_claims),
  1::bigint,
  'owner A sees its dealer claims'
);
select throws_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, category, status, description)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000021', 'service', 'open', 'Intento cruzado')$$,
  '42501', null, 'owner A cannot insert a claim for another dealer'
);
delete from public.post_sale_claims where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000030';
select is(
  (select count(*) from public.post_sale_claims where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000030'),
  1::bigint,
  'claims cannot be deleted'
);

select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000011', true);
select is(
  (select count(*) from public.post_sale_claims),
  1::bigint,
  'viewer A can read its dealer claims'
);
select throws_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, category, status, description)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020', 'service', 'open', 'Viewer intent')$$,
  '42501', null, 'viewer cannot insert claims'
);
update public.post_sale_claims set resolution = 'viewer' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000030';
select is(
  (select resolution from public.post_sale_claims where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000030'),
  null::text,
  'viewer cannot update claims'
);

select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000012', true);
insert into public.post_sale_claims (dealer_id, customer_id, category, status, description)
values (
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
  'aaaaaaaa-aaaa-4aaa-8aaa-000000000020',
  'service', 'open', 'Reclamo de servicio'
);
select is(
  (select count(*) from public.post_sale_claims),
  2::bigint,
  'service can insert a claim'
);
update public.post_sale_claims set status = 'in_review'
where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000030';
select is(
  (select status from public.post_sale_claims where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000030'),
  'in_review',
  'service can update the claim status'
);

select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000013', true);
select is(
  (select count(*) from public.post_sale_claims),
  0::bigint,
  'owner B cannot see dealer A claims'
);

reset role;
select throws_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, category, status, description)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020', 'warranty', 'invalid', 'Estado inválido')$$,
  '23514', null, 'status check rejects unknown values'
);

select * from finish();
rollback;
