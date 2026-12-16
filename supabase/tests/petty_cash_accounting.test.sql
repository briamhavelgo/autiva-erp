create extension if not exists pgtap with schema extensions;

begin;
select plan(71);

insert into public.dealers (id, name, slug, status)
values ('f2000000-0000-4000-8000-000000000001', 'Petty Cash Dealer', 'petty-cash-dealer', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f2000000-0000-4000-8000-000000000011', 'authenticated', 'authenticated', 'custodian@pc.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Custodian"}', now(), now()),
  ('00000000-0000-4000-8000-000000000000', 'f2000000-0000-4000-8000-000000000012', 'authenticated', 'authenticated', 'supervisor@pc.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Supervisor"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'f2000000-0000-4000-8000-000000000001',
    role = case id when 'f2000000-0000-4000-8000-000000000011' then 'finance'::public.user_role else 'owner'::public.user_role end
where id in ('f2000000-0000-4000-8000-000000000011', 'f2000000-0000-4000-8000-000000000012');
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('f2000000-0000-4000-8000-000000000001', 1, 'active', 'Petty Cash Dealer', '000000002', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('f2000000-0000-4000-8000-000000000051', 'f2000000-0000-4000-8000-000000000001', '110102', 'Caja Chica DOP', 'asset'::public.accounting_account_type),
  ('f2000000-0000-4000-8000-000000000052', 'f2000000-0000-4000-8000-000000000001', '110201', 'Banco DOP', 'asset'::public.accounting_account_type),
  ('f2000000-0000-4000-8000-000000000053', 'f2000000-0000-4000-8000-000000000001', '520101', 'Gastos menores', 'expense'::public.accounting_account_type);

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on)
values (
  'f2000000-0000-4000-8000-000000000001',
  to_char(current_date, 'YYYY-MM'),
  date_trunc('month', current_date)::date,
  (date_trunc('month', current_date) + interval '1 month - 1 day')::date
);

insert into public.bank_accounts (id, dealer_id, name, currency, accounting_account_id, balance, is_active)
values ('f2000000-0000-4000-8000-000000000101', 'f2000000-0000-4000-8000-000000000001', 'Banco Principal', 'DOP', 'f2000000-0000-4000-8000-000000000052', 50000, true);

insert into public.cash_boxes (id, dealer_id, name, currency, accounting_account_id, balance, opening_balance, is_active, open_at)
values
  ('f2000000-0000-4000-8000-000000000102', 'f2000000-0000-4000-8000-000000000001', 'Caja Chica Admin', 'DOP', 'f2000000-0000-4000-8000-000000000051', 10000, 10000, true, now()),
  ('f2000000-0000-4000-8000-000000000103', 'f2000000-0000-4000-8000-000000000001', 'Caja Sin Cuenta', 'DOP', null, 5000, 5000, true, now());

-- 1: Seguridad service_role
select set_config('request.jwt.claim.role', 'authenticated', true);
select throws_ok(
  $$select public.configure_petty_cash_box(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    'f2000000-0000-4000-8000-000000000102', 'f2000000-0000-4000-8000-000000000011',
    'f2000000-0000-4000-8000-000000000012', 10000, 2000, 3000, true
  )$$,
  '42501', null, 'authenticated caller cannot call configure_petty_cash_box'
);

-- 2: Caja sin cuenta contable rechazada
select set_config('request.jwt.claim.role', 'service_role', true);
select throws_ok(
  $$select public.configure_petty_cash_box(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000012',
    'f2000000-0000-4000-8000-000000000103', 'f2000000-0000-4000-8000-000000000011',
    'f2000000-0000-4000-8000-000000000012', 5000, null, null, true
  )$$,
  '23514', null, 'cash box without accounting_account_id cannot be configured as petty cash'
);

-- 3: Configurar caja chica válida
select lives_ok(
  $$select public.configure_petty_cash_box(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000012',
    'f2000000-0000-4000-8000-000000000102', 'f2000000-0000-4000-8000-000000000011',
    'f2000000-0000-4000-8000-000000000012', 10000, 2000, 3000, true
  )$$,
  'valid petty cash box is configured'
);
select ok(
  strpos(
    lower(pg_catalog.pg_get_functiondef(
      'public.formalize_petty_cash_disbursement(uuid,uuid,uuid,text,uuid,uuid,uuid)'::regprocedure
    )),
    'pg_advisory_xact_lock'
  ) < strpos(
    lower(pg_catalog.pg_get_functiondef(
      'public.formalize_petty_cash_disbursement(uuid,uuid,uuid,text,uuid,uuid,uuid)'::regprocedure
    )),
    'for update'
  ),
  'formalization acquires the dealer posting lock before locking the voucher or payable'
);

-- 4: Tope por desembolso rechazado
select throws_ok(
  $$select public.create_petty_cash_disbursement(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_boxes where cash_box_id = 'f2000000-0000-4000-8000-000000000102'),
    2500, current_date, 'Mensajero', 'Exceso de tope'
  )$$,
  '23514', null, 'disbursement exceeding max_disbursement_amount is rejected'
);

-- 5-6: Vale + devolución de sobrante
select lives_ok(
  $$select public.create_petty_cash_disbursement(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_boxes where cash_box_id = 'f2000000-0000-4000-8000-000000000102'),
    1500, current_date, 'Mensajero', 'Compra papelería'
  )$$,
  'valid disbursement is created'
);

