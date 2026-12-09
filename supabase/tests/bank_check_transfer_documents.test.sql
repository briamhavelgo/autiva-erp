create extension if not exists pgtap with schema extensions;

begin;
select plan(16);

insert into public.dealers (id, name, slug, status)
values ('e1900000-0000-4000-8000-000000000001', 'Check Dealer', 'check-dealer', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  'e1900000-0000-4000-8000-000000000011',
  'authenticated', 'authenticated', 'check-owner@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Check Owner"}', now(), now()
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'e1900000-0000-4000-8000-000000000001', role = 'owner'
where id = 'e1900000-0000-4000-8000-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.bank_accounts (id, dealer_id, name, currency, is_active)
values
  ('e1900000-0000-4000-8000-000000000101', 'e1900000-0000-4000-8000-000000000001', 'Banco A', 'DOP', true),
  ('e1900000-0000-4000-8000-000000000102', 'e1900000-0000-4000-8000-000000000001', 'Banco B', 'DOP', true);

insert into public.cash_boxes (id, dealer_id, name, currency, is_active, open_at)
values ('e1900000-0000-4000-8000-000000000103', 'e1900000-0000-4000-8000-000000000001', 'Caja', 'DOP', true, now());

-- 1-2: el cheque número 1001 se registra una vez por cuenta
select lives_ok(
  $$insert into public.transactions (id, dealer_id, bank_account_id, type, document_kind, document_number, amount, currency, date, origin_type, counterparty)
    values ('e1900000-0000-4000-8000-000000000201', 'e1900000-0000-4000-8000-000000000001', 'e1900000-0000-4000-8000-000000000101', 'expense', 'check', '1001', 500, 'DOP', current_date, 'manual', 'Proveedor Uno')$$,
  'un cheque se registra con su número'
);

select throws_ok(
  $$insert into public.transactions (dealer_id, bank_account_id, type, document_kind, document_number, amount, currency, date, origin_type)
    values ('e1900000-0000-4000-8000-000000000001', 'e1900000-0000-4000-8000-000000000101', 'expense', 'check', '1001', 700, 'DOP', current_date, 'manual')$$,
  '23505', null, 'un número de cheque repetido en la misma cuenta se rechaza'
);

-- 3: el mismo número en otra cuenta es otro cheque
select lives_ok(
  $$insert into public.transactions (dealer_id, bank_account_id, type, document_kind, document_number, amount, currency, date, origin_type)
    values ('e1900000-0000-4000-8000-000000000001', 'e1900000-0000-4000-8000-000000000102', 'expense', 'check', '1001', 300, 'DOP', current_date, 'manual')$$,
  'el mismo número en otra cuenta bancaria se acepta'
);

-- 4-6: restricciones del documento
select throws_ok(
  $$insert into public.transactions (dealer_id, cash_box_id, type, document_kind, document_number, amount, currency, date, origin_type)
    values ('e1900000-0000-4000-8000-000000000001', 'e1900000-0000-4000-8000-000000000103', 'expense', 'check', '2001', 50, 'DOP', current_date, 'manual')$$,
  '23514', null, 'un cheque no puede salir de una caja'
);

select throws_ok(
  $$insert into public.transactions (dealer_id, bank_account_id, type, document_kind, amount, currency, date, origin_type)
    values ('e1900000-0000-4000-8000-000000000001', 'e1900000-0000-4000-8000-000000000101', 'income', 'transfer', 50, 'DOP', current_date, 'manual')$$,
  '23514', null, 'una transferencia debe ser egreso'
);

select throws_ok(
  $$insert into public.transactions (dealer_id, bank_account_id, type, document_kind, amount, currency, date, origin_type, delivered_at)
    values ('e1900000-0000-4000-8000-000000000001', 'e1900000-0000-4000-8000-000000000101', 'expense', 'transfer', 50, 'DOP', current_date, 'manual', now())$$,
  '23514', null, 'solo un cheque puede marcarse como entregado'
);

-- 7: solo el flujo de servidor entrega cheques
select set_config('request.jwt.claim.role', 'authenticated', true);
select throws_ok(
  $$select public.deliver_bank_check('e1900000-0000-4000-8000-000000000001', 'e1900000-0000-4000-8000-000000000011', 'e1900000-0000-4000-8000-000000000201')$$,
  '42501', null, 'un usuario autenticado no puede entregar cheques directamente'
);

-- 8-9: entregar una sola vez
select set_config('request.jwt.claim.role', 'service_role', true);
select isnt(
  public.deliver_bank_check('e1900000-0000-4000-8000-000000000001', 'e1900000-0000-4000-8000-000000000011', 'e1900000-0000-4000-8000-000000000201'),
  null::timestamptz,
  'el cheque queda entregado'
);

select throws_ok(
  $$select public.deliver_bank_check('e1900000-0000-4000-8000-000000000001', 'e1900000-0000-4000-8000-000000000011', 'e1900000-0000-4000-8000-000000000201')$$,
  '23514', null, 'un cheque ya entregado no se entrega otra vez'
);

-- 10-13: un cheque anulado conserva su número y no se entrega
select lives_ok(
  $$select public.void_transaction_internal('e1900000-0000-4000-8000-000000000001', 'e1900000-0000-4000-8000-000000000011', 'e1900000-0000-4000-8000-000000000201', 'Cheque dañado', false)$$,
  'el cheque se anula con motivo'
);

select is(
  (select record_status || ':' || document_number from public.transactions where id = 'e1900000-0000-4000-8000-000000000201'),
  'voided:1001',
  'el cheque anulado conserva su número'
);

select throws_ok(
  $$insert into public.transactions (dealer_id, bank_account_id, type, document_kind, document_number, amount, currency, date, origin_type)
    values ('e1900000-0000-4000-8000-000000000001', 'e1900000-0000-4000-8000-000000000101', 'expense', 'check', '1001', 500, 'DOP', current_date, 'manual')$$,
  '23505', null, 'el número de un cheque anulado no se reutiliza'
);

select throws_ok(
  $$select public.deliver_bank_check('e1900000-0000-4000-8000-000000000001', 'e1900000-0000-4000-8000-000000000011', 'e1900000-0000-4000-8000-000000000201')$$,
  '23514', null, 'un cheque anulado no se entrega'
);

-- 14-15: el pago a proveedor con cheque o transferencia queda en el registro
insert into public.payables (id, dealer_id, description, amount, currency)
values ('e1900000-0000-4000-8000-000000000301', 'e1900000-0000-4000-8000-000000000001', 'Factura de prueba', 2000, 'DOP');

insert into public.transactions (id, dealer_id, bank_account_id, type, amount, currency, date, origin_type, category)
values
  ('e1900000-0000-4000-8000-000000000211', 'e1900000-0000-4000-8000-000000000001', 'e1900000-0000-4000-8000-000000000101', 'expense', 800, 'DOP', current_date, 'automatic', 'Pagos'),
  ('e1900000-0000-4000-8000-000000000212', 'e1900000-0000-4000-8000-000000000001', 'e1900000-0000-4000-8000-000000000101', 'expense', 600, 'DOP', current_date, 'automatic', 'Pagos');

insert into public.payments (id, dealer_id, payable_id, amount, currency, method, date, bank_account_id, transaction_id, reference)
values
  ('e1900000-0000-4000-8000-000000000221', 'e1900000-0000-4000-8000-000000000001', 'e1900000-0000-4000-8000-000000000301', 800, 'DOP', 'check', current_date, 'e1900000-0000-4000-8000-000000000101', 'e1900000-0000-4000-8000-000000000211', 'CK-777'),
  ('e1900000-0000-4000-8000-000000000222', 'e1900000-0000-4000-8000-000000000001', 'e1900000-0000-4000-8000-000000000301', 600, 'DOP', 'transfer', current_date, 'e1900000-0000-4000-8000-000000000101', 'e1900000-0000-4000-8000-000000000212', 'TRF-9');

select is(
  (select document_kind || ':' || coalesce(document_number, '-') from public.transactions where id = 'e1900000-0000-4000-8000-000000000211'),
  'check:CK-777',
  'el pago con cheque aparece como cheque con su número'
);

select is(
  (select document_kind || ':' || coalesce(reference, '-') from public.transactions where id = 'e1900000-0000-4000-8000-000000000212'),
  'transfer:-',
  'el pago con transferencia aparece como transferencia'
);

-- 16: el pago no duplica asientos ni saldos al marcarse
select is(
  (select balance from public.bank_accounts where id = 'e1900000-0000-4000-8000-000000000101'),
  -1400::numeric,
  'marcar el pago como documento no cambia el saldo del banco'
);

select * from finish();
rollback;
