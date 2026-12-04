create extension if not exists pgtap with schema extensions;

begin;
select plan(44);

insert into public.dealers (id, name, slug, status)
values
  ('d9111111-1111-4111-8111-000000000001', 'Posting Rules A', 'posting-rules-a', 'active'),
  ('d9222222-2222-4222-8222-000000000002', 'Posting Rules B', 'posting-rules-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'd9111111-1111-4111-8111-000000000901', 'authenticated', 'authenticated', 'rules-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Rules Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'd9111111-1111-4111-8111-000000000902', 'authenticated', 'authenticated', 'rules-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Rules Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'd9222222-2222-4222-8222-000000000903', 'authenticated', 'authenticated', 'rules-finance-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Rules Finance B"}', now(), now());
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'd9111111-1111-4111-8111-000000000001', role = 'finance'
where id = 'd9111111-1111-4111-8111-000000000901';
update public.profiles set dealer_id = 'd9111111-1111-4111-8111-000000000001', role = 'sales'
where id = 'd9111111-1111-4111-8111-000000000902';
update public.profiles set dealer_id = 'd9222222-2222-4222-8222-000000000002', role = 'finance'
where id = 'd9222222-2222-4222-8222-000000000903';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.accounting_accounts (id, dealer_id, code, name, type, is_postable)
values
  ('d9111111-1111-4111-8111-000000000101', 'd9111111-1111-4111-8111-000000000001', '1100', 'Caja', 'asset', true),
  ('d9111111-1111-4111-8111-000000000102', 'd9111111-1111-4111-8111-000000000001', '4100', 'Ingresos', 'income', true),
  ('d9111111-1111-4111-8111-000000000103', 'd9111111-1111-4111-8111-000000000001', '1110', 'Banco', 'asset', true),
  ('d9111111-1111-4111-8111-000000000104', 'd9111111-1111-4111-8111-000000000001', '1199', 'Cuenta inactiva', 'asset', true),
  ('d9111111-1111-4111-8111-000000000105', 'd9111111-1111-4111-8111-000000000001', '1198', 'Cuenta de control', 'asset', false),
  ('d9222222-2222-4222-8222-000000000101', 'd9222222-2222-4222-8222-000000000002', '1100', 'Caja B', 'asset', true);

update public.accounting_accounts set is_active = false
where id = 'd9111111-1111-4111-8111-000000000104';

select has_table('public', 'accounting_posting_rules', 'posting rules table exists');
select has_column('public', 'accounting_posting_rules', 'event_type', 'rules keep the event type');
select has_column('public', 'accounting_posting_rules', 'role', 'rules keep the account role');
select has_column('public', 'accounting_posting_rules', 'account_id', 'rules reference an account');
select has_column('public', 'accounting_posting_rules', 'created_by', 'rules keep the author');
select has_column('public', 'accounting_posting_rules', 'created_at', 'rules keep the creation timestamp');
select has_column('public', 'accounting_posting_rules', 'updated_at', 'rules keep the update timestamp');
select has_index(
  'public', 'accounting_posting_rules',
  'accounting_posting_rules_dealer_id_event_type_role_key',
  'one rule per dealer, event and role'
);
select has_trigger(
  'public', 'accounting_posting_rules',
  'accounting_posting_rules_updated_at',
  'updates refresh updated_at'
);

select ok(
  not has_table_privilege('authenticated', 'public.accounting_posting_rules', 'INSERT'),
  'authenticated users cannot insert rules directly'
);
select ok(
  not has_table_privilege('authenticated', 'public.accounting_posting_rules', 'UPDATE'),
  'authenticated users cannot update rules directly'
);
select ok(
  not has_table_privilege('authenticated', 'public.accounting_posting_rules', 'DELETE'),
  'authenticated users cannot delete rules directly'
);
select ok(
  not has_function_privilege('anon', 'public.save_accounting_posting_rules(uuid,jsonb)', 'EXECUTE'),
  'anonymous users cannot save rules'
);
select ok(
  has_function_privilege('authenticated', 'public.save_accounting_posting_rules(uuid,jsonb)', 'EXECUTE'),
  'authenticated users can call the guarded RPC'
);
select ok(
  has_function_privilege('service_role', 'public.save_accounting_posting_rules(uuid,jsonb)', 'EXECUTE'),
  'service_role can call the RPC'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d9111111-1111-4111-8111-000000000901","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'd9111111-1111-4111-8111-000000000901', true);

select is(
  public.save_accounting_posting_rules(
    'd9111111-1111-4111-8111-000000000001',
    '[
      {"event_type":"sale_credit","role":"accounts_receivable","account_id":"d9111111-1111-4111-8111-000000000101"},
      {"event_type":"sale_credit","role":"sales_revenue","account_id":"d9111111-1111-4111-8111-000000000102"}
    ]'::jsonb
  ),
  2,
  'finance saves the submitted rules'
);
select is(
  (select count(*) from public.accounting_posting_rules
   where dealer_id = 'd9111111-1111-4111-8111-000000000001'),
  2::bigint,
  'all submitted rules are persisted'
);
select is(
  (select account_id from public.accounting_posting_rules
   where dealer_id = 'd9111111-1111-4111-8111-000000000001'
     and event_type = 'sale_credit' and role = 'sales_revenue'),
  'd9111111-1111-4111-8111-000000000102'::uuid,
  'the event and role map to the submitted account'
);
select is(
  (select created_by from public.accounting_posting_rules
   where dealer_id = 'd9111111-1111-4111-8111-000000000001'
     and event_type = 'sale_credit' and role = 'sales_revenue'),
  'd9111111-1111-4111-8111-000000000901'::uuid,
  'the author comes from the session'
);

