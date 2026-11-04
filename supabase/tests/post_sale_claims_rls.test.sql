create extension if not exists pgtap with schema extensions;

begin;
select plan(28);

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

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000022', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'CLAIM-A', 'CLAIM-VIN-A', 'Test', 'A'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000023', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002', 'CLAIM-B', 'CLAIM-VIN-B', 'Test', 'B');

insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id)
values
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000024', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'CLAIM-A', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000022'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000025', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002', 'CLAIM-B', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000021', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000023'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-000000000026', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'CLAIM-BAD-VEHICLE', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000023');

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
select ok(
  (select count(*) = 2
    from pg_proc p
    where p.oid in (
      'public.enforce_post_sale_claim_relationships()'::regprocedure,
      'public.enforce_claimed_sale_order_relationships()'::regprocedure
    )
      and p.prosecdef
      and exists (select 1 from unnest(p.proconfig) setting where setting like 'search_path=%')),
  'claim relationship guards use fixed-path security definers'
);
select ok(
  not has_function_privilege('anon', 'public.enforce_post_sale_claim_relationships()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.enforce_post_sale_claim_relationships()', 'EXECUTE')
  and not has_function_privilege('service_role', 'public.enforce_post_sale_claim_relationships()', 'EXECUTE')
  and not has_function_privilege('anon', 'public.enforce_claimed_sale_order_relationships()', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.enforce_claimed_sale_order_relationships()', 'EXECUTE')
  and not has_function_privilege('service_role', 'public.enforce_claimed_sale_order_relationships()', 'EXECUTE'),
  'claim relationship guards cannot be called directly through the API'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000010', true);

select throws_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, category, status, description)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000021', 'service', 'open', 'Cliente de otro dealer')$$,
  '23514', null, 'direct insert rejects a customer from another dealer'
);
select throws_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, vehicle_id, category, status, description)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000023', 'service', 'open', 'Vehículo de otro dealer')$$,
  '23514', null, 'direct insert rejects a vehicle from another dealer'
);
select throws_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, sale_order_id, category, status, description)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000025', 'service', 'open', 'Orden de otro dealer')$$,
  '23514', null, 'direct insert rejects an order from another dealer'
);
select throws_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, sale_order_id, category, status, description)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000026', 'service', 'open', 'Orden con vehículo de otro dealer')$$,
  '23514', null, 'direct insert rejects an order linked to another dealer vehicle'
);
select throws_ok(
  $$update public.post_sale_claims set customer_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000021' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000030'$$,
  '23514', null, 'direct update rejects a customer from another dealer'
);
select throws_ok(
  $$update public.post_sale_claims set vehicle_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000023' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000030'$$,
  '23514', null, 'direct update rejects a vehicle from another dealer'
);
select throws_ok(
  $$update public.post_sale_claims set sale_order_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000025' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000030'$$,
  '23514', null, 'direct update rejects an order from another dealer'
);
select throws_ok(
  $$update public.post_sale_claims set sale_order_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000026' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000030'$$,
  '23514', null, 'direct update rejects an order linked to another dealer vehicle'
);
select lives_ok(
  $$insert into public.post_sale_claims (dealer_id, customer_id, vehicle_id, sale_order_id, category, status, description)
    values ('aaaaaaaa-aaaa-4aaa-8aaa-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000022', 'aaaaaaaa-aaaa-4aaa-8aaa-000000000024', 'service', 'open', 'Vínculos del mismo dealer')$$,
  'direct insert accepts valid same-dealer relationships'
);
select throws_ok(
  $$update public.sale_orders set customer_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000021' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000024'$$,
  '23514', null, 'order update cannot change the customer of a linked claim'
);
select throws_ok(
  $$update public.sale_orders set vehicle_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000023' where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000024'$$,
  '23514', null, 'order update cannot change a linked claim to another dealer vehicle'
);
select lives_ok(
  $$delete from public.sale_orders where id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000024'$$,
  'deleting an order nulls the optional claim reference'
);
select is(
  (select sale_order_id from public.post_sale_claims where customer_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000020' and vehicle_id = 'aaaaaaaa-aaaa-4aaa-8aaa-000000000022' limit 1),
  null::uuid,
  'claim preserves its same-dealer vehicle after order deletion'
);

select is(
  (select count(*) from public.post_sale_claims),
  2::bigint,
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
  2::bigint,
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
  3::bigint,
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
