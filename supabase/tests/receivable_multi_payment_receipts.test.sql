create extension if not exists pgtap with schema extensions;

-- Recibo de una cuenta por cobrar con varias formas de pago: todas las líneas en una transacción sobre una cuota,
-- ITBIS retenido en la primera línea, idempotencia exacta, validaciones y anulación del recibo completo.
begin;
select plan(102);

insert into public.dealers (id, name, slug, status) values
  ('c8b0b0b0-0000-4000-8000-000000000001', 'Recibo A', 'recibo-a', 'active'),
  ('c8b0b0b0-0000-4000-8000-000000000002', 'Recibo B', 'recibo-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'c8b0b0b0-0000-4000-8000-000000000010', 'authenticated', 'authenticated',
   'recibo-a@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas recibo"}', now(), now()),
  ('00000000-0000-4000-8000-000000000000', 'c8b0b0b0-0000-4000-8000-000000000011', 'authenticated', 'authenticated',
   'recibo-b@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas otro dealer"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8b0b0b0-0000-4000-8000-000000000012', 'authenticated', 'authenticated',
   'recibo-a2@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas recibo 2"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8b0b0b0-0000-4000-8000-000000000013', 'authenticated', 'authenticated',
   'recibo-viewer@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Viewer recibo"}', now(), now());
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c8b0b0b0-0000-4000-8000-000000000001', role = 'finance'
where id in ('c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000012');
update public.profiles set dealer_id = 'c8b0b0b0-0000-4000-8000-000000000001', role = 'viewer'
where id = 'c8b0b0b0-0000-4000-8000-000000000013';
update public.profiles set dealer_id = 'c8b0b0b0-0000-4000-8000-000000000002', role = 'finance'
where id = 'c8b0b0b0-0000-4000-8000-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('c8b0b0b0-0000-4000-8000-000000000001', 1, 'active', 'Recibo A', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type) values
  ('c8b0b0b0-0000-4000-8000-000000000101', 'c8b0b0b0-0000-4000-8000-000000000001', '1200', 'CxC', 'asset'),
  ('c8b0b0b0-0000-4000-8000-000000000102', 'c8b0b0b0-0000-4000-8000-000000000001', '1100', 'Banco genérico', 'asset'),
  ('c8b0b0b0-0000-4000-8000-000000000103', 'c8b0b0b0-0000-4000-8000-000000000001', '1400', 'ITBIS por cobrar', 'asset'),
  ('c8b0b0b0-0000-4000-8000-000000000104', 'c8b0b0b0-0000-4000-8000-000000000001', '1101', 'Banco BHD', 'asset'),
  ('c8b0b0b0-0000-4000-8000-000000000105', 'c8b0b0b0-0000-4000-8000-000000000001', '1102', 'Caja principal', 'asset');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('c8b0b0b0-0000-4000-8000-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id) values
  ('c8b0b0b0-0000-4000-8000-000000000001', 'customer_collection', 'bank', 'c8b0b0b0-0000-4000-8000-000000000102'),
  ('c8b0b0b0-0000-4000-8000-000000000001', 'customer_collection', 'accounts_receivable', 'c8b0b0b0-0000-4000-8000-000000000101'),
  ('c8b0b0b0-0000-4000-8000-000000000001', 'customer_collection', 'tax_receivable', 'c8b0b0b0-0000-4000-8000-000000000103');

insert into public.bank_accounts (id, dealer_id, name, currency, balance, accounting_account_id, is_active) values
  ('c8b0b0b0-0000-4000-8000-000000000201', 'c8b0b0b0-0000-4000-8000-000000000001', 'BHD DOP', 'DOP', 1000, 'c8b0b0b0-0000-4000-8000-000000000104', true),
  ('c8b0b0b0-0000-4000-8000-000000000202', 'c8b0b0b0-0000-4000-8000-000000000001', 'Popular DOP', 'DOP', 500, 'c8b0b0b0-0000-4000-8000-000000000104', true),
  ('c8b0b0b0-0000-4000-8000-000000000203', 'c8b0b0b0-0000-4000-8000-000000000002', 'Banco de otro dealer', 'DOP', 100, null, true);

insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, open_at, accounting_account_id)
values ('c8b0b0b0-0000-4000-8000-000000000211', 'c8b0b0b0-0000-4000-8000-000000000001', 'Caja DOP', 'DOP', 100, 100, now(), 'c8b0b0b0-0000-4000-8000-000000000105');

insert into public.receivables (id, dealer_id, description, principal, interest, total, currency, status, start_date, term_months, next_due_date) values
  ('c8b0b0b0-0000-4000-8000-000000000301', 'c8b0b0b0-0000-4000-8000-000000000001', 'Financiamiento dos cuotas', 600, 0, 600, 'DOP', 'active', '2026-09-01', 2, '2026-10-01'),
  ('c8b0b0b0-0000-4000-8000-000000000302', 'c8b0b0b0-0000-4000-8000-000000000001', 'Financiamiento una cuota', 100, 0, 100, 'DOP', 'active', '2026-09-01', 1, '2026-10-15'),
  ('c8b0b0b0-0000-4000-8000-000000000303', 'c8b0b0b0-0000-4000-8000-000000000001', 'Financiamiento rango máximo 1', 999999999999.99, 0, 999999999999.99, 'DOP', 'active', '2026-09-01', 1, '2026-10-20'),
  ('c8b0b0b0-0000-4000-8000-000000000304', 'c8b0b0b0-0000-4000-8000-000000000001', 'Financiamiento rango máximo 2', 999999999999.99, 0, 999999999999.99, 'DOP', 'active', '2026-09-01', 1, '2026-10-21');
