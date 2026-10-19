create extension if not exists pgtap with schema extensions;

begin;
select plan(23);

insert into public.dealers (id, name, slug, status)
values
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'NCF tenant A', 'ncf-tenant-a', 'active'),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3', 'NCF tenant B', 'ncf-tenant-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', 'authenticated', 'authenticated', 'ncf-owner-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"NCF Owner A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4', 'authenticated', 'authenticated', 'ncf-mechanic-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"NCF Mechanic B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', role = 'owner' where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2';
update public.profiles set dealer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3', role = 'mechanic' where id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4';

insert into public.ncf_sequences (dealer_id, ncf_type, prefix, current)
values
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'B01', 'B01', 0),
  ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3', 'B01', 'B01', 0);

insert into public.ecf_sequences (dealer_id, ecf_type, range_start, range_end, expires_at, enabled)
values ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'E31', 1, 100, '2027-12-31', true);

-- 1. Per-dealer NCF/e-NCF uniqueness.
select lives_ok(
  $$insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name)
    values ('eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'INV-NCF-A1', 'B01', 'B0100000001', 'Cliente A')$$,
  'dealer A can issue B0100000001'
);
select lives_ok(
  $$insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name)
    values ('eeeeeeee-eeee-4eee-8eee-000000000002', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3', 'INV-NCF-B1', 'B01', 'B0100000001', 'Cliente B')$$,
  'dealer B can issue the same NCF under its own RNC'
);
select throws_ok(
  $$insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name)
    values ('eeeeeeee-eeee-4eee-8eee-000000000003', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1', 'INV-NCF-A2', 'B01', 'B0100000001', 'Cliente A')$$,
  '23505', null, 'the same dealer cannot repeat an NCF'
);
select ok(
  exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'invoices_dealer_ncf_unique_idx'),
  'NCF uniqueness is a per-dealer index'
);
select ok(
  not exists (
    select 1 from pg_constraint
    where conrelid = 'public.invoices'::regclass
      and conname = 'invoices_ncf_key'
  ),
  'the global NCF constraint is gone'
);

-- 2. Sequence reservation is service-role only.
select ok(
  not has_function_privilege('authenticated', 'public.next_ncf(uuid, public.ncf_type, uuid)', 'execute'),
  'authenticated users cannot execute next_ncf'
);
select ok(
  not has_function_privilege('authenticated', 'public.next_encf(uuid, text)', 'execute'),
  'authenticated users cannot execute next_encf'
);
select ok(
  has_function_privilege('service_role', 'public.next_ncf(uuid, public.ncf_type, uuid)', 'execute'),
  'service_role can execute next_ncf'
);
select ok(
  has_function_privilege('service_role', 'public.next_encf(uuid, text)', 'execute'),
  'service_role can execute next_encf'
);

-- 3. Fiscal sequence tables are read-only for tenant users.
select ok(has_table_privilege('authenticated', 'public.ncf_sequences', 'select'), 'authenticated can read NCF sequences');
select ok(not has_table_privilege('authenticated', 'public.ncf_sequences', 'insert,update,delete'), 'NCF sequences reject direct writes');
select ok(has_table_privilege('authenticated', 'public.ecf_sequences', 'select'), 'authenticated can read e-CF sequences');
select ok(not has_table_privilege('authenticated', 'public.ecf_sequences', 'insert,update,delete'), 'e-CF sequences reject direct writes');

-- 3b. Sequence counters stay isolated per dealer.
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(
  public.next_ncf('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'::uuid, 'B01'::public.ncf_type),
  'B0100000001',
  'service_role reserves the next NCF for dealer A'
);
reset role;
select is(
  (select current from public.ncf_sequences where dealer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1' and ncf_type = 'B01'),
  1,
  'dealer A sequence counter advances'
);
select is(
  (select current from public.ncf_sequences where dealer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3' and ncf_type = 'B01'),
  0,
  'dealer B sequence counter is untouched'
);

-- 4. A real authenticated call is denied at the function boundary.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', 'role', 'authenticated')::text, true);
select throws_ok(
  $$select public.next_ncf('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'::uuid, 'B01'::public.ncf_type)$$,
  '42501', null, 'authenticated callers cannot reserve an NCF directly'
);
reset role;

-- 5. e-CF policy RPC: owner updates, counter never rewinds, other roles denied.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', 'role', 'authenticated')::text, true);
select lives_ok(
  $$select public.save_ecf_policy(
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'::uuid,
    '[{"ecf_type":"E31","range_start":1,"range_end":200,"expires_at":"2027-12-31","enabled":true}]'::jsonb
  )$$,
  'owner can update the e-CF range through the RPC'
);
reset role;

select is(
  (select range_end from public.ecf_sequences where dealer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1' and ecf_type = 'E31'),
  200::bigint,
  'the authorized range is persisted'
);
select is(
  (select current from public.ecf_sequences where dealer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1' and ecf_type = 'E31'),
  0::bigint,
  'the reserved counter is preserved'
);

update public.ecf_sequences set current = 50
where dealer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1' and ecf_type = 'E31';

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2', 'role', 'authenticated')::text, true);
select lives_ok(
  $$select public.save_ecf_policy(
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'::uuid,
    '[{"ecf_type":"E31","range_start":40,"range_end":200,"expires_at":"2027-12-31","enabled":true}]'::jsonb
  )$$,
  'a new range can still contain the reserved counter'
);
select throws_ok(
  $$select public.save_ecf_policy(
    'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'::uuid,
    '[{"ecf_type":"E31","range_start":60,"range_end":200,"expires_at":"2027-12-31","enabled":true}]'::jsonb
  )$$,
  '23514', null, 'a new range cannot exclude the reserved counter'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4', 'role', 'authenticated')::text, true);
select throws_ok(
  $$select public.save_ecf_policy('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'::uuid, '[]'::jsonb)$$,
  '42501', null, 'a mechanic cannot configure the e-CF policy'
);
reset role;

select * from finish();
rollback;
