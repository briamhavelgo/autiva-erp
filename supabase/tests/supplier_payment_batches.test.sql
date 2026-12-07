create extension if not exists pgtap with schema extensions;

-- Pagar varias facturas de un proveedor con un solo pago (lote): un pago por factura con sus retenciones y
-- asiento, un solo movimiento bancario o de caja por el total, todo-o-nada, reintento seguro y anulación completa.
begin;
select plan(94);

insert into public.dealers (id, name, slug, status) values
  ('d1b0b0b0-0000-4000-8000-000000000001', 'Lote proveedor A', 'lote-proveedor-a', 'active'),
  ('d1b0b0b0-0000-4000-8000-000000000002', 'Lote proveedor B', 'lote-proveedor-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'd1b0b0b0-0000-4000-8000-000000000010', 'authenticated', 'authenticated',
   'lote-a@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas lote A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'd1b0b0b0-0000-4000-8000-000000000011', 'authenticated', 'authenticated',
   'lote-b@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas lote B"}', now(), now());
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'd1b0b0b0-0000-4000-8000-000000000001', role = 'finance'
where id = 'd1b0b0b0-0000-4000-8000-000000000010';
update public.profiles set dealer_id = 'd1b0b0b0-0000-4000-8000-000000000002', role = 'finance'
where id = 'd1b0b0b0-0000-4000-8000-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('d1b0b0b0-0000-4000-8000-000000000001', 1, 'active', 'Lote proveedor A', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type) values
  ('d1b0b0b0-0000-4000-8000-000000000101', 'd1b0b0b0-0000-4000-8000-000000000001', '2100', 'CxP', 'liability'),
  ('d1b0b0b0-0000-4000-8000-000000000102', 'd1b0b0b0-0000-4000-8000-000000000001', '1100', 'Banco genérico', 'asset'),
  ('d1b0b0b0-0000-4000-8000-000000000103', 'd1b0b0b0-0000-4000-8000-000000000001', '2400', 'Retenciones por pagar', 'liability'),
  ('d1b0b0b0-0000-4000-8000-000000000104', 'd1b0b0b0-0000-4000-8000-000000000001', '1101', 'Banco BHD', 'asset'),
  ('d1b0b0b0-0000-4000-8000-000000000105', 'd1b0b0b0-0000-4000-8000-000000000001', '1102', 'Caja principal', 'asset'),
  ('d1b0b0b0-0000-4000-8000-000000000106', 'd1b0b0b0-0000-4000-8000-000000000001', '1103', 'Banco USD', 'asset'),
  ('d1b0b0b0-0000-4000-8000-000000000107', 'd1b0b0b0-0000-4000-8000-000000000001', '1200', 'Inventario', 'asset'),
  ('d1b0b0b0-0000-4000-8000-000000000108', 'd1b0b0b0-0000-4000-8000-000000000001', '1300', 'ITBIS adelantado', 'asset');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('d1b0b0b0-0000-4000-8000-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id) values
  ('d1b0b0b0-0000-4000-8000-000000000001', 'purchase_credit', 'inventory', 'd1b0b0b0-0000-4000-8000-000000000107'),
  ('d1b0b0b0-0000-4000-8000-000000000001', 'purchase_credit', 'tax_receivable', 'd1b0b0b0-0000-4000-8000-000000000108'),
  ('d1b0b0b0-0000-4000-8000-000000000001', 'purchase_credit', 'accounts_payable', 'd1b0b0b0-0000-4000-8000-000000000101'),
  ('d1b0b0b0-0000-4000-8000-000000000001', 'supplier_payment_withholding', 'accounts_payable', 'd1b0b0b0-0000-4000-8000-000000000101'),
  ('d1b0b0b0-0000-4000-8000-000000000001', 'supplier_payment_withholding', 'bank', 'd1b0b0b0-0000-4000-8000-000000000102'),
  ('d1b0b0b0-0000-4000-8000-000000000001', 'supplier_payment_withholding', 'withholding_payable', 'd1b0b0b0-0000-4000-8000-000000000103');

insert into public.bank_accounts (id, dealer_id, name, currency, balance, accounting_account_id, is_active) values
  ('d1b0b0b0-0000-4000-8000-000000000201', 'd1b0b0b0-0000-4000-8000-000000000001', 'BHD DOP', 'DOP', 10000, 'd1b0b0b0-0000-4000-8000-000000000104', true),
  ('d1b0b0b0-0000-4000-8000-000000000202', 'd1b0b0b0-0000-4000-8000-000000000001', 'BHD USD', 'USD', 5000, 'd1b0b0b0-0000-4000-8000-000000000106', true),
  ('d1b0b0b0-0000-4000-8000-000000000203', 'd1b0b0b0-0000-4000-8000-000000000002', 'Banco de otro dealer', 'DOP', 1000, null, true),
  ('d1b0b0b0-0000-4000-8000-000000000204', 'd1b0b0b0-0000-4000-8000-000000000001', 'Banco inactivo', 'DOP', 1000, null, false);

insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, open_at, accounting_account_id)
values ('d1b0b0b0-0000-4000-8000-000000000211', 'd1b0b0b0-0000-4000-8000-000000000001', 'Caja DOP', 'DOP', 1000, 1000, now(), 'd1b0b0b0-0000-4000-8000-000000000105');