insert into public.amortizations (id, dealer_id, receivable_id, due_date, amount, currency, status) values
  ('c8b0b0b0-0000-4000-8000-000000000311', 'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000301', '2026-10-01', 300, 'DOP', 'pending'),
  ('c8b0b0b0-0000-4000-8000-000000000312', 'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000301', '2026-11-01', 300, 'DOP', 'pending'),
  ('c8b0b0b0-0000-4000-8000-000000000313', 'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000302', '2026-10-15', 100, 'DOP', 'pending'),
  ('c8b0b0b0-0000-4000-8000-000000000314', 'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000303', '2026-10-20', 999999999999.99, 'DOP', 'pending'),
  ('c8b0b0b0-0000-4000-8000-000000000315', 'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000304', '2026-10-21', 999999999999.99, 'DOP', 'pending');

-- Líneas contables de cada cobro (asiento original y su reverso).
create temp view lineas as
select p.id as payment_id, p.receipt_id, j.source_type, l.account_id, l.debit, l.credit
from public.payments p
join public.journal_entries j
  on j.dealer_id = p.dealer_id and j.source_id = p.id
 and j.source_type in ('payment_collection', 'payment_collection:reversal')
join public.journal_lines l on l.entry_id = j.id and l.dealer_id = j.dealer_id
where p.dealer_id = 'c8b0b0b0-0000-4000-8000-000000000001';

select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- A. Recibo con tres formas de pago sobre una cuota (300): 100 efectivo + 120 transferencia + 50 cheque
select is(
  public.record_receivable_receipt(
    'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010',
    'c8b0b0b0-0000-4000-8000-000000000501', 'c8b0b0b0-0000-4000-8000-000000000301',
    'c8b0b0b0-0000-4000-8000-000000000311', '2026-10-02', 'Pago mixto', 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000601","method":"cash","amount":100,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000602","method":"transfer","amount":120,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"TRF-9"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000603","method":"check","amount":50,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"CH-1"}]'::jsonb
  ),
  jsonb_build_object('receipt_id', 'c8b0b0b0-0000-4000-8000-000000000501'::uuid, 'created', true),
  'el recibo con tres formas de pago se registra'
);
select is((select count(*) from public.payments where receipt_id = 'c8b0b0b0-0000-4000-8000-000000000501'), 3::bigint, 'el recibo tiene sus tres líneas');
select is((select sum(amount) from public.payments where receipt_id = 'c8b0b0b0-0000-4000-8000-000000000501'), 270.00::numeric, 'las líneas suman lo recibido');
select is((select paid_amount from public.amortizations where id = 'c8b0b0b0-0000-4000-8000-000000000311'), 270::numeric, 'la cuota acumula el recibo completo');
select is((select status from public.amortizations where id = 'c8b0b0b0-0000-4000-8000-000000000311'), 'overdue', 'la cuota con 270 de 300 sigue sin saldar y, como su fecha ya pasó, queda vencida');
select is((select count(distinct amortization_id) from public.payments where receipt_id = 'c8b0b0b0-0000-4000-8000-000000000501'), 1::bigint, 'todas las líneas se aplican a la misma cuota');
select is((select count(*) from public.payments where receipt_id = 'c8b0b0b0-0000-4000-8000-000000000501' and transaction_id is not null), 3::bigint, 'cada línea queda enlazada a su movimiento');
select is((select balance from public.bank_accounts where id = 'c8b0b0b0-0000-4000-8000-000000000201'), 1170.00::numeric, 'el banco recibe la transferencia y el cheque');
select is((select balance from public.cash_boxes where id = 'c8b0b0b0-0000-4000-8000-000000000211'), 200.00::numeric, 'la caja recibe el efectivo');
select is((select reference from public.payments where id = 'c8b0b0b0-0000-4000-8000-000000000603'), 'CH-1', 'la línea de cheque guarda su número');
select is(
  (select sum(debit) from lineas where receipt_id = 'c8b0b0b0-0000-4000-8000-000000000501' and source_type = 'payment_collection' and account_id = 'c8b0b0b0-0000-4000-8000-000000000104'),
  170.00::numeric,
  'los asientos debitan la cuenta contable del banco por las líneas bancarias'
);
select is(
  (select sum(debit) from lineas where receipt_id = 'c8b0b0b0-0000-4000-8000-000000000501' and source_type = 'payment_collection' and account_id = 'c8b0b0b0-0000-4000-8000-000000000105'),
  100.00::numeric,
  'y la cuenta contable de la caja por el efectivo'
);

