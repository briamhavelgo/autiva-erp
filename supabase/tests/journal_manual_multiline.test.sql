begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into public.dealers (id, name, slug, status)
values
  ('d2111111-1111-4111-8111-000000000001', 'Journal A', 'journal-a', 'active'),
  ('d2222222-2222-4222-8222-000000000002', 'Journal B', 'journal-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'd2111111-1111-4111-8111-000000000901',
   'authenticated', 'authenticated', 'journal-finance@example.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}',
   '{"full_name":"Journal Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'd2222222-2222-4222-8222-000000000902',
   'authenticated', 'authenticated', 'journal-b@example.test', '', now(),
   '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}',
   '{"full_name":"Journal B"}', now(), now());
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'd2111111-1111-4111-8111-000000000001', role = 'finance'
where id = 'd2111111-1111-4111-8111-000000000901';
update public.profiles
set dealer_id = 'd2222222-2222-4222-8222-000000000002', role = 'finance'
where id = 'd2222222-2222-4222-8222-000000000902';
select set_config('autiva.bypass_profile_trigger', 'false', true);
insert into public.dealer_accounting_profiles (
  dealer_id, version, status, legal_name, document_number, framework_code, framework_name,
  effective_from, approved_at, approver_name, approver_function, evidence_reference
) values (
  'd2111111-1111-4111-8111-000000000001', 1, 'active', 'Journal A', '000000001',
  'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test'
);

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('d2111111-1111-4111-8111-000000000101', 'd2111111-1111-4111-8111-000000000001', '1100', 'Caja', 'asset'),
  ('d2111111-1111-4111-8111-000000000102', 'd2111111-1111-4111-8111-000000000001', '4100', 'Ingresos', 'income');
insert into public.accounting_periods (dealer_id, name, starts_on, ends_on)
values ('d2111111-1111-4111-8111-000000000001', '2026', '2026-01-01', '2026-12-31');
insert into public.journal_entries (id, dealer_id, entry_date, description)
values
  ('d2111111-1111-4111-8111-000000000301', 'd2111111-1111-4111-8111-000000000001', '2026-03-01', 'Descuadre divisa'),
  ('d2111111-1111-4111-8111-000000000302', 'd2111111-1111-4111-8111-000000000001', '2026-03-02', 'Borrador'),
  ('d2222222-2222-4222-8222-000000000303', 'd2222222-2222-4222-8222-000000000002', '2026-03-02', 'Otro dealer');
insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, exchange_rate, memo)
values
  ('d2111111-1111-4111-8111-000000000001', 'd2111111-1111-4111-8111-000000000301', 'd2111111-1111-4111-8111-000000000101', 100, 0, 'USD', 6050, 0, 60.5, 'Débito'),
  ('d2111111-1111-4111-8111-000000000001', 'd2111111-1111-4111-8111-000000000301', 'd2111111-1111-4111-8111-000000000102', 0, 99.99, 'USD', 0, 6050, 60.5, 'Crédito'),
  ('d2111111-1111-4111-8111-000000000001', 'd2111111-1111-4111-8111-000000000302', 'd2111111-1111-4111-8111-000000000101', 10, 0, 'DOP', 10, 0, null, 'Original'),
  ('d2111111-1111-4111-8111-000000000001', 'd2111111-1111-4111-8111-000000000302', 'd2111111-1111-4111-8111-000000000102', 0, 10, 'DOP', 0, 10, null, 'Contrapartida');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select throws_ok(
  $$select public.post_journal_entry('d2111111-1111-4111-8111-000000000301')$$,
  '23514', null,
  'manual entry out of balance in document currency is rejected'
);
select lives_ok(
  $$select public.update_journal_entry_draft(
    'd2111111-1111-4111-8111-000000000302',
    '{"entry_date":"2026-03-03","description":"Editado","reason":"Reclasificación","document_number":"DOC-2"}',
    '[{"account_id":"d2111111-1111-4111-8111-000000000101","debit":20,"credit":0,"currency":"DOP","base_debit":20,"base_credit":0,"memo":"Nueva línea débito"},{"account_id":"d2111111-1111-4111-8111-000000000102","debit":0,"credit":20,"currency":"DOP","base_debit":0,"base_credit":20,"memo":"Nueva línea crédito"}]'::jsonb
  )$$,
  'a draft can be updated with header and lines'
);
select is(
  (select description from public.journal_entries where id = 'd2111111-1111-4111-8111-000000000302'),
  'Editado',
  'draft update persists the description'
);
select lives_ok(
  $$select public.delete_journal_entry_draft('d2111111-1111-4111-8111-000000000302')$$,
  'a draft can be deleted'
);
select is(
  (select count(*)::int from public.journal_entries where id = 'd2111111-1111-4111-8111-000000000302'),
  0,
  'draft deletion removes the entry'
);