insert into public.suppliers (id, dealer_id, name) values
  ('d1b0b0b0-0000-4000-8000-000000000301', 'd1b0b0b0-0000-4000-8000-000000000001', 'Proveedor lote uno'),
  ('d1b0b0b0-0000-4000-8000-000000000302', 'd1b0b0b0-0000-4000-8000-000000000001', 'Proveedor lote dos'),
  ('d1b0b0b0-0000-4000-8000-000000000303', 'd1b0b0b0-0000-4000-8000-000000000002', 'Proveedor del otro dealer');

insert into public.payables (id, dealer_id, supplier_id, description, amount, currency, status) values
  ('d1b0b0b0-0000-4000-8000-000000000401', 'd1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000301', 'Con factura 606', 1000, 'DOP', 'open'),
  ('d1b0b0b0-0000-4000-8000-000000000402', 'd1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000301', 'Sin factura 606', 800, 'DOP', 'open'),
  ('d1b0b0b0-0000-4000-8000-000000000403', 'd1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000301', 'Otra deuda', 600, 'DOP', 'open'),
  ('d1b0b0b0-0000-4000-8000-000000000404', 'd1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000301', 'En dólares uno', 500, 'USD', 'open'),
  ('d1b0b0b0-0000-4000-8000-000000000405', 'd1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000302', 'Del otro proveedor', 300, 'DOP', 'open'),
  ('d1b0b0b0-0000-4000-8000-000000000406', 'd1b0b0b0-0000-4000-8000-000000000002', 'd1b0b0b0-0000-4000-8000-000000000303', 'Deuda de otro dealer', 100, 'DOP', 'open'),
  ('d1b0b0b0-0000-4000-8000-000000000407', 'd1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000301', 'Para la caja', 200, 'DOP', 'open'),
  ('d1b0b0b0-0000-4000-8000-000000000408', 'd1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000301', 'Grande para la caja', 900, 'DOP', 'open'),
  ('d1b0b0b0-0000-4000-8000-000000000409', 'd1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000301', 'En dólares dos', 400, 'USD', 'open'),
  ('d1b0b0b0-0000-4000-8000-000000000410', 'd1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000301', 'Ya pagada', 100, 'DOP', 'paid'),
  ('d1b0b0b0-0000-4000-8000-000000000411', 'd1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000301', 'ISR cero', 200, 'DOP', 'open');

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_goods, source_file_path,
  source_mime, currency, exchange_rate, default_payment_form, created_by
) values (
  'd1b0b0b0-0000-4000-8000-000000000501', 'd1b0b0b0-0000-4000-8000-000000000001',
  'd1b0b0b0-0000-4000-8000-000000000301', 'Proveedor lote uno', 1, 'enc-lote', 'hash-lote',
  'B0100000901', '2026-11-01', 2, 1000,
  'd1b0b0b0-0000-4000-8000-000000000001/606/lote.pdf', 'application/pdf', 'DOP', 1, 4,
  'd1b0b0b0-0000-4000-8000-000000000010'
), (
  'd1b0b0b0-0000-4000-8000-000000000502', 'd1b0b0b0-0000-4000-8000-000000000001',
  'd1b0b0b0-0000-4000-8000-000000000301', 'Proveedor lote uno', 1, 'enc-lote-2', 'hash-lote-2',
  'B0100000902', '2026-11-02', 2, 200,
  'd1b0b0b0-0000-4000-8000-000000000001/606/lote-2.pdf', 'application/pdf', 'DOP', 1, 4,
  'd1b0b0b0-0000-4000-8000-000000000010'
 );

-- Líneas contables de cada pago (asiento original y su reverso), tanto si lo generó el pago como el evento fiscal.
create temp view lineas as
select src.payment_id, j.id as entry_id, j.status, j.reversal_of, l.account_id, l.debit, l.credit, l.base_debit
from (
  select p.id as payment_id, p.id as source_id, 'payment_supplier'::text as source_type from public.payments p
  union all
  select e.payment_id, e.id, 'supplier_tax_payment'::text from public.supplier_tax_document_payments e where e.payment_id is not null
) src
join public.journal_entries j
  on j.dealer_id = 'd1b0b0b0-0000-4000-8000-000000000001'
 and j.source_id = src.source_id
 and (j.source_type = src.source_type or j.source_type = src.source_type || ':reversal')
join public.journal_lines l on l.entry_id = j.id and l.dealer_id = j.dealer_id;