-- B. Sin cuota elegida: se aplica a la más antigua pendiente y la salda
select is(
  public.record_receivable_receipt(
    'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010',
    'c8b0b0b0-0000-4000-8000-000000000502', 'c8b0b0b0-0000-4000-8000-000000000301',
    null::uuid, '2026-10-05', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000604","method":"cash","amount":30,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"}]'::jsonb
  ),
  jsonb_build_object('receipt_id', 'c8b0b0b0-0000-4000-8000-000000000502'::uuid, 'created', true),
  'un recibo de una sola línea también se registra'
);
select is((select status from public.amortizations where id = 'c8b0b0b0-0000-4000-8000-000000000311'), 'paid', 'la cuota más antigua queda saldada');
select is((select amortization_id from public.payments where id = 'c8b0b0b0-0000-4000-8000-000000000604'), 'c8b0b0b0-0000-4000-8000-000000000311'::uuid, 'la línea se aplicó a la cuota más antigua');
select is(
  public.record_receivable_receipt(
    'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010',
    'c8b0b0b0-0000-4000-8000-000000000502', 'c8b0b0b0-0000-4000-8000-000000000301',
    null::uuid, '2026-10-05', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000604","method":"cash","amount":30,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"}]'::jsonb
  ),
  jsonb_build_object('receipt_id', 'c8b0b0b0-0000-4000-8000-000000000502'::uuid, 'created', false),
  'el reintento sin cuota explícita sigue siendo idempotente tras saldar la cuota'
);
select is((select count(*) from public.payments where receipt_id = 'c8b0b0b0-0000-4000-8000-000000000502'), 1::bigint, 'el reintento automático tras saldar no agrega pagos');
select is((select count(*) from lineas where receipt_id = 'c8b0b0b0-0000-4000-8000-000000000502' and source_type = 'payment_collection'), 2::bigint, 'ni agrega líneas contables');

-- C. ITBIS retenido: va solo en la primera línea (cuota 2: 100 banco + 90 efectivo + 10 retenido)
select is(
  public.record_receivable_receipt(
    'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010',
    'c8b0b0b0-0000-4000-8000-000000000503', 'c8b0b0b0-0000-4000-8000-000000000301',
    null::uuid, '2026-10-06', null, 10,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000605","method":"transfer","amount":100,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"TRF-10"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000606","method":"cash","amount":90,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"}]'::jsonb
  ),
  jsonb_build_object('receipt_id', 'c8b0b0b0-0000-4000-8000-000000000503'::uuid, 'created', true),
  'un recibo con ITBIS retenido se registra'
);
select is((select itbis_retained from public.payments where id = 'c8b0b0b0-0000-4000-8000-000000000605'), 10::numeric, 'la primera línea lleva el ITBIS retenido');
select is((select itbis_retained from public.payments where id = 'c8b0b0b0-0000-4000-8000-000000000606'), 0::numeric, 'las demás líneas no lo repiten');
select is((select paid_amount from public.amortizations where id = 'c8b0b0b0-0000-4000-8000-000000000312'), 200::numeric, 'la cuota acumula 190 cobrados más 10 retenidos');
select is((select itbis_retained from public.amortizations where id = 'c8b0b0b0-0000-4000-8000-000000000312'), 10::numeric, 'la cuota acumula el ITBIS retenido una sola vez');
select is(
  public.record_receivable_receipt(
    'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010',
    'c8b0b0b0-0000-4000-8000-000000000503', 'c8b0b0b0-0000-4000-8000-000000000301',
    null::uuid, '2026-10-06', null, 10,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000605","method":"transfer","amount":100,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"TRF-10"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000606","method":"cash","amount":90,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"}]'::jsonb
  ),
  jsonb_build_object('receipt_id', 'c8b0b0b0-0000-4000-8000-000000000503'::uuid, 'created', false),
  'el reintento idéntico conserva el ITBIS retenido'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000503', 'c8b0b0b0-0000-4000-8000-000000000301', null::uuid, '2026-10-06', null, 10.005,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000605","method":"transfer","amount":100,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"TRF-10"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000606","method":"cash","amount":90,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"}]'::jsonb)$$,
  '22023', null, 'el ITBIS retenido con más de dos decimales se rechaza'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000503', 'c8b0b0b0-0000-4000-8000-000000000301', null::uuid, '2026-10-06', null, 1000000000000,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000605","method":"transfer","amount":100,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"TRF-10"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000606","method":"cash","amount":90,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"}]'::jsonb)$$,
  '22023', null, 'el ITBIS retenido fuera del rango de payments se rechaza'
);

