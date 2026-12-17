create extension if not exists pgtap with schema extensions;

begin;
select plan(30);

insert into public.dealers (id, name, slug, status)
values ('e9444444-4444-4444-8444-000000000001', 'Adjustment guard', 'adjustment-guard', 'active');

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('e9444444-4444-4444-8444-000000000001', 1, 'active', 'Adjustment guard', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('e9444444-4444-4444-8444-000000000101', 'e9444444-4444-4444-8444-000000000001', '1100', 'Caja', 'asset'),
  ('e9444444-4444-4444-8444-000000000102', 'e9444444-4444-4444-8444-000000000001', '2100', 'Pasivo', 'liability'),
  ('e9444444-4444-4444-8444-000000000103', 'e9444444-4444-4444-8444-000000000001', '3100', 'Resultado', 'equity'),
  ('e9444444-4444-4444-8444-000000000104', 'e9444444-4444-4444-8444-000000000001', '4100', 'Ingresos', 'income'),
  ('e9444444-4444-4444-8444-000000000105', 'e9444444-4444-4444-8444-000000000001', '5100', 'Gastos', 'expense');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status, is_adjustment)
values
  ('e9444444-4444-4444-8444-000000000001', '2026 regular', '2026-01-01', '2026-12-31', 'open', false),
  ('e9444444-4444-4444-8444-000000000001', '2026 adjustment', '2026-12-31', '2026-12-31', 'open', true);

insert into public.dealer_accounting_settings (dealer_id, default_result_account_id)
values ('e9444444-4444-4444-8444-000000000001', 'e9444444-4444-4444-8444-000000000103');

insert into public.journal_entries (id, dealer_id, entry_date, description, source_type, source_id)
values
  ('e9444444-4444-4444-8444-000000000201', 'e9444444-4444-4444-8444-000000000001', '2026-06-01', 'Resultado previo al cierre', 'guard_fixture', 'e9444444-4444-4444-8444-000000000301'),
  ('e9444444-4444-4444-8444-000000000209', 'e9444444-4444-4444-8444-000000000001', '2026-06-02', 'Segundo resultado previo al cierre', 'guard_fixture', 'e9444444-4444-4444-8444-000000000309');

insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit)
values
  ('e9444444-4444-4444-8444-000000000001', 'e9444444-4444-4444-8444-000000000201', 'e9444444-4444-4444-8444-000000000101', 100, 0, 'DOP', 100, 0),
  ('e9444444-4444-4444-8444-000000000001', 'e9444444-4444-4444-8444-000000000201', 'e9444444-4444-4444-8444-000000000104', 0, 100, 'DOP', 0, 100),
  ('e9444444-4444-4444-8444-000000000001', 'e9444444-4444-4444-8444-000000000209', 'e9444444-4444-4444-8444-000000000101', 50, 0, 'DOP', 50, 0),
  ('e9444444-4444-4444-8444-000000000001', 'e9444444-4444-4444-8444-000000000209', 'e9444444-4444-4444-8444-000000000104', 0, 50, 'DOP', 0, 50);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select ok(not has_schema_privilege('anon', 'private', 'USAGE'), 'anon cannot access the private schema');
select ok(not has_schema_privilege('authenticated', 'private', 'USAGE'), 'authenticated cannot access the private schema');
select ok(not has_schema_privilege('service_role', 'private', 'USAGE'), 'service_role cannot access the private schema');
select ok(not has_table_privilege('service_role', (
  select c.oid from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'private' and c.relname = 'accounting_year_close_capabilities'
), 'SELECT'), 'service_role cannot read close capabilities');
select ok(not has_table_privilege('service_role', (
  select c.oid from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'private' and c.relname = 'accounting_year_close_capabilities'
), 'INSERT'), 'service_role cannot create close capabilities');
select ok(not has_table_privilege('service_role', (
  select c.oid from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'private' and c.relname = 'accounting_year_close_capabilities'
), 'UPDATE'), 'service_role cannot alter close capabilities');
select ok(not has_table_privilege('service_role', (
  select c.oid from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'private' and c.relname = 'accounting_year_close_capabilities'
), 'DELETE'), 'service_role cannot delete close capabilities');
select public.post_journal_entry('e9444444-4444-4444-8444-000000000201');
select public.post_journal_entry('e9444444-4444-4444-8444-000000000209');