select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ---------------------------------------------------------------------
-- A. Lote por transferencia: factura con 606 y retenciones, otra completa y otra parcial
-- ---------------------------------------------------------------------
select is(
  public.record_supplier_batch_payment(
    'd1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010',
    'd1b0b0b0-0000-4000-8000-000000000a01', '2026-11-20', 'transfer', 'Pago de facturas de noviembre',
    $json$[
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000601","payable_id":"d1b0b0b0-0000-4000-8000-000000000401","amount":500,
       "document_id":"d1b0b0b0-0000-4000-8000-000000000501","payment_form":2,"exchange_rate":1,"itbis_retained":90,"isr_retention_type":1,"isr_retained":10},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000602","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":800},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000603","payable_id":"d1b0b0b0-0000-4000-8000-000000000403","amount":300}
    ]$json$::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201', 'TRF-LOTE-1'
  ),
  'd1b0b0b0-0000-4000-8000-000000000a01'::uuid,
  'el lote de tres facturas se registra'
);
select is(
  (select total_amount::text || '/' || record_status || '/' || supplier_id::text || '/' || currency::text || '/' || method
   from public.supplier_payment_batches where id = 'd1b0b0b0-0000-4000-8000-000000000a01'),
  '1600.00/active/d1b0b0b0-0000-4000-8000-000000000301/DOP/transfer',
  'el lote guarda el total, el proveedor, la moneda y el método'
);
select is((select count(*) from public.payments where payment_batch_id = 'd1b0b0b0-0000-4000-8000-000000000a01'), 3::bigint, 'cada factura tiene su propio pago enlazado al lote');
select is((select count(*) from public.payments where payment_batch_id = 'd1b0b0b0-0000-4000-8000-000000000a01' and transaction_id is not null), 0::bigint, 'los pagos del lote no tienen movimiento propio');
select is(
  (select t.origin_type || '/' || t.category || '/' || t.type || '/' || t.amount::text || '/' || t.reference || '/' || t.counterparty
   from public.transactions t join public.supplier_payment_batches b on b.transaction_id = t.id
   where b.id = 'd1b0b0b0-0000-4000-8000-000000000a01' and t.bank_account_id = 'd1b0b0b0-0000-4000-8000-000000000201'),
  'automatic/Pagos/expense/1600.00/TRF-LOTE-1/Proveedor lote uno',
  'el dinero sale con un solo movimiento automático por el total del lote'
);
select is((select count(*) from public.transactions where bank_account_id = 'd1b0b0b0-0000-4000-8000-000000000201'), 1::bigint, 'y es el único movimiento de la cuenta');
select is((select balance from public.bank_accounts where id = 'd1b0b0b0-0000-4000-8000-000000000201'), 8400.00::numeric, 'el saldo del banco baja una sola vez por el total');
select is((select reference from public.payments where id = 'd1b0b0b0-0000-4000-8000-000000000602'), 'TRF-LOTE-1', 'cada pago guarda la referencia del lote');
select is((select status::text from public.payables where id = 'd1b0b0b0-0000-4000-8000-000000000401'), 'open', 'la factura con pago parcial y retenciones sigue abierta');
select is((select status::text from public.payables where id = 'd1b0b0b0-0000-4000-8000-000000000402'), 'paid', 'la factura saldada queda pagada');
select is((select status::text from public.payables where id = 'd1b0b0b0-0000-4000-8000-000000000403'), 'open', 'la factura con pago parcial sigue abierta');
select is(
  (select itbis_retained::text || '/' || isr_retained::text from public.supplier_tax_document_payments where payment_id = 'd1b0b0b0-0000-4000-8000-000000000601'),
  '90.00/10.00',
  'las retenciones ITBIS e ISR quedan en el evento 606 de su factura'
);
select is((select count(*) from public.supplier_tax_document_payments where payment_id in ('d1b0b0b0-0000-4000-8000-000000000602', 'd1b0b0b0-0000-4000-8000-000000000603')), 0::bigint, 'las facturas sin documento 606 no crean evento fiscal');
select is((select count(distinct entry_id) from lineas where payment_id = 'd1b0b0b0-0000-4000-8000-000000000601' and reversal_of is null), 1::bigint, 'el pago con 606 deja un solo asiento');
select is(
  (select coalesce(sum(debit), 0) from lineas where payment_id = 'd1b0b0b0-0000-4000-8000-000000000601' and account_id = 'd1b0b0b0-0000-4000-8000-000000000101'),
  600.00::numeric,
  'cuentas por pagar se debita por el pago más las retenciones'
);
select is(
  (select coalesce(sum(credit), 0) from lineas where payment_id = 'd1b0b0b0-0000-4000-8000-000000000601' and account_id = 'd1b0b0b0-0000-4000-8000-000000000103'),
  100.00::numeric,
  'retenciones por pagar se acredita por las retenciones'
);
select is(
  (select coalesce(sum(credit), 0) from lineas where payment_id = 'd1b0b0b0-0000-4000-8000-000000000602' and account_id = 'd1b0b0b0-0000-4000-8000-000000000104'),
  800.00::numeric,
  'el pago sin factura 606 acredita el banco contable elegido'
);
select is(
  (select count(*) from public.journal_entries where source_type = 'manual_transaction' and source_id = (select transaction_id from public.supplier_payment_batches where id = 'd1b0b0b0-0000-4000-8000-000000000a01')),
  0::bigint,
  'el movimiento del lote no genera un asiento propio'
);