select lives_ok(
  $$select public.return_petty_cash_surplus(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_disbursements where dealer_id = 'f2000000-0000-4000-8000-000000000001' limit 1),
    300
  )$$,
  'surplus return succeeds'
);

select is(
  (select net_amount from public.petty_cash_disbursements where dealer_id = 'f2000000-0000-4000-8000-000000000001' limit 1),
  1200.00::numeric,
  'net_amount reflects amount minus returned_amount'
);

-- 8a: la cuenta del gasto debe ser de tipo gasto (no una cuenta de activo)
select throws_ok(
  $$select public.formalize_petty_cash_disbursement(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_disbursements where dealer_id = 'f2000000-0000-4000-8000-000000000001' limit 1),
    'minor_expense', null, 'f2000000-0000-4000-8000-000000000052', null
  )$$,
  '23514', 'La cuenta del gasto debe ser de tipo gasto. Elige otra cuenta o un concepto cuya cuenta sea de gasto', 'formalizing against a non-expense account is rejected'
);

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values ('f2000000-0000-4000-8000-000000000054', 'f2000000-0000-4000-8000-000000000001', '410101', 'Ingresos de vehículos', 'income');

insert into public.transaction_concepts (id, dealer_id, name, scope, direction, account_id)
values ('f2000000-0000-4000-8000-000000000055', 'f2000000-0000-4000-8000-000000000001', 'Concepto de ingreso', 'gasto', 'salida', 'f2000000-0000-4000-8000-000000000054');

select throws_ok(
  $$select public.formalize_petty_cash_disbursement(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011', (select id from public.petty_cash_disbursements where dealer_id = 'f2000000-0000-4000-8000-000000000001' limit 1),
    'minor_expense', 'f2000000-0000-4000-8000-000000000055', null, null
  )$$,
  '23514', 'La cuenta del gasto debe ser de tipo gasto. Elige otra cuenta o un concepto cuya cuenta sea de gasto',
  'a concept linked to income is rejected by the expense account guard'
);

select throws_ok(
  $$select public.post_petty_cash_journal_entry(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011', current_date,
    'petty_cash_disbursement', (select id from public.petty_cash_disbursements where dealer_id = 'f2000000-0000-4000-8000-000000000001' limit 1), 'USD without exchange rate',
    'USD', 'f2000000-0000-4000-8000-000000000053', 'f2000000-0000-4000-8000-000000000051', 100
  )$$,
  '23514', 'La contabilización directa de caja chica solo admite DOP; no hay tasa de cambio configurada',
  'direct USD posting is rejected instead of using exchange rate 1'
);

update public.accounting_periods set status = 'closed' where dealer_id = 'f2000000-0000-4000-8000-000000000001';

select throws_ok(
  $$select public.formalize_petty_cash_disbursement(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011', (select id from public.petty_cash_disbursements where dealer_id = 'f2000000-0000-4000-8000-000000000001' limit 1), 'minor_expense', null, 'f2000000-0000-4000-8000-000000000053', null
  )$$,
  '23514', 'No hay un período contable abierto para la fecha del movimiento', 'a closed period rejects formalization'
);

select ok(
  (select status = 'pending_formalization' and formalized_at is null
   from public.petty_cash_disbursements where id = (select id from public.petty_cash_disbursements where dealer_id = 'f2000000-0000-4000-8000-000000000001' limit 1))
  and not exists (select 1 from public.journal_entries where dealer_id = 'f2000000-0000-4000-8000-000000000001' and source_type = 'petty_cash_disbursement'),
  'closed formalization and rejected USD posting leave no journal or status change'
);

update public.accounting_periods set status = 'open' where dealer_id = 'f2000000-0000-4000-8000-000000000001';

