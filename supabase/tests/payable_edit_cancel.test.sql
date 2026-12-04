create extension if not exists pgtap with schema extensions;

-- Editar y cancelar una cuenta por pagar manual sin pagos.
begin;
select plan(33);

insert into public.dealers (id, name, slug, status)
values
  ('e4000000-0000-4000-8000-000000000001', 'Editar CxP A', 'editar-cxp-a', 'active'),
  ('e4000000-0000-4000-8000-000000000005', 'Editar CxP B', 'editar-cxp-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'e4000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'editar-cxp-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e4000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'editar-cxp-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Lectura A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'e4000000-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'editar-cxp-finance-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'e4000000-0000-4000-8000-000000000001', role = 'finance' where id = 'e4000000-0000-4000-8000-000000000002';
update public.profiles set dealer_id = 'e4000000-0000-4000-8000-000000000001', role = 'viewer' where id = 'e4000000-0000-4000-8000-000000000003';
update public.profiles set dealer_id = 'e4000000-0000-4000-8000-000000000005', role = 'finance' where id = 'e4000000-0000-4000-8000-000000000006';

insert into public.suppliers (id, dealer_id, name, is_foreign)
values
  ('e4000000-0000-4000-8000-000000000101', 'e4000000-0000-4000-8000-000000000001', 'Proveedor local', false),
  ('e4000000-0000-4000-8000-000000000102', 'e4000000-0000-4000-8000-000000000001', 'Proveedor del exterior', true),
  ('e4000000-0000-4000-8000-000000000103', 'e4000000-0000-4000-8000-000000000005', 'Proveedor de otro dealer', false);

-- Una factura 606 sin forma de pago (no crea cuenta por pagar sola) para enlazar una cuenta a mano.
insert into public.supplier_tax_documents (
  id, dealer_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_goods, source_file_path,
  source_mime, currency, exchange_rate, default_payment_form, created_by
) values (
  'e4000000-0000-4000-8000-000000000401', 'e4000000-0000-4000-8000-000000000001', 'Proveedor local', 1,
  'enc-editar-cxp', 'hash-editar-cxp', 'B0100000777', '2026-12-01', 2, 500,
  'e4000000-0000-4000-8000-000000000001/606/editar-cxp.pdf', 'application/pdf', 'DOP', 1, 4,
  'e4000000-0000-4000-8000-000000000002'
);

insert into public.payables (id, dealer_id, supplier_id, description, amount, currency, status, due_date, is_609_reportable, supplier_tax_document_id)
values
  ('e4000000-0000-4000-8000-000000000201', 'e4000000-0000-4000-8000-000000000001', null, 'Manual sin pagos', 1000, 'DOP', 'open', '2026-12-31', false, null),
  ('e4000000-0000-4000-8000-000000000202', 'e4000000-0000-4000-8000-000000000001', null, 'Manual con pago activo', 1000, 'DOP', 'open', null, false, null),
  ('e4000000-0000-4000-8000-000000000203', 'e4000000-0000-4000-8000-000000000001', null, 'Manual con pago anulado', 1000, 'DOP', 'open', null, false, null),
  ('e4000000-0000-4000-8000-000000000204', 'e4000000-0000-4000-8000-000000000001', null, 'Ligada a factura', 500, 'DOP', 'open', null, false, 'e4000000-0000-4000-8000-000000000401'),
  ('e4000000-0000-4000-8000-000000000205', 'e4000000-0000-4000-8000-000000000001', null, 'Ya cancelada', 300, 'DOP', 'cancelled', null, false, null),
  ('e4000000-0000-4000-8000-000000000206', 'e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000102', 'Servicio del exterior', 800, 'USD', 'open', null, true, null),
  ('e4000000-0000-4000-8000-000000000207', 'e4000000-0000-4000-8000-000000000001', null, 'Para cancelar', 200, 'DOP', 'open', null, false, null),
  ('e4000000-0000-4000-8000-000000000208', 'e4000000-0000-4000-8000-000000000001', null, 'Con pago para cancelar', 200, 'DOP', 'open', null, false, null),
  ('e4000000-0000-4000-8000-000000000209', 'e4000000-0000-4000-8000-000000000001', null, 'Ya pagada', 200, 'DOP', 'paid', null, false, null);

insert into public.payments (id, dealer_id, payable_id, amount, currency, method, date, created_by, record_status, void_reason, voided_at)
values
  ('e4000000-0000-4000-8000-000000000301', 'e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000202', 100, 'DOP', 'transfer', '2026-12-02', 'e4000000-0000-4000-8000-000000000002', 'active', null, null),
  ('e4000000-0000-4000-8000-000000000302', 'e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000203', 100, 'DOP', 'transfer', '2026-12-02', 'e4000000-0000-4000-8000-000000000002', 'voided', 'Pago equivocado', now()),
  ('e4000000-0000-4000-8000-000000000303', 'e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000208', 50, 'DOP', 'transfer', '2026-12-02', 'e4000000-0000-4000-8000-000000000002', 'active', null, null);

-- ---------------------------------------------------------------------
-- Permisos: solo el servidor (service_role) puede llamar a las funciones
-- ---------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.update_payable(uuid, uuid, uuid, text, numeric, public.currency, date, uuid)', 'execute'), 'anonymous users cannot edit payables');
select ok(not has_function_privilege('authenticated', 'public.update_payable(uuid, uuid, uuid, text, numeric, public.currency, date, uuid)', 'execute'), 'signed-in users cannot call update_payable directly');
select ok(has_function_privilege('service_role', 'public.update_payable(uuid, uuid, uuid, text, numeric, public.currency, date, uuid)', 'execute'), 'the server can edit payables');
select ok(not has_function_privilege('authenticated', 'public.cancel_payable(uuid, uuid, uuid, text)', 'execute'), 'signed-in users cannot call cancel_payable directly');
select ok(has_function_privilege('service_role', 'public.cancel_payable(uuid, uuid, uuid, text)', 'execute'), 'the server can cancel payables');

select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select throws_ok(
  $$select public.update_payable('e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000201', 'x', 10, 'DOP', null, null)$$,
  '42501', 'Only the server finance flow may edit payables', 'without the service role the edit is refused'
);

select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- ---------------------------------------------------------------------
-- Editar
-- ---------------------------------------------------------------------
select lives_ok(
  $$select public.update_payable('e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000201', '  Compra corregida  ', 1250.456, 'USD', '2027-01-15', 'e4000000-0000-4000-8000-000000000101')$$,
  'finance can edit a manual payable without payments'
);
select is((select description from public.payables where id = 'e4000000-0000-4000-8000-000000000201'), 'Compra corregida', 'the description is trimmed and saved');
select is((select amount from public.payables where id = 'e4000000-0000-4000-8000-000000000201'), 1250.46::numeric, 'the amount is rounded to cents');
select is((select currency::text from public.payables where id = 'e4000000-0000-4000-8000-000000000201'), 'USD', 'the currency changes');
select is((select due_date from public.payables where id = 'e4000000-0000-4000-8000-000000000201'), '2027-01-15'::date, 'the due date changes');
select is((select supplier_id from public.payables where id = 'e4000000-0000-4000-8000-000000000201'), 'e4000000-0000-4000-8000-000000000101'::uuid, 'the supplier changes');

select throws_ok(
  $$select public.update_payable('e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000202', 'x', 10, 'DOP', null, null)$$,
  '23514', 'A payable with active payments cannot be edited', 'a payable with an active payment cannot be edited'
);
select lives_ok(
  $$select public.update_payable('e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000203', 'Con pago anulado corregida', 900, 'DOP', null, null)$$,
  'a voided payment does not block the edit'
);
select throws_ok(
  $$select public.update_payable('e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000204', 'x', 10, 'DOP', null, null)$$,
  '23514', 'A payable created from a supplier invoice is managed from the invoice', 'a payable linked to an invoice is not edited here'
);
select throws_ok(
  $$select public.update_payable('e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000205', 'x', 10, 'DOP', null, null)$$,
  '23514', 'Only an open payable can be edited', 'a cancelled payable cannot be edited'
);
select throws_ok(
  $$select public.update_payable('e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000003', 'e4000000-0000-4000-8000-000000000201', 'x', 10, 'DOP', null, null)$$,
  '42501', 'Actor cannot edit payables for this dealer', 'a read-only user cannot edit'
);
select throws_ok(
  $$select public.update_payable('e4000000-0000-4000-8000-000000000005', 'e4000000-0000-4000-8000-000000000006', 'e4000000-0000-4000-8000-000000000201', 'x', 10, 'DOP', null, null)$$,
  'P0002', 'Payable is not available for this dealer', 'another dealer cannot reach the payable'
);
select throws_ok(
  $$select public.update_payable('e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000201', 'x', 10, 'DOP', null, 'e4000000-0000-4000-8000-000000000103')$$,
  '23503', 'Supplier does not belong to this dealer', 'the supplier must belong to the dealer'
);
select throws_ok(
  $$select public.update_payable('e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000201', 'x', 0, 'DOP', null, null)$$,
  '22023', 'The payable amount must be greater than zero', 'the amount must be positive'
);
select throws_ok(
  $$select public.update_payable('e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000201', '   ', 10, 'DOP', null, null)$$,
  '22023', 'A payable description is required', 'the description is required'
);
select throws_ok(
  $$select public.update_payable('e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000206', 'Servicio', 800, 'USD', null, 'e4000000-0000-4000-8000-000000000101')$$,
  '23514', 'A payable reported in the 609 needs a non-resident supplier', 'a 609 payable cannot move to a resident supplier'
);
select lives_ok(
  $$select public.update_payable('e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000206', 'Servicio corregido', 850, 'USD', null, 'e4000000-0000-4000-8000-000000000102')$$,
  'a 609 payable can be edited while it keeps a non-resident supplier'
);

-- ---------------------------------------------------------------------
-- Cancelar
-- ---------------------------------------------------------------------
select throws_ok(
  $$select public.cancel_payable('e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000207', 'no')$$,
  '22023', 'A void reason of at least five characters is required', 'cancelling needs a reason'
);
select lives_ok(
  $$select public.cancel_payable('e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000207', 'Se capturó dos veces')$$,
  'finance can cancel a manual payable without payments'
);
select is((select status::text from public.payables where id = 'e4000000-0000-4000-8000-000000000207'), 'cancelled', 'the payable is cancelled');
select throws_ok(
  $$select public.cancel_payable('e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000207', 'Se capturó dos veces')$$,
  '23514', 'Only an open payable can be cancelled', 'a cancelled payable cannot be cancelled again'
);
select throws_ok(
  $$select public.cancel_payable('e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000208', 'Ya no se debe')$$,
  '23514', 'A payable with active payments cannot be cancelled', 'a payable with active payments cannot be cancelled'
);
select throws_ok(
  $$select public.cancel_payable('e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000204', 'Ya no se debe')$$,
  '23514', 'A payable created from a supplier invoice is cancelled by voiding the invoice', 'a payable linked to an invoice is cancelled by voiding the invoice'
);
select throws_ok(
  $$select public.cancel_payable('e4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000003', 'e4000000-0000-4000-8000-000000000201', 'Ya no se debe')$$,
  '42501', 'Actor cannot cancel payables for this dealer', 'a read-only user cannot cancel'
);

-- ---------------------------------------------------------------------
-- Guardia del monto y la moneda, también para un UPDATE directo
-- ---------------------------------------------------------------------
select throws_ok(
  $$update public.payables set amount = 5 where id = 'e4000000-0000-4000-8000-000000000208'$$,
  '23514', 'A payable with active payments cannot change its amount or currency', 'a direct update cannot change the amount of a payable with payments'
);
select throws_ok(
  $$update public.payables set currency = 'USD' where id = 'e4000000-0000-4000-8000-000000000204'$$,
  '23514', 'A payable created from a supplier invoice cannot change its amount or currency', 'a direct update cannot change the currency of an invoice payable'
);
select lives_ok(
  $$update public.payables set status = 'paid', paid_at = now() where id = 'e4000000-0000-4000-8000-000000000208'$$,
  'the payment flow can still close a payable with payments'
);

select * from finish();
rollback;