-- ---------------------------------------------------------------------
-- B. Reintento, datos distintos y pagos sueltos después de un lote
-- ---------------------------------------------------------------------
select is(
  public.record_supplier_batch_payment(
    'd1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010',
    'd1b0b0b0-0000-4000-8000-000000000a01', '2026-11-20', 'transfer', 'Pago de facturas de noviembre',
    $json$[
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000601","payable_id":"d1b0b0b0-0000-4000-8000-000000000401","amount":500,
       "document_id":"d1b0b0b0-0000-4000-8000-000000000501","payment_form":2,"exchange_rate":1,"itbis_retained":90,"isr_retention_type":1,"isr_retained":10},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000602","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":800},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000603","payable_id":"d1b0b0b0-0000-4000-8000-000000000403","amount":300}
    ]$json$::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201', 'TRF-LOTE-1'
  ),
  'd1b0b0b0-0000-4000-8000-000000000a01'::uuid,
  'repetir el mismo lote devuelve el existente'
);
select is((select balance from public.bank_accounts where id = 'd1b0b0b0-0000-4000-8000-000000000201'), 8400.00::numeric, 'y no vuelve a mover el banco');
select is((select count(*) from public.payments where payment_batch_id = 'd1b0b0b0-0000-4000-8000-000000000a01'), 3::bigint, 'ni duplica los pagos');
select is(
  public.record_supplier_batch_payment(
    'd1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010',
    'd1b0b0b0-0000-4000-8000-000000000a01', '2026-11-20', 'transfer', 'Pago de facturas de noviembre',
    $json$[
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000601","payable_id":"d1b0b0b0-0000-4000-8000-000000000401","amount":500,
       "document_id":"d1b0b0b0-0000-4000-8000-000000000501","payment_form":2,"exchange_rate":1,"itbis_retained":90,"isr_retention_type":1,"isr_retained":10},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000602","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":800,
       "document_id":"","payment_form":"","exchange_rate":"","itbis_retained":0,"isr_retention_type":"","isr_retained":0},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000603","payable_id":"d1b0b0b0-0000-4000-8000-000000000403","amount":300,
       "document_id":null,"payment_form":null,"exchange_rate":null,"itbis_retained":0,"isr_retention_type":null,"isr_retained":0}
    ]$json$::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201', '  TRF-LOTE-1  '
  ),
  'd1b0b0b0-0000-4000-8000-000000000a01'::uuid,
  'campos fiscales omitidos o vacíos y referencia normalizada conservan el retry'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a01', '2026-11-20', 'transfer', null,
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000602","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":700}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201', 'TRF-LOTE-1')$$,
  '23505', null, 'la misma clave con datos distintos se rechaza'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a01', '2026-11-20', 'transfer', 'Pago de facturas de noviembre',
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000601","payable_id":"d1b0b0b0-0000-4000-8000-000000000401","amount":500,"document_id":"d1b0b0b0-0000-4000-8000-000000000501","payment_form":2,"exchange_rate":1,"itbis_retained":91,"isr_retention_type":1,"isr_retained":10},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000602","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":800},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000603","payable_id":"d1b0b0b0-0000-4000-8000-000000000403","amount":300}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201', 'TRF-LOTE-1')$$,
  '23505', null, 'la misma clave con igual pago pero distinta retención se rechaza'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a01', '2026-11-20', 'transfer', 'Pago de facturas de noviembre',
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000601","payable_id":"d1b0b0b0-0000-4000-8000-000000000401","amount":500,"document_id":"d1b0b0b0-0000-4000-8000-000000000502","payment_form":2,"exchange_rate":1,"itbis_retained":90,"isr_retention_type":1,"isr_retained":10},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000602","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":800},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000603","payable_id":"d1b0b0b0-0000-4000-8000-000000000403","amount":300}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201', 'TRF-LOTE-1')$$,
  '23505', null, 'la misma clave con distinto documento fiscal se rechaza'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a01', '2026-11-20', 'transfer', 'Otro concepto',
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000601","payable_id":"d1b0b0b0-0000-4000-8000-000000000401","amount":500,"document_id":"d1b0b0b0-0000-4000-8000-000000000501","payment_form":2,"exchange_rate":1,"itbis_retained":90,"isr_retention_type":1,"isr_retained":10},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000602","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":800},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000603","payable_id":"d1b0b0b0-0000-4000-8000-000000000403","amount":300}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201', 'TRF-LOTE-1')$$,
  '23505', null, 'la misma clave con nota distinta se rechaza'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a01', '2026-11-20', 'transfer', 'Pago de facturas de noviembre',
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000601","payable_id":"d1b0b0b0-0000-4000-8000-000000000401","amount":500,"document_id":"d1b0b0b0-0000-4000-8000-000000000501","payment_form":2,"exchange_rate":1,"itbis_retained":90,"isr_retention_type":1,"isr_retained":10},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000602","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":800},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000603","payable_id":"d1b0b0b0-0000-4000-8000-000000000403","amount":300}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201', 'OTRA-REFERENCIA')$$,
  '23505', null, 'la misma clave con referencia distinta se rechaza'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a01', '2026-11-20', 'transfer', 'Pago de facturas de noviembre',
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000601","payable_id":"d1b0b0b0-0000-4000-8000-000000000401","amount":500,"document_id":"d1b0b0b0-0000-4000-8000-000000000501","payment_form":3,"exchange_rate":1,"itbis_retained":90,"isr_retention_type":1,"isr_retained":10},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000602","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":800},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000603","payable_id":"d1b0b0b0-0000-4000-8000-000000000403","amount":300}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201', 'TRF-LOTE-1')$$,
  '23505', null, 'la misma clave con forma de pago fiscal distinta se rechaza'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a01', '2026-11-20', 'transfer', 'Pago de facturas de noviembre',
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000601","payable_id":"d1b0b0b0-0000-4000-8000-000000000401","amount":500,"document_id":"d1b0b0b0-0000-4000-8000-000000000501","payment_form":2,"exchange_rate":2,"itbis_retained":90,"isr_retention_type":1,"isr_retained":10},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000602","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":800},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000603","payable_id":"d1b0b0b0-0000-4000-8000-000000000403","amount":300}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201', 'TRF-LOTE-1')$$,
  '23505', null, 'la misma clave con tasa del documento fiscal distinta se rechaza'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a01', '2026-11-20', 'transfer', 'Pago de facturas de noviembre',
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000601","payable_id":"d1b0b0b0-0000-4000-8000-000000000401","amount":500,"document_id":"d1b0b0b0-0000-4000-8000-000000000501","payment_form":2,"exchange_rate":1,"itbis_retained":90,"isr_retention_type":2,"isr_retained":10},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000602","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":800},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000603","payable_id":"d1b0b0b0-0000-4000-8000-000000000403","amount":300}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201', 'TRF-LOTE-1')$$,
  '23505', null, 'la misma clave con tipo de retención ISR distinto se rechaza'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a01', '2026-11-20', 'transfer', 'Pago de facturas de noviembre',
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000601","payable_id":"d1b0b0b0-0000-4000-8000-000000000401","amount":500,"document_id":"d1b0b0b0-0000-4000-8000-000000000501","payment_form":2,"exchange_rate":1,"itbis_retained":90,"isr_retention_type":1,"isr_retained":11},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000602","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":800},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000603","payable_id":"d1b0b0b0-0000-4000-8000-000000000403","amount":300}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201', 'TRF-LOTE-1')$$,
  '23505', null, 'la misma clave con importe de retención ISR distinto se rechaza'
);
select is(
  (select (select note || '/' || reference from public.supplier_payment_batches where id = 'd1b0b0b0-0000-4000-8000-000000000a01')
      || '/' || (select note || '/' || reference from public.payments where id = 'd1b0b0b0-0000-4000-8000-000000000601')
      || '/' || (select itbis_retained::text || '/' || isr_retained::text || '/' || document_id::text || '/' || payment_form::text
                 from public.supplier_tax_document_payments where payment_id = 'd1b0b0b0-0000-4000-8000-000000000601')),
  'Pago de facturas de noviembre/TRF-LOTE-1/Pago de facturas de noviembre/TRF-LOTE-1/90.00/10.00/d1b0b0b0-0000-4000-8000-000000000501/2',
  'los reintentos incompatibles no mutan el encabezado ni el evento fiscal original'
);
select throws_ok(
  $$select public.void_supplier_payable_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000602', 'Anular solo una factura')$$,
  '23514', null, 'un pago de un lote no se anula por separado'
);
select is((select record_status from public.payments where id = 'd1b0b0b0-0000-4000-8000-000000000602'), 'active', 'y sigue activo');
-- Un pago suelto en la misma transacción vuelve a crear su propio movimiento.
select is(
  public.record_supplier_payable_payment(
    'd1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010',
    'd1b0b0b0-0000-4000-8000-000000000604', 'd1b0b0b0-0000-4000-8000-000000000403',
    100, '2026-11-21', 'transfer', 'Pago suelto', null,
    null::smallint, null::numeric, 0::numeric, null::smallint, 0::numeric,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201', 'TRF-SUELTO'
  ),
  'd1b0b0b0-0000-4000-8000-000000000604'::uuid,
  'un pago suelto después del lote se registra'
);
select isnt((select transaction_id from public.payments where id = 'd1b0b0b0-0000-4000-8000-000000000604'), null::uuid, 'y crea su propio movimiento');
select is((select payment_batch_id from public.payments where id = 'd1b0b0b0-0000-4000-8000-000000000604'), null::uuid, 'sin quedar enlazado al lote');
select is((select balance from public.bank_accounts where id = 'd1b0b0b0-0000-4000-8000-000000000201'), 8300.00::numeric, 'el banco baja por el pago suelto');
select lives_ok(
  $$select public.void_supplier_payable_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000604', 'Pago suelto anulado')$$,
  'el pago suelto se anula normalmente'
);
select is((select balance from public.bank_accounts where id = 'd1b0b0b0-0000-4000-8000-000000000201'), 8400.00::numeric, 'y el dinero vuelve al banco');

