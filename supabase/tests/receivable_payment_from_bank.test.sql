create extension if not exists pgtap with schema extensions;

-- Cobrar una cuenta por cobrar en un banco o una caja: movimiento enlazado, asiento con la cuenta contable del
-- banco o de la caja, validaciones, idempotencia y anulación del cobro.
begin;
select plan(40);

insert into public.dealers (id, name, slug, status) values
  ('c7b0b0b0-0000-4000-8000-000000000001', 'Cobro banco A', 'cobro-banco-a', 'active'),
  ('c7b0b0b0-0000-4000-8000-000000000002', 'Cobro banco B', 'cobro-banco-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'c7b0b0b0-0000-4000-8000-000000000010', 'authenticated', 'authenticated',
   'cobro-banco@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas cobro banco"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c7b0b0b0-0000-4000-8000-000000000011', 'authenticated', 'authenticated',
   'cobro-banco-b@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas otro dealer"}', now(), now());
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c7b0b0b0-0000-4000-8000-000000000001', role = 'finance'
where id = 'c7b0b0b0-0000-4000-8000-000000000010';
update public.profiles set dealer_id = 'c7b0b0b0-0000-4000-8000-000000000002', role = 'finance'
where id = 'c7b0b0b0-0000-4000-8000-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('c7b0b0b0-0000-4000-8000-000000000001', 1, 'active', 'Cobro banco A', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type) values
  ('c7b0b0b0-0000-4000-8000-000000000101', 'c7b0b0b0-0000-4000-8000-000000000001', '1200', 'CxC', 'asset'),
  ('c7b0b0b0-0000-4000-8000-000000000102', 'c7b0b0b0-0000-4000-8000-000000000001', '1100', 'Banco genérico', 'asset'),
  ('c7b0b0b0-0000-4000-8000-000000000103', 'c7b0b0b0-0000-4000-8000-000000000001', '1400', 'ITBIS por cobrar', 'asset'),
  ('c7b0b0b0-0000-4000-8000-000000000104', 'c7b0b0b0-0000-4000-8000-000000000001', '1101', 'Banco BHD', 'asset'),
  ('c7b0b0b0-0000-4000-8000-000000000105', 'c7b0b0b0-0000-4000-8000-000000000001', '1102', 'Caja principal', 'asset');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('c7b0b0b0-0000-4000-8000-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

-- Sin regla `cash`: la caja se debita por su cuenta propia.
insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id) values
  ('c7b0b0b0-0000-4000-8000-000000000001', 'customer_collection', 'bank', 'c7b0b0b0-0000-4000-8000-000000000102'),
  ('c7b0b0b0-0000-4000-8000-000000000001', 'customer_collection', 'accounts_receivable', 'c7b0b0b0-0000-4000-8000-000000000101'),
  ('c7b0b0b0-0000-4000-8000-000000000001', 'customer_collection', 'tax_receivable', 'c7b0b0b0-0000-4000-8000-000000000103');

insert into public.bank_accounts (id, dealer_id, name, currency, balance, accounting_account_id, is_active) values
  ('c7b0b0b0-0000-4000-8000-000000000201', 'c7b0b0b0-0000-4000-8000-000000000001', 'BHD DOP', 'DOP', 1000, 'c7b0b0b0-0000-4000-8000-000000000104', true),
  ('c7b0b0b0-0000-4000-8000-000000000202', 'c7b0b0b0-0000-4000-8000-000000000001', 'BHD USD', 'USD', 500, null, true),
  ('c7b0b0b0-0000-4000-8000-000000000203', 'c7b0b0b0-0000-4000-8000-000000000002', 'Banco de otro dealer', 'DOP', 100, null, true),
  ('c7b0b0b0-0000-4000-8000-000000000204', 'c7b0b0b0-0000-4000-8000-000000000001', 'Banco inactivo', 'DOP', 100, null, false);

insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, open_at, accounting_account_id)
values ('c7b0b0b0-0000-4000-8000-000000000211', 'c7b0b0b0-0000-4000-8000-000000000001', 'Caja DOP', 'DOP', 100, 100, now(), 'c7b0b0b0-0000-4000-8000-000000000105');

