create extension if not exists pgtap with schema extensions;

begin;
select plan(18);

insert into public.dealers (id, name, slug, status)
values ('ad711111-1111-4111-8111-111111111111', 'Terminal outbox', 'terminal-outbox-test', 'active');
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'ad711111-1111-4111-8111-111111111112',
  'authenticated', 'authenticated', 'terminal-outbox@example.test', '', now(),
  '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}',
  '{"full_name":"Terminal outbox"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'ad711111-1111-4111-8111-111111111111', role = 'finance'
where id = 'ad711111-1111-4111-8111-111111111112';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_accounting_profiles (
  dealer_id, version, status, legal_name, document_number, framework_code, framework_name,
  effective_from, approved_at, approver_name, approver_function, evidence_reference
) values (
  'ad711111-1111-4111-8111-111111111111', 1, 'active', 'Terminal outbox', '000000001',
  'niif_pymes', 'NIIF para Pymes', '2026-01-01', now(), 'QA', 'QA', 'test'
);
insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('ad711111-1111-4111-8111-111111111201', 'ad711111-1111-4111-8111-111111111111', '1100', 'CxC', 'asset'),
  ('ad711111-1111-4111-8111-111111111202', 'ad711111-1111-4111-8111-111111111111', '1110', 'Caja', 'asset'),
  ('ad711111-1111-4111-8111-111111111203', 'ad711111-1111-4111-8111-111111111111', '1120', 'Banco', 'asset'),
  ('ad711111-1111-4111-8111-111111111204', 'ad711111-1111-4111-8111-111111111111', '1200', 'Inventario', 'asset'),
  ('ad711111-1111-4111-8111-111111111205', 'ad711111-1111-4111-8111-111111111111', '2100', 'CxP', 'liability'),
  ('ad711111-1111-4111-8111-111111111206', 'ad711111-1111-4111-8111-111111111111', '4100', 'Ingresos', 'income'),
  ('ad711111-1111-4111-8111-111111111207', 'ad711111-1111-4111-8111-111111111111', '3100', 'Resultado', 'equity'),
  ('ad711111-1111-4111-8111-111111111208', 'ad711111-1111-4111-8111-111111111111', '1130', 'Activo operativo', 'asset');
insert into public.accounting_periods (id, dealer_id, name, starts_on, ends_on, status)
values (
  'ad711111-1111-4111-8111-111111111301', 'ad711111-1111-4111-8111-111111111111',
  '2026', '2026-01-01', '2026-12-31', 'open'
);
insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
values
  ('ad711111-1111-4111-8111-111111111111', 'sale_credit', 'accounts_receivable', 'ad711111-1111-4111-8111-111111111201'),
  ('ad711111-1111-4111-8111-111111111111', 'sale_credit', 'sales_revenue', 'ad711111-1111-4111-8111-111111111206'),
  ('ad711111-1111-4111-8111-111111111111', 'purchase_credit', 'accounts_payable', 'ad711111-1111-4111-8111-111111111205'),
  ('ad711111-1111-4111-8111-111111111111', 'transfer', 'cash', 'ad711111-1111-4111-8111-111111111202'),
  ('ad711111-1111-4111-8111-111111111111', 'transfer', 'bank', 'ad711111-1111-4111-8111-111111111203'),
  ('ad711111-1111-4111-8111-111111111111', 'purchase_credit', 'inventory', 'ad711111-1111-4111-8111-111111111204');
insert into public.dealer_accounting_settings (dealer_id, default_result_account_id)
values ('ad711111-1111-4111-8111-111111111111', 'ad711111-1111-4111-8111-111111111207');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status)
values (
  'ad711111-1111-4111-8111-111111111401', 'ad711111-1111-4111-8111-111111111111',
  'TERM-COST', 'TERM-COST-VIN-0001', 'Toyota', 'Corolla', 'reserved'
);
insert into public.sale_orders (id, dealer_id, order_no, status)
values (
  'ad711111-1111-4111-8111-111111111402', 'ad711111-1111-4111-8111-111111111111',
  'TERM-COGS', 'confirmed'
);
insert into public.invoices (
  id, dealer_id, order_id, invoice_no, ncf_type, ncf, customer_name, subtotal, itbis, total, currency, issue_date
) values (
  'ad711111-1111-4111-8111-111111111403', 'ad711111-1111-4111-8111-111111111111',
  'ad711111-1111-4111-8111-111111111402', 'TERM-COGS', 'B01', 'B0100000101',
  'Cliente', 100, 0, 100, 'DOP', '2026-06-01'
);
select ok(
  exists (
    select 1 from public.accounting_event_outbox
    where dealer_id = 'ad711111-1111-4111-8111-111111111111'
      and source_type = 'invoice_revenue'
      and source_id = 'ad711111-1111-4111-8111-111111111403'
      and status = 'processed'
      and processed_entry_id is not null
  ),
  'invoice trigger event posts successfully instead of becoming a hidden close blocker'
);
select public.import_accounting_auxiliaries(
  'ad711111-1111-4111-8111-111111111111', null, 'ad711111-1111-4111-8111-111111111301', '2026-12-31',
  '[
    {"role":"accounts_receivable","reference":"AR-0","amount":"100","currency":"DOP","exchange_rate":null},
    {"role":"accounts_payable","reference":"AP-0","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"cash","reference":"CASH-0","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"bank","reference":"BANK-0","amount":"0","currency":"DOP","exchange_rate":null},
    {"role":"inventory","reference":"INV-0","amount":"0","currency":"DOP","exchange_rate":null}
  ]'::jsonb,
  'terminal-outbox-aux-2026'
);
insert into public.vehicle_cost_components (
  id, dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization,
  validation_status, accounting_status, document_ref
) values
  ('ad711111-1111-4111-8111-111111111411', 'ad711111-1111-4111-8111-111111111111',
   'ad711111-1111-4111-8111-111111111401', 'freight', 100, 'DOP', 100, 'capitalize',
   'validated', 'failed', 'TERM-COST-SUPERSEDED'),
  ('ad711111-1111-4111-8111-111111111412', 'ad711111-1111-4111-8111-111111111111',
   'ad711111-1111-4111-8111-111111111401', 'repair', 25, 'DOP', 25, 'expense',
   'validated', 'failed', 'TERM-COST-FAILED'),
  ('ad711111-1111-4111-8111-111111111413', 'ad711111-1111-4111-8111-111111111111',
   'ad711111-1111-4111-8111-111111111401', 'insurance', 40, 'DOP', 40, 'expense',
   'validated', 'pending', 'TERM-COST-PENDING');