-- D. Validaciones: nada se guarda si algo falla
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000511', 'c8b0b0b0-0000-4000-8000-000000000301', null::uuid, '2026-10-07', null, 0, '[]'::jsonb)$$,
  '22023', null, 'un recibo sin líneas se rechaza'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000512', 'c8b0b0b0-0000-4000-8000-000000000301', null::uuid, '2026-10-07', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000611","method":"transfer","amount":150,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201"}]'::jsonb)$$,
  '23514', null, 'un recibo que supera el saldo de la cuota se rechaza'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000513', 'c8b0b0b0-0000-4000-8000-000000000301', null::uuid, '2026-10-07', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000612","method":"cash","amount":10}]'::jsonb)$$,
  '22023', null, 'el efectivo sin caja se rechaza'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000514', 'c8b0b0b0-0000-4000-8000-000000000301', null::uuid, '2026-10-07', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000613","method":"transfer","amount":10,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"}]'::jsonb)$$,
  '22023', null, 'una transferencia a una caja se rechaza'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000515', 'c8b0b0b0-0000-4000-8000-000000000301', null::uuid, '2026-10-07', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000614","method":"cash","amount":10,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000614","method":"cash","amount":10,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"}]'::jsonb)$$,
  '22023', null, 'repetir una línea se rechaza'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000516', 'c8b0b0b0-0000-4000-8000-000000000301', null::uuid, '2026-10-07', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000615","method":"cash","amount":10.005,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"}]'::jsonb)$$,
  '22023', null, 'un monto con más de dos decimales se rechaza'
);
-- Atomicidad: la primera línea es válida y la segunda usa un banco de otro dealer: no queda ni la primera.
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000517', 'c8b0b0b0-0000-4000-8000-000000000301', null::uuid, '2026-10-07', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000616","method":"cash","amount":10,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000617","method":"transfer","amount":10,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000203"}]'::jsonb)$$,
  'P0002', null, 'un banco de otro dealer en cualquier línea rechaza el recibo'
);
select is((select count(*) from public.payments where id in ('c8b0b0b0-0000-4000-8000-000000000616', 'c8b0b0b0-0000-4000-8000-000000000617')), 0::bigint, 'el recibo rechazado no deja ninguna línea');
select is((select balance from public.cash_boxes where id = 'c8b0b0b0-0000-4000-8000-000000000211'), 320.00::numeric, 'ni mueve el saldo de la caja');
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000011', 'c8b0b0b0-0000-4000-8000-000000000518', 'c8b0b0b0-0000-4000-8000-000000000301', null::uuid, '2026-10-07', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000618","method":"cash","amount":10,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"}]'::jsonb)$$,
  '42501', null, 'un usuario de otro dealer no puede registrar el recibo'
);

-- E. Idempotencia
select is(
  public.record_receivable_receipt(
    'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010',
    'c8b0b0b0-0000-4000-8000-000000000501', 'c8b0b0b0-0000-4000-8000-000000000301',
    'c8b0b0b0-0000-4000-8000-000000000311', '2026-10-02', 'Pago mixto', 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000601","method":"cash","amount":100,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000602","method":"transfer","amount":120,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"TRF-9"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000603","method":"check","amount":50,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"CH-1"}]'::jsonb
  ),
  jsonb_build_object('receipt_id', 'c8b0b0b0-0000-4000-8000-000000000501'::uuid, 'created', false),
  'reintentar el mismo recibo devuelve el existente'
);
select is((select count(*) from public.payments where receipt_id = 'c8b0b0b0-0000-4000-8000-000000000501'), 3::bigint, 'el reintento no duplica las líneas');
select is((select balance from public.bank_accounts where id = 'c8b0b0b0-0000-4000-8000-000000000201'), 1270.00::numeric, 'ni los movimientos del banco');
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000501', 'c8b0b0b0-0000-4000-8000-000000000301', 'c8b0b0b0-0000-4000-8000-000000000311', '2026-10-02', 'Pago mixto', 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000601","method":"cash","amount":101,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000602","method":"transfer","amount":120,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"TRF-9"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000603","method":"check","amount":50,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"CH-1"}]'::jsonb)$$,
  '23505', null, 'la misma clave con un monto distinto se rechaza'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000501', 'c8b0b0b0-0000-4000-8000-000000000301', 'c8b0b0b0-0000-4000-8000-000000000311', '2026-10-02', 'Pago mixto', 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000601","method":"other","amount":100},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000602","method":"transfer","amount":120,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"TRF-9"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000603","method":"check","amount":50,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"CH-1"}]'::jsonb)$$,
  '23505', null, 'la misma clave con un método distinto se rechaza'
);
select is((select amount from public.payments where id = 'c8b0b0b0-0000-4000-8000-000000000601'), 100.00::numeric, 'el reintento distinto conserva el monto original');
select is((select method from public.payments where id = 'c8b0b0b0-0000-4000-8000-000000000601'), 'cash', 'el reintento distinto conserva el método original');
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000501', 'c8b0b0b0-0000-4000-8000-000000000301', null::uuid, '2026-10-02', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000601","method":"cash","amount":100,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"}]'::jsonb)$$,
  '23505', null, 'la misma clave del recibo con otras líneas se rechaza'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000519', 'c8b0b0b0-0000-4000-8000-000000000301', null::uuid, '2026-10-07', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000601","method":"cash","amount":10,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"}]'::jsonb)$$,
  '23505', null, 'una línea que ya existe en otro recibo se rechaza'
);

