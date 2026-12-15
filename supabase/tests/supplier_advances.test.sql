create extension if not exists pgtap with schema extensions;

-- Anticipos a proveedores: salida de banco o caja, asiento propio, aplicación a cuentas por pagar del mismo
-- proveedor y moneda, anulación y validaciones.
begin;
select plan(37);

insert into public.dealers (id, name, slug, status) values
  ('a1d0a0a0-0000-4000-8000-000000000001', 'Anticipo A', 'anticipo-a', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'a1d0a0a0-0000-4000-8000-000000000010', 'authenticated', 'authenticated',
  'anticipo@example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas anticipo"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'a1d0a0a0-0000-4000-8000-000000000001', role = 'finance'
where id = 'a1d0a0a0-0000-4000-8000-000000000010';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('a1d0a0a0-0000-4000-8000-000000000001', 1, 'active', 'Anticipo A', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type) values
  ('a1d0a0a0-0000-4000-8000-000000000101', 'a1d0a0a0-0000-4000-8000-000000000001', '2100', 'CxP', 'liability'),
  ('a1d0a0a0-0000-4000-8000-000000000104', 'a1d0a0a0-0000-4000-8000-000000000001', '1101', 'Banco BHD', 'asset'),
  ('a1d0a0a0-0000-4000-8000-000000000105', 'a1d0a0a0-0000-4000-8000-000000000001', '1102', 'Caja principal', 'asset'),
  ('a1d0a0a0-0000-4000-8000-000000000106', 'a1d0a0a0-0000-4000-8000-000000000001', '1103', 'Banco USD', 'asset'),
  ('a1d0a0a0-0000-4000-8000-000000000109', 'a1d0a0a0-0000-4000-8000-000000000001', '1400', 'Anticipos a proveedores', 'asset');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('a1d0a0a0-0000-4000-8000-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

-- Banco y caja no llevan regla: se debitan y acreditan por la cuenta propia de cada uno.
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(
  public.save_accounting_posting_rules('a1d0a0a0-0000-4000-8000-000000000001', '[
    {"event_type":"supplier_advance","role":"supplier_advance","account_id":"a1d0a0a0-0000-4000-8000-000000000109"},
    {"event_type":"supplier_advance_application","role":"supplier_advance","account_id":"a1d0a0a0-0000-4000-8000-000000000109"},
    {"event_type":"supplier_advance_application","role":"accounts_payable","account_id":"a1d0a0a0-0000-4000-8000-000000000101"}
  ]'::jsonb),
  3,
  'las reglas de anticipo se pueden guardar'
);
select is(public.accounting_posting_side('supplier_advance', 'cash'), 'credit', 'la salida de dinero del anticipo acredita banco o caja');

insert into public.bank_accounts (id, dealer_id, name, currency, balance, accounting_account_id, is_active) values
  ('a1d0a0a0-0000-4000-8000-000000000201', 'a1d0a0a0-0000-4000-8000-000000000001', 'BHD DOP', 'DOP', 10000, 'a1d0a0a0-0000-4000-8000-000000000104', true),
  ('a1d0a0a0-0000-4000-8000-000000000202', 'a1d0a0a0-0000-4000-8000-000000000001', 'BHD USD', 'USD', 5000, 'a1d0a0a0-0000-4000-8000-000000000106', true),
  ('a1d0a0a0-0000-4000-8000-000000000205', 'a1d0a0a0-0000-4000-8000-000000000001', 'Sin cuenta contable', 'DOP', 1000, null, true),
  ('a1d0a0a0-0000-4000-8000-000000000204', 'a1d0a0a0-0000-4000-8000-000000000001', 'Banco inactivo', 'DOP', 1000, 'a1d0a0a0-0000-4000-8000-000000000104', false);

insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, open_at, accounting_account_id)
values ('a1d0a0a0-0000-4000-8000-000000000211', 'a1d0a0a0-0000-4000-8000-000000000001', 'Caja DOP', 'DOP', 1000, 1000, now(), 'a1d0a0a0-0000-4000-8000-000000000105');

insert into public.suppliers (id, dealer_id, name) values
  ('a1d0a0a0-0000-4000-8000-000000000301', 'a1d0a0a0-0000-4000-8000-000000000001', 'Proveedor uno'),
  ('a1d0a0a0-0000-4000-8000-000000000302', 'a1d0a0a0-0000-4000-8000-000000000001', 'Proveedor dos');

insert into public.payables (id, dealer_id, supplier_id, description, amount, currency, status) values
  ('a1d0a0a0-0000-4000-8000-000000000401', 'a1d0a0a0-0000-4000-8000-000000000001', 'a1d0a0a0-0000-4000-8000-000000000301', 'Factura uno', 1000, 'DOP', 'open'),
  ('a1d0a0a0-0000-4000-8000-000000000402', 'a1d0a0a0-0000-4000-8000-000000000001', 'a1d0a0a0-0000-4000-8000-000000000302', 'Otro proveedor', 1000, 'DOP', 'open'),
  ('a1d0a0a0-0000-4000-8000-000000000403', 'a1d0a0a0-0000-4000-8000-000000000001', 'a1d0a0a0-0000-4000-8000-000000000301', 'En dólares', 500, 'USD', 'open');

-- Líneas contables por origen (asiento original y su reverso).
create temp view lineas as
select j.source_type, j.source_id, j.reversal_of, l.account_id, l.debit, l.credit
from public.journal_entries j
join public.journal_lines l on l.entry_id = j.id and l.dealer_id = j.dealer_id
where j.dealer_id = 'a1d0a0a0-0000-4000-8000-000000000001';

-- ---------------------------------------------------------------------
-- A. Entregar un anticipo desde el banco
-- ---------------------------------------------------------------------
select is(
  public.record_supplier_advance(
    'a1d0a0a0-0000-4000-8000-000000000001', 'a1d0a0a0-0000-4000-8000-000000000010',
    'a1d0a0a0-0000-4000-8000-000000000a01', 'a1d0a0a0-0000-4000-8000-000000000301',
    600, '2026-11-10', 'transfer', 'Anticipo de repuestos', null,
    null::uuid, 'a1d0a0a0-0000-4000-8000-000000000201', 'TRF-100'
  ),
  'a1d0a0a0-0000-4000-8000-000000000a01'::uuid,
  'registra el anticipo'
);
select is((select balance from public.bank_accounts where id = 'a1d0a0a0-0000-4000-8000-000000000201'), 9400.00::numeric, 'el dinero sale del banco');
select is(
  (select t.type::text || ':' || t.amount::text from public.transactions t join public.supplier_advances a on a.transaction_id = t.id where a.id = 'a1d0a0a0-0000-4000-8000-000000000a01'),
  'expense:600.00',
  'el anticipo deja su movimiento de salida enlazado'
);
select is(
  (select sum(debit) from lineas where source_type = 'supplier_advance' and source_id = 'a1d0a0a0-0000-4000-8000-000000000a01' and account_id = 'a1d0a0a0-0000-4000-8000-000000000109'),
  600.00::numeric,
  'debita Anticipos a proveedores'
);
select is(
  (select sum(credit) from lineas where source_type = 'supplier_advance' and source_id = 'a1d0a0a0-0000-4000-8000-000000000a01' and account_id = 'a1d0a0a0-0000-4000-8000-000000000104'),
  600.00::numeric,
  'acredita la cuenta contable del banco elegido'
);
select is(
  public.record_supplier_advance(
    'a1d0a0a0-0000-4000-8000-000000000001', 'a1d0a0a0-0000-4000-8000-000000000010',
    'a1d0a0a0-0000-4000-8000-000000000a01', 'a1d0a0a0-0000-4000-8000-000000000301',
    600, '2026-11-10', 'transfer', 'Anticipo de repuestos', null,
    null::uuid, 'a1d0a0a0-0000-4000-8000-000000000201', 'TRF-100'
  ),
  'a1d0a0a0-0000-4000-8000-000000000a01'::uuid,
  'repetir la misma llamada es idempotente'
);
select is((select count(*)::int from public.supplier_advances where dealer_id = 'a1d0a0a0-0000-4000-8000-000000000001' and supplier_id = 'a1d0a0a0-0000-4000-8000-000000000301'), 1, 'la repetición no duplica el anticipo');
select is((select balance from public.bank_accounts where id = 'a1d0a0a0-0000-4000-8000-000000000201'), 9400.00::numeric, 'ni vuelve a sacar el dinero');
select throws_ok(
  $$select public.record_supplier_advance('a1d0a0a0-0000-4000-8000-000000000001', 'a1d0a0a0-0000-4000-8000-000000000010',
    'a1d0a0a0-0000-4000-8000-000000000a01', 'a1d0a0a0-0000-4000-8000-000000000301', 700, '2026-11-10', 'transfer', null, null,
    null::uuid, 'a1d0a0a0-0000-4000-8000-000000000201', null)$$,
  '23505', null, 'la misma llave con otros datos se rechaza'
);

-- ---------------------------------------------------------------------
-- B. Aplicar el anticipo
-- ---------------------------------------------------------------------
select is(
  public.apply_supplier_advance(
    'a1d0a0a0-0000-4000-8000-000000000001', 'a1d0a0a0-0000-4000-8000-000000000010',
    'a1d0a0a0-0000-4000-8000-000000000b01', 'a1d0a0a0-0000-4000-8000-000000000a01',
    'a1d0a0a0-0000-4000-8000-000000000401', 400, '2026-11-12', 'Primera aplicación'
  ),
  'a1d0a0a0-0000-4000-8000-000000000b01'::uuid,
  'aplica parte del anticipo a la factura'
);
select is(
  (select method || ':' || advance_id::text from public.payments where id = 'a1d0a0a0-0000-4000-8000-000000000b01'),
  'advance:a1d0a0a0-0000-4000-8000-000000000a01',
  'la aplicación queda como pago con método anticipo'
);
select is((select status::text from public.payables where id = 'a1d0a0a0-0000-4000-8000-000000000401'), 'open', 'la cuenta por pagar sigue abierta');
select is(
  (select sum(debit) from lineas where source_type = 'payment_supplier' and source_id = 'a1d0a0a0-0000-4000-8000-000000000b01' and account_id = 'a1d0a0a0-0000-4000-8000-000000000101'),
  400.00::numeric,
  'la aplicación debita cuentas por pagar'
);
select is(
  (select sum(credit) from lineas where source_type = 'payment_supplier' and source_id = 'a1d0a0a0-0000-4000-8000-000000000b01' and account_id = 'a1d0a0a0-0000-4000-8000-000000000109'),
  400.00::numeric,
  'y acredita Anticipos a proveedores'
);
select is((select balance from public.bank_accounts where id = 'a1d0a0a0-0000-4000-8000-000000000201'), 9400.00::numeric, 'aplicar no mueve dinero del banco');
select is(
  (select settled_amount from (select p.payable_id, sum(p.amount) as settled_amount from public.payments p where p.record_status = 'active' group by p.payable_id) s where s.payable_id = 'a1d0a0a0-0000-4000-8000-000000000401'),
  400.00::numeric,
  'el saldo aplicado de la cuenta por pagar incluye la aplicación'
);
select throws_ok(
  $$select public.apply_supplier_advance('a1d0a0a0-0000-4000-8000-000000000001', 'a1d0a0a0-0000-4000-8000-000000000010',
    'a1d0a0a0-0000-4000-8000-000000000b02', 'a1d0a0a0-0000-4000-8000-000000000a01', 'a1d0a0a0-0000-4000-8000-000000000401', 300, '2026-11-12', null)$$,
  '23514', null, 'no se aplica más de lo que queda del anticipo'
);
select throws_ok(
  $$select public.apply_supplier_advance('a1d0a0a0-0000-4000-8000-000000000001', 'a1d0a0a0-0000-4000-8000-000000000010',
    'a1d0a0a0-0000-4000-8000-000000000b03', 'a1d0a0a0-0000-4000-8000-000000000a01', 'a1d0a0a0-0000-4000-8000-000000000402', 100, '2026-11-12', null)$$,
  '23514', null, 'no se aplica a la cuenta de otro proveedor'
);
select throws_ok(
  $$select public.apply_supplier_advance('a1d0a0a0-0000-4000-8000-000000000001', 'a1d0a0a0-0000-4000-8000-000000000010',
    'a1d0a0a0-0000-4000-8000-000000000b04', 'a1d0a0a0-0000-4000-8000-000000000a01', 'a1d0a0a0-0000-4000-8000-000000000403', 100, '2026-11-12', null)$$,
  '23514', null, 'no se aplica a una cuenta en otra moneda'
);
select throws_ok(
  $$select public.apply_supplier_advance('a1d0a0a0-0000-4000-8000-000000000001', 'a1d0a0a0-0000-4000-8000-000000000010',
    'a1d0a0a0-0000-4000-8000-000000000b05', 'a1d0a0a0-0000-4000-8000-000000000a01', 'a1d0a0a0-0000-4000-8000-000000000401', 100, '2026-11-01', null)$$,
  '23514', null, 'no se aplica antes de la fecha de entrega'
);
select throws_ok(
  $$select public.void_supplier_advance('a1d0a0a0-0000-4000-8000-000000000001', 'a1d0a0a0-0000-4000-8000-000000000010',
    'a1d0a0a0-0000-4000-8000-000000000a01', 'Error de captura')$$,
  '23514', null, 'no se anula un anticipo con aplicaciones activas'
);

-- ---------------------------------------------------------------------
-- C. Anular la aplicación y luego el anticipo
-- ---------------------------------------------------------------------
select public.void_supplier_payable_payment(
  'a1d0a0a0-0000-4000-8000-000000000001', 'a1d0a0a0-0000-4000-8000-000000000010',
  'a1d0a0a0-0000-4000-8000-000000000b01', 'Aplicación equivocada'
);
select is(
  (select count(*)::int from lineas where source_type = 'payment_supplier:reversal' and source_id = 'a1d0a0a0-0000-4000-8000-000000000b01'),
  2,
  'anular la aplicación reversa su asiento'
);
select is(
  (select coalesce(sum(p.amount), 0) from public.payments p where p.advance_id = 'a1d0a0a0-0000-4000-8000-000000000a01' and p.record_status = 'active'),
  0::numeric,
  'el anticipo recupera el monto aplicado'
);
select lives_ok(
  $$select public.void_supplier_advance('a1d0a0a0-0000-4000-8000-000000000001', 'a1d0a0a0-0000-4000-8000-000000000010',
    'a1d0a0a0-0000-4000-8000-000000000a01', 'Error de captura')$$,
  'se anula el anticipo sin aplicaciones activas'
);
select is((select record_status from public.supplier_advances where id = 'a1d0a0a0-0000-4000-8000-000000000a01'), 'voided', 'queda anulado');
select is((select balance from public.bank_accounts where id = 'a1d0a0a0-0000-4000-8000-000000000201'), 10000.00::numeric, 'el dinero vuelve al banco');
select is(
  (select count(*)::int from lineas where source_type = 'supplier_advance:reversal' and source_id = 'a1d0a0a0-0000-4000-8000-000000000a01'),
  2,
  'y se reversa el asiento del anticipo'
);

-- ---------------------------------------------------------------------
-- D. Efectivo, validaciones y permisos
-- ---------------------------------------------------------------------
select lives_ok(
  $$select public.record_supplier_advance('a1d0a0a0-0000-4000-8000-000000000001', 'a1d0a0a0-0000-4000-8000-000000000010',
    'a1d0a0a0-0000-4000-8000-000000000a02', 'a1d0a0a0-0000-4000-8000-000000000301', 100, '2026-11-15', 'cash', null, null,
    'a1d0a0a0-0000-4000-8000-000000000211', null::uuid, null)$$,
  'un anticipo en efectivo sale de una caja'
);
select is((select balance from public.cash_boxes where id = 'a1d0a0a0-0000-4000-8000-000000000211'), 900.00::numeric, 'la caja baja');
select throws_ok(
  $$select public.record_supplier_advance('a1d0a0a0-0000-4000-8000-000000000001', 'a1d0a0a0-0000-4000-8000-000000000010',
    'a1d0a0a0-0000-4000-8000-000000000a03', 'a1d0a0a0-0000-4000-8000-000000000301', 100, '2026-11-15', 'transfer', null, null,
    null::uuid, 'a1d0a0a0-0000-4000-8000-000000000202', null)$$,
  '22023', null, 'un anticipo en dólares exige la tasa'
);
select throws_ok(
  $$select public.record_supplier_advance('a1d0a0a0-0000-4000-8000-000000000001', 'a1d0a0a0-0000-4000-8000-000000000010',
    'a1d0a0a0-0000-4000-8000-000000000a04', 'a1d0a0a0-0000-4000-8000-000000000301', 100, '2026-11-15', 'transfer', null, null,
    null::uuid, 'a1d0a0a0-0000-4000-8000-000000000205', null)$$,
  '23514', null, 'el banco debe tener cuenta contable'
);
select throws_ok(
  $$select public.record_supplier_advance('a1d0a0a0-0000-4000-8000-000000000001', 'a1d0a0a0-0000-4000-8000-000000000010',
    'a1d0a0a0-0000-4000-8000-000000000a05', 'a1d0a0a0-0000-4000-8000-000000000301', 100, '2026-11-15', 'transfer', null, null,
    null::uuid, 'a1d0a0a0-0000-4000-8000-000000000204', null)$$,
  '23514', null, 'el banco debe estar activo'
);
delete from public.accounting_posting_rules where event_type = 'supplier_advance' and dealer_id = 'a1d0a0a0-0000-4000-8000-000000000001';
select throws_ok(
  $$select public.record_supplier_advance('a1d0a0a0-0000-4000-8000-000000000001', 'a1d0a0a0-0000-4000-8000-000000000010',
    'a1d0a0a0-0000-4000-8000-000000000a06', 'a1d0a0a0-0000-4000-8000-000000000301', 100, '2026-11-15', 'transfer', null, null,
    null::uuid, 'a1d0a0a0-0000-4000-8000-000000000201', null)$$,
  '23514', null, 'sin la regla contable del anticipo no se registra'
);
select is((select count(*)::int from public.supplier_advances where id = 'a1d0a0a0-0000-4000-8000-000000000a06'), 0, 'y no queda nada a medias');
select ok(
  not has_function_privilege('authenticated', 'public.record_supplier_advance(uuid, uuid, uuid, uuid, numeric, date, text, text, numeric, uuid, uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.apply_supplier_advance(uuid, uuid, uuid, uuid, uuid, numeric, date, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.void_supplier_advance(uuid, uuid, uuid, text)', 'execute'),
  'solo el servidor ejecuta las funciones de anticipo'
);

select * from finish();
rollback;