-- ---------------------------------------------------------------------
-- C. Anular el lote completo
-- ---------------------------------------------------------------------
select throws_ok(
  $$select public.void_supplier_payment_batch('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a01', 'abc')$$,
  '22023', null, 'la anulación exige un motivo de al menos cinco caracteres'
);
select throws_ok(
  $$select public.void_supplier_payment_batch('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000011', 'd1b0b0b0-0000-4000-8000-000000000a01', 'Lote de otro dealer')$$,
  '42501', null, 'un usuario de otro dealer no anula el lote'
);
select lives_ok(
  $$select public.void_supplier_payment_batch('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a01', 'Lote registrado por error')$$,
  'el lote completo se anula'
);
select is((select record_status from public.supplier_payment_batches where id = 'd1b0b0b0-0000-4000-8000-000000000a01'), 'voided', 'el lote queda anulado');
select is((select count(*) from public.payments where payment_batch_id = 'd1b0b0b0-0000-4000-8000-000000000a01' and record_status = 'active'), 0::bigint, 'todos sus pagos quedan anulados');
select is(
  (select t.record_status from public.transactions t join public.supplier_payment_batches b on b.transaction_id = t.id where b.id = 'd1b0b0b0-0000-4000-8000-000000000a01'),
  'voided',
  'el movimiento del lote queda anulado'
);
select is((select balance from public.bank_accounts where id = 'd1b0b0b0-0000-4000-8000-000000000201'), 10000.00::numeric, 'el dinero vuelve completo al banco');
select is((select count(*) from public.payables where id in ('d1b0b0b0-0000-4000-8000-000000000401', 'd1b0b0b0-0000-4000-8000-000000000402', 'd1b0b0b0-0000-4000-8000-000000000403') and status = 'open'), 3::bigint, 'las tres facturas recuperan su saldo');
select is((select record_status from public.supplier_tax_document_payments where payment_id = 'd1b0b0b0-0000-4000-8000-000000000601'), 'voided', 'el evento 606 se anula');
select is((select count(distinct entry_id) from lineas where payment_id = 'd1b0b0b0-0000-4000-8000-000000000601' and status = 'reversed'), 1::bigint, 'el asiento con retenciones queda reversado');
select is(
  (select coalesce(sum(debit) - sum(credit), 0) from lineas where payment_id = 'd1b0b0b0-0000-4000-8000-000000000602' and account_id = 'd1b0b0b0-0000-4000-8000-000000000104'),
  0.00::numeric,
  'el banco contable queda como estaba'
);
select throws_ok(
  $$select public.void_supplier_payment_batch('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a01', 'Anular otra vez')$$,
  'P0002', null, 'un lote ya anulado no se anula de nuevo'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a01', '2026-11-20', 'transfer', null,
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000602","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":800}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201', 'TRF-LOTE-1')$$,
  '23505', null, 'repetir una clave de un lote anulado se rechaza'
);