select lives_ok(
  $$select public.close_accounting_year(
    'e9444444-4444-4444-8444-000000000001',
    2026,
    'e9444444-4444-4444-8444-000000000103',
    'Cierre de prueba',
    null,
    false
  )$$,
  'the annual close still posts into an open adjustment period'
);
select lives_ok(
  $$set constraints journal_entries_posting_guard_deferred immediate$$,
  'deferred posting constraints execute without invalidating pre-close posted entries'
);
select is(
  (select status from public.accounting_periods where dealer_id = 'e9444444-4444-4444-8444-000000000001' and is_adjustment = false),
  'open',
  'the regular period remains open after the annual close'
);
select is(
  (select status from public.accounting_periods where dealer_id = 'e9444444-4444-4444-8444-000000000001' and is_adjustment = true),
  'open',
  'the adjustment period remains open after the annual close'
);
select is(
  (select count(*) from public.journal_entries where dealer_id = 'e9444444-4444-4444-8444-000000000001' and source_type = 'year_close' and status = 'posted'),
  1::bigint,
  'the original annual close entry is posted exactly once'
);

insert into public.journal_entries (id, dealer_id, entry_date, description, source_type, source_id)
values (
  'e9444444-4444-4444-8444-000000000206',
  'e9444444-4444-4444-8444-000000000001',
  '2026-12-31',
  'Cierre anual fuera del RPC',
  'year_close',
  'e9444444-4444-4444-8444-000000000406'
);
insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit)
values
  ('e9444444-4444-4444-8444-000000000001', 'e9444444-4444-4444-8444-000000000206', 'e9444444-4444-4444-8444-000000000101', 100, 0, 'DOP', 100, 0),
  ('e9444444-4444-4444-8444-000000000001', 'e9444444-4444-4444-8444-000000000206', 'e9444444-4444-4444-8444-000000000104', 0, 100, 'DOP', 0, 100);
select throws_ok(
  $$select public.post_journal_entry('e9444444-4444-4444-8444-000000000206')$$,
  '23514',
  'El cierre anual solo puede generarse mediante el flujo interno validado.',
  'a service-role posting cannot forge the reserved annual-close source'
);

update public.dealer_accounting_profiles
set status = 'retired'
where dealer_id = 'e9444444-4444-4444-8444-000000000001' and version = 1;
insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name,
   fiscal_year_start_month, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('e9444444-4444-4444-8444-000000000001', 2, 'active', 'Adjustment guard', '000000001',
        'niif_pymes', 'NIIF para Pymes', 7, current_date, now(), 'QA', 'QA', 'test');
insert into public.journal_entries (id, dealer_id, entry_date, description, source_type, source_id)
values ('e9444444-4444-4444-8444-000000000207', 'e9444444-4444-4444-8444-000000000001',
        '2026-06-15', 'Posting del ejercicio histórico', 'guard_fixture',
        'e9444444-4444-4444-8444-000000000307');
insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit)
values
  ('e9444444-4444-4444-8444-000000000001', 'e9444444-4444-4444-8444-000000000207', 'e9444444-4444-4444-8444-000000000101', 10, 0, 'DOP', 10, 0),
  ('e9444444-4444-4444-8444-000000000001', 'e9444444-4444-4444-8444-000000000207', 'e9444444-4444-4444-8444-000000000102', 0, 10, 'DOP', 0, 10);
select throws_ok(
  $$select public.post_journal_entry('e9444444-4444-4444-8444-000000000207')$$,
  '23514',
  'Se requiere exactamente un período de ajuste abierto para contabilizar en este año.',
  'historical close boundaries remain stable after the active fiscal profile changes'
);

insert into public.journal_entries (
  id, dealer_id, entry_date, description, source_type, source_id, reversal_of
) values (
  'e9444444-4444-4444-8444-000000000208',
  'e9444444-4444-4444-8444-000000000001',
  '2027-01-01', 'Reverso de cierre no relacionado', 'year_close',
  'e9444444-4444-4444-8444-000000000302', 'e9444444-4444-4444-8444-000000000201'
);
insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit)
values
  ('e9444444-4444-4444-8444-000000000001', 'e9444444-4444-4444-8444-000000000208', 'e9444444-4444-4444-8444-000000000101', 10, 0, 'DOP', 10, 0),
  ('e9444444-4444-4444-8444-000000000001', 'e9444444-4444-4444-8444-000000000208', 'e9444444-4444-4444-8444-000000000102', 0, 10, 'DOP', 0, 10);