-- Formalización como gasto menor
select lives_ok(
  $$select public.formalize_petty_cash_disbursement(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_disbursements where dealer_id = 'f2000000-0000-4000-8000-000000000001' limit 1),
    'minor_expense', null, 'f2000000-0000-4000-8000-000000000053', null
  )$$,
  'formalize_petty_cash_disbursement posts minor expense journal entry'
);

-- 9-10: Solicitud de reposición y segregación estricta de aprobación
select lives_ok(
  $$select public.request_petty_cash_replenishment(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_boxes where cash_box_id = 'f2000000-0000-4000-8000-000000000102')
  )$$,
  'replenishment request is created'
);
select throws_ok(
  $$select public.request_petty_cash_replenishment(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_boxes where cash_box_id = 'f2000000-0000-4000-8000-000000000102')
  )$$,
  '22023', 'No hay vales formalizados pendientes de reposición', 'replaying the same request before another voucher is eligible creates no request'
);
select is(
  (select count(*) from public.petty_cash_replenishments
   where dealer_id = 'f2000000-0000-4000-8000-000000000001'),
  1::bigint,
  'request retry before a new eligible voucher leaves one replenishment'
);

select throws_ok(
  $$select public.decide_petty_cash_replenishment(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    (select replenishment_id from public.petty_cash_disbursements
     where dealer_id = 'f2000000-0000-4000-8000-000000000001' and description = 'Compra papelería'),
    'approved', null
  )$$,
  '42501', null, 'custodian/requester cannot self-approve replenishment'
);

-- 11-12: Supervisor aprueba y se paga desde banco
select lives_ok(
  $$select public.decide_petty_cash_replenishment(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000012',
    (select replenishment_id from public.petty_cash_disbursements
     where dealer_id = 'f2000000-0000-4000-8000-000000000001' and description = 'Compra papelería'),
    'approved', null
  )$$,
  'supervisor approves replenishment'
);

update public.accounting_periods set status = 'closed' where dealer_id = 'f2000000-0000-4000-8000-000000000001';

select throws_ok(
  $$select public.pay_petty_cash_replenishment(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000012',
    (select replenishment_id from public.petty_cash_disbursements
     where dealer_id = 'f2000000-0000-4000-8000-000000000001' and description = 'Compra papelería'),
    'f2000000-0000-4000-8000-000000000101', 'TRF-PC-CLOSED'
  )$$,
    '23514', 'No hay un período contable abierto para la fecha del movimiento', 'a closed period rejects the first replenishment payment'
);

select ok(
  (select status = 'approved' and paid_at is null and bank_transaction_id is null and cash_transaction_id is null
   from public.petty_cash_replenishments where id = (select replenishment_id from public.petty_cash_disbursements
     where dealer_id = 'f2000000-0000-4000-8000-000000000001' and description = 'Compra papelería'))
  and not exists (select 1 from public.transactions where dealer_id = 'f2000000-0000-4000-8000-000000000001' and reference = 'TRF-PC-CLOSED')
  and not exists (select 1 from public.journal_entries where dealer_id = 'f2000000-0000-4000-8000-000000000001' and source_type = 'petty_cash_replenishment'),
  'closed replenishment leaves no bank movement, cash movement, journal, or status change'
);

update public.accounting_periods set status = 'open' where dealer_id = 'f2000000-0000-4000-8000-000000000001';

select lives_ok(
  $$select public.pay_petty_cash_replenishment(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000012',
    (select replenishment_id from public.petty_cash_disbursements
     where dealer_id = 'f2000000-0000-4000-8000-000000000001' and description = 'Compra papelería'),
    'f2000000-0000-4000-8000-000000000101', 'TRF-PC-001'
  )$$,
  'paying replenishment from bank posts journal entry and marks disbursements replenished'
);

-- 13-15: los asientos de caja chica quedan contabilizados, no en borrador
select is(
  (select status from public.journal_entries where dealer_id = 'f2000000-0000-4000-8000-000000000001' and source_type = 'petty_cash_disbursement'),
  'posted',
  'formalizing a disbursement leaves its journal entry posted'
);

select is(
  (select status from public.journal_entries where dealer_id = 'f2000000-0000-4000-8000-000000000001' and source_type = 'petty_cash_replenishment'),
  'posted',
  'paying a replenishment leaves its journal entry posted'
);

select is(
  (select count(*) from public.journal_entries where dealer_id = 'f2000000-0000-4000-8000-000000000001' and source_type like 'petty_cash%' and status = 'draft'),
  0::bigint,
  'no petty cash journal entry is left in draft'
);