select is(
  public.save_accounting_posting_rules(
    'd9111111-1111-4111-8111-000000000001',
    '[{"event_type":"sale_credit","role":"sales_revenue","account_id":"d9111111-1111-4111-8111-000000000103"}]'::jsonb
  ),
  1,
  'an existing event/role rule is updated'
);
select is(
  (select account_id from public.accounting_posting_rules
   where dealer_id = 'd9111111-1111-4111-8111-000000000001'
     and event_type = 'sale_credit' and role = 'sales_revenue'),
  'd9111111-1111-4111-8111-000000000103'::uuid,
  'the upsert changes the account'
);
select is(
  (select count(*) from public.accounting_posting_rules
   where dealer_id = 'd9111111-1111-4111-8111-000000000001'),
  2::bigint,
  'saving a subset does not delete the absent rules'
);
select is(
  (select created_by from public.accounting_posting_rules
   where dealer_id = 'd9111111-1111-4111-8111-000000000001'
     and event_type = 'sale_credit' and role = 'sales_revenue'),
  'd9111111-1111-4111-8111-000000000901'::uuid,
  'updating a rule keeps its original author'
);

select throws_ok(
  $$select public.save_accounting_posting_rules(
    'd9111111-1111-4111-8111-000000000001',
    '[{"event_type":"sale_fake","role":"cash","account_id":"d9111111-1111-4111-8111-000000000101"}]'::jsonb)$$,
  '22023', null,
  'an unknown event type is rejected'
);
select throws_ok(
  $$select public.save_accounting_posting_rules(
    'd9111111-1111-4111-8111-000000000001',
    '[{"event_type":"sale_cash","role":"settlement","account_id":"d9111111-1111-4111-8111-000000000101"}]'::jsonb)$$,
  '22023', null,
  'a role outside AccountRole is rejected'
);
select throws_ok(
  $$select public.save_accounting_posting_rules(
    'd9111111-1111-4111-8111-000000000001',
    '[{"event_type":"sale_credit","role":"tax_payable","account_id":"d9222222-2222-4222-8222-000000000101"}]'::jsonb)$$,
  '23503', null,
  'an account from another dealer is rejected'
);
select throws_ok(
  $$select public.save_accounting_posting_rules(
    'd9111111-1111-4111-8111-000000000001',
    '[{"event_type":"sale_credit","role":"tax_payable","account_id":"d9111111-1111-4111-8111-000000000104"}]'::jsonb)$$,
  '23514', null,
  'an inactive account is rejected'
);
select throws_ok(
  $$select public.save_accounting_posting_rules(
    'd9111111-1111-4111-8111-000000000001',
    '[{"event_type":"sale_credit","role":"tax_payable","account_id":"d9111111-1111-4111-8111-000000000105"}]'::jsonb)$$,
  '23514', null,
  'a non postable account is rejected'
);
select throws_ok(
  $$select public.save_accounting_posting_rules(
    'd9111111-1111-4111-8111-000000000001',
    '[
      {"event_type":"sale_cash","role":"cash","account_id":"d9111111-1111-4111-8111-000000000101"},
      {"event_type":"sale_cash","role":"cash","account_id":"d9111111-1111-4111-8111-000000000103"}
    ]'::jsonb)$$,
  '23505', null,
  'a duplicated event/role pair in the payload is rejected'
);
select throws_ok(
  $$select public.save_accounting_posting_rules('d9111111-1111-4111-8111-000000000001', '[]'::jsonb)$$,
  '22023', null,
  'an empty payload is rejected'
);
select throws_ok(
  $$select public.save_accounting_posting_rules('d9111111-1111-4111-8111-000000000001', '{}'::jsonb)$$,
  '22023', null,
  'a payload that is not an array is rejected'
);
select throws_ok(
  $$select public.save_accounting_posting_rules(
    'd9222222-2222-4222-8222-000000000002',
    '[{"event_type":"sale_cash","role":"cash","account_id":"d9111111-1111-4111-8111-000000000101"}]'::jsonb)$$,
  '42501', null,
  'a finance user cannot save rules for another dealer'
);
select throws_ok(
  $$select public.save_accounting_posting_rules(
    'd9111111-1111-4111-8111-000000000001',
    '[
      {"event_type":"cost_of_sale","role":"inventory","account_id":"d9111111-1111-4111-8111-000000000103"},
      {"event_type":"cost_of_sale","role":"cost_of_sales","account_id":"d9111111-1111-4111-8111-000000000104"}
    ]'::jsonb)$$,
  '23514', null,
  'one invalid row aborts the whole payload'
);
select is(
  (select count(*) from public.accounting_posting_rules
   where dealer_id = 'd9111111-1111-4111-8111-000000000001'),
  2::bigint,
  'the aborted payload does not leave partial rules'
);
select is(
  (select count(*) from public.accounting_posting_rules
   where dealer_id = 'd9111111-1111-4111-8111-000000000001'
     and event_type = 'cost_of_sale'),
  0::bigint,
  'the valid row of an aborted payload is not persisted'
);