-- F. Anular el recibo completo
select throws_ok(
  $$select public.void_receivable_payment('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000602', 'Error de línea')$$,
  '23514', null, 'una línea de un recibo no se anula suelta'
);
select throws_ok(
  $$select public.void_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000501', 'no')$$,
  '22023', null, 'anular el recibo exige un motivo de al menos cinco caracteres'
);
select throws_ok(
  $$select public.void_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000011', 'c8b0b0b0-0000-4000-8000-000000000501', 'Recibo duplicado')$$,
  '42501', null, 'un usuario de otro dealer no puede anular el recibo'
);
select lives_ok(
  $$select public.void_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000501', 'Recibo duplicado')$$,
  'se anula el recibo completo'
);
select is((select count(*) from public.payments where receipt_id = 'c8b0b0b0-0000-4000-8000-000000000501' and record_status = 'voided'), 3::bigint, 'las tres líneas quedan anuladas');
select is((select count(*) from public.payments where receipt_id = 'c8b0b0b0-0000-4000-8000-000000000502' and record_status = 'active'), 1::bigint, 'los demás recibos no se tocan');
select is((select paid_amount from public.amortizations where id = 'c8b0b0b0-0000-4000-8000-000000000311'), 30::numeric, 'la cuota recupera lo del recibo anulado');
select is((select status from public.amortizations where id = 'c8b0b0b0-0000-4000-8000-000000000311'), 'overdue', 'y vuelve a quedar sin saldar (vencida, por su fecha)');
select is((select balance from public.bank_accounts where id = 'c8b0b0b0-0000-4000-8000-000000000201'), 1100.00::numeric, 'el dinero sale del banco');
select is((select balance from public.cash_boxes where id = 'c8b0b0b0-0000-4000-8000-000000000211'), 220.00::numeric, 'y de la caja');
select is((select count(distinct payment_id) from lineas where receipt_id = 'c8b0b0b0-0000-4000-8000-000000000501' and source_type = 'payment_collection:reversal'), 3::bigint, 'el asiento de cada línea se reversa');
select throws_ok(
  $$select public.void_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000501', 'Recibo duplicado')$$,
  'P0002', null, 'un recibo anulado no se anula dos veces'
);
select throws_ok(
  $$select public.void_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000999', 'Recibo inexistente')$$,
  'P0002', null, 'un recibo que no existe no se anula'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000501', 'c8b0b0b0-0000-4000-8000-000000000301', 'c8b0b0b0-0000-4000-8000-000000000311', '2026-10-02', 'Pago mixto', 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000601","method":"cash","amount":100,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000602","method":"transfer","amount":120,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"TRF-9"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000603","method":"check","amount":50,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"CH-1"}]'::jsonb)$$,
  '23505', null, 'reintentar un recibo anulado se rechaza'
);

-- G. Un cobro suelto anterior (sin recibo) se sigue anulando como siempre
select public.record_receivable_payment(
  'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010',
  'c8b0b0b0-0000-4000-8000-000000000701', 'c8b0b0b0-0000-4000-8000-000000000302',
  null::uuid, 40, 0, 'transfer', '2026-10-15', null,
  null::uuid, 'c8b0b0b0-0000-4000-8000-000000000201', null
);
select is((select receipt_id from public.payments where id = 'c8b0b0b0-0000-4000-8000-000000000701'), null::uuid, 'un cobro suelto no pertenece a ningún recibo');
select lives_ok(
  $$select public.void_receivable_payment('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000701', 'Cobro suelto')$$,
  'el cobro suelto se anula sin recibo'
);

-- I. Identidad canónica exacta, modalidad explícita vs automática, histórico no verificable, línea mutada y rango monetario
select is(
  public.record_receivable_receipt(
    'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010',
    'c8b0b0b0-0000-4000-8000-000000000520', 'c8b0b0b0-0000-4000-8000-000000000302',
    'c8b0b0b0-0000-4000-8000-000000000313', '2026-10-16', 'Explícita', 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000620","method":"other","amount":30}]'::jsonb
  ),
  jsonb_build_object('receipt_id', 'c8b0b0b0-0000-4000-8000-000000000520'::uuid, 'created', true),
  'recibo explícito se registra'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000520', 'c8b0b0b0-0000-4000-8000-000000000302', null::uuid, '2026-10-16', 'Explícita', 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000620","method":"other","amount":30}]'::jsonb)$$,
  '23505', null, 'reintento automático sobre recibo explícito de la misma cuota se rechaza'
);

select is(
  public.record_receivable_receipt(
    'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010',
    'c8b0b0b0-0000-4000-8000-000000000521', 'c8b0b0b0-0000-4000-8000-000000000302',
    null::uuid, '2026-10-16', 'Automática', 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000621","method":"other","amount":20}]'::jsonb
  ),
  jsonb_build_object('receipt_id', 'c8b0b0b0-0000-4000-8000-000000000521'::uuid, 'created', true),
  'recibo automático se registra'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000521', 'c8b0b0b0-0000-4000-8000-000000000302', 'c8b0b0b0-0000-4000-8000-000000000313', '2026-10-16', 'Automática', 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000621","method":"other","amount":20}]'::jsonb)$$,
  '23505', null, 'reintento explícito sobre recibo automático de la misma cuota se rechaza'
);