-- 16-22: formalizar un vale con factura 606 (antes fallaba por columnas inexistentes)
insert into public.accounting_accounts (id, dealer_id, code, name, type)
values ('f2000000-0000-4000-8000-000000000056', 'f2000000-0000-4000-8000-000000000001', '210101', 'Cuentas por pagar proveedores', 'liability');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
values ('f2000000-0000-4000-8000-000000000001', 'supplier_payment_withholding', 'accounts_payable', 'f2000000-0000-4000-8000-000000000056');

insert into public.suppliers (id, dealer_id, name)
values ('f2000000-0000-4000-8000-000000000301', 'f2000000-0000-4000-8000-000000000001', 'Proveedor 606 caja chica');

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_goods, source_file_path,
  source_mime, currency, exchange_rate, default_payment_form, created_by
) values (
  'f2000000-0000-4000-8000-000000000501', 'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000301',
  'Proveedor 606 caja chica', 1, 'enc-pc-606', 'hash-pc-606', 'B0100000901', current_date, 2, 600,
  'f2000000-0000-4000-8000-000000000001/606/pc-606.pdf', 'application/pdf', 'DOP', 1, 1, 'f2000000-0000-4000-8000-000000000011'
);

insert into public.payables (id, dealer_id, supplier_id, description, amount, currency, status, supplier_tax_document_id)
values ('f2000000-0000-4000-8000-000000000401', 'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000301', 'Factura 606 caja chica', 600, 'DOP', 'open', 'f2000000-0000-4000-8000-000000000501');

select lives_ok(
  $$select public.create_petty_cash_disbursement(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_boxes where cash_box_id = 'f2000000-0000-4000-8000-000000000102'),
    600, current_date, 'Proveedor 606 caja chica', 'Pago de factura con NCF'
  )$$,
  'a disbursement for a 606 invoice is created'
);

select lives_ok(
  $$select public.formalize_petty_cash_disbursement(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_disbursements where dealer_id = 'f2000000-0000-4000-8000-000000000001' and description = 'Pago de factura con NCF'),
    'supplier_606', null, null, 'f2000000-0000-4000-8000-000000000401'
  )$$,
  'formalizing a disbursement against a 606 payable succeeds'
);

select ok(
  (select d.status = 'formalized' and d.formalization_kind = 'supplier_606'
     and d.payable_id = 'f2000000-0000-4000-8000-000000000401'
     and d.supplier_tax_document_id = 'f2000000-0000-4000-8000-000000000501'
   from public.petty_cash_disbursements d where d.dealer_id = 'f2000000-0000-4000-8000-000000000001' and d.description = 'Pago de factura con NCF'),
  'the disbursement is formalized and linked to the payable and its 606 document'
);

select ok(
  (select p.status = 'paid' from public.payables p where p.id = 'f2000000-0000-4000-8000-000000000401')
  and (select count(*) = 1 from public.supplier_tax_document_payments e
       where e.document_id = 'f2000000-0000-4000-8000-000000000501' and e.paid_at = current_date and e.amount_paid = 600 and e.payment_id is not null),
  'the 606 payable is settled with one fiscal payment row linked to its payment'
);

-- Un solo asiento: acredita la caja chica, debita cuentas por pagar y queda contabilizado.
select ok(
  (select count(*) = 1 and bool_and(j.status = 'posted')
   from public.journal_entries j
   where j.dealer_id = 'f2000000-0000-4000-8000-000000000001' and j.source_type = 'supplier_tax_payment'
     and j.source_id = (select e.id from public.supplier_tax_document_payments e where e.document_id = 'f2000000-0000-4000-8000-000000000501'))
  and (select sum(l.credit) = 600 and sum(l.debit) = 600
       and bool_or(l.account_id = 'f2000000-0000-4000-8000-000000000051' and l.credit = 600)
       and bool_or(l.account_id = 'f2000000-0000-4000-8000-000000000056' and l.debit = 600)
       from public.journal_entries j join public.journal_lines l on l.entry_id = j.id
       where j.dealer_id = 'f2000000-0000-4000-8000-000000000001' and j.source_type = 'supplier_tax_payment'
         and j.source_id = (select e.id from public.supplier_tax_document_payments e where e.document_id = 'f2000000-0000-4000-8000-000000000501')),
  'the 606 payment leaves one posted entry: debit payables, credit the petty cash account'
);

select is(
  (select count(*) from public.journal_entries j
   where j.dealer_id = 'f2000000-0000-4000-8000-000000000001' and j.source_type = 'payment_supplier'
     and j.source_id = (select e.payment_id from public.supplier_tax_document_payments e where e.document_id = 'f2000000-0000-4000-8000-000000000501')),
  0::bigint,
  'the payments row does not queue a second entry for the same 606 payment'
);

