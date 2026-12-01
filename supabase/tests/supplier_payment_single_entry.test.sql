create extension if not exists pgtap with schema extensions;

-- Un pago a proveedor deja un solo asiento, con o sin factura 606, y su anulación lo revierte.
begin;
select plan(17);

insert into public.dealers (id, name, slug, status)
values ('b9606606-0000-4000-8000-000000000001', 'Pago único A', 'pago-unico-a', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'b9606606-0000-4000-8000-000000000002', 'authenticated', 'authenticated',
  'pago-unico-a@example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas pago único"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'b9606606-0000-4000-8000-000000000001', role = 'finance'
where id = 'b9606606-0000-4000-8000-000000000002';

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('b9606606-0000-4000-8000-000000000001', 1, 'active', 'Pago único A', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('b9606606-0000-4000-8000-000000000101', 'b9606606-0000-4000-8000-000000000001', '1200', 'Inventario', 'asset'),
  ('b9606606-0000-4000-8000-000000000102', 'b9606606-0000-4000-8000-000000000001', '2100', 'CxP', 'liability'),
  ('b9606606-0000-4000-8000-000000000103', 'b9606606-0000-4000-8000-000000000001', '1100-B', 'Banco', 'asset'),
  ('b9606606-0000-4000-8000-000000000104', 'b9606606-0000-4000-8000-000000000001', '1100-C', 'Caja', 'asset'),
  ('b9606606-0000-4000-8000-000000000105', 'b9606606-0000-4000-8000-000000000001', '2400', 'Retenciones por pagar', 'liability'),
  ('b9606606-0000-4000-8000-000000000106', 'b9606606-0000-4000-8000-000000000001', '1300', 'ITBIS adelantado', 'asset');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('b9606606-0000-4000-8000-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
values
  ('b9606606-0000-4000-8000-000000000001', 'purchase_credit', 'inventory', 'b9606606-0000-4000-8000-000000000101'),
  ('b9606606-0000-4000-8000-000000000001', 'purchase_credit', 'tax_receivable', 'b9606606-0000-4000-8000-000000000106'),
  ('b9606606-0000-4000-8000-000000000001', 'purchase_credit', 'accounts_payable', 'b9606606-0000-4000-8000-000000000102'),
  ('b9606606-0000-4000-8000-000000000001', 'supplier_payment_withholding', 'accounts_payable', 'b9606606-0000-4000-8000-000000000102'),
  ('b9606606-0000-4000-8000-000000000001', 'supplier_payment_withholding', 'bank', 'b9606606-0000-4000-8000-000000000103'),
  ('b9606606-0000-4000-8000-000000000001', 'supplier_payment_withholding', 'cash', 'b9606606-0000-4000-8000-000000000104'),
  ('b9606606-0000-4000-8000-000000000001', 'supplier_payment_withholding', 'withholding_payable', 'b9606606-0000-4000-8000-000000000105');

insert into public.suppliers (id, dealer_id, name)
values ('b9606606-0000-4000-8000-000000000201', 'b9606606-0000-4000-8000-000000000001', 'Proveedor pago único');

insert into public.payables (id, dealer_id, supplier_id, description, amount, currency, status)
values
  ('b9606606-0000-4000-8000-000000000301', 'b9606606-0000-4000-8000-000000000001', 'b9606606-0000-4000-8000-000000000201', 'Factura con 606', 1000, 'DOP', 'open'),
  ('b9606606-0000-4000-8000-000000000302', 'b9606606-0000-4000-8000-000000000001', 'b9606606-0000-4000-8000-000000000201', 'Deuda sin factura 606', 1000, 'DOP', 'open'),
  ('b9606606-0000-4000-8000-000000000303', 'b9606606-0000-4000-8000-000000000001', 'b9606606-0000-4000-8000-000000000201', 'Factura 606 pagada en efectivo', 1000, 'DOP', 'open');

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_goods, source_file_path,
  source_mime, currency, exchange_rate, default_payment_form, created_by
) values (
  'b9606606-0000-4000-8000-000000000401', 'b9606606-0000-4000-8000-000000000001',
  'b9606606-0000-4000-8000-000000000201', 'Proveedor pago único', 1, 'enc-pago-unico', 'hash-pago-unico',
  'B0100000901', '2026-11-11', 2, 1000,
  'b9606606-0000-4000-8000-000000000001/606/pago-unico.pdf', 'application/pdf', 'DOP', 1, 4,
  'b9606606-0000-4000-8000-000000000002'
);

select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ---------------------------------------------------------------------
-- A. Pago con factura 606 y retenciones (transferencia)
-- ---------------------------------------------------------------------
select is(
  public.record_supplier_payable_payment(
    'b9606606-0000-4000-8000-000000000001', 'b9606606-0000-4000-8000-000000000002',
    'b9606606-0000-4000-8000-000000000501', 'b9606606-0000-4000-8000-000000000301',
    500, '2026-11-20', 'transfer', 'Pago con retenciones', 'b9606606-0000-4000-8000-000000000401',
    2::smallint, 1::numeric, 90::numeric, 1::smallint, 10::numeric
  ),
  'b9606606-0000-4000-8000-000000000501'::uuid,
  'el pago con factura 606 se registra'
);

create temp view pago_a as
select e.id as entry_id, e.status, e.source_type, l.account_id, l.debit, l.credit
from public.journal_entries e
join public.journal_lines l on l.entry_id = e.id and l.dealer_id = e.dealer_id
where e.dealer_id = 'b9606606-0000-4000-8000-000000000001'
  and (
    (e.source_type = 'payment_supplier' and e.source_id = 'b9606606-0000-4000-8000-000000000501')
    or (e.source_type = 'supplier_tax_payment' and e.source_id in (
      select s.id from public.supplier_tax_document_payments s where s.payment_id = 'b9606606-0000-4000-8000-000000000501'
    ))
  );

select is((select count(distinct entry_id) from pago_a), 1::bigint, 'un pago con 606 deja un solo asiento');
select is(
  (select coalesce(sum(debit), 0) from pago_a where account_id = 'b9606606-0000-4000-8000-000000000102'),
  600.00::numeric,
  'cuentas por pagar se debita por el pago más las retenciones (500 + 100)'
);
select is(
  (select coalesce(sum(credit), 0) from pago_a where account_id = 'b9606606-0000-4000-8000-000000000103'),
  500.00::numeric,
  'el banco se acredita solo por el pago'
);
select is(
  (select coalesce(sum(credit), 0) from pago_a where account_id = 'b9606606-0000-4000-8000-000000000105'),
  100.00::numeric,
  'retenciones por pagar se acredita por las retenciones'
);
select is(
  (select sum(debit) - sum(credit) from pago_a),
  0.00::numeric,
  'el asiento del pago cuadra'
);

select public.void_supplier_payable_payment(
  'b9606606-0000-4000-8000-000000000001', 'b9606606-0000-4000-8000-000000000002',
  'b9606606-0000-4000-8000-000000000501', 'Pago duplicado'
);

select is(
  (select coalesce(sum(debit) - sum(credit), 0) from pago_a where account_id = 'b9606606-0000-4000-8000-000000000102'),
  600.00::numeric,
  'el asiento original sigue visible y debita cuentas por pagar 600'
);
select is(
  (select count(*) from public.journal_entries e
   where e.dealer_id = 'b9606606-0000-4000-8000-000000000001' and e.status = 'reversed'
     and e.source_type in ('payment_supplier', 'supplier_tax_payment')
     and e.id in (select entry_id from pago_a)),
  1::bigint,
  'anular marca el asiento original como revertido'
);
select is(
  (select coalesce(sum(l.debit - l.credit), 0)
   from public.journal_entries e
   join public.journal_lines l on l.entry_id = e.id and l.dealer_id = e.dealer_id
   where e.dealer_id = 'b9606606-0000-4000-8000-000000000001'
     and l.account_id = 'b9606606-0000-4000-8000-000000000102'
     and (e.source_type like 'payment_supplier%' or e.source_type like 'supplier_tax_payment%')
     and (e.source_id = 'b9606606-0000-4000-8000-000000000501'
          or e.source_id in (select s.id from public.supplier_tax_document_payments s where s.payment_id = 'b9606606-0000-4000-8000-000000000501'))),
  0.00::numeric,
  'tras anular, cuentas por pagar queda en cero'
);
select is(
  (select coalesce(sum(l.credit - l.debit), 0)
   from public.journal_entries e
   join public.journal_lines l on l.entry_id = e.id and l.dealer_id = e.dealer_id
   where e.dealer_id = 'b9606606-0000-4000-8000-000000000001'
     and l.account_id = 'b9606606-0000-4000-8000-000000000103'
     and (e.source_type like 'payment_supplier%' or e.source_type like 'supplier_tax_payment%')
     and (e.source_id = 'b9606606-0000-4000-8000-000000000501'
          or e.source_id in (select s.id from public.supplier_tax_document_payments s where s.payment_id = 'b9606606-0000-4000-8000-000000000501'))),
  0.00::numeric,
  'tras anular, el banco queda en cero'
);

-- ---------------------------------------------------------------------
-- B. Pago sin factura 606: sigue dejando un asiento
-- ---------------------------------------------------------------------
select is(
  public.record_supplier_payable_payment(
    'b9606606-0000-4000-8000-000000000001', 'b9606606-0000-4000-8000-000000000002',
    'b9606606-0000-4000-8000-000000000502', 'b9606606-0000-4000-8000-000000000302',
    300, '2026-11-21', 'transfer', 'Pago sin 606', null,
    null::smallint, null::numeric, 0::numeric, null::smallint, 0::numeric
  ),
  'b9606606-0000-4000-8000-000000000502'::uuid,
  'el pago sin factura 606 se registra'
);
select is(
  (select count(*) from public.journal_entries
   where dealer_id = 'b9606606-0000-4000-8000-000000000001'
     and source_type = 'payment_supplier' and source_id = 'b9606606-0000-4000-8000-000000000502'),
  1::bigint,
  'un pago sin 606 deja un solo asiento'
);
select is(
  (select l.debit from public.journal_entries e
   join public.journal_lines l on l.entry_id = e.id and l.dealer_id = e.dealer_id
   where e.source_type = 'payment_supplier' and e.source_id = 'b9606606-0000-4000-8000-000000000502'
     and l.account_id = 'b9606606-0000-4000-8000-000000000102'),
  300.00::numeric,
  'el pago sin 606 debita cuentas por pagar por el monto pagado'
);

-- ---------------------------------------------------------------------
-- C. Pago con factura 606 en efectivo: sale de caja, no de banco
-- ---------------------------------------------------------------------
select is(
  public.record_supplier_payable_payment(
    'b9606606-0000-4000-8000-000000000001', 'b9606606-0000-4000-8000-000000000002',
    'b9606606-0000-4000-8000-000000000503', 'b9606606-0000-4000-8000-000000000303',
    200, '2026-11-22', 'cash', 'Pago en efectivo', 'b9606606-0000-4000-8000-000000000401',
    1::smallint, 1::numeric, 0::numeric, null::smallint, 0::numeric
  ),
  'b9606606-0000-4000-8000-000000000503'::uuid,
  'el pago en efectivo con factura 606 se registra'
);

create temp view pago_c as
select e.id as entry_id, l.account_id, l.debit, l.credit
from public.journal_entries e
join public.journal_lines l on l.entry_id = e.id and l.dealer_id = e.dealer_id
where e.dealer_id = 'b9606606-0000-4000-8000-000000000001'
  and (
    (e.source_type = 'payment_supplier' and e.source_id = 'b9606606-0000-4000-8000-000000000503')
    or (e.source_type = 'supplier_tax_payment' and e.source_id in (
      select s.id from public.supplier_tax_document_payments s where s.payment_id = 'b9606606-0000-4000-8000-000000000503'
    ))
  );

select is((select count(distinct entry_id) from pago_c), 1::bigint, 'un pago en efectivo con 606 deja un solo asiento');
select is(
  (select coalesce(sum(credit), 0) from pago_c where account_id = 'b9606606-0000-4000-8000-000000000104'),
  200.00::numeric,
  'el pago en efectivo acredita caja'
);
select is(
  (select coalesce(sum(credit), 0) from pago_c where account_id = 'b9606606-0000-4000-8000-000000000103'),
  0.00::numeric,
  'el pago en efectivo no acredita banco'
);

select * from finish();
rollback;