reset role;
select throws_ok(
  $$insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
    values ('d9111111-1111-4111-8111-000000000001', 'sale_credit', 'sales_revenue',
            'd9111111-1111-4111-8111-000000000101')$$,
  '23505', null,
  'the unique constraint blocks a duplicate dealer/event/role rule'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d9111111-1111-4111-8111-000000000902","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'd9111111-1111-4111-8111-000000000902', true);
select throws_ok(
  $$select public.save_accounting_posting_rules(
    'd9111111-1111-4111-8111-000000000001',
    '[{"event_type":"sale_cash","role":"cash","account_id":"d9111111-1111-4111-8111-000000000101"}]'::jsonb)$$,
  '42501', null,
  'a non finance role cannot save rules'
);
select throws_ok(
  $$insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
    values ('d9111111-1111-4111-8111-000000000001', 'sale_cash', 'cash',
            'd9111111-1111-4111-8111-000000000101')$$,
  '42501', null,
  'an authenticated user cannot insert rules directly'
);
select throws_ok(
  $$update public.accounting_posting_rules set account_id = 'd9111111-1111-4111-8111-000000000103'$$,
  '42501', null,
  'an authenticated user cannot update rules directly'
);
select throws_ok(
  $$delete from public.accounting_posting_rules$$,
  '42501', null,
  'an authenticated user cannot delete rules directly'
);

select set_config('request.jwt.claims', '{"sub":"d9222222-2222-4222-8222-000000000903","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'd9222222-2222-4222-8222-000000000903', true);
select is(
  (select count(*) from public.accounting_posting_rules),
  0::bigint,
  'a member of another dealer cannot read the rules'
);

select set_config('request.jwt.claims', '{"sub":"d9111111-1111-4111-8111-000000000901","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'd9111111-1111-4111-8111-000000000901', true);
select is(
  (select count(*) from public.accounting_posting_rules),
  2::bigint,
  'a dealer member reads its own rules'
);

-- Kept last so the count assertions above still assume the two original rules.
-- Uses the still-active finance session (user ...901) and account ...101.
select lives_ok(
  $$select public.save_accounting_posting_rules(
    'd9111111-1111-4111-8111-000000000001',
    '[{"event_type":"sale_credit","role":"fees_payable","account_id":"d9111111-1111-4111-8111-000000000101"}]'::jsonb)$$,
  'finance can save a fees_payable posting rule'
);
select is(
  (select count(*) from public.accounting_posting_rules
   where dealer_id = 'd9111111-1111-4111-8111-000000000001'
     and event_type = 'sale_credit' and role = 'fees_payable'),
  1::bigint,
  'the fees_payable rule is persisted'
);

select * from finish();
rollback;