select lives_ok(
  $$select public.create_petty_cash_disbursement(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_boxes where cash_box_id = 'f2000000-0000-4000-8000-000000000102'),
    100, current_date, 'Proveedor 606 caja chica', 'Segundo pago de la misma factura'
  )$$,
  'a second disbursement is created'
);

select throws_ok(
  $$select public.formalize_petty_cash_disbursement(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_disbursements where dealer_id = 'f2000000-0000-4000-8000-000000000001' and description = 'Segundo pago de la misma factura'),
    'supplier_606', null, null, 'f2000000-0000-4000-8000-000000000401'
  )$$,
  '23514', 'La cuenta por pagar 606 no existe o no está abierta', 'an already settled 606 payable cannot be paid again from petty cash'
);

-- Reenvíos secuenciales: verificar guards por estado y contar efectos persistidos.
select lives_ok(
  $$select public.create_petty_cash_disbursement(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_boxes where cash_box_id = 'f2000000-0000-4000-8000-000000000102'),
    100, current_date, 'Proveedor de prueba', 'Dos envíos idénticos'
  )$$,
  'a repeated create payload is accepted as a separate intent because the RPC has no submission key'
);
select lives_ok(
  $$select public.create_petty_cash_disbursement(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_boxes where cash_box_id = 'f2000000-0000-4000-8000-000000000102'),
    100, current_date, 'Proveedor de prueba', 'Dos envíos idénticos'
  )$$,
  'same create payload can represent a second independent intent'
);
select is(
  (select count(*) from public.petty_cash_disbursements
   where dealer_id = 'f2000000-0000-4000-8000-000000000001' and description = 'Dos envíos idénticos'),
  2::bigint,
  'two identical create calls persist two distinct vouchers, without assuming an idempotency key'
);
select is(
  (select count(*) from public.transactions
   where dealer_id = 'f2000000-0000-4000-8000-000000000001' and note = 'Vale caja chica: Dos envíos idénticos'),
  2::bigint,
  'each separately accepted voucher has one linked movement'
);

select throws_ok(
  $$select public.formalize_petty_cash_disbursement(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_disbursements where description = 'Compra papelería' and dealer_id = 'f2000000-0000-4000-8000-000000000001'),
    'minor_expense', null, 'f2000000-0000-4000-8000-000000000053', null
  )$$,
  '23514', 'El vale no está pendiente de formalización', 'replaying formalization of the same voucher is rejected by its state guard'
);
select is(
  (select count(*) from public.journal_entries
   where dealer_id = 'f2000000-0000-4000-8000-000000000001'
     and source_type = 'petty_cash_disbursement'
     and source_id = (select id from public.petty_cash_disbursements where description = 'Compra papelería' and dealer_id = 'f2000000-0000-4000-8000-000000000001')),
  1::bigint,
  'formalization retry leaves one expense journal entry'
);

select lives_ok(
  $$select public.request_petty_cash_replenishment(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_boxes where cash_box_id = 'f2000000-0000-4000-8000-000000000102')
  )$$,
  'a later request is valid because the 606 voucher became eligible after the first replenishment'
);
select is(
  (select count(*) from public.petty_cash_replenishments
   where dealer_id = 'f2000000-0000-4000-8000-000000000001'),
  2::bigint,
  'the 606 voucher creates a distinct legitimate second replenishment'
);

select lives_ok(
  $$select public.decide_petty_cash_replenishment(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000012',
    (select replenishment_id from public.petty_cash_disbursements
     where dealer_id = 'f2000000-0000-4000-8000-000000000001' and description = 'Pago de factura con NCF'),
    'approved', null
  )$$,
  'the second replenishment can be approved for its newly eligible 606 voucher'
);
select throws_ok(
  $$select public.decide_petty_cash_replenishment(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000012',
    (select replenishment_id from public.petty_cash_disbursements
     where dealer_id = 'f2000000-0000-4000-8000-000000000001' and description = 'Pago de factura con NCF'),
    'approved', null
  )$$,
  '23514', 'La solicitud de reposición no está pendiente de aprobación', 'replaying a decision is rejected by the pending-approval state guard'
);
select is(
  (select status from public.petty_cash_replenishments
   where id = (select replenishment_id from public.petty_cash_disbursements
               where dealer_id = 'f2000000-0000-4000-8000-000000000001' and description = 'Pago de factura con NCF')),
  'approved',
  'decision retry leaves this exact replenishment approved'
);