insert into public.receivables (id, dealer_id, description, principal, interest, total, currency, status, start_date, term_months, next_due_date) values
  ('c7b0b0b0-0000-4000-8000-000000000301', 'c7b0b0b0-0000-4000-8000-000000000001', 'Financiamiento dos cuotas', 400, 0, 400, 'DOP', 'active', '2026-09-01', 2, '2026-10-01'),
  ('c7b0b0b0-0000-4000-8000-000000000302', 'c7b0b0b0-0000-4000-8000-000000000001', 'Financiamiento una cuota', 100, 0, 100, 'DOP', 'active', '2026-09-01', 1, '2026-10-15');
insert into public.amortizations (id, dealer_id, receivable_id, due_date, amount, currency, status) values
  ('c7b0b0b0-0000-4000-8000-000000000311', 'c7b0b0b0-0000-4000-8000-000000000001', 'c7b0b0b0-0000-4000-8000-000000000301', '2026-10-01', 200, 'DOP', 'pending'),
  ('c7b0b0b0-0000-4000-8000-000000000312', 'c7b0b0b0-0000-4000-8000-000000000001', 'c7b0b0b0-0000-4000-8000-000000000301', '2026-11-01', 200, 'DOP', 'pending'),
  ('c7b0b0b0-0000-4000-8000-000000000313', 'c7b0b0b0-0000-4000-8000-000000000001', 'c7b0b0b0-0000-4000-8000-000000000302', '2026-10-15', 100, 'DOP', 'pending');

-- Líneas contables de cada cobro (asiento original y su reverso).
create temp view lineas as
select p.id as payment_id, j.source_type, j.status, j.reversal_of, l.account_id, l.debit, l.credit
from public.payments p
join public.journal_entries j
  on j.dealer_id = p.dealer_id and j.source_id = p.id
 and j.source_type in ('payment_collection', 'payment_collection:reversal')
join public.journal_lines l on l.entry_id = j.id and l.dealer_id = j.dealer_id
where p.dealer_id = 'c7b0b0b0-0000-4000-8000-000000000001';

select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ---------------------------------------------------------------------
-- A. Cobro por transferencia a una cuenta bancaria
-- ---------------------------------------------------------------------
select is(
  public.record_receivable_payment(
    'c7b0b0b0-0000-4000-8000-000000000001', 'c7b0b0b0-0000-4000-8000-000000000010',
    'c7b0b0b0-0000-4000-8000-000000000401', 'c7b0b0b0-0000-4000-8000-000000000301',
    'c7b0b0b0-0000-4000-8000-000000000311'::uuid, 150, 0, 'transfer', '2026-10-02', 'Primer abono',
    null::uuid, 'c7b0b0b0-0000-4000-8000-000000000201', 'TRF-001'
  ),
  'c7b0b0b0-0000-4000-8000-000000000401'::uuid,
  'el cobro por transferencia se registra'
);
select is((select bank_account_id from public.payments where id = 'c7b0b0b0-0000-4000-8000-000000000401'), 'c7b0b0b0-0000-4000-8000-000000000201'::uuid, 'el cobro guarda la cuenta bancaria');
select is((select reference from public.payments where id = 'c7b0b0b0-0000-4000-8000-000000000401'), 'TRF-001', 'el cobro guarda la referencia');
select is((select amortization_id from public.payments where id = 'c7b0b0b0-0000-4000-8000-000000000401'), 'c7b0b0b0-0000-4000-8000-000000000311'::uuid, 'el cobro guarda la cuota a la que se aplicó');
select isnt((select transaction_id from public.payments where id = 'c7b0b0b0-0000-4000-8000-000000000401'), null::uuid, 'el cobro queda enlazado a su movimiento');
select is(
  (select t.type || '/' || t.category || '/' || t.amount::text || '/' || t.reference
   from public.transactions t join public.payments p on p.transaction_id = t.id
   where p.id = 'c7b0b0b0-0000-4000-8000-000000000401' and t.bank_account_id = 'c7b0b0b0-0000-4000-8000-000000000201'),
  'income/Cobros/150.00/TRF-001',
  'el movimiento es un ingreso en el banco, con la referencia'
);
select is((select balance from public.bank_accounts where id = 'c7b0b0b0-0000-4000-8000-000000000201'), 1150.00::numeric, 'el saldo del banco sube por el cobro');
select is((select paid_amount from public.amortizations where id = 'c7b0b0b0-0000-4000-8000-000000000311'), 150::numeric, 'la cuota acumula el cobro');
select is((select count(distinct source_type) from lineas where payment_id = 'c7b0b0b0-0000-4000-8000-000000000401'), 1::bigint, 'el cobro genera un solo asiento');
select is(
  (select sum(debit) from lineas where payment_id = 'c7b0b0b0-0000-4000-8000-000000000401' and account_id = 'c7b0b0b0-0000-4000-8000-000000000104'),
  150.00::numeric,
  'el asiento debita la cuenta contable del banco elegido'
);
select is((select count(*) from lineas where payment_id = 'c7b0b0b0-0000-4000-8000-000000000401' and account_id = 'c7b0b0b0-0000-4000-8000-000000000102'), 0::bigint, 'el asiento no usa el banco genérico');

