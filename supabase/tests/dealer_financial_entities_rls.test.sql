create extension if not exists pgtap with schema extensions;

begin;
select plan(10);

insert into public.dealers (id, name, slug, status)
values
  ('dddddddd-dddd-4ddd-8ddd-000000000001', 'Catalog test A', 'catalog-test-a', 'active'),
  ('dddddddd-dddd-4ddd-8ddd-000000000003', 'Catalog test B', 'catalog-test-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000002', 'authenticated', 'authenticated', 'catalog-owner-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Catalog Owner A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000004', 'authenticated', 'authenticated', 'catalog-manager-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Catalog Manager A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000005', 'authenticated', 'authenticated', 'catalog-viewer-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Catalog Viewer A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000006', 'authenticated', 'authenticated', 'catalog-owner-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Catalog Owner B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-000000000001', role = 'owner'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000002';
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-000000000001', role = 'manager'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000004';
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-000000000001', role = 'viewer'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000005';
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-000000000003', role = 'owner'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000006';

insert into public.dealer_financial_entities (dealer_id, kind, name)
values ('dddddddd-dddd-4ddd-8ddd-000000000001', 'financing', 'Banco Popular');

select ok(
  (select relrowsecurity from pg_class where oid = 'public.dealer_financial_entities'::regclass),
  'dealer_financial_entities has RLS'
);
select ok(
  has_table_privilege('authenticated', 'public.dealer_financial_entities', 'select'),
  'authenticated can read the catalog through tenant RLS'
);
select ok(
  not has_table_privilege('anon', 'public.dealer_financial_entities', 'select'),
  'anonymous users cannot read the catalog'
);

set local role authenticated;

select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000002', true);
select is(
  (select count(*) from public.dealer_financial_entities),
  1::bigint,
  'owner A sees its dealer catalog'
);
insert into public.dealer_financial_entities (dealer_id, kind, name)
values ('dddddddd-dddd-4ddd-8ddd-000000000001', 'bank', 'Banreservas');
select is(
  (select count(*) from public.dealer_financial_entities),
  2::bigint,
  'owner A can add catalog entries'
);
select throws_ok(
  $$insert into public.dealer_financial_entities (dealer_id, kind, name)
    values ('dddddddd-dddd-4ddd-8ddd-000000000001', 'financing', 'banco popular')$$,
  '23505', null, 'catalog names are unique per dealer and kind ignoring case'
);

select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000004', true);
select throws_ok(
  $$insert into public.dealer_financial_entities (dealer_id, kind, name)
    values ('dddddddd-dddd-4ddd-8ddd-000000000001', 'bank', 'BHD')$$,
  '42501', null, 'manager cannot write the catalog'
);

select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000005', true);
select throws_ok(
  $$insert into public.dealer_financial_entities (dealer_id, kind, name)
    values ('dddddddd-dddd-4ddd-8ddd-000000000001', 'bank', 'BHD')$$,
  '42501', null, 'viewer cannot write the catalog'
);

select set_config('request.jwt.claim.sub', 'dddddddd-dddd-4ddd-8ddd-000000000006', true);
select is(
  (select count(*) from public.dealer_financial_entities),
  0::bigint,
  'owner B cannot see dealer A catalog'
);
select throws_ok(
  $$insert into public.dealer_financial_entities (dealer_id, kind, name)
    values ('dddddddd-dddd-4ddd-8ddd-000000000001', 'bank', 'BHD')$$,
  '42501', null, 'owner B cannot write dealer A catalog'
);

reset role;
select * from finish();
rollback;
