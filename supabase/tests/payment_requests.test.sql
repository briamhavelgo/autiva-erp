create extension if not exists pgtap with schema extensions;

begin;
select plan(20);

insert into public.dealers (id, name, slug, status)
values
  ('a4600000-0000-4000-8000-000000000001', 'Payment Req Dealer A', 'pr-dealer-a', 'active'),
  ('a4600000-0000-4000-8000-000000000002', 'Payment Req Dealer B', 'pr-dealer-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'a4600000-0000-4000-8000-000000000011', 'authenticated', 'authenticated', 'finance-a@pr.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Finance A"}', now(), now()),
  ('00000000-0000-4000-8000-000000000000', 'a4600000-0000-4000-8000-000000000012', 'authenticated', 'authenticated', 'owner-a@pr.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Owner A"}', now(), now()),
  ('00000000-0000-4000-8000-000000000000', 'a4600000-0000-4000-8000-000000000013', 'authenticated', 'authenticated', 'manager-a@pr.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Manager A"}', now(), now()),
  ('00000000-0000-4000-8000-000000000000', 'a4600000-0000-4000-8000-000000000014', 'authenticated', 'authenticated', 'viewer-b@pr.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Viewer B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = case id
      when 'a4600000-0000-4000-8000-000000000014' then 'a4600000-0000-4000-8000-000000000002'::uuid
      else 'a4600000-0000-4000-8000-000000000001'::uuid
    end,
    role = case id
      when 'a4600000-0000-4000-8000-000000000011' then 'finance'::public.user_role
      when 'a4600000-0000-4000-8000-000000000012' then 'owner'::public.user_role
      when 'a4600000-0000-4000-8000-000000000013' then 'manager'::public.user_role
      else 'viewer'::public.user_role
    end
where id in (
  'a4600000-0000-4000-8000-000000000011',
  'a4600000-0000-4000-8000-000000000012',
  'a4600000-0000-4000-8000-000000000013',
  'a4600000-0000-4000-8000-000000000014'
);
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('a4600000-0000-4000-8000-000000000001', 1, 'active', 'Payment Req Dealer A', '000000046', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('a4600000-0000-4000-8000-000000000051', 'a4600000-0000-4000-8000-000000000001', '110201', 'Banco DOP', 'asset'::public.accounting_account_type),
  ('a4600000-0000-4000-8000-000000000052', 'a4600000-0000-4000-8000-000000000001', '520101', 'Servicios Generales', 'expense'::public.accounting_account_type),
  ('a4600000-0000-4000-8000-000000000053', 'a4600000-0000-4000-8000-000000000001', '210101', 'Cuentas por Pagar', 'liability'::public.accounting_account_type),
  ('a4600000-0000-4000-8000-000000000054', 'a4600000-0000-4000-8000-000000000001', '110401', 'Anticipos a Proveedores', 'asset'::public.accounting_account_type);

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on)
values (
  'a4600000-0000-4000-8000-000000000001',
  to_char(current_date, 'YYYY-MM'),
  date_trunc('month', current_date)::date,
  (date_trunc('month', current_date) + interval '1 month - 1 day')::date
);

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
values
  ('a4600000-0000-4000-8000-000000000001', 'supplier_advance', 'supplier_advance', 'a4600000-0000-4000-8000-000000000054'),
  ('a4600000-0000-4000-8000-000000000001', 'supplier_payment_withholding', 'accounts_payable', 'a4600000-0000-4000-8000-000000000053');

insert into public.bank_accounts (id, dealer_id, name, currency, accounting_account_id, balance, is_active)
values
  ('a4600000-0000-4000-8000-000000000101', 'a4600000-0000-4000-8000-000000000001', 'Banco Popular A', 'DOP', 'a4600000-0000-4000-8000-000000000051', 100000, true),
  ('a4600000-0000-4000-8000-000000000102', 'a4600000-0000-4000-8000-000000000002', 'Banco B', 'DOP', null, 50000, true);

insert into public.transaction_concepts (id, dealer_id, name, scope, direction, account_id, is_active)
values (
  'a4600000-0000-4000-8000-000000000151',
  'a4600000-0000-4000-8000-000000000001',
  'Mantenimiento oficina',
  'gasto',
  'salida',
  'a4600000-0000-4000-8000-000000000052',
  true
);

insert into public.suppliers (id, dealer_id, name, is_active)
values ('a4600000-0000-4000-8000-000000000201', 'a4600000-0000-4000-8000-000000000001', 'Suplidor Alpha', true);

insert into public.payables (id, dealer_id, supplier_id, description, amount, currency, status)
values ('a4600000-0000-4000-8000-000000000301', 'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000201', 'Factura piezas', 1000, 'DOP', 'open');

-- 1-2: Seguridad service_role
select set_config('request.jwt.claim.role', 'authenticated', true);
select throws_ok(
  $$select public.create_payment_request(
    'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000011',
    'cash_expense', 'a4600000-0000-4000-8000-000000000101', 250, 'Proveedor X', 'Pago servicio'
  )$$,
  '42501', null, 'authenticated caller cannot call create_payment_request'
);

select throws_ok(
  $$select public.decide_payment_request(
    'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000012',
    'a4600000-0000-4000-8000-000000000999', 'approved', null
  )$$,
  '42501', null, 'authenticated caller cannot call decide_payment_request'
);

-- 3-7: Flujo cash_expense: finance solicita -> finance no aprueba -> owner valida & aprueba -> cheque exige referencia -> ejecuta -> re-ejecución bloqueada
select set_config('request.jwt.claim.role', 'service_role', true);
select set_config('autiva.req_cash', (
  public.create_payment_request(
    'a4600000-0000-4000-8000-000000000001',
    'a4600000-0000-4000-8000-000000000011',
    'cash_expense',
    'a4600000-0000-4000-8000-000000000101',
    250,
    'Limpieza Express',
    'Servicio de limpieza',
    current_date,
    'check',
    null, null, null, null, 0, null, 0,
    'a4600000-0000-4000-8000-000000000151',
    null
  )
)::text, true);

select throws_ok(
  $$select public.decide_payment_request(
    'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000011',
    current_setting('autiva.req_cash')::uuid, 'approved', null
  )$$,
  '42501', null, 'finance role cannot approve payment requests'
);

select lives_ok(
  $$select public.validate_payment_request(
    'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000012',
    current_setting('autiva.req_cash')::uuid
  )$$,
  'owner validates payment request'
);

select lives_ok(
  $$select public.decide_payment_request(
    'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000012',
    current_setting('autiva.req_cash')::uuid, 'approved', null
  )$$,
  'owner approves payment request requested by finance'
);

select throws_ok(
  $$select public.execute_payment_request(
    'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000011',
    current_setting('autiva.req_cash')::uuid, 'check', current_date, null, null, null
  )$$,
  '22023', null, 'executing check payment without check number is rejected'
);

select lives_ok(
  $$select public.execute_payment_request(
    'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000011',
    current_setting('autiva.req_cash')::uuid, 'check', current_date, null, 'CHQ-1001', null
  )$$,
  'executing approved cash_expense request with check number succeeds'
);

select throws_ok(
  $$select public.execute_payment_request(
    'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000011',
    current_setting('autiva.req_cash')::uuid, 'check', current_date, null, 'CHQ-1002', null
  )$$,
  '23514', null, 'already-paid payment request cannot be executed twice'
);

-- 7b: el egreso manual pagado con cheque queda como documento tipo cheque, con su número
select is(
  (select t.document_kind || ':' || coalesce(t.document_number, '')
   from public.payment_requests r join public.transactions t on t.id = r.transaction_id
   where r.id = current_setting('autiva.req_cash')::uuid),
  'check:CHQ-1001',
  'cash_expense paid by check creates a check document with its number'
);

-- 8: Anti-autoaprobación incluso para owner
select set_config('autiva.req_owner', (
  public.create_payment_request(
    'a4600000-0000-4000-8000-000000000001',
    'a4600000-0000-4000-8000-000000000012',
    'cash_expense',
    'a4600000-0000-4000-8000-000000000101',
    100,
    'Proveedor Y',
    'Gasto propio owner',
    current_date,
    'transfer'
  )
)::text, true);

select throws_ok(
  $$select public.decide_payment_request(
    'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000012',
    current_setting('autiva.req_owner')::uuid, 'approved', null
  )$$,
  '42501', null, 'owner cannot self-approve own payment request'
);

-- 9-10: Rechazo exige motivo y deja rastro
select throws_ok(
  $$select public.decide_payment_request(
    'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000013',
    current_setting('autiva.req_owner')::uuid, 'rejected', 'no'
  )$$,
  '22023', null, 'rejection requires at least 5 characters'
);

select lives_ok(
  $$select public.decide_payment_request(
    'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000013',
    current_setting('autiva.req_owner')::uuid, 'rejected', 'Falta soporte documental'
  )$$,
  'manager rejects request with reason'
);

-- 11-14: Payable sobrepago, aprobación masiva y pago por transferencia
select set_config('autiva.req_pay1', (
  public.create_payment_request(
    'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000011',
    'payable', 'a4600000-0000-4000-8000-000000000101', 600, 'Suplidor Alpha',
    'Abono 1 CxP', current_date, 'transfer', null,
    'a4600000-0000-4000-8000-000000000201', 'a4600000-0000-4000-8000-000000000301'
  )
)::text, true);

select throws_ok(
  $$select public.create_payment_request(
    'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000011',
    'payable', 'a4600000-0000-4000-8000-000000000101', 500, 'Suplidor Alpha',
    'Exceso CxP', current_date, 'transfer', null,
    'a4600000-0000-4000-8000-000000000201', 'a4600000-0000-4000-8000-000000000301'
  )$$,
  '23514', null, 'second request exceeding remaining payable balance is rejected'
);

select set_config('autiva.req_pay2', (
  public.create_payment_request(
    'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000011',
    'payable', 'a4600000-0000-4000-8000-000000000101', 400, 'Suplidor Alpha',
    'Saldo final CxP', current_date, 'transfer', null,
    'a4600000-0000-4000-8000-000000000201', 'a4600000-0000-4000-8000-000000000301'
  )
)::text, true);

select is(
  public.batch_approve_payment_requests(
    'a4600000-0000-4000-8000-000000000001',
    'a4600000-0000-4000-8000-000000000013',
    array[current_setting('autiva.req_pay1')::uuid, current_setting('autiva.req_pay2')::uuid]
  ),
  2,
  'batch_approve_payment_requests approves both payable requests'
);

select lives_ok(
  $$select public.execute_payment_request(
    'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000011',
    current_setting('autiva.req_pay1')::uuid, 'transfer', current_date, null, 'TRF-9001', null
  )$$,
  'executing approved payable request calls record_supplier_payable_payment cleanly'
);

-- 15: Anticipo a proveedor
select set_config('autiva.req_adv', (
  public.create_payment_request(
    'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000011',
    'advance', 'a4600000-0000-4000-8000-000000000101', 300, 'Suplidor Alpha',
    'Anticipo pedido', current_date, 'transfer', null,
    'a4600000-0000-4000-8000-000000000201', null
  )
)::text, true);

select lives_ok(
  $$select public.decide_payment_request(
    'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000012',
    current_setting('autiva.req_adv')::uuid, 'approved', null
  )$$,
  'owner approves advance payment request'
);

select lives_ok(
  $$select public.execute_payment_request(
    'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000011',
    current_setting('autiva.req_adv')::uuid, 'transfer', current_date, null, 'TRF-ADV-1', null
  )$$,
  'executing approved advance request creates supplier advance cleanly'
);

-- 16-18: Política obligatoria en egresos bancarios manuales
select public.update_payment_approval_policy(
  'a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000012', true, 100
);

select throws_ok(
  $$insert into public.transactions (dealer_id, bank_account_id, type, document_kind, amount, currency, date, origin_type)
    values ('a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000101', 'expense', 'standard', 150, 'DOP', current_date, 'manual')$$,
  '23514', null, 'direct manual bank expense >= threshold is blocked when policy is active'
);

select lives_ok(
  $$insert into public.transactions (dealer_id, bank_account_id, type, document_kind, amount, currency, date, origin_type)
    values ('a4600000-0000-4000-8000-000000000001', 'a4600000-0000-4000-8000-000000000101', 'expense', 'bank_charge', 150, 'DOP', current_date, 'manual')$$,
  'bank_charge is exempt from payment request policy'
);

-- 19: RLS aislamiento por dealer
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a4600000-0000-4000-8000-000000000014","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'a4600000-0000-4000-8000-000000000014', true);
select is(
  (select count(*)::int from public.payment_requests where dealer_id = 'a4600000-0000-4000-8000-000000000001'),
  0,
  'dealer B cannot read dealer A payment requests via RLS'
);

select * from finish();
rollback;