-- ---------------------------------------------------------------------
-- D. Lote en efectivo desde una caja: el total no sobregira la caja
-- ---------------------------------------------------------------------
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a02', '2026-11-22', 'cash', null,
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000611","payable_id":"d1b0b0b0-0000-4000-8000-000000000407","amount":200},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000612","payable_id":"d1b0b0b0-0000-4000-8000-000000000408","amount":900}]'::jsonb,
    'd1b0b0b0-0000-4000-8000-000000000211')$$,
  '23514', null, 'el total del lote no puede superar el saldo de la caja'
);
select is((select count(*) from public.supplier_payment_batches where id = 'd1b0b0b0-0000-4000-8000-000000000a02'), 0::bigint, 'el lote rechazado no deja nada registrado');
select is((select balance from public.cash_boxes where id = 'd1b0b0b0-0000-4000-8000-000000000211'), 1000.00::numeric, 'y la caja no cambia');
select is(
  public.record_supplier_batch_payment(
    'd1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010',
    'd1b0b0b0-0000-4000-8000-000000000a03', '2026-11-22', 'cash', 'Pago en efectivo',
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000621","payable_id":"d1b0b0b0-0000-4000-8000-000000000407","amount":200},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000622","payable_id":"d1b0b0b0-0000-4000-8000-000000000403","amount":300}]'::jsonb,
    'd1b0b0b0-0000-4000-8000-000000000211'
  ),
  'd1b0b0b0-0000-4000-8000-000000000a03'::uuid,
  'un lote en efectivo dentro del saldo de la caja se registra'
);
select is((select balance from public.cash_boxes where id = 'd1b0b0b0-0000-4000-8000-000000000211'), 500.00::numeric, 'la caja baja una sola vez por el total');
select is(
  (select count(*) from public.transactions t join public.supplier_payment_batches b on b.transaction_id = t.id
   where b.id = 'd1b0b0b0-0000-4000-8000-000000000a03' and t.cash_box_id = 'd1b0b0b0-0000-4000-8000-000000000211' and t.amount = 500),
  1::bigint,
  'con un movimiento de caja por el total'
);
select is(
  (select coalesce(sum(credit), 0) from lineas where payment_id = 'd1b0b0b0-0000-4000-8000-000000000621' and account_id = 'd1b0b0b0-0000-4000-8000-000000000105'),
  200.00::numeric,
  'cada pago acredita la cuenta contable de la caja'
);
select lives_ok(
  $$select public.void_supplier_payment_batch('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a03', 'Efectivo registrado por error')$$,
  'el lote en efectivo se anula'
);
select is((select balance from public.cash_boxes where id = 'd1b0b0b0-0000-4000-8000-000000000211'), 1000.00::numeric, 'el efectivo vuelve a la caja');