select lives_ok(
  $$select public.pay_petty_cash_replenishment(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000012',
    (select replenishment_id from public.petty_cash_disbursements
     where dealer_id = 'f2000000-0000-4000-8000-000000000001' and description = 'Pago de factura con NCF'),
    'f2000000-0000-4000-8000-000000000101', 'TRF-PC-606'
  )$$,
  'the distinct second replenishment pays its newly eligible 606 voucher'
);
select throws_ok(
  $$select public.pay_petty_cash_replenishment(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000012',
    (select replenishment_id from public.petty_cash_disbursements
     where dealer_id = 'f2000000-0000-4000-8000-000000000001' and description = 'Pago de factura con NCF'),
    'f2000000-0000-4000-8000-000000000101', 'TRF-PC-606'
  )$$,
  '23514', 'La reposición debe estar aprobada antes de pagarse', 'replaying a paid replenishment is rejected by its state guard'
);
select is(
  (select count(*) from public.transactions
   where dealer_id = 'f2000000-0000-4000-8000-000000000001' and reference = 'TRF-PC-606'),
  2::bigint,
  'payment retry leaves exactly this request’s bank and cash movements'
);
select is(
  (select count(*) from public.journal_entries
   where dealer_id = 'f2000000-0000-4000-8000-000000000001'
     and source_type = 'petty_cash_replenishment'
     and source_id = (select replenishment_id from public.petty_cash_disbursements
                      where dealer_id = 'f2000000-0000-4000-8000-000000000001' and description = 'Pago de factura con NCF')),
  1::bigint,
  'payment retry leaves one journal entry for this exact replenishment'
);

select lives_ok(
  $$select public.create_petty_cash_disbursement(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_boxes where cash_box_id = 'f2000000-0000-4000-8000-000000000102'),
    100, current_date, 'Custodio', 'Devolución total'
  )$$,
  'a voucher for a full surplus return can be created'
);
select lives_ok(
  $$select public.return_petty_cash_surplus(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_disbursements where description = 'Devolución total' and dealer_id = 'f2000000-0000-4000-8000-000000000001'),
    100
  )$$,
  'a full surplus return is accepted'
);
select is(
  (select net_amount from public.petty_cash_disbursements
   where description = 'Devolución total' and dealer_id = 'f2000000-0000-4000-8000-000000000001'),
  0.00::numeric,
  'a full surplus return may leave a pending voucher at net zero'
);
select is(
  (select status from public.petty_cash_disbursements
   where description = 'Devolución total' and dealer_id = 'f2000000-0000-4000-8000-000000000001'),
  'voided',
  'a fully returned voucher transitions out of pending formalization'
);
select is(
  (select count(*) from public.transactions
   where dealer_id = 'f2000000-0000-4000-8000-000000000001'
     and (id = (select transaction_id from public.petty_cash_disbursements where description = 'Devolución total' and dealer_id = 'f2000000-0000-4000-8000-000000000001')
       or id = (select return_transaction_id from public.petty_cash_disbursements where description = 'Devolución total' and dealer_id = 'f2000000-0000-4000-8000-000000000001'))),
  2::bigint,
  'full return retains one disbursement and one return movement'
);
select throws_ok(
  $$select public.return_petty_cash_surplus(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000011',
    (select id from public.petty_cash_disbursements where description = 'Devolución total' and dealer_id = 'f2000000-0000-4000-8000-000000000001'),
    100
  )$$,
  '23514', 'Solo se puede devolver sobrante de vales pendientes de formalizar', 'replaying a full return is rejected after the voucher leaves pending status'
);
select is(
  (select count(*) from public.transactions
   where dealer_id = 'f2000000-0000-4000-8000-000000000001' and note = 'Devolución sobrante caja chica'
     and cash_box_id = 'f2000000-0000-4000-8000-000000000102'),
  2::bigint,
  'failed return retry creates no second return movement alongside the earlier partial return'
);