-- Campos efectivos, orden, pertenencia y línea mutada
select is(
  public.record_receivable_receipt(
    'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010',
    'c8b0b0b0-0000-4000-8000-000000000522', 'c8b0b0b0-0000-4000-8000-000000000302',
    'c8b0b0b0-0000-4000-8000-000000000313', '2026-10-16', 'Nota 1', 5,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000622","method":"cash","amount":10,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000623","method":"transfer","amount":15,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"REF-A"}]'::jsonb
  ),
  jsonb_build_object('receipt_id', 'c8b0b0b0-0000-4000-8000-000000000522'::uuid, 'created', true),
  'recibo de dos líneas para validar campos efectivos se registra'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000012', 'c8b0b0b0-0000-4000-8000-000000000522', 'c8b0b0b0-0000-4000-8000-000000000302', 'c8b0b0b0-0000-4000-8000-000000000313', '2026-10-16', 'Nota 1', 5,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000622","method":"cash","amount":10,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000623","method":"transfer","amount":15,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"REF-A"}]'::jsonb)$$,
  '23505', null, 'cambio de actor se rechaza'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000522', 'c8b0b0b0-0000-4000-8000-000000000302', 'c8b0b0b0-0000-4000-8000-000000000313', '2026-10-17', 'Nota 1', 5,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000622","method":"cash","amount":10,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000623","method":"transfer","amount":15,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"REF-A"}]'::jsonb)$$,
  '23505', null, 'cambio de fecha se rechaza'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000522', 'c8b0b0b0-0000-4000-8000-000000000302', 'c8b0b0b0-0000-4000-8000-000000000313', '2026-10-16', 'Nota 2', 5,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000622","method":"cash","amount":10,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000623","method":"transfer","amount":15,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"REF-A"}]'::jsonb)$$,
  '23505', null, 'cambio de nota se rechaza'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000522', 'c8b0b0b0-0000-4000-8000-000000000302', 'c8b0b0b0-0000-4000-8000-000000000313', '2026-10-16', 'Nota 1', 6,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000622","method":"cash","amount":10,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000623","method":"transfer","amount":15,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"REF-A"}]'::jsonb)$$,
  '23505', null, 'cambio de ITBIS retenido se rechaza'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000522', 'c8b0b0b0-0000-4000-8000-000000000302', 'c8b0b0b0-0000-4000-8000-000000000313', '2026-10-16', 'Nota 1', 5,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000622","method":"cash","amount":10,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000623","method":"transfer","amount":15,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000202","reference":"REF-A"}]'::jsonb)$$,
  '23505', null, 'cambio de cuenta bancaria de destino se rechaza'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000522', 'c8b0b0b0-0000-4000-8000-000000000302', 'c8b0b0b0-0000-4000-8000-000000000313', '2026-10-16', 'Nota 1', 5,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000622","method":"cash","amount":10,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000623","method":"transfer","amount":15,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"REF-B"}]'::jsonb)$$,
  '23505', null, 'cambio de referencia se rechaza'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000522', 'c8b0b0b0-0000-4000-8000-000000000302', 'c8b0b0b0-0000-4000-8000-000000000313', '2026-10-16', 'Nota 1', 5,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000623","method":"transfer","amount":15,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"REF-A"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000622","method":"cash","amount":10,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"}]'::jsonb)$$,
  '23505', null, 'cambio de orden de líneas se rechaza'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000522', 'c8b0b0b0-0000-4000-8000-000000000302', 'c8b0b0b0-0000-4000-8000-000000000313', '2026-10-16', 'Nota 1', 5,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000622","method":"cash","amount":10,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000623","method":"transfer","amount":15,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"REF-A"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000624","method":"other","amount":1}]'::jsonb)$$,
  '23505', null, 'agregar una línea al reintento se rechaza'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000522', 'c8b0b0b0-0000-4000-8000-000000000301', 'c8b0b0b0-0000-4000-8000-000000000311', '2026-10-16', 'Nota 1', 5,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000622","method":"cash","amount":10,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000623","method":"transfer","amount":15,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"REF-A"}]'::jsonb)$$,
  '23505', null, 'cambio de cuenta por cobrar se rechaza'
);
select is((select count(*) from public.payments where receipt_id = 'c8b0b0b0-0000-4000-8000-000000000522'), 2::bigint, 'ningún conflicto agrega líneas al recibo');
update public.payments set note = 'Nota mutada' where id = 'c8b0b0b0-0000-4000-8000-000000000622';
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000522', 'c8b0b0b0-0000-4000-8000-000000000302', 'c8b0b0b0-0000-4000-8000-000000000313', '2026-10-16', 'Nota 1', 5,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000622","method":"cash","amount":10,"cash_box_id":"c8b0b0b0-0000-4000-8000-000000000211"},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000623","method":"transfer","amount":15,"bank_account_id":"c8b0b0b0-0000-4000-8000-000000000201","reference":"REF-A"}]'::jsonb)$$,
  '23505', null, 'una línea persistida mutada provoca conflicto en el reintento'
);