reset role;
select set_config('request.jwt.claims', '{"sub":"d2222222-2222-4222-8222-000000000902","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'd2222222-2222-4222-8222-000000000902', true);
set local role authenticated;
select throws_ok(
  $$select public.update_journal_entry_draft(
    'd2111111-1111-4111-8111-000000000301',
    '{"entry_date":"2026-03-03","description":"Intruso"}',
    '[]'::jsonb
  )$$,
  '42501', null,
  'a user from another dealer cannot update a draft'
);

reset role;
insert into public.journal_entries (id, dealer_id, entry_date, description)
values ('d2111111-1111-4111-8111-000000000304', 'd2111111-1111-4111-8111-000000000001', '2026-03-05', 'Período');
update public.accounting_periods
set status = 'closed'
where dealer_id = 'd2111111-1111-4111-8111-000000000001' and name = '2026';
insert into public.accounting_periods (dealer_id, name, starts_on, ends_on)
values ('d2111111-1111-4111-8111-000000000001', '2027', '2027-01-01', '2027-12-31');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select throws_ok(
  $$select public.update_journal_entry_draft(
    'd2111111-1111-4111-8111-000000000304',
    '{"entry_date":"2026-03-06","description":"Cerrado"}',
    '[{"account_id":"d2111111-1111-4111-8111-000000000101","debit":5,"credit":0,"currency":"DOP","base_debit":5,"base_credit":0},{"account_id":"d2111111-1111-4111-8111-000000000102","debit":0,"credit":5,"currency":"DOP","base_debit":0,"base_credit":5}]'::jsonb
  )$$,
  '23514', null,
  'a draft cannot be dated in a closed period'
);
select lives_ok(
  $$select public.update_journal_entry_draft(
    'd2111111-1111-4111-8111-000000000304',
    '{"entry_date":"2027-03-06","description":"Abierto"}',
    '[{"account_id":"d2111111-1111-4111-8111-000000000101","debit":5,"credit":0,"currency":"DOP","base_debit":5,"base_credit":0},{"account_id":"d2111111-1111-4111-8111-000000000102","debit":0,"credit":5,"currency":"DOP","base_debit":0,"base_credit":5}]'::jsonb
  )$$,
  'a draft can be dated in an open period'
);

reset role;
insert into public.journal_entries (id, dealer_id, entry_date, description)
values ('d2111111-1111-4111-8111-000000000305', 'd2111111-1111-4111-8111-000000000001', '2027-05-01', 'A reversar');
insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, memo)
values
  ('d2111111-1111-4111-8111-000000000001', 'd2111111-1111-4111-8111-000000000305', 'd2111111-1111-4111-8111-000000000101', 50, 0, 'DOP', 50, 0, 'Débito'),
  ('d2111111-1111-4111-8111-000000000001', 'd2111111-1111-4111-8111-000000000305', 'd2111111-1111-4111-8111-000000000102', 0, 50, 'DOP', 0, 50, 'Crédito');
update public.journal_entries set status = 'posted' where id = 'd2111111-1111-4111-8111-000000000305';

select set_config('request.jwt.claims', '{"sub":"d2111111-1111-4111-8111-000000000901","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'd2111111-1111-4111-8111-000000000901', true);
set local role authenticated;
select lives_ok(
  $$select public.reverse_journal_entry(
    'd2111111-1111-4111-8111-000000000305', '2027-06-01', 'Error de digitación'
  )$$,
  'a posted entry can be reversed with a reason'
);
select is(
  (select reason from public.journal_entries
   where reversal_of = 'd2111111-1111-4111-8111-000000000305'),
  'Error de digitación',
  'the reversal entry stores the reversal reason'
);

select * from finish();
rollback;