-- ---------------------------------------------------------------------
-- E. Validaciones: todo o nada
-- ---------------------------------------------------------------------
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a04', '2026-11-22', 'transfer', null,
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000631","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":100},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000632","payable_id":"d1b0b0b0-0000-4000-8000-000000000405","amount":100}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201')$$,
  '23514', null, 'todas las facturas del lote deben ser del mismo proveedor'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a05', '2026-11-22', 'transfer', null,
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000633","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":100},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000634","payable_id":"d1b0b0b0-0000-4000-8000-000000000404","amount":100,"exchange_rate":58}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201')$$,
  '23514', null, 'todas las facturas del lote deben tener la misma moneda'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a06', '2026-11-22', 'transfer', null,
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000635","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":100},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000636","payable_id":"d1b0b0b0-0000-4000-8000-000000000406","amount":100}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201')$$,
  'P0002', null, 'una deuda de otro dealer no entra al lote'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a07', '2026-11-22', 'transfer', null,
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000637","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":100},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000638","payable_id":"d1b0b0b0-0000-4000-8000-000000000410","amount":50}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201')$$,
  'P0002', null, 'una deuda ya pagada no entra al lote'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a08', '2026-11-22', 'transfer', null,
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000639","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":100},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000640","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":100}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201')$$,
  '22023', null, 'una deuda no se repite dentro del lote'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a09', '2026-11-22', 'transfer', null,
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000641","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":100},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000642","payable_id":"d1b0b0b0-0000-4000-8000-000000000403","amount":9000}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201')$$,
  '23514', null, 'una factura que excede su saldo hace fallar todo el lote'
);
select is((select count(*) from public.payments where id in ('d1b0b0b0-0000-4000-8000-000000000641', 'd1b0b0b0-0000-4000-8000-000000000642')), 0::bigint, 'y la factura válida del mismo lote tampoco queda pagada');
select is((select count(*) from public.supplier_payment_batches where id in ('d1b0b0b0-0000-4000-8000-000000000a09', 'd1b0b0b0-0000-4000-8000-000000000a04', 'd1b0b0b0-0000-4000-8000-000000000a05', 'd1b0b0b0-0000-4000-8000-000000000a06', 'd1b0b0b0-0000-4000-8000-000000000a07', 'd1b0b0b0-0000-4000-8000-000000000a08')), 0::bigint, 'ningún lote rechazado deja filas');
select is((select balance from public.bank_accounts where id = 'd1b0b0b0-0000-4000-8000-000000000201'), 10000.00::numeric, 'ni mueve el banco');
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a10', '2026-11-22', 'transfer', null,
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000643","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":100}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000203')$$,
  'P0002', null, 'la cuenta bancaria debe ser del dealer'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a11', '2026-11-22', 'transfer', null,
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000644","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":100}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000204')$$,
  '23514', null, 'una cuenta bancaria inactiva no se usa'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a12', '2026-11-22', 'transfer', null,
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000645","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":100}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000202')$$,
  '23514', null, 'la moneda de la cuenta bancaria debe coincidir con la de las deudas'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a13', '2026-11-22', 'cash', null,
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000646","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":100}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201')$$,
  '23514', null, 'el efectivo no sale de una cuenta bancaria'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000011', 'd1b0b0b0-0000-4000-8000-000000000a14', '2026-11-22', 'transfer', null,
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000647","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":100}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201')$$,
  '42501', null, 'un usuario de otro dealer no registra el lote'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a15', '2026-11-22', 'transfer', null,
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000648","payable_id":"d1b0b0b0-0000-4000-8000-000000000402","amount":100.005}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201')$$,
  '22023', null, 'los montos del lote llevan máximo dos decimales'
);
select throws_ok(
  $$select public.record_supplier_batch_payment('d1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010', 'd1b0b0b0-0000-4000-8000-000000000a16', '2026-11-22', 'transfer', null,
    '[]'::jsonb, null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201')$$,
  '22023', null, 'un lote sin facturas se rechaza'
);

-- ---------------------------------------------------------------------
-- F. Lote en dólares: la tasa del movimiento solo se guarda si todas las facturas la comparten
-- ---------------------------------------------------------------------
select is(
  public.record_supplier_batch_payment(
    'd1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010',
    'd1b0b0b0-0000-4000-8000-000000000a20', '2026-11-23', 'transfer', 'Dólares con tasas distintas',
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000651","payable_id":"d1b0b0b0-0000-4000-8000-000000000404","amount":100,"exchange_rate":58.5},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000652","payable_id":"d1b0b0b0-0000-4000-8000-000000000409","amount":50,"exchange_rate":60}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000202', 'USD-LOTE-1'
  ),
  'd1b0b0b0-0000-4000-8000-000000000a20'::uuid,
  'un lote en dólares se registra'
);
select is((select balance from public.bank_accounts where id = 'd1b0b0b0-0000-4000-8000-000000000202'), 4850.00::numeric, 'el banco en dólares baja por el total');
select is(
  (select t.exchange_rate from public.transactions t join public.supplier_payment_batches b on b.transaction_id = t.id where b.id = 'd1b0b0b0-0000-4000-8000-000000000a20'),
  null::numeric,
  'con tasas distintas el movimiento no inventa una tasa'
);
select is(
  (select coalesce(sum(base_debit), 0) from lineas where payment_id = 'd1b0b0b0-0000-4000-8000-000000000652' and account_id = 'd1b0b0b0-0000-4000-8000-000000000101'),
  3000.00::numeric,
  'cada pago convierte a pesos con su propia tasa (50 x 60)'
);
select is(
  public.record_supplier_batch_payment(
    'd1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010',
    'd1b0b0b0-0000-4000-8000-000000000a21', '2026-11-24', 'transfer', 'Dólares con una tasa',
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000653","payable_id":"d1b0b0b0-0000-4000-8000-000000000404","amount":10,"exchange_rate":59},
      {"payment_id":"d1b0b0b0-0000-4000-8000-000000000654","payable_id":"d1b0b0b0-0000-4000-8000-000000000409","amount":10,"exchange_rate":59}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000202'
  ),
  'd1b0b0b0-0000-4000-8000-000000000a21'::uuid,
  'un segundo lote en dólares con una sola tasa se registra'
);
select is(
  (select t.exchange_rate from public.transactions t join public.supplier_payment_batches b on b.transaction_id = t.id where b.id = 'd1b0b0b0-0000-4000-8000-000000000a21'),
  59.000000::numeric,
  'con una tasa común el movimiento la guarda'
);
select is(
  public.record_supplier_batch_payment(
    'd1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010',
    'd1b0b0b0-0000-4000-8000-000000000a22', '2026-11-25', 'transfer', 'ISR cero',
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000655","payable_id":"d1b0b0b0-0000-4000-8000-000000000411","amount":200,
      "document_id":"d1b0b0b0-0000-4000-8000-000000000502","payment_form":2,"exchange_rate":1,"itbis_retained":0,"isr_retention_type":null,"isr_retained":0}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201', 'ISR-CERO'
  ),
  'd1b0b0b0-0000-4000-8000-000000000a22'::uuid,
  'una factura 606 con retención ISR cero y tipo nulo se registra'
);
select is(
  (select record_status || '/' || isr_retained::text || '/' || coalesce(isr_retention_type::text, 'NULL')
   from public.supplier_tax_document_payments where payment_id = 'd1b0b0b0-0000-4000-8000-000000000655'),
  'active/0.00/NULL',
  'el evento fiscal conserva estado activo, ISR cero y tipo nulo'
);
select is(
  public.record_supplier_batch_payment(
    'd1b0b0b0-0000-4000-8000-000000000001', 'd1b0b0b0-0000-4000-8000-000000000010',
    'd1b0b0b0-0000-4000-8000-000000000a22', '2026-11-25', 'transfer', 'ISR cero',
    '[{"payment_id":"d1b0b0b0-0000-4000-8000-000000000655","payable_id":"d1b0b0b0-0000-4000-8000-000000000411","amount":200,
      "document_id":"d1b0b0b0-0000-4000-8000-000000000502","payment_form":2,"exchange_rate":1,"itbis_retained":0,"isr_retention_type":null,"isr_retained":0}]'::jsonb,
    null::uuid, 'd1b0b0b0-0000-4000-8000-000000000201', 'ISR-CERO'
  ),
  'd1b0b0b0-0000-4000-8000-000000000a22'::uuid,
  'reintentar la factura 606 con ISR cero y tipo nulo devuelve el lote'
);
select is(
  (select count(*) from public.supplier_tax_document_payments where payment_id = 'd1b0b0b0-0000-4000-8000-000000000655'),
  1::bigint,
  'el retry conserva un solo evento fiscal para el pago'
);