-- Reverso manual: bloquear solo el pago 606 con canal operativo; conservar corrección donde no existe.
select ok(
  exists (
    select 1
    from public.journal_entries j
    join public.supplier_tax_document_payments fiscal
      on fiscal.id = j.source_id and fiscal.dealer_id = j.dealer_id
    join public.payments payment
      on payment.id = fiscal.payment_id and payment.dealer_id = fiscal.dealer_id
    join public.transactions transaction_row
      on transaction_row.id = payment.transaction_id and transaction_row.dealer_id = payment.dealer_id
    join public.petty_cash_boxes petty
      on petty.cash_box_id = transaction_row.cash_box_id and petty.dealer_id = transaction_row.dealer_id
    join public.payables payable
      on payable.id = payment.payable_id and payable.dealer_id = payment.dealer_id
     and payable.supplier_tax_document_id = fiscal.document_id
    join public.petty_cash_disbursements disbursement
      on disbursement.payable_id = payable.id and disbursement.dealer_id = payable.dealer_id
     and disbursement.transaction_id = transaction_row.id and disbursement.cash_box_id = petty.cash_box_id
    where j.dealer_id = 'f2000000-0000-4000-8000-000000000001'
      and j.source_type = 'supplier_tax_payment'
      and j.source_id = fiscal.id
      and j.source_id <> payment.id
      and j.reversal_of is null
      and fiscal.document_id = 'f2000000-0000-4000-8000-000000000501'
  ),
  'the 606 journal source id is the fiscal-payment row and its persisted path reaches this petty voucher'
);
select set_config('request.jwt.claims', '{"sub":"f2000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'f2000000-0000-4000-8000-000000000011', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
select is(
  auth.role() || ':' || auth.uid()::text,
  'authenticated:f2000000-0000-4000-8000-000000000011',
  'the SQL JWT role and subject are authenticated finance before entering SECURITY DEFINER'
);
select throws_ok(
  $$select public.reverse_journal_entry(
    (select j.id from public.journal_entries j
     where j.dealer_id = 'f2000000-0000-4000-8000-000000000001'
       and j.source_type = 'supplier_tax_payment'
       and j.source_id = (select e.id from public.supplier_tax_document_payments e
                          where e.document_id = 'f2000000-0000-4000-8000-000000000501')
       and j.reversal_of is null),
    current_date, 'Reverso manual 606'
  )$$,
  '23514', null, 'manual reversal of petty cash 606 payment is blocked because its payment-void channel exists'
);
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('request.jwt.claim.role', 'service_role', true);
set local role service_role;
select lives_ok(
  $$select public.void_supplier_payable_payment(
    'f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000012',
    (select payment_id from public.supplier_tax_document_payments
     where document_id = 'f2000000-0000-4000-8000-000000000501'),
    'Anular pago 606'
  )$$,
  'the existing supplier-payment void channel remains available for a petty cash 606 payment'
);
select is(
  (select record_status from public.supplier_tax_document_payments
   where document_id = 'f2000000-0000-4000-8000-000000000501'),
  'voided',
  'voiding the 606 payment updates its linked fiscal-payment record'
);
select diag((
  select jsonb_build_object(
    'fiscal_status', fiscal.record_status,
    'journal_entries', (
      select jsonb_agg(jsonb_build_object(
        'id', j.id, 'source_type', j.source_type, 'source_id', j.source_id,
        'reversal_of', j.reversal_of, 'status', j.status
      ) order by j.created_at)
      from public.journal_entries j
      where j.dealer_id = fiscal.dealer_id and j.source_id = fiscal.id
    ),
    'reversal_outbox', (
      select jsonb_agg(jsonb_build_object('status', o.status, 'last_error', o.last_error))
      from public.accounting_event_outbox o
      where o.dealer_id = fiscal.dealer_id and o.event_type = 'source_reversal'
        and o.source_type = 'supplier_tax_payment' and o.source_id = fiscal.id
    )
  )::text
  from public.supplier_tax_document_payments fiscal
  where fiscal.document_id = 'f2000000-0000-4000-8000-000000000501'
), '606 reversal diagnostics: journal source discriminator, posting status, and source-reversal outbox state');
select is(
  (select count(*) from public.journal_entries j
   where j.dealer_id = 'f2000000-0000-4000-8000-000000000001'
     and j.reversal_of = (
       select original.id from public.journal_entries original
       where original.dealer_id = j.dealer_id
         and original.source_type = 'supplier_tax_payment'
         and original.source_id = (
           select e.id from public.supplier_tax_document_payments e
           where e.document_id = 'f2000000-0000-4000-8000-000000000501'
         )
         and original.reversal_of is null
     )),
  1::bigint,
  'operational void creates exactly one reversal of the linked fiscal journal entry'
);
select is(
  (select count(*) from public.journal_entries reversal
   join public.journal_entries original on original.id = reversal.reversal_of
   where original.dealer_id = 'f2000000-0000-4000-8000-000000000001'
     and original.source_type = 'supplier_tax_payment'
     and original.source_id = (
       select e.id from public.supplier_tax_document_payments e
       where e.document_id = 'f2000000-0000-4000-8000-000000000501'
     )
     and reversal.source_type = 'supplier_tax_payment:reversal'
     and reversal.status = 'posted'),
  1::bigint,
  'the unique linked fiscal reversal has the expected source discriminator and is posted'
);
select ok((
  with original as (
    select j.id, j.dealer_id
    from public.journal_entries j
    where j.dealer_id = 'f2000000-0000-4000-8000-000000000001'
      and j.source_type = 'supplier_tax_payment'
      and j.source_id = (
        select e.id from public.supplier_tax_document_payments e
        where e.document_id = 'f2000000-0000-4000-8000-000000000501'
      )
      and j.reversal_of is null
  ),
  original_lines as (
    select l.account_id, l.currency, l.debit, l.credit, l.base_debit, l.base_credit
    from public.journal_lines l join original o on o.id = l.entry_id and o.dealer_id = l.dealer_id
  ),
  reversal_lines as (
    select l.account_id, l.currency, l.debit, l.credit, l.base_debit, l.base_credit
    from public.journal_entries reversal
    join original o on o.id = reversal.reversal_of and o.dealer_id = reversal.dealer_id
    join public.journal_lines l on l.entry_id = reversal.id and l.dealer_id = reversal.dealer_id
  ),
  differences as (
    (select account_id, currency, debit, credit, base_debit, base_credit from original_lines
     except all
     select account_id, currency, credit, debit, base_credit, base_debit from reversal_lines)
    union all
    (select account_id, currency, credit, debit, base_credit, base_debit from reversal_lines
     except all
     select account_id, currency, debit, credit, base_debit, base_credit from original_lines)
  )
  select not exists (select 1 from differences)
), 'all reversal lines exactly invert account, currency, nominal and base debit/credit amounts');
select throws_ok(
  $$update public.transactions
    set amount = amount + 1
    where id = (select payment.transaction_id from public.payments payment
                where payment.payable_id = 'f2000000-0000-4000-8000-000000000401')$$,
  '23514', null, 'direct financial update of the voided petty 606 movement is rejected'
);
select throws_ok(
  $$update public.transactions
    set type = 'income'
    where id = (select payment.transaction_id from public.payments payment
                where payment.payable_id = 'f2000000-0000-4000-8000-000000000401')$$,
  '23514', null, 'direct type change of a petty transaction is rejected'
);
select throws_ok(
  $$update public.transactions
    set record_status = 'active'
    where id = (select payment.transaction_id from public.payments payment
                where payment.payable_id = 'f2000000-0000-4000-8000-000000000401')$$,
  '23514', null, 'direct status change of a voided petty transaction is rejected'
);
select throws_ok(
  $$update public.transactions
    set cash_box_id = 'f2000000-0000-4000-8000-000000000103'
    where id = (select payment.transaction_id from public.payments payment
                where payment.payable_id = 'f2000000-0000-4000-8000-000000000401')$$,
  '23514', null, 'a petty movement cannot be moved to a non-petty cash box'
);
select throws_ok(
  $$update public.transactions
    set origin_type = 'manual'
    where id = (select payment.transaction_id from public.payments payment
                where payment.payable_id = 'f2000000-0000-4000-8000-000000000401')$$,
  '23514', null, 'a petty movement origin cannot be reclassified directly'
);
select lives_ok(
  $$update public.transactions
    set note = 'Memo corregido'
    where id = (select payment.transaction_id from public.payments payment
                where payment.payable_id = 'f2000000-0000-4000-8000-000000000401')$$,
  'non-accounting metadata remains editable on a petty cash transaction'
);
reset role;
select set_config('request.jwt.claims', '{"sub":"f2000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'f2000000-0000-4000-8000-000000000011', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;
select throws_ok(
  $$select public.reverse_journal_entry(
    (select j.id from public.journal_entries j
     where j.dealer_id = 'f2000000-0000-4000-8000-000000000001'
       and j.source_type = 'petty_cash_disbursement'
       and j.source_id = (select d.id from public.petty_cash_disbursements d
                          where d.description = 'Compra papelería' and d.dealer_id = 'f2000000-0000-4000-8000-000000000001')
       and j.reversal_of is null),
    current_date, 'Corrección vale formalizado'
  )$$,
  '42501', 'Los asientos de caja chica no se reversan desde el libro diario.',
  'a formalized petty cash voucher entry cannot be reversed by hand from the ledger'
);
select throws_ok(
  $$select public.reverse_journal_entry(
    (select j.id from public.journal_entries j
     where j.dealer_id = 'f2000000-0000-4000-8000-000000000001'
       and j.source_type = 'petty_cash_replenishment'
       and j.source_id = (select d.replenishment_id from public.petty_cash_disbursements d
                          where d.description = 'Pago de factura con NCF' and d.dealer_id = 'f2000000-0000-4000-8000-000000000001')
       and j.reversal_of is null),
    current_date, 'Corrección reposición pagada'
  )$$,
  '42501', 'Los asientos de caja chica no se reversan desde el libro diario.',
  'a paid petty cash replenishment entry cannot be reversed by hand from the ledger'
);

select * from finish();
rollback;