-- ---------------------------------------------------------------------
-- B. Cobro en efectivo a una caja
-- ---------------------------------------------------------------------
select is(
  public.record_receivable_payment(
    'c7b0b0b0-0000-4000-8000-000000000001', 'c7b0b0b0-0000-4000-8000-000000000010',
    'c7b0b0b0-0000-4000-8000-000000000402', 'c7b0b0b0-0000-4000-8000-000000000301',
    'c7b0b0b0-0000-4000-8000-000000000311'::uuid, 50, 0, 'cash', '2026-10-03', null,
    'c7b0b0b0-0000-4000-8000-000000000211'
  ),
  'c7b0b0b0-0000-4000-8000-000000000402'::uuid,
  'el cobro en efectivo se registra'
);
select is((select cash_box_id from public.payments where id = 'c7b0b0b0-0000-4000-8000-000000000402'), 'c7b0b0b0-0000-4000-8000-000000000211'::uuid, 'el cobro guarda la caja');
select isnt((select transaction_id from public.payments where id = 'c7b0b0b0-0000-4000-8000-000000000402'), null::uuid, 'el cobro en efectivo queda enlazado a su movimiento');
select is((select balance from public.cash_boxes where id = 'c7b0b0b0-0000-4000-8000-000000000211'), 150.00::numeric, 'el saldo de la caja sube por el cobro');
select is((select status from public.amortizations where id = 'c7b0b0b0-0000-4000-8000-000000000311'), 'paid', 'la cuota de 200 con 150 + 50 queda saldada');
select is((select sum(debit) from lineas where payment_id = 'c7b0b0b0-0000-4000-8000-000000000402' and account_id = 'c7b0b0b0-0000-4000-8000-000000000105'), 50.00::numeric, 'el asiento debita la cuenta contable de la caja');