insert into public.accounting_event_outbox (
  dealer_id, event_type, source_type, source_id, entry_date, description, amounts, status,
  currency, vehicle_id, sale_order_id, invoice_id, last_error
) values
  ('ad711111-1111-4111-8111-111111111111', 'vehicle_cost_capitalized', 'vehicle_cost_component',
   'ad711111-1111-4111-8111-111111111411', '2026-06-01', 'Costo vehículo superseded', '{"inventory":100}',
   'superseded', 'DOP', 'ad711111-1111-4111-8111-111111111401', null, null, null),
  ('ad711111-1111-4111-8111-111111111111', 'cost_of_sale', 'vehicle_cost_cogs_adjustment',
   'ad711111-1111-4111-8111-111111111411', '2026-06-01', 'Ajuste COGS superseded', '{"cost_of_sales":100}',
   'superseded', 'DOP', 'ad711111-1111-4111-8111-111111111401',
   'ad711111-1111-4111-8111-111111111402', 'ad711111-1111-4111-8111-111111111403', null),
  ('ad711111-1111-4111-8111-111111111111', 'vehicle_cost_expensed', 'vehicle_cost_component',
   'ad711111-1111-4111-8111-111111111412', '2026-06-03', 'Costo vehículo failed', '{"cost_of_sales":25}',
   'failed', 'DOP', 'ad711111-1111-4111-8111-111111111401', null, null, 'Cuenta de costo no configurada'),
  ('ad711111-1111-4111-8111-111111111111', 'vehicle_cost_expensed', 'vehicle_cost_component',
   'ad711111-1111-4111-8111-111111111413', '2026-06-02', 'Costo vehículo pending', '{"cost_of_sales":40}',
   'pending', 'DOP', 'ad711111-1111-4111-8111-111111111401', null, null, null);

insert into public.journal_entries (id, dealer_id, entry_date, description)
values (
  'ad711111-1111-4111-8111-111111111501', 'ad711111-1111-4111-8111-111111111111',
  '2026-06-01', 'Revenue for annual close'
);
insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, base_debit, base_credit)
values
  ('ad711111-1111-4111-8111-111111111111', 'ad711111-1111-4111-8111-111111111501', 'ad711111-1111-4111-8111-111111111208', 100, 0, 100, 0),
  ('ad711111-1111-4111-8111-111111111111', 'ad711111-1111-4111-8111-111111111501', 'ad711111-1111-4111-8111-111111111206', 0, 100, 0, 100);
select public.post_journal_entry('ad711111-1111-4111-8111-111111111501');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ad711111-1111-4111-8111-111111111112","role":"authenticated"}', true);
select is(
  (select count(*)::int from public.get_accounting_event_reconciliation()
   where source_id = 'ad711111-1111-4111-8111-111111111411' and source_type = 'vehicle_cost_component'),
  1, 'real vehicle cost component remains in reconciliation'
);
select is(
  (select outbox_status || '/' || reconciliation_status || '/' || document_no || '/'
          || vehicle_id::text || '/' || coalesce(invoice_id::text, 'null')
   from public.get_accounting_event_reconciliation()
   where source_id = 'ad711111-1111-4111-8111-111111111411' and source_type = 'vehicle_cost_component'),
  'superseded/superseded/TERM-COST-SUPERSEDED/ad711111-1111-4111-8111-111111111401/null',
  'component status and vehicle metadata are preserved without pretending it is an invoice'
);
select is(
  (select outbox_status || '/' || reconciliation_status || '/' || document_no || '/'
          || invoice_id::text || '/' || vehicle_id::text
   from public.get_accounting_event_reconciliation()
   where source_id = 'ad711111-1111-4111-8111-111111111411' and source_type = 'vehicle_cost_cogs_adjustment'),
  'superseded/superseded/TERM-COGS/ad711111-1111-4111-8111-111111111403/ad711111-1111-4111-8111-111111111401',
  'the same component COGS adjustment keeps its real event and invoice metadata'
);
select is(
  (select outbox_status || '/' || reconciliation_status || '/' || last_error from public.get_accounting_event_reconciliation()
   where source_id = 'ad711111-1111-4111-8111-111111111412' and source_type = 'vehicle_cost_component'),
  'failed/failed/Cuenta de costo no configurada', 'a genuine failed vehicle cost remains an alert with its error'
);
select is(
  (select count(*)::int from public.get_accounting_event_reconciliation('2026-06-02', '2026-12-31')
   where source_id = 'ad711111-1111-4111-8111-111111111411'),
  0, 'component events honor the requested date range'
);

reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(
  public.preview_accounting_year_close('ad711111-1111-4111-8111-111111111111', 2026)->>'pending_outbox_count',
  '2', 'annual preview counts pending and failed but excludes superseded'
);
update public.accounting_event_outbox
set entry_date = '2027-01-01'
where dealer_id = 'ad711111-1111-4111-8111-111111111111'
  and source_type = 'vehicle_cost_component'
  and source_id = 'ad711111-1111-4111-8111-111111111413';
select is(
  public.preview_accounting_year_close('ad711111-1111-4111-8111-111111111111', 2026)->>'pending_outbox_count',
  '1', 'annual preview counts a failed event after pending is moved out of range'
);
select throws_ok(
  $$select public.close_accounting_year(
    'ad711111-1111-4111-8111-111111111111', 2026,
    'ad711111-1111-4111-8111-111111111207', 'Failed event blocks close', null, false
  )$$,
  '23514', 'El cierre anual requiere resolver los eventos contables pendientes.',
  'failed event blocks annual close'
);
select throws_ok(
  $$select public.close_accounting_period('ad711111-1111-4111-8111-111111111301', 'Failed event blocks close')$$,
  '23514', 'Hay eventos contables pendientes o fallidos hasta la fecha de corte.',
  'failed event blocks monthly close'
);
update public.accounting_event_outbox
set entry_date = '2026-06-02'
where dealer_id = 'ad711111-1111-4111-8111-111111111111'
  and source_type = 'vehicle_cost_component'
  and source_id = 'ad711111-1111-4111-8111-111111111413';
update public.accounting_event_outbox
set entry_date = '2027-01-01'
where dealer_id = 'ad711111-1111-4111-8111-111111111111'
  and source_type = 'vehicle_cost_component'
  and source_id = 'ad711111-1111-4111-8111-111111111412';
select is(
  public.preview_accounting_year_close('ad711111-1111-4111-8111-111111111111', 2026)->>'pending_outbox_count',
  '1', 'annual preview counts a pending event after failed is moved out of range'
);
select throws_ok(
  $$select public.close_accounting_year(
    'ad711111-1111-4111-8111-111111111111', 2026,
    'ad711111-1111-4111-8111-111111111207', 'Pending event blocks close', null, false
  )$$,
  '23514', 'El cierre anual requiere resolver los eventos contables pendientes.',
  'pending event blocks annual close'
);
select throws_ok(
  $$select public.close_accounting_period('ad711111-1111-4111-8111-111111111301', 'Pending event blocks close')$$,
  '23514', 'Hay eventos contables pendientes o fallidos hasta la fecha de corte.',
  'pending event blocks monthly close'
);
update public.accounting_event_outbox
set entry_date = '2027-01-01'
where dealer_id = 'ad711111-1111-4111-8111-111111111111'
  and source_type = 'vehicle_cost_component'
  and source_id = 'ad711111-1111-4111-8111-111111111413';
select is(
  public.preview_accounting_year_close('ad711111-1111-4111-8111-111111111111', 2026)->>'pending_outbox_count',
  '0', 'annual preview excludes superseded when active events are outside the year'
);
select lives_ok(
  $$select public.close_accounting_year(
    'ad711111-1111-4111-8111-111111111111', 2026,
    'ad711111-1111-4111-8111-111111111207', 'Superseded event is terminal', null, false
  )$$,
  'annual close accepts a superseded event'
);
select lives_ok(
  $$select public.close_accounting_period('ad711111-1111-4111-8111-111111111301', 'Superseded event is terminal')$$,
  'monthly close accepts a superseded event'
);
select is(
  (select status from public.accounting_periods where id = 'ad711111-1111-4111-8111-111111111301'),
  'closed', 'monthly close persists after ignoring the terminal event'
);
select is(
  (select count(*)::int from public.journal_entries
   where dealer_id = 'ad711111-1111-4111-8111-111111111111' and source_type = 'year_close' and status = 'posted'),
  1, 'annual close is actually posted'
);

reset role;
select * from finish();
rollback;