select throws_ok(
  $$select public.post_journal_entry('e9444444-4444-4444-8444-000000000208')$$,
  '23514',
  'El cierre anual solo puede generarse mediante el flujo interno validado.',
  'an unrelated entry cannot masquerade as a reversal of an annual close'
);
select throws_ok(
  $$update public.journal_entries set reversal_of = null, status = 'posted'
    where id = 'e9444444-4444-4444-8444-000000000208'$$,
  '23514',
  'La cabecera del asiento no se puede cambiar al contabilizarlo.',
  'posting validates NEW header values instead of relying on the persisted row'
);

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
values
  ('e9444444-4444-4444-8444-000000000001', 'sale_credit', 'accounts_receivable', 'e9444444-4444-4444-8444-000000000101'),
  ('e9444444-4444-4444-8444-000000000001', 'sale_credit', 'sales_revenue', 'e9444444-4444-4444-8444-000000000104');
select public.enqueue_accounting_event(
  'e9444444-4444-4444-8444-000000000001', 'sale_credit', 'guard_event',
  'e9444444-4444-4444-8444-000000000401', '2026-12-31', 'Evento posterior al cierre',
  '{"accounts_receivable":10,"sales_revenue":10}'::jsonb, 'DOP', 1, '{}'::jsonb
);
select is(
  public.process_accounting_event(
    (select id from public.accounting_event_outbox
     where source_type = 'guard_event' and source_id = 'e9444444-4444-4444-8444-000000000401')
  ),
  null::uuid,
  'the real outbox caller cannot post into a regular period after annual close'
);
select is(
  (select status from public.accounting_event_outbox
   where source_type = 'guard_event' and source_id = 'e9444444-4444-4444-8444-000000000401'),
  'failed',
  'a blocked outbox event remains visible as failed'
);
select is(
  (select count(*) from public.journal_entries
   where source_type = 'guard_event' and source_id = 'e9444444-4444-4444-8444-000000000401'),
  0::bigint,
  'the blocked outbox event leaves no partial journal entry'
);
select throws_ok(
  $$insert into public.journal_entries (
    dealer_id, entry_date, description, source_type, source_id, status
  ) values (
    'e9444444-4444-4444-8444-000000000001', '2026-12-31',
    'Insert directo posteado', 'guard_fixture', 'e9444444-4444-4444-8444-000000000306', 'posted'
  )$$,
  '23514',
  'Un asiento debe insertarse como borrador y contabilizarse después.',
  'direct inserts cannot bypass draft creation and posting validation'
);

insert into public.journal_entries (id, dealer_id, entry_date, description, source_type, source_id)
values
  ('e9444444-4444-4444-8444-000000000202', 'e9444444-4444-4444-8444-000000000001', '2026-06-15', 'Posting regular', 'guard_fixture', 'e9444444-4444-4444-8444-000000000302'),
  ('e9444444-4444-4444-8444-000000000203', 'e9444444-4444-4444-8444-000000000001', '2026-12-31', 'Posting balance ajuste', 'guard_fixture', 'e9444444-4444-4444-8444-000000000303'),
  ('e9444444-4444-4444-8444-000000000204', 'e9444444-4444-4444-8444-000000000001', '2026-12-31', 'Posting ingreso ajuste', 'guard_fixture', 'e9444444-4444-4444-8444-000000000304'),
  ('e9444444-4444-4444-8444-000000000205', 'e9444444-4444-4444-8444-000000000001', '2026-12-31', 'Posting gasto ajuste', 'guard_fixture', 'e9444444-4444-4444-8444-000000000305');

insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit)
values
  ('e9444444-4444-4444-8444-000000000001', 'e9444444-4444-4444-8444-000000000202', 'e9444444-4444-4444-8444-000000000101', 10, 0, 'DOP', 10, 0),
  ('e9444444-4444-4444-8444-000000000001', 'e9444444-4444-4444-8444-000000000202', 'e9444444-4444-4444-8444-000000000104', 0, 10, 'DOP', 0, 10),
  ('e9444444-4444-4444-8444-000000000001', 'e9444444-4444-4444-8444-000000000203', 'e9444444-4444-4444-8444-000000000101', 20, 0, 'DOP', 20, 0),
  ('e9444444-4444-4444-8444-000000000001', 'e9444444-4444-4444-8444-000000000203', 'e9444444-4444-4444-8444-000000000102', 0, 20, 'DOP', 0, 20),
  ('e9444444-4444-4444-8444-000000000001', 'e9444444-4444-4444-8444-000000000204', 'e9444444-4444-4444-8444-000000000101', 30, 0, 'DOP', 30, 0),
  ('e9444444-4444-4444-8444-000000000001', 'e9444444-4444-4444-8444-000000000204', 'e9444444-4444-4444-8444-000000000104', 0, 30, 'DOP', 0, 30),
  ('e9444444-4444-4444-8444-000000000001', 'e9444444-4444-4444-8444-000000000205', 'e9444444-4444-4444-8444-000000000105', 40, 0, 'DOP', 40, 0),
  ('e9444444-4444-4444-8444-000000000001', 'e9444444-4444-4444-8444-000000000205', 'e9444444-4444-4444-8444-000000000102', 0, 40, 'DOP', 0, 40);

select throws_ok(
  $$update public.journal_entries set status = 'posted'
    where id = 'e9444444-4444-4444-8444-000000000204'$$,
  '23514',
  'Después del cierre anual, el período de ajuste solo admite cuentas de balance.',
  'direct status updates cannot bypass the adjustment account guard'
);
select throws_ok(
  $$select public.post_journal_entry('e9444444-4444-4444-8444-000000000202')$$,
  '23514',
  'Se requiere exactamente un período de ajuste abierto para contabilizar en este año.',
  'posting in the regular period is blocked after annual close'
);
select lives_ok(
  $$select public.post_journal_entry('e9444444-4444-4444-8444-000000000203')$$,
  'a balance-only entry can post in the open adjustment period'
);
select throws_ok(
  $$select public.post_journal_entry('e9444444-4444-4444-8444-000000000204')$$,
  '23514',
  'Después del cierre anual, el período de ajuste solo admite cuentas de balance.',
  'an income account cannot post in the open adjustment period'
);
select throws_ok(
  $$select public.post_journal_entry('e9444444-4444-4444-8444-000000000205')$$,
  '23514',
  'Después del cierre anual, el período de ajuste solo admite cuentas de balance.',
  'an expense account cannot post in the open adjustment period'
);

select throws_ok(
  $$select public.reverse_journal_entry(
    'e9444444-4444-4444-8444-000000000209', '2026-12-31', 'Reverso posterior al cierre'
  )$$,
  '23514',
  'Después del cierre anual, el período de ajuste solo admite cuentas de balance.',
  'a reversal cannot move income into the adjustment period after annual close'
);
select is(
  (select status from public.journal_entries where id = 'e9444444-4444-4444-8444-000000000209'),
  'posted',
  'a rejected reversal leaves the original entry posted'
);
select lives_ok(
  $$select public.reverse_journal_entry(
    'e9444444-4444-4444-8444-000000000203', '2026-12-31', 'Reverso de balance posterior al cierre'
  )$$,
  'a balance-only entry can be reversed in the open adjustment period'
);
select throws_ok(
  $$select public.reverse_journal_entry(
     (select id from public.journal_entries
      where dealer_id = 'e9444444-4444-4444-8444-000000000001'
        and source_type = 'year_close'
        and source_id = '00000000-0000-0000-0000-000000002026'
        and status = 'posted' and reversal_of is null),
    '2026-12-31', 'Intento de reversar cierre anual'
  )$$,
  '23514',
  'Después del cierre anual, el período de ajuste solo admite cuentas de balance.',
  'a historical annual close cannot be reversed into an adjustment period'
);
select is(
  (select status from public.journal_entries
   where dealer_id = 'e9444444-4444-4444-8444-000000000001'
     and source_type = 'year_close'
     and source_id = '00000000-0000-0000-0000-000000002026'
     and status = 'posted' and reversal_of is null),
  'posted',
  'a rejected historical-close reversal leaves the close posted'
);
select * from finish();
rollback;