-- ---------------------------------------------------------------------
-- C. Validaciones e idempotencia
-- ---------------------------------------------------------------------
select throws_ok(
  $$select public.record_receivable_payment('c7b0b0b0-0000-4000-8000-000000000001', 'c7b0b0b0-0000-4000-8000-000000000010', 'c7b0b0b0-0000-4000-8000-000000000403', 'c7b0b0b0-0000-4000-8000-000000000301', 'c7b0b0b0-0000-4000-8000-000000000312'::uuid, 10, 0, 'transfer', '2026-10-04', null, null::uuid, 'c7b0b0b0-0000-4000-8000-000000000203', null)$$,
  'P0002', null, 'una cuenta bancaria de otro dealer se rechaza'
);
select throws_ok(
  $$select public.record_receivable_payment('c7b0b0b0-0000-4000-8000-000000000001', 'c7b0b0b0-0000-4000-8000-000000000010', 'c7b0b0b0-0000-4000-8000-000000000403', 'c7b0b0b0-0000-4000-8000-000000000301', 'c7b0b0b0-0000-4000-8000-000000000312'::uuid, 10, 0, 'transfer', '2026-10-04', null, null::uuid, 'c7b0b0b0-0000-4000-8000-000000000204', null)$$,
  '23514', null, 'una cuenta bancaria inactiva se rechaza'
);
select throws_ok(
  $$select public.record_receivable_payment('c7b0b0b0-0000-4000-8000-000000000001', 'c7b0b0b0-0000-4000-8000-000000000010', 'c7b0b0b0-0000-4000-8000-000000000403', 'c7b0b0b0-0000-4000-8000-000000000301', 'c7b0b0b0-0000-4000-8000-000000000312'::uuid, 10, 0, 'transfer', '2026-10-04', null, null::uuid, 'c7b0b0b0-0000-4000-8000-000000000202', null)$$,
  '23514', null, 'una cuenta bancaria en otra moneda se rechaza'
);
select throws_ok(
  $$select public.record_receivable_payment('c7b0b0b0-0000-4000-8000-000000000001', 'c7b0b0b0-0000-4000-8000-000000000010', 'c7b0b0b0-0000-4000-8000-000000000403', 'c7b0b0b0-0000-4000-8000-000000000301', 'c7b0b0b0-0000-4000-8000-000000000312'::uuid, 10, 0, 'cash', '2026-10-04', null, 'c7b0b0b0-0000-4000-8000-000000000211', 'c7b0b0b0-0000-4000-8000-000000000201', null)$$,
  '22023', null, 'un cobro no puede ir a una caja y a un banco a la vez'
);
select is((select count(*) from public.payments where id = 'c7b0b0b0-0000-4000-8000-000000000403'), 0::bigint, 'los cobros rechazados no dejan filas');
select is(
  public.record_receivable_payment(
    'c7b0b0b0-0000-4000-8000-000000000001', 'c7b0b0b0-0000-4000-8000-000000000010',
    'c7b0b0b0-0000-4000-8000-000000000401', 'c7b0b0b0-0000-4000-8000-000000000301',
    'c7b0b0b0-0000-4000-8000-000000000311'::uuid, 150, 0, 'transfer', '2026-10-02', 'Primer abono',
    null::uuid, 'c7b0b0b0-0000-4000-8000-000000000201', 'TRF-001'
  ),
  'c7b0b0b0-0000-4000-8000-000000000401'::uuid,
  'reintentar el mismo cobro devuelve el existente'
);
select is((select balance from public.bank_accounts where id = 'c7b0b0b0-0000-4000-8000-000000000201'), 1150.00::numeric, 'el reintento no duplica el movimiento');
select throws_ok(
  $$select public.record_receivable_payment('c7b0b0b0-0000-4000-8000-000000000001', 'c7b0b0b0-0000-4000-8000-000000000010', 'c7b0b0b0-0000-4000-8000-000000000401', 'c7b0b0b0-0000-4000-8000-000000000301', 'c7b0b0b0-0000-4000-8000-000000000311'::uuid, 150, 0, 'transfer', '2026-10-02', 'Primer abono', null::uuid, null::uuid, 'TRF-001')$$,
  '23505', null, 'la misma clave con otro banco se rechaza'
);