-- Recibo parcialmente anulado
select public.record_receivable_receipt(
  'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010',
  'c8b0b0b0-0000-4000-8000-000000000524', 'c8b0b0b0-0000-4000-8000-000000000302',
  'c8b0b0b0-0000-4000-8000-000000000313', '2026-10-16', null, 0,
  '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000625","method":"other","amount":5},
    {"payment_id":"c8b0b0b0-0000-4000-8000-000000000626","method":"other","amount":5}]'::jsonb
);
update public.payments set record_status = 'voided', void_reason = 'Parcial', voided_at = now()
where id = 'c8b0b0b0-0000-4000-8000-000000000625';
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000524', 'c8b0b0b0-0000-4000-8000-000000000302', 'c8b0b0b0-0000-4000-8000-000000000313', '2026-10-16', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000625","method":"other","amount":5},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000626","method":"other","amount":5}]'::jsonb)$$,
  '23505', null, 'reintentar un recibo parcialmente anulado se rechaza'
);
select is((select record_status from public.payments where id = 'c8b0b0b0-0000-4000-8000-000000000626'), 'active', 'el rechazo conserva la línea activa restante');

-- Recibo histórico cuya modalidad no puede verificarse (sin backfill)
select public.record_receivable_receipt(
  'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010',
  'c8b0b0b0-0000-4000-8000-000000000525', 'c8b0b0b0-0000-4000-8000-000000000302',
  'c8b0b0b0-0000-4000-8000-000000000313', '2026-10-16', null, 0,
  '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000627","method":"other","amount":5}]'::jsonb
);
update public.payments
set receipt_installment_mode = null, receipt_line_index = null
where receipt_id = 'c8b0b0b0-0000-4000-8000-000000000525';
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000525', 'c8b0b0b0-0000-4000-8000-000000000302', 'c8b0b0b0-0000-4000-8000-000000000313', '2026-10-16', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000627","method":"other","amount":5}]'::jsonb)$$,
  '23505', 'Receipt installment selection mode cannot be verified; consult current receipt state',
  'recibo histórico sin modalidad verificable rechaza replay explícito'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000525', 'c8b0b0b0-0000-4000-8000-000000000302', null::uuid, '2026-10-16', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000627","method":"other","amount":5}]'::jsonb)$$,
  '23505', 'Receipt installment selection mode cannot be verified; consult current receipt state',
  'recibo histórico sin modalidad verificable rechaza replay automático'
);
select is((select count(*) from public.payments where receipt_id = 'c8b0b0b0-0000-4000-8000-000000000525'), 1::bigint, 'recibo histórico sin modalidad no duplica pagos');
select is((select receipt_installment_mode from public.payments where id = 'c8b0b0b0-0000-4000-8000-000000000627'), null::text, 'ni ejecuta backfill');
select lives_ok(
  $$select public.void_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000525', 'Anular histórico')$$,
  'recibo histórico sigue siendo anulable conforme al contrato existente'
);

-- Rango máximo representable en payments: 999999999999.99 y rechazo sin redondeo
select is(
  public.record_receivable_receipt(
    'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010',
    'c8b0b0b0-0000-4000-8000-000000000526', 'c8b0b0b0-0000-4000-8000-000000000303',
    'c8b0b0b0-0000-4000-8000-000000000314', '2026-10-20', null, 999999999999.98,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000628","method":"other","amount":0.01}]'::jsonb
  ),
  jsonb_build_object('receipt_id', 'c8b0b0b0-0000-4000-8000-000000000526'::uuid, 'created', true),
  'acepta ITBIS retenido hasta el límite representable cuando cabe en la cuota'
);
select is((select itbis_retained from public.payments where id = 'c8b0b0b0-0000-4000-8000-000000000628'), 999999999999.98::numeric, 'conserva el ITBIS retenido máximo sin redondeo');
select is(
  public.record_receivable_receipt(
    'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010',
    'c8b0b0b0-0000-4000-8000-000000000527', 'c8b0b0b0-0000-4000-8000-000000000304',
    'c8b0b0b0-0000-4000-8000-000000000315', '2026-10-21', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000629","method":"other","amount":999999999999.99}]'::jsonb
  ),
  jsonb_build_object('receipt_id', 'c8b0b0b0-0000-4000-8000-000000000527'::uuid, 'created', true),
  'acepta monto de línea en el máximo exacto de payments'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000528', 'c8b0b0b0-0000-4000-8000-000000000304', 'c8b0b0b0-0000-4000-8000-000000000315', '2026-10-21', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000630","method":"other","amount":1000000000000.00}]'::jsonb)$$,
  '22023', null, 'rechaza monto de línea fuera del rango de payments'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000529', 'c8b0b0b0-0000-4000-8000-000000000301', 'c8b0b0b0-0000-4000-8000-000000000312', '2026-10-21', null, 999999999999.99,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000631","method":"other","amount":1.00}]'::jsonb)$$,
  '23514', null, 'ITBIS máximo pasa validación de campo y solo falla si excede el saldo de la cuota'
);
select is((select count(*) from public.payments where id = 'c8b0b0b0-0000-4000-8000-000000000630'), 0::bigint, 'el rechazo monetario no deja filas');