-- ---------------------------------------------------------------------
-- G. Permisos y visibilidad
-- ---------------------------------------------------------------------
select ok(
  not has_function_privilege('authenticated', 'public.record_supplier_batch_payment(uuid, uuid, uuid, date, text, text, jsonb, uuid, uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.record_supplier_batch_payment(uuid, uuid, uuid, date, text, text, jsonb, uuid, uuid, text)', 'execute'),
  'registrar un lote no está concedido a usuarios ni anónimos'
);
select ok(
  not has_function_privilege('authenticated', 'public.void_supplier_payment_batch(uuid, uuid, uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.void_supplier_payment_batch(uuid, uuid, uuid, text)', 'execute'),
  'anular un lote no está concedido a usuarios ni anónimos'
);
select ok(
  has_function_privilege('service_role', 'public.record_supplier_batch_payment(uuid, uuid, uuid, date, text, text, jsonb, uuid, uuid, text)', 'execute')
  and has_function_privilege('service_role', 'public.void_supplier_payment_batch(uuid, uuid, uuid, text)', 'execute'),
  'solo el servidor ejecuta las funciones del lote'
);
select ok(
  not has_table_privilege('authenticated', 'public.supplier_payment_batches', 'insert')
  and not has_table_privilege('authenticated', 'public.supplier_payment_batches', 'update')
  and not has_table_privilege('authenticated', 'public.supplier_payment_batches', 'delete'),
  'los lotes no se escriben desde el cliente'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1b0b0b0-0000-4000-8000-000000000010"}', true);
select is((select count(*) from public.supplier_payment_batches), 5::bigint, 'finanzas del dealer A ve sus lotes');
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"d1b0b0b0-0000-4000-8000-000000000011"}', true);
select is((select count(*) from public.supplier_payment_batches), 0::bigint, 'finanzas del dealer B no ve los lotes del dealer A');

select * from finish();
rollback;