-- ---------------------------------------------------------------------
-- D. Anular un cobro
-- ---------------------------------------------------------------------
select throws_ok(
  $$select public.void_receivable_payment('c7b0b0b0-0000-4000-8000-000000000001', 'c7b0b0b0-0000-4000-8000-000000000010', 'c7b0b0b0-0000-4000-8000-000000000401', 'no')$$,
  '22023', null, 'anular exige un motivo de al menos cinco caracteres'
);
select throws_ok(
  $$select public.void_receivable_payment('c7b0b0b0-0000-4000-8000-000000000001', 'c7b0b0b0-0000-4000-8000-000000000011', 'c7b0b0b0-0000-4000-8000-000000000401', 'Cobro duplicado')$$,
  '42501', null, 'un usuario de otro dealer no puede anular el cobro'
);
select lives_ok(
  $$select public.void_receivable_payment('c7b0b0b0-0000-4000-8000-000000000001', 'c7b0b0b0-0000-4000-8000-000000000010', 'c7b0b0b0-0000-4000-8000-000000000401', 'Cobro duplicado')$$,
  'se anula el cobro por transferencia'
);
select is((select record_status from public.payments where id = 'c7b0b0b0-0000-4000-8000-000000000401'), 'voided', 'el cobro queda anulado con su motivo');
select is((select t.record_status from public.transactions t join public.payments p on p.transaction_id = t.id where p.id = 'c7b0b0b0-0000-4000-8000-000000000401'), 'voided', 'el movimiento del cobro queda anulado');
select is((select balance from public.bank_accounts where id = 'c7b0b0b0-0000-4000-8000-000000000201'), 1000.00::numeric, 'el dinero sale del banco al anular');
select is((select paid_amount from public.amortizations where id = 'c7b0b0b0-0000-4000-8000-000000000311'), 50::numeric, 'la cuota recupera el saldo del cobro anulado');
select is((select count(*) from lineas where payment_id = 'c7b0b0b0-0000-4000-8000-000000000401' and source_type = 'payment_collection:reversal'), 2::bigint, 'el asiento del cobro se reversa');
select throws_ok(
  $$select public.void_receivable_payment('c7b0b0b0-0000-4000-8000-000000000001', 'c7b0b0b0-0000-4000-8000-000000000010', 'c7b0b0b0-0000-4000-8000-000000000401', 'Cobro duplicado')$$,
  'P0002', null, 'un cobro anulado no se anula dos veces'
);

-- Cuenta por cobrar saldada que vuelve a abrirse al anular su último cobro
select is(
  public.record_receivable_payment(
    'c7b0b0b0-0000-4000-8000-000000000001', 'c7b0b0b0-0000-4000-8000-000000000010',
    'c7b0b0b0-0000-4000-8000-000000000404', 'c7b0b0b0-0000-4000-8000-000000000302',
    null::uuid, 100, 0, 'transfer', '2026-10-15', null,
    null::uuid, 'c7b0b0b0-0000-4000-8000-000000000201', null
  ),
  'c7b0b0b0-0000-4000-8000-000000000404'::uuid,
  'se cobra por completo la cuenta de una cuota'
);
select is((select status::text from public.receivables where id = 'c7b0b0b0-0000-4000-8000-000000000302'), 'paid', 'la cuenta por cobrar queda saldada');
select void_receivable_payment('c7b0b0b0-0000-4000-8000-000000000001', 'c7b0b0b0-0000-4000-8000-000000000010', 'c7b0b0b0-0000-4000-8000-000000000404', 'Error de cuenta');
select is((select status::text from public.receivables where id = 'c7b0b0b0-0000-4000-8000-000000000302'), 'defaulted', 'al anular el cobro la cuenta por cobrar se reabre y queda vencida: su cuota ya pasó');
select is((select next_due_date from public.receivables where id = 'c7b0b0b0-0000-4000-8000-000000000302'), '2026-10-15'::date, 'y recupera su próxima fecha de vencimiento');

-- Un cobro anterior, sin cuota registrada, no se puede anular desde la aplicación
insert into public.payments (id, dealer_id, receivable_id, amount, currency, method, date)
values ('c7b0b0b0-0000-4000-8000-000000000405', 'c7b0b0b0-0000-4000-8000-000000000001', 'c7b0b0b0-0000-4000-8000-000000000301', 10, 'DOP', 'cash', '2026-10-05');
select throws_ok(
  $$select public.void_receivable_payment('c7b0b0b0-0000-4000-8000-000000000001', 'c7b0b0b0-0000-4000-8000-000000000010', 'c7b0b0b0-0000-4000-8000-000000000405', 'Cobro anterior')$$,
  '23514', null, 'un cobro anterior sin cuota registrada no se puede anular'
);

select ok(
  not has_function_privilege('authenticated', 'public.void_receivable_payment(uuid, uuid, uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.void_receivable_payment(uuid, uuid, uuid, text)', 'execute'),
  'los roles de la aplicación no pueden anular cobros directamente'
);

select * from finish();
rollback;
