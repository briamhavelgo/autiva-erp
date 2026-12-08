create extension if not exists pgtap with schema extensions;

begin;
select plan(40);

insert into public.dealers (id, name, slug, status)
values
  ('c3311111-1111-4111-8111-000000000001', 'Concepts A', 'concepts-a', 'active'),
  ('c3322222-2222-4222-8222-000000000002', 'Concepts B', 'concepts-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'c3311111-1111-4111-8111-000000000901', 'authenticated', 'authenticated', 'concepts-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c3311111-1111-4111-8111-000000000902', 'authenticated', 'authenticated', 'concepts-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c3322222-2222-4222-8222-000000000903', 'authenticated', 'authenticated', 'concepts-other@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c3311111-1111-4111-8111-000000000904', 'authenticated', 'authenticated', 'concepts-superadmin@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"],"superadmin":true}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c3311111-1111-4111-8111-000000000905', 'authenticated', 'authenticated', 'concepts-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now());
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c3311111-1111-4111-8111-000000000001', role = 'finance'
where id = 'c3311111-1111-4111-8111-000000000901';
update public.profiles set dealer_id = 'c3311111-1111-4111-8111-000000000001', role = 'sales'
where id = 'c3311111-1111-4111-8111-000000000902';
update public.profiles set dealer_id = 'c3322222-2222-4222-8222-000000000002', role = 'finance'
where id = 'c3322222-2222-4222-8222-000000000903';
update public.profiles set dealer_id = 'c3311111-1111-4111-8111-000000000001', role = 'viewer'
where id = 'c3311111-1111-4111-8111-000000000905';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.accounting_accounts (id, dealer_id, code, name, type, is_active, is_postable)
values
  ('c3311111-1111-4111-8111-000000000101', 'c3311111-1111-4111-8111-000000000001', '1000', 'Activa imputable', 'asset', true, true),
  ('c3311111-1111-4111-8111-000000000102', 'c3311111-1111-4111-8111-000000000001', '1001', 'Inactiva', 'asset', false, true),
  ('c3311111-1111-4111-8111-000000000103', 'c3311111-1111-4111-8111-000000000001', '1002', 'No imputable', 'asset', true, false),
  ('c3322222-2222-4222-8222-000000000101', 'c3322222-2222-4222-8222-000000000002', '1000', 'Cuenta otro dealer', 'asset', true, true);
insert into public.bank_accounts (id, dealer_id, name, currency, balance)
values
  ('c3311111-1111-4111-8111-000000000401', 'c3311111-1111-4111-8111-000000000001', 'Cuenta de prueba', 'DOP', 0),
  ('c3322222-2222-4222-8222-000000000401', 'c3322222-2222-4222-8222-000000000002', 'Cuenta otro dealer', 'DOP', 0);

select has_table('public', 'transaction_concepts', 'catalog table exists');
select has_column('public', 'transaction_concepts', 'account_id', 'concepts may optionally reference an account');
select has_column('public', 'transaction_concepts', 'scope', 'concepts retain their scope');
select has_column('public', 'transaction_concepts', 'direction', 'concepts retain their direction');
select has_column('public', 'transaction_concepts', 'is_active', 'concepts can be deactivated');
select has_index('public', 'transaction_concepts', 'transaction_concepts_dealer_name_key', 'concept name is unique per dealer ignoring case and whitespace');
select has_trigger('public', 'transaction_concepts', 'transaction_concepts_validate_account', 'account references are validated');

insert into public.transaction_concepts (id, dealer_id, name, scope, direction)
values
  ('c3311111-1111-4111-8111-000000000201', 'c3311111-1111-4111-8111-000000000001', 'Cobro', 'banco', 'entrada'),
  ('c3322222-2222-4222-8222-000000000201', 'c3322222-2222-4222-8222-000000000002', 'Cobro', 'banco', 'entrada');

select throws_ok(
  $$insert into public.transaction_concepts (dealer_id, name, scope, direction)
    values ('c3311111-1111-4111-8111-000000000001', '  cobro ', 'banco', 'entrada')$$,
  '23505', null, 'same dealer cannot duplicate a normalized concept name'
);
select throws_ok(
  $$insert into public.transaction_concepts (dealer_id, name, scope, direction)
    values ('c3311111-1111-4111-8111-000000000001', 'Bad scope', 'invoices', 'entrada')$$,
  '23514', null, 'scope is constrained'
);
select throws_ok(
  $$insert into public.transaction_concepts (dealer_id, name, scope, direction)
    values ('c3311111-1111-4111-8111-000000000001', 'Bad direction', 'gasto', 'both')$$,
  '23514', null, 'direction is constrained'
);
select lives_ok(
  $$insert into public.transaction_concepts (id, dealer_id, name, scope, direction, account_id)
    values ('c3311111-1111-4111-8111-000000000202', 'c3311111-1111-4111-8111-000000000001', 'Con cuenta', 'gasto', 'salida', 'c3311111-1111-4111-8111-000000000101')$$,
  'an active postable account from the same dealer is accepted'
);
select throws_ok(
  $$insert into public.transaction_concepts (dealer_id, name, scope, direction, account_id)
    values ('c3311111-1111-4111-8111-000000000001', 'Cuenta cruzada', 'gasto', 'salida', 'c3322222-2222-4222-8222-000000000101')$$,
  '23514', null, 'an account from another dealer is rejected'
);
select throws_ok(
  $$insert into public.transaction_concepts (dealer_id, name, scope, direction, account_id)
    values ('c3311111-1111-4111-8111-000000000001', 'Cuenta inactiva', 'gasto', 'salida', 'c3311111-1111-4111-8111-000000000102')$$,
  '23514', null, 'an inactive account is rejected'
);
select throws_ok(
  $$insert into public.transaction_concepts (dealer_id, name, scope, direction, account_id)
    values ('c3311111-1111-4111-8111-000000000001', 'Cuenta control', 'gasto', 'salida', 'c3311111-1111-4111-8111-000000000103')$$,
  '23514', null, 'a non-postable account is rejected'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c3311111-1111-4111-8111-000000000901","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c3311111-1111-4111-8111-000000000901', true);
select is(
  (select count(*) from public.transaction_concepts
   where id = 'c3311111-1111-4111-8111-000000000201'),
  1::bigint,
  'finance sees the expected concept for its dealer'
);
select is(
  (select count(*) from public.transaction_concepts
   where id = 'c3311111-1111-4111-8111-000000000202'),
  1::bigint,
  'finance sees its own account-linked concept'
);
select is(
  (select count(*) from public.transaction_concepts
   where id = 'c3322222-2222-4222-8222-000000000201'),
  0::bigint,
  'finance cannot see the other dealer concept with the same name'
);
reset role;
select lives_ok(
  $$insert into public.transactions (id, dealer_id, bank_account_id, type, amount, currency, date, origin_type, concept_id)
    values ('c3311111-1111-4111-8111-000000000301', 'c3311111-1111-4111-8111-000000000001',
      'c3311111-1111-4111-8111-000000000401', 'income', 10, 'DOP', current_date, 'manual', 'c3311111-1111-4111-8111-000000000202')$$,
  'transaction snapshots its concept name on insert'
);
select is(
  (select concept_name from public.transactions where id = 'c3311111-1111-4111-8111-000000000301'),
  'Con cuenta',
  'concept name snapshot matches referenced concept'
);
update public.transaction_concepts set name = 'Con cuenta renombrado', is_active = false
where id = 'c3311111-1111-4111-8111-000000000202';
select is(
  (select concept_name from public.transactions where id = 'c3311111-1111-4111-8111-000000000301'),
  'Con cuenta',
  'renaming and deactivating a concept preserve the transaction snapshot'
);
select throws_ok(
  $$insert into public.transactions (dealer_id, bank_account_id, type, amount, currency, date, origin_type, concept_name)
    values ('c3311111-1111-4111-8111-000000000001', 'c3311111-1111-4111-8111-000000000401', 'income', 10, 'DOP', current_date, 'manual', 'huérfano')$$,
  '23514', null, 'concept_name cannot be set without concept_id'
);
select throws_ok(
  $$update public.transactions
    set dealer_id = 'c3322222-2222-4222-8222-000000000002',
        bank_account_id = 'c3322222-2222-4222-8222-000000000401'
    where id = 'c3311111-1111-4111-8111-000000000301'$$,
  '23514', 'El concepto debe pertenecer al concesionario y estar activo.',
  'a transaction cannot move dealers while retaining its concept'
);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c3311111-1111-4111-8111-000000000901","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c3311111-1111-4111-8111-000000000901', true);
select lives_ok(
  $$insert into public.transaction_concepts (dealer_id, name, scope, direction)
    values ('c3311111-1111-4111-8111-000000000001', 'Finance crea', 'caja', 'entrada')$$,
  'finance can insert concepts'
);
select lives_ok(
  $$update public.transaction_concepts set name = 'Finance edita'
    where name = 'Finance crea'$$,
  'finance can update concepts'
);
select throws_ok(
  $$delete from public.transaction_concepts where name = 'Finance edita'$$,
  '42501', null, 'authenticated cannot delete concepts'
);

select set_config('request.jwt.claims', '{"sub":"c3311111-1111-4111-8111-000000000902","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c3311111-1111-4111-8111-000000000902', true);
select is((select count(*) from public.transaction_concepts), 0::bigint, 'non-finance roles cannot read concepts');
select throws_ok(
  $$insert into public.transaction_concepts (dealer_id, name, scope, direction)
    values ('c3311111-1111-4111-8111-000000000001', 'Sales crea', 'caja', 'entrada')$$,
  '42501', null, 'non-finance roles cannot insert concepts'
);
with updated as (
  update public.transaction_concepts set name = 'No autorizado'
  where id = 'c3311111-1111-4111-8111-000000000201'
  returning id
)
select is(
  (select count(*) from updated),
  0::bigint,
  'non-finance role update affects zero rows under RLS'
);

select set_config('request.jwt.claims', '{"sub":"c3311111-1111-4111-8111-000000000905","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c3311111-1111-4111-8111-000000000905', true);
select is(
  (select count(*) from public.transaction_concepts
   where id = 'c3311111-1111-4111-8111-000000000201'),
  1::bigint,
  'viewer reads its dealer concepts'
);
select is(
  (select count(*) from public.transaction_concepts
   where id = 'c3322222-2222-4222-8222-000000000201'),
  0::bigint,
  'viewer cannot read another dealer concept'
);
select throws_ok(
  $$insert into public.transaction_concepts (dealer_id, name, scope, direction)
    values ('c3311111-1111-4111-8111-000000000001', 'Viewer crea', 'caja', 'entrada')$$,
  '42501', null, 'viewer cannot insert concepts'
);
with updated as (
  update public.transaction_concepts set name = 'Viewer edita'
  where id = 'c3311111-1111-4111-8111-000000000201'
  returning id
)
select is(
  (select count(*) from updated),
  0::bigint,
  'viewer update affects zero rows under RLS'
);

reset role;
select is(
  (select name from public.transaction_concepts
   where id = 'c3311111-1111-4111-8111-000000000201'),
  'Cobro',
  'non-finance update leaves the concept unchanged'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c3311111-1111-4111-8111-000000000904","role":"authenticated","app_metadata":{"superadmin":true}}', true);
select set_config('request.jwt.claim.sub', 'c3311111-1111-4111-8111-000000000904', true);
select is(
  (select count(*) from public.transaction_concepts
   where id in (
     'c3311111-1111-4111-8111-000000000201',
     'c3322222-2222-4222-8222-000000000201'
   )),
  2::bigint,
  'superadmin can read seeded concepts from both dealers'
);
select is(
  (select count(*) from public.transaction_concepts
   where dealer_id = 'c3311111-1111-4111-8111-000000000001'
     and id = 'c3311111-1111-4111-8111-000000000201'),
  1::bigint,
  'superadmin sees the first dealer concept'
);
select is(
  (select count(*) from public.transaction_concepts
   where dealer_id = 'c3322222-2222-4222-8222-000000000002'
     and id = 'c3322222-2222-4222-8222-000000000201'),
  1::bigint,
  'superadmin sees the second dealer concept'
);
select throws_ok(
  $$insert into public.transaction_concepts (dealer_id, name, scope, direction)
    values ('c3322222-2222-4222-8222-000000000002', 'Superadmin write', 'caja', 'entrada')$$,
  '42501', null, 'superadmin does not get cross-dealer mutation from read access'
);
with updated as (
  update public.transaction_concepts set name = 'Superadmin edita'
  where id = 'c3322222-2222-4222-8222-000000000201'
  returning id
)
select is((select count(*) from updated), 0::bigint, 'superadmin cannot update concepts');
select throws_ok(
  $$delete from public.transaction_concepts where id = 'c3322222-2222-4222-8222-000000000201'$$,
  '42501', null, 'superadmin cannot delete concepts'
);

reset role;
select ok(not has_table_privilege('authenticated', 'public.transaction_concepts', 'DELETE'), 'authenticated has no DELETE privilege');
select * from finish();
rollback;
