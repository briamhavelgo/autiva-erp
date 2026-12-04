create extension if not exists pgtap with schema extensions;

-- Ficha del proveedor: columnas nuevas, valores por defecto, restricciones y datos bancarios por rol.
begin;
select plan(20);

insert into public.dealers (id, name, slug, status) values
  ('b9b1b1b1-0000-4000-8000-000000000001', 'Ficha A', 'ficha-a', 'active'),
  ('b9b1b1b1-0000-4000-8000-000000000002', 'Ficha B', 'ficha-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'b9b1b1b1-0000-4000-8000-000000000010', 'authenticated', 'authenticated', 'ficha-finance@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Ficha Finanzas"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b9b1b1b1-0000-4000-8000-000000000011', 'authenticated', 'authenticated', 'ficha-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Ficha Ventas"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b9b1b1b1-0000-4000-8000-000000000012', 'authenticated', 'authenticated', 'ficha-viewer@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Ficha Lectura"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b9b1b1b1-0000-4000-8000-000000000013', 'authenticated', 'authenticated', 'ficha-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Ficha Gerente"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'b9b1b1b1-0000-4000-8000-000000000020', 'authenticated', 'authenticated', 'ficha-finance-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Ficha Finanzas B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'b9b1b1b1-0000-4000-8000-000000000001', role = 'finance' where id = 'b9b1b1b1-0000-4000-8000-000000000010';
update public.profiles set dealer_id = 'b9b1b1b1-0000-4000-8000-000000000001', role = 'sales'   where id = 'b9b1b1b1-0000-4000-8000-000000000011';
update public.profiles set dealer_id = 'b9b1b1b1-0000-4000-8000-000000000001', role = 'viewer'  where id = 'b9b1b1b1-0000-4000-8000-000000000012';
update public.profiles set dealer_id = 'b9b1b1b1-0000-4000-8000-000000000001', role = 'manager' where id = 'b9b1b1b1-0000-4000-8000-000000000013';
update public.profiles set dealer_id = 'b9b1b1b1-0000-4000-8000-000000000002', role = 'finance' where id = 'b9b1b1b1-0000-4000-8000-000000000020';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.suppliers (id, dealer_id, name, rnc, is_foreign) values
  ('b9b1b1b1-0000-4000-8000-000000000301', 'b9b1b1b1-0000-4000-8000-000000000001', 'Proveedor nuevo', null, false),
  ('b9b1b1b1-0000-4000-8000-000000000302', 'b9b1b1b1-0000-4000-8000-000000000001', 'Proveedor con RNC', '1-31-00003-7', false),
  ('b9b1b1b1-0000-4000-8000-000000000303', 'b9b1b1b1-0000-4000-8000-000000000001', 'Proveedor con cédula', '001-0000000-9', false),
  ('b9b1b1b1-0000-4000-8000-000000000304', 'b9b1b1b1-0000-4000-8000-000000000001', 'Proveedor del exterior', null, true),
  ('b9b1b1b1-0000-4000-8000-000000000305', 'b9b1b1b1-0000-4000-8000-000000000002', 'Proveedor de otro dealer', '131000045', false);

-- ---------------------------------------------------------------------
-- A. Valores por defecto y datos existentes
-- ---------------------------------------------------------------------
select is(
  (select is_active::text || '/' || supplier_type || '/' || itbis_retention_pct::text from public.suppliers where id = 'b9b1b1b1-0000-4000-8000-000000000301'),
  'true/formal/0',
  'un proveedor nuevo es activo, formal y sin retención de ITBIS'
);
select is((select document_type from public.suppliers where id = 'b9b1b1b1-0000-4000-8000-000000000301'), null, 'sin número no hay tipo de identificación');

-- ---------------------------------------------------------------------
-- B. Restricciones de la ficha
-- ---------------------------------------------------------------------
select lives_ok(
  $$update public.suppliers set supplier_type = 'informal', document_type = 'rnc', contact_name = 'María Pérez', phone_secondary = '809-555-0101', payment_terms_days = 30, default_expense_type = 2, itbis_retention_pct = 30, isr_retention_type = 2 where id = 'b9b1b1b1-0000-4000-8000-000000000301'$$,
  'se guarda una ficha completa'
);
select throws_ok($$update public.suppliers set supplier_type = 'otro' where id = 'b9b1b1b1-0000-4000-8000-000000000301'$$, '23514', null, 'el tipo de proveedor es formal, informal o del exterior');
select throws_ok($$update public.suppliers set document_type = 'pasaporte' where id = 'b9b1b1b1-0000-4000-8000-000000000301'$$, '23514', null, 'el tipo de identificación es RNC o cédula');
select throws_ok($$update public.suppliers set itbis_retention_pct = 50 where id = 'b9b1b1b1-0000-4000-8000-000000000301'$$, '23514', null, 'la retención de ITBIS es 0, 30, 75 o 100');
select throws_ok($$update public.suppliers set default_expense_type = 12 where id = 'b9b1b1b1-0000-4000-8000-000000000301'$$, '23514', null, 'el tipo de gasto va de 1 a 11');
select throws_ok($$update public.suppliers set payment_terms_days = -5 where id = 'b9b1b1b1-0000-4000-8000-000000000301'$$, '23514', null, 'la condición de pago no es negativa');
select throws_ok($$update public.suppliers set isr_retention_type = 10 where id = 'b9b1b1b1-0000-4000-8000-000000000301'$$, '23514', null, 'el tipo de retención de ISR va de 1 a 9');

-- ---------------------------------------------------------------------
-- C. Datos bancarios por rol
-- ---------------------------------------------------------------------
insert into public.supplier_bank_accounts (supplier_id, dealer_id, bank_name, account_number)
values ('b9b1b1b1-0000-4000-8000-000000000302', 'b9b1b1b1-0000-4000-8000-000000000001', 'Banco Popular', '123456789');
insert into public.supplier_bank_accounts (supplier_id, dealer_id, bank_name, account_number)
values ('b9b1b1b1-0000-4000-8000-000000000305', 'b9b1b1b1-0000-4000-8000-000000000002', 'Banreservas', '987654321');

set local role authenticated;

select set_config('request.jwt.claim.sub', 'b9b1b1b1-0000-4000-8000-000000000010', true);
select is((select count(*) from public.supplier_bank_accounts), 1::bigint, 'finanzas ve los datos bancarios de su dealer');
select lives_ok(
  $$insert into public.supplier_bank_accounts (supplier_id, dealer_id, bank_name, account_number, account_type) values ('b9b1b1b1-0000-4000-8000-000000000303', 'b9b1b1b1-0000-4000-8000-000000000001', 'BHD', '555000111', 'savings')$$,
  'finanzas agrega los datos bancarios de un proveedor'
);
select lives_ok(
  $$update public.supplier_bank_accounts set account_number = '123456780' where supplier_id = 'b9b1b1b1-0000-4000-8000-000000000302'$$,
  'finanzas los edita'
);
select throws_ok(
  $$insert into public.supplier_bank_accounts (supplier_id, dealer_id, bank_name, account_number) values ('b9b1b1b1-0000-4000-8000-000000000305', 'b9b1b1b1-0000-4000-8000-000000000002', 'X', '1')$$,
  '42501', null, 'finanzas no escribe datos bancarios de otro dealer'
);
select throws_ok(
  $$insert into public.supplier_bank_accounts (supplier_id, dealer_id, bank_name, account_number, account_type) values ('b9b1b1b1-0000-4000-8000-000000000301', 'b9b1b1b1-0000-4000-8000-000000000001', 'BHD', '1', 'otra')$$,
  '23514', null, 'el tipo de cuenta es corriente o ahorro'
);

select set_config('request.jwt.claim.sub', 'b9b1b1b1-0000-4000-8000-000000000013', true);
select is((select count(*) from public.supplier_bank_accounts), 2::bigint, 'gerencia también ve los datos bancarios');

select set_config('request.jwt.claim.sub', 'b9b1b1b1-0000-4000-8000-000000000011', true);
select is((select count(*) from public.supplier_bank_accounts), 0::bigint, 'ventas no ve los datos bancarios');
select throws_ok(
  $$insert into public.supplier_bank_accounts (supplier_id, dealer_id, bank_name, account_number) values ('b9b1b1b1-0000-4000-8000-000000000301', 'b9b1b1b1-0000-4000-8000-000000000001', 'X', '1')$$,
  '42501', null, 'ventas no escribe datos bancarios'
);
select is((select count(*) from public.suppliers where dealer_id = 'b9b1b1b1-0000-4000-8000-000000000001'), 4::bigint, 'ventas sigue viendo a los proveedores');

select set_config('request.jwt.claim.sub', 'b9b1b1b1-0000-4000-8000-000000000012', true);
select is((select count(*) from public.supplier_bank_accounts), 0::bigint, 'solo lectura no ve los datos bancarios');

select set_config('request.jwt.claim.sub', 'b9b1b1b1-0000-4000-8000-000000000020', true);
select is((select count(*) from public.supplier_bank_accounts), 1::bigint, 'finanzas de otro dealer solo ve los suyos');

select * from finish();
rollback;
