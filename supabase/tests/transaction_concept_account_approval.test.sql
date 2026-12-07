create extension if not exists pgtap with schema extensions;

begin;
select plan(60);

insert into public.dealers (id, name, slug, status)
values
  ('ca110000-0000-4000-8000-000000000001', 'Approval A', 'approval-a', 'active'),
  ('ca110000-0000-4000-8000-000000000002', 'Approval B', 'approval-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'ca110000-0000-4000-8000-000000000101', 'authenticated', 'authenticated', 'approval-owner@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'ca110000-0000-4000-8000-000000000102', 'authenticated', 'authenticated', 'approval-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'ca110000-0000-4000-8000-000000000103', 'authenticated', 'authenticated', 'approval-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'ca110000-0000-4000-8000-000000000104', 'authenticated', 'authenticated', 'approval-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'ca110000-0000-4000-8000-000000000105', 'authenticated', 'authenticated', 'approval-other@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'ca110000-0000-4000-8000-000000000106', 'authenticated', 'authenticated', 'approval-inactive@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'ca110000-0000-4000-8000-000000000001', role = 'owner'
where id = 'ca110000-0000-4000-8000-000000000101';
update public.profiles set dealer_id = 'ca110000-0000-4000-8000-000000000001', role = 'finance'
where id = 'ca110000-0000-4000-8000-000000000102';
update public.profiles set dealer_id = 'ca110000-0000-4000-8000-000000000001', role = 'viewer'
where id = 'ca110000-0000-4000-8000-000000000103';
update public.profiles set dealer_id = 'ca110000-0000-4000-8000-000000000001', role = 'sales'
where id = 'ca110000-0000-4000-8000-000000000104';
update public.profiles set dealer_id = 'ca110000-0000-4000-8000-000000000002', role = 'finance'
where id = 'ca110000-0000-4000-8000-000000000105';
update public.profiles set dealer_id = 'ca110000-0000-4000-8000-000000000001', role = 'viewer', is_active = false
where id = 'ca110000-0000-4000-8000-000000000106';
select set_config('autiva.bypass_profile_trigger', 'false', true);

-- Seed the existing designation before any JWT claims are set.
insert into public.transaction_concept_approvers (dealer_id, profile_id, designated_by)
values
  ('ca110000-0000-4000-8000-000000000001', 'ca110000-0000-4000-8000-000000000103', 'ca110000-0000-4000-8000-000000000101');

insert into public.accounting_accounts (id, dealer_id, code, name, type, is_active, is_postable)
values
  ('ca110000-0000-4000-8000-000000000201', 'ca110000-0000-4000-8000-000000000001', '1000', 'Cuenta vigente', 'asset', true, true),
  ('ca110000-0000-4000-8000-000000000202', 'ca110000-0000-4000-8000-000000000001', '1001', 'Cuenta propuesta', 'asset', true, true),
  ('ca110000-0000-4000-8000-000000000203', 'ca110000-0000-4000-8000-000000000001', '1002', 'Cuenta inactiva', 'asset', false, true),
  ('ca110000-0000-4000-8000-000000000204', 'ca110000-0000-4000-8000-000000000001', '1003', 'Cuenta no imputable', 'asset', true, false),
  ('ca110000-0000-4000-8000-000000000205', 'ca110000-0000-4000-8000-000000000002', '1000', 'Cuenta ajena', 'asset', true, true);

-- Existing assignments are historical state and are seeded by the owner before role changes.
insert into public.transaction_concepts (id, dealer_id, name, scope, direction, account_id)
values
  ('ca110000-0000-4000-8000-000000000301', 'ca110000-0000-4000-8000-000000000001', 'Concepto histórico', 'gasto', 'salida', 'ca110000-0000-4000-8000-000000000201'),
  ('ca110000-0000-4000-8000-000000000302', 'ca110000-0000-4000-8000-000000000001', 'Concepto que se inactiva', 'gasto', 'salida', 'ca110000-0000-4000-8000-000000000201'),
  ('ca110000-0000-4000-8000-000000000303', 'ca110000-0000-4000-8000-000000000001', 'Concepto sin designación', 'gasto', 'salida', 'ca110000-0000-4000-8000-000000000201'),
  ('ca110000-0000-4000-8000-000000000304', 'ca110000-0000-4000-8000-000000000001', 'Concepto para retiro', 'gasto', 'salida', 'ca110000-0000-4000-8000-000000000201'),
  ('ca110000-0000-4000-8000-000000000305', 'ca110000-0000-4000-8000-000000000001', 'Concepto para autoaprobación', 'gasto', 'salida', 'ca110000-0000-4000-8000-000000000201'),
  ('ca110000-0000-4000-8000-000000000306', 'ca110000-0000-4000-8000-000000000001', 'Concepto cuenta inactiva', 'gasto', 'salida', 'ca110000-0000-4000-8000-000000000201'),
  ('ca110000-0000-4000-8000-000000000307', 'ca110000-0000-4000-8000-000000000001', 'Concepto cuenta no imputable', 'gasto', 'salida', 'ca110000-0000-4000-8000-000000000201'),
  ('ca110000-0000-4000-8000-000000000308', 'ca110000-0000-4000-8000-000000000001', 'Concepto cuenta ajena', 'gasto', 'salida', 'ca110000-0000-4000-8000-000000000201'),
  ('ca110000-0000-4000-8000-000000000309', 'ca110000-0000-4000-8000-000000000001', 'Concepto designación revocada', 'gasto', 'salida', 'ca110000-0000-4000-8000-000000000201');
update public.transaction_concepts set is_active = false
where id = 'ca110000-0000-4000-8000-000000000303';

insert into public.bank_accounts (id, dealer_id, name, currency, balance)
values ('ca110000-0000-4000-8000-000000000401', 'ca110000-0000-4000-8000-000000000001', 'Banco test', 'DOP', 0);
insert into public.transactions (
  id, dealer_id, bank_account_id, type, amount, currency, date, origin_type, concept_id
) values (
  'ca110000-0000-4000-8000-000000000501', 'ca110000-0000-4000-8000-000000000001',
  'ca110000-0000-4000-8000-000000000401', 'expense', 25, 'DOP', current_date, 'manual',
  'ca110000-0000-4000-8000-000000000301'
);

select has_table('public', 'transaction_concept_proposals', 'approval proposals table exists');
select has_table('public', 'transaction_concept_approvers', 'designations table exists');
select has_index('public', 'transaction_concept_proposals', 'transaction_concept_proposals_pending_key', 'only one pending proposal per concept');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000102","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000102', true);
select throws_ok(
  $$insert into public.transaction_concepts (dealer_id, name, scope, direction, account_id)
    values ('ca110000-0000-4000-8000-000000000001', 'Directa finance', 'gasto', 'salida', 'ca110000-0000-4000-8000-000000000202')$$,
  '42501', null, 'finance cannot assign account_id directly'
);
select set_config('autiva.concept_account_approval', 'on', true);
select throws_ok(
  $$insert into public.transaction_concepts (dealer_id, name, scope, direction, account_id)
    values ('ca110000-0000-4000-8000-000000000001', 'GUC forjado', 'gasto', 'salida', 'ca110000-0000-4000-8000-000000000202')$$,
  '42501', null, 'forged approval GUC does not grant account assignment'
);
select throws_ok(
  $$update public.transaction_concepts set account_id = 'ca110000-0000-4000-8000-000000000202'
    where id = 'ca110000-0000-4000-8000-000000000301'$$,
  '42501', null, 'finance cannot update account_id directly'
);
select lives_ok(
  $$insert into public.transaction_concepts (dealer_id, name, scope, direction)
    values ('ca110000-0000-4000-8000-000000000001', 'Alta sin cuenta', 'caja', 'entrada')$$,
  'creating a concept without an account is allowed'
);
select lives_ok(
  $$update public.transaction_concepts set name = 'Concepto histórico editado'
    where id = 'ca110000-0000-4000-8000-000000000301'$$,
  'editing a concept name without changing its account is allowed'
);
reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select throws_ok(
  $$insert into public.transaction_concepts (dealer_id, name, scope, direction, account_id)
    values ('ca110000-0000-4000-8000-000000000001', 'Directa service baseline', 'gasto', 'salida', 'ca110000-0000-4000-8000-000000000202')$$,
  '42501', null, 'service_role cannot assign account_id directly in the baseline'
);
select throws_ok(
  $$update public.transaction_concepts set account_id = 'ca110000-0000-4000-8000-000000000202'
    where id = 'ca110000-0000-4000-8000-000000000301'$$,
  '42501', null, 'service_role cannot update account_id directly in the baseline'
);
select set_config('autiva.concept_account_approval', 'on', true);
select throws_ok(
  $$insert into public.transaction_concepts (dealer_id, name, scope, direction, account_id)
    values ('ca110000-0000-4000-8000-000000000001', 'GUC service baseline', 'gasto', 'salida', 'ca110000-0000-4000-8000-000000000202')$$,
  '42501', null, 'forged approval GUC does not grant service_role account assignment'
);
select throws_ok(
  $$update public.transaction_concepts set account_id = 'ca110000-0000-4000-8000-000000000202'
    where id = 'ca110000-0000-4000-8000-000000000301'$$,
  '42501', null, 'forged approval GUC does not grant service_role account updates'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000102","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000102', true);
select is(
  public.propose_transaction_concept_account('ca110000-0000-4000-8000-000000000301', 'ca110000-0000-4000-8000-000000000202') is not null,
  true,
  'finance can propose an account change'
);
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000103","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000103', true);
select throws_ok(
  $$select public.propose_transaction_concept_account('ca110000-0000-4000-8000-000000000301', 'ca110000-0000-4000-8000-000000000202')$$,
  '42501', null, 'viewer cannot propose without finance write access'
);
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000106","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000106', true);
select throws_ok(
  $$select public.propose_transaction_concept_account('ca110000-0000-4000-8000-000000000301', 'ca110000-0000-4000-8000-000000000202')$$,
  '42501', null, 'an inactive profile cannot propose an account change'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000102","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000102', true);
select throws_ok(
  $$insert into public.transaction_concept_approvers (dealer_id, profile_id, designated_by)
    values ('ca110000-0000-4000-8000-000000000001', 'ca110000-0000-4000-8000-000000000101', 'ca110000-0000-4000-8000-000000000102')$$,
  '42501', null, 'finance cannot designate approvers'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000101","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000101', true);
select lives_ok(
  $$insert into public.transaction_concept_approvers (dealer_id, profile_id, designated_by)
    values ('ca110000-0000-4000-8000-000000000001', 'ca110000-0000-4000-8000-000000000102', 'ca110000-0000-4000-8000-000000000101')$$,
  'an authenticated owner can designate an active finance profile'
);
select throws_ok(
  $$insert into public.transaction_concept_approvers (dealer_id, profile_id, designated_by)
    values ('ca110000-0000-4000-8000-000000000001', 'ca110000-0000-4000-8000-000000000106', 'ca110000-0000-4000-8000-000000000101')$$,
  '23514', null, 'an inactive profile cannot be designated'
);
select throws_ok(
  $$insert into public.transaction_concept_approvers (dealer_id, profile_id, designated_by)
    values ('ca110000-0000-4000-8000-000000000001', 'ca110000-0000-4000-8000-000000000104', 'ca110000-0000-4000-8000-000000000101')$$,
  '23514', null, 'a sales profile cannot be designated'
);
select throws_ok(
  $$insert into public.transaction_concept_approvers (dealer_id, profile_id, designated_by)
    values ('ca110000-0000-4000-8000-000000000001', 'ca110000-0000-4000-8000-000000000105', 'ca110000-0000-4000-8000-000000000101')$$,
  '23514', null, 'a profile from another dealer cannot be designated'
);
reset role;
select throws_ok(
  $$insert into public.transaction_concept_approvers (dealer_id, profile_id, designated_by)
    values ('ca110000-0000-4000-8000-000000000001', 'ca110000-0000-4000-8000-000000000101', 'ca110000-0000-4000-8000-000000000101')$$,
  '23514', null, 'an owner cannot designate themself'
);
select is(
  (select account_id from public.transaction_concepts where id = 'ca110000-0000-4000-8000-000000000301'),
  'ca110000-0000-4000-8000-000000000201'::uuid,
  'designation does not itself change the current account'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000102","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000102', true);
select throws_ok(
  $$select public.propose_transaction_concept_account('ca110000-0000-4000-8000-000000000301', 'ca110000-0000-4000-8000-000000000202')$$,
  '23505', null, 'a second pending proposal for the same concept is rejected'
);
select is(
  (select status from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000301'),
  'pending',
  'proposal starts pending'
);
select is(
  (select proposed_by from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000301'),
  'ca110000-0000-4000-8000-000000000102'::uuid,
  'proposal records the session actor'
);
select is(
  (select previous_account_id from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000301'),
  null::uuid,
  'previous account is not recorded before approval'
);
select is(
  (select account_id from public.transaction_concepts where id = 'ca110000-0000-4000-8000-000000000301'),
  'ca110000-0000-4000-8000-000000000201'::uuid,
  'proposing does not change the current account'
);
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000103","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000103', true);
select lives_ok(
  $$select public.decide_transaction_concept_account(
      (select id from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000301' and status = 'pending'),
      'approved', null)$$,
  'a designated viewer can decide'
);
reset role;

select is(
  (select account_id from public.transaction_concepts where id = 'ca110000-0000-4000-8000-000000000301'),
  'ca110000-0000-4000-8000-000000000202'::uuid,
  'approval applies the proposed account'
);
select is(
  (select previous_account_id from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000301'),
  'ca110000-0000-4000-8000-000000000201'::uuid,
  'approval records the prior account'
);
select is(
  (select status from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000301'),
  'approved',
  'viewer decision records approval'
);
select is(
  (select concept_name from public.transactions where id = 'ca110000-0000-4000-8000-000000000501'),
  'Concepto histórico',
  'account approval preserves transaction concept-name history'
);
select is(
  (select count(*) from public.transactions where concept_id = 'ca110000-0000-4000-8000-000000000301'),
  1::bigint,
  'account approval preserves existing transactions'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000102","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000102', true);
select public.propose_transaction_concept_account('ca110000-0000-4000-8000-000000000304', 'ca110000-0000-4000-8000-000000000202');
select lives_ok(
  $$select public.decide_transaction_concept_account(
      (select id from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000304' and status = 'pending'),
      'rejected', 'Retiro por el proponente')$$,
  'a proposer can withdraw their own pending proposal'
);
select is(
  (select status from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000304'),
  'rejected',
  'withdrawal marks the proposal rejected'
);
select is(
  (select rejection_reason from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000304'),
  'Retiro por el proponente',
  'withdrawal stores its reason'
);
select is(
  (select account_id from public.transaction_concepts where id = 'ca110000-0000-4000-8000-000000000304'),
  'ca110000-0000-4000-8000-000000000201'::uuid,
  'withdrawal leaves the assigned account unchanged'
);
select public.propose_transaction_concept_account('ca110000-0000-4000-8000-000000000305', 'ca110000-0000-4000-8000-000000000202');
select throws_ok(
  $$select public.decide_transaction_concept_account(
      (select id from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000305' and status = 'pending'),
      'approved', null)$$,
  '42501', null, 'a designated proposer cannot approve their own proposal'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000101","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000101', true);
select lives_ok(
  $$update public.transaction_concept_approvers set is_active = false
    where dealer_id = 'ca110000-0000-4000-8000-000000000001' and profile_id = 'ca110000-0000-4000-8000-000000000103'$$,
  'an authenticated owner can revoke an approver designation'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000102","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000102', true);
select public.propose_transaction_concept_account('ca110000-0000-4000-8000-000000000309', 'ca110000-0000-4000-8000-000000000202');
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000103","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000103', true);
select throws_ok(
  $$select public.decide_transaction_concept_account(
      (select id from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000309' and status = 'pending'),
      'approved', null)$$,
  '42501', null, 'a revoked approver cannot decide a pending proposal'
);
reset role;
select is(
  (select status from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000309'),
  'pending',
  'revocation leaves the proposal pending'
);
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000101","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000101', true);
update public.transaction_concept_approvers set is_active = true
where dealer_id = 'ca110000-0000-4000-8000-000000000001' and profile_id = 'ca110000-0000-4000-8000-000000000103';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000102","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000102', true);
select public.propose_transaction_concept_account('ca110000-0000-4000-8000-000000000306', 'ca110000-0000-4000-8000-000000000202');
reset role;
set local session_replication_role = replica;
update public.accounting_accounts set is_active = false where id = 'ca110000-0000-4000-8000-000000000202';
set local session_replication_role = origin;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000103","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000103', true);
select throws_ok(
  $$select public.decide_transaction_concept_account(
      (select id from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000306' and status = 'pending'),
      'approved', null)$$,
  '23514', null, 'approval rejects an account that became inactive'
);
reset role;
set local session_replication_role = replica;
update public.accounting_accounts set is_active = true where id = 'ca110000-0000-4000-8000-000000000202';
set local session_replication_role = origin;
select is(
  (select status from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000306'),
  'pending',
  'inactive-account rejection leaves the proposal pending'
);
select is(
  (select account_id from public.transaction_concepts where id = 'ca110000-0000-4000-8000-000000000306'),
  'ca110000-0000-4000-8000-000000000201'::uuid,
  'inactive-account rejection leaves the current account unchanged'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000102","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000102', true);
select public.propose_transaction_concept_account('ca110000-0000-4000-8000-000000000307', 'ca110000-0000-4000-8000-000000000202');
reset role;
update public.accounting_accounts set is_postable = false where id = 'ca110000-0000-4000-8000-000000000202';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000103","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000103', true);
select throws_ok(
  $$select public.decide_transaction_concept_account(
      (select id from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000307' and status = 'pending'),
      'approved', null)$$,
  '23514', null, 'approval rejects an account that became non-postable'
);
reset role;
update public.accounting_accounts set is_postable = true where id = 'ca110000-0000-4000-8000-000000000202';
select is(
  (select status from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000307'),
  'pending',
  'non-postable-account rejection leaves the proposal pending'
);
select is(
  (select account_id from public.transaction_concepts where id = 'ca110000-0000-4000-8000-000000000307'),
  'ca110000-0000-4000-8000-000000000201'::uuid,
  'non-postable-account rejection leaves the current account unchanged'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000102","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000102', true);
select public.propose_transaction_concept_account('ca110000-0000-4000-8000-000000000308', 'ca110000-0000-4000-8000-000000000202');
reset role;
update public.accounting_accounts set dealer_id = 'ca110000-0000-4000-8000-000000000002'
where id = 'ca110000-0000-4000-8000-000000000202';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000103","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000103', true);
select throws_ok(
  $$select public.decide_transaction_concept_account(
      (select id from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000308' and status = 'pending'),
      'approved', null)$$,
  '23514', null, 'approval rejects an account moved to another dealer'
);
reset role;
update public.accounting_accounts set dealer_id = 'ca110000-0000-4000-8000-000000000001'
where id = 'ca110000-0000-4000-8000-000000000202';
select is(
  (select status from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000308'),
  'pending',
  'foreign-account rejection leaves the proposal pending'
);
select is(
  (select account_id from public.transaction_concepts where id = 'ca110000-0000-4000-8000-000000000308'),
  'ca110000-0000-4000-8000-000000000201'::uuid,
  'foreign-account rejection leaves the current account unchanged'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000102","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000102', true);
select public.propose_transaction_concept_account('ca110000-0000-4000-8000-000000000302', 'ca110000-0000-4000-8000-000000000202');
reset role;
update public.transaction_concepts set is_active = false
where id = 'ca110000-0000-4000-8000-000000000302';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000103","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000103', true);
select throws_ok(
  $$select public.decide_transaction_concept_account(
      (select id from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000302' and status = 'pending'),
      'approved', null)$$,
  '23514', null, 'approving fails when the concept became inactive'
);
reset role;
select is(
  (select status from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000302'),
  'pending',
  'inactive-concept rejection leaves proposal pending'
);
select is(
  (select account_id from public.transaction_concepts where id = 'ca110000-0000-4000-8000-000000000302'),
  'ca110000-0000-4000-8000-000000000201'::uuid,
  'inactive-concept rejection leaves the current account unchanged'
);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000102","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000102', true);
select throws_ok(
  $$select public.propose_transaction_concept_account('ca110000-0000-4000-8000-000000000301', 'ca110000-0000-4000-8000-000000000202')$$,
  '23514', null, 'proposing the already-current account is rejected'
);
select throws_ok(
  $$select public.propose_transaction_concept_account('ca110000-0000-4000-8000-000000000303', 'ca110000-0000-4000-8000-000000000202')$$,
  '23514', null, 'proposing for an inactive concept is rejected'
);
reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
reset role;
select is(
  (select account_id from public.transaction_concepts where id = 'ca110000-0000-4000-8000-000000000301'),
  'ca110000-0000-4000-8000-000000000202'::uuid,
  'rejected proposals leave the assigned account unchanged'
);

insert into public.transaction_concepts (id, dealer_id, name, scope, direction, account_id, is_active)
values ('ca110000-0000-4000-8000-000000000399', 'ca110000-0000-4000-8000-000000000001', 'Sin cuenta inicial', 'gasto', 'salida', null, true);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000102","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000102', true);
select public.propose_transaction_concept_account('ca110000-0000-4000-8000-000000000399', 'ca110000-0000-4000-8000-000000000202');
select set_config('request.jwt.claims', '{"sub":"ca110000-0000-4000-8000-000000000103","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'ca110000-0000-4000-8000-000000000103', true);
select throws_ok(
  $$select public.decide_transaction_concept_account(
      (select id from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000399' and status = 'pending'),
      null, null)$$,
  '22023', null, 'a null decision is rejected'
);
select is(
  (select status from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000399'),
  'pending',
  'a null decision leaves the proposal pending'
);
select lives_ok(
  $$select public.decide_transaction_concept_account(
      (select id from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000399' and status = 'pending'),
      'approved', null)$$,
  'approving first account for a concept without prior account succeeds'
);
reset role;
select is(
  (select previous_account_id from public.transaction_concept_proposals where concept_id = 'ca110000-0000-4000-8000-000000000399' and status = 'approved'),
  null::uuid,
  'first account approval keeps previous_account_id as null'
);

select * from finish();
rollback;
