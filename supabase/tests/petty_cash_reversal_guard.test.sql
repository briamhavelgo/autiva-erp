begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into public.dealers (id, name, slug, status)
values ('f9111111-1111-4111-8111-000000000001', 'Petty cash guard', 'petty-cash-reversal-guard', 'active');

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values
  ('f9111111-1111-4111-8111-000000000001', 1, 'active', 'Petty cash guard', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'f9111111-1111-4111-8111-000000000002',
  'authenticated', 'authenticated', 'petty-cash-guard@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Petty cash guard"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'f9111111-1111-4111-8111-000000000001', role = 'finance'
where id = 'f9111111-1111-4111-8111-000000000002';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('f9111111-1111-4111-8111-000000000011', 'f9111111-1111-4111-8111-000000000001', '1100', 'Caja', 'asset'),
  ('f9111111-1111-4111-8111-000000000012', 'f9111111-1111-4111-8111-000000000001', '5100', 'Gasto', 'expense');
insert into public.accounting_periods (id, dealer_id, name, starts_on, ends_on, status)
values ('f9111111-1111-4111-8111-000000000031', 'f9111111-1111-4111-8111-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.journal_entries (id, dealer_id, entry_date, description, source_type, source_id)
values
  ('f9111111-1111-4111-8111-000000000021', 'f9111111-1111-4111-8111-000000000001', '2026-06-01', 'Vale de caja chica', 'petty_cash_disbursement', 'f9111111-1111-4111-8111-000000000091'),
  ('f9111111-1111-4111-8111-000000000022', 'f9111111-1111-4111-8111-000000000001', '2026-06-01', 'Reposición de caja chica', 'petty_cash_replenishment', 'f9111111-1111-4111-8111-000000000092'),
  ('f9111111-1111-4111-8111-000000000023', 'f9111111-1111-4111-8111-000000000001', '2026-06-01', 'Ajuste manual', 'adjustment', 'f9111111-1111-4111-8111-000000000093');

insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, base_debit, base_credit)
values
  ('f9111111-1111-4111-8111-000000000001', 'f9111111-1111-4111-8111-000000000021', 'f9111111-1111-4111-8111-000000000012', 10, 0, 10, 0),
  ('f9111111-1111-4111-8111-000000000001', 'f9111111-1111-4111-8111-000000000021', 'f9111111-1111-4111-8111-000000000011', 0, 10, 0, 10),
  ('f9111111-1111-4111-8111-000000000001', 'f9111111-1111-4111-8111-000000000022', 'f9111111-1111-4111-8111-000000000011', 10, 0, 10, 0),
  ('f9111111-1111-4111-8111-000000000001', 'f9111111-1111-4111-8111-000000000022', 'f9111111-1111-4111-8111-000000000012', 0, 10, 0, 10),
  ('f9111111-1111-4111-8111-000000000001', 'f9111111-1111-4111-8111-000000000023', 'f9111111-1111-4111-8111-000000000011', 10, 0, 10, 0),
  ('f9111111-1111-4111-8111-000000000001', 'f9111111-1111-4111-8111-000000000023', 'f9111111-1111-4111-8111-000000000012', 0, 10, 0, 10);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select lives_ok(
  $$select public.post_journal_entry('f9111111-1111-4111-8111-000000000021')$$,
  'el asiento del vale queda contabilizado'
);
select lives_ok(
  $$select public.post_journal_entry('f9111111-1111-4111-8111-000000000022')$$,
  'el asiento de la reposición queda contabilizado'
);
select lives_ok(
  $$select public.post_journal_entry('f9111111-1111-4111-8111-000000000023')$$,
  'el asiento de otro origen queda contabilizado'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"f9111111-1111-4111-8111-000000000002"}', true);

select throws_ok(
  $$select public.reverse_journal_entry('f9111111-1111-4111-8111-000000000021', '2026-06-02', 'Reverso manual')$$,
  '42501', 'Los asientos de caja chica no se reversan desde el libro diario.',
  'un vale de caja chica no se reversa desde el libro diario'
);
select throws_ok(
  $$select public.reverse_journal_entry('f9111111-1111-4111-8111-000000000022', '2026-06-02', 'Reverso manual')$$,
  '42501', 'Los asientos de caja chica no se reversan desde el libro diario.',
  'una reposición de caja chica no se reversa desde el libro diario'
);
select is(
  (select status from public.journal_entries where id = 'f9111111-1111-4111-8111-000000000021'),
  'posted',
  'el intento rechazado deja el asiento del vale contabilizado'
);
select lives_ok(
  $$select public.reverse_journal_entry('f9111111-1111-4111-8111-000000000023', '2026-06-02', 'Corrección')$$,
  'un asiento de otro origen sí se reversa'
);

select * from finish();
rollback;