-- J. Propiedad estricta de payment_id y autorización de rol/servidor
insert into public.receivables (id, dealer_id, description, principal, interest, total, currency, status, start_date, term_months, next_due_date) values
  ('c8b0b0b0-0000-4000-8000-000000000305', 'c8b0b0b0-0000-4000-8000-000000000002', 'CxC Dealer B', 100, 0, 100, 'DOP', 'active', '2026-09-01', 1, '2026-10-15');
insert into public.amortizations (id, dealer_id, receivable_id, due_date, amount, currency, status) values
  ('c8b0b0b0-0000-4000-8000-000000000316', 'c8b0b0b0-0000-4000-8000-000000000002', 'c8b0b0b0-0000-4000-8000-000000000305', '2026-10-15', 100, 'DOP', 'pending');
select public.record_receivable_payment(
  'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010',
  'c8b0b0b0-0000-4000-8000-000000000702', 'c8b0b0b0-0000-4000-8000-000000000301',
  'c8b0b0b0-0000-4000-8000-000000000312', 10, 0, 'other', '2026-10-22', null
);
select public.record_receivable_payment(
  'c8b0b0b0-0000-4000-8000-000000000002', 'c8b0b0b0-0000-4000-8000-000000000011',
  'c8b0b0b0-0000-4000-8000-000000000703', 'c8b0b0b0-0000-4000-8000-000000000305',
  'c8b0b0b0-0000-4000-8000-000000000316', 15, 0, 'other', '2026-10-22', null
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000530', 'c8b0b0b0-0000-4000-8000-000000000301', 'c8b0b0b0-0000-4000-8000-000000000312', '2026-10-22', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000702","method":"other","amount":10}]'::jsonb)$$,
  '23505', null, 'no adopta un payment_id legacy sin receipt_id del mismo dealer'
);
select is((select receipt_id from public.payments where id = 'c8b0b0b0-0000-4000-8000-000000000702'), null::uuid, 'el pago legacy conserva receipt_id nulo');
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000531', 'c8b0b0b0-0000-4000-8000-000000000301', 'c8b0b0b0-0000-4000-8000-000000000312', '2026-10-22', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000703","method":"other","amount":15}]'::jsonb)$$,
  '23505', null, 'no adopta un payment_id de otro dealer'
);
select is((select dealer_id from public.payments where id = 'c8b0b0b0-0000-4000-8000-000000000703'), 'c8b0b0b0-0000-4000-8000-000000000002'::uuid, 'el pago de otro dealer sigue intacto');
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000532', 'c8b0b0b0-0000-4000-8000-000000000301', 'c8b0b0b0-0000-4000-8000-000000000312', '2026-10-22', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000632","method":"other","amount":5},
      {"payment_id":"c8b0b0b0-0000-4000-8000-000000000702","method":"other","amount":10}]'::jsonb)$$,
  '23505', null, 'colisión parcial con un pago existente rechaza todo el recibo'
);
select is((select count(*) from public.payments where id = 'c8b0b0b0-0000-4000-8000-000000000632'), 0::bigint, 'la colisión parcial no guarda la línea nueva');
select throws_ok(
  $$select public.record_receivable_payment('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000605', 'c8b0b0b0-0000-4000-8000-000000000301', 'c8b0b0b0-0000-4000-8000-000000000312', 100, 10, 'transfer', '2026-10-06', null, null::uuid, 'c8b0b0b0-0000-4000-8000-000000000201', 'TRF-10')$$,
  '23505', null, 'record_receivable_payment no reusa un payment_id que pertenece a un recibo'
);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000013', 'c8b0b0b0-0000-4000-8000-000000000533', 'c8b0b0b0-0000-4000-8000-000000000301', 'c8b0b0b0-0000-4000-8000-000000000312', '2026-10-22', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000633","method":"other","amount":5}]'::jsonb)$$,
  '42501', null, 'un rol sin permiso financiero no puede registrar recibos'
);
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select throws_ok(
  $$select public.record_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000534', 'c8b0b0b0-0000-4000-8000-000000000301', 'c8b0b0b0-0000-4000-8000-000000000312', '2026-10-22', null, 0,
    '[{"payment_id":"c8b0b0b0-0000-4000-8000-000000000634","method":"other","amount":5}]'::jsonb)$$,
  '42501', null, 'llamada directa con role authenticated es rechazada'
);
select throws_ok(
  $$select public.void_receivable_receipt('c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010', 'c8b0b0b0-0000-4000-8000-000000000502', 'Sin permiso')$$,
  '42501', null, 'anulación directa con role authenticated es rechazada'
);
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- H. Permisos
select ok(
  not has_function_privilege('authenticated', 'public.record_receivable_receipt(uuid, uuid, uuid, uuid, uuid, date, text, numeric, jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.record_receivable_receipt(uuid, uuid, uuid, uuid, uuid, date, text, numeric, jsonb)', 'execute'),
  'los roles de la aplicación no pueden registrar recibos directamente'
);
select ok(
  not has_function_privilege('authenticated', 'public.void_receivable_receipt(uuid, uuid, uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.void_receivable_receipt(uuid, uuid, uuid, text)', 'execute'),
  'ni anularlos directamente'
);

select * from finish();
rollback;
