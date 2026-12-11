create extension if not exists pgtap with schema extensions;

-- Vista `transaction_origins`: une cada movimiento de banco o caja con el documento que lo creó,
-- respeta la RLS de las tablas de origen y no expone nada a `anon`.
begin;
select plan(11);

insert into public.dealers (id, name, slug, status) values
  ('c7a0a0a0-0000-4000-8000-000000000001', 'Origen A', 'origen-a', 'active'),
  ('c7a0a0a0-0000-4000-8000-000000000002', 'Origen B', 'origen-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'c7a0a0a0-0000-4000-8000-000000000010', 'authenticated', 'authenticated',
   'origen-a@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas origen A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c7a0a0a0-0000-4000-8000-000000000020', 'authenticated', 'authenticated',
   'origen-b@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas origen B"}', now(), now());
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c7a0a0a0-0000-4000-8000-000000000001', role = 'finance'
where id = 'c7a0a0a0-0000-4000-8000-000000000010';
update public.profiles set dealer_id = 'c7a0a0a0-0000-4000-8000-000000000002', role = 'finance'
where id = 'c7a0a0a0-0000-4000-8000-000000000020';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('c7a0a0a0-0000-4000-8000-000000000001', 1, 'active', 'Origen A', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type) values
  ('c7a0a0a0-0000-4000-8000-000000000101', 'c7a0a0a0-0000-4000-8000-000000000001', '2100', 'CxP', 'liability'),
  ('c7a0a0a0-0000-4000-8000-000000000102', 'c7a0a0a0-0000-4000-8000-000000000001', '1101', 'Banco', 'asset'),
  ('c7a0a0a0-0000-4000-8000-000000000103', 'c7a0a0a0-0000-4000-8000-000000000001', '1150', 'Anticipos a proveedores', 'asset');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('c7a0a0a0-0000-4000-8000-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.bank_accounts (id, dealer_id, name, currency, balance, accounting_account_id, is_active) values
  ('c7a0a0a0-0000-4000-8000-000000000201', 'c7a0a0a0-0000-4000-8000-000000000001', 'Banco A', 'DOP', 10000, 'c7a0a0a0-0000-4000-8000-000000000102', true);

insert into public.suppliers (id, dealer_id, name)
values ('c7a0a0a0-0000-4000-8000-000000000301', 'c7a0a0a0-0000-4000-8000-000000000001', 'Proveedor origen');

insert into public.payables (id, dealer_id, supplier_id, description, amount, currency, status)
values ('c7a0a0a0-0000-4000-8000-000000000401', 'c7a0a0a0-0000-4000-8000-000000000001', 'c7a0a0a0-0000-4000-8000-000000000301', 'Servicio de grúa', 1000, 'DOP', 'open');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id) values
  ('c7a0a0a0-0000-4000-8000-000000000001', 'supplier_advance', 'supplier_advance', 'c7a0a0a0-0000-4000-8000-000000000103');

select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- Un pago de CxP por transferencia y un anticipo: cada uno crea su movimiento automático.
select public.record_supplier_payable_payment(
  'c7a0a0a0-0000-4000-8000-000000000001', 'c7a0a0a0-0000-4000-8000-000000000010',
  'c7a0a0a0-0000-4000-8000-000000000601', 'c7a0a0a0-0000-4000-8000-000000000401',
  400, '2026-12-01', 'transfer', 'Pago parcial', null, null::smallint, null::numeric, 0::numeric, null::smallint, 0::numeric,
  null::uuid, 'c7a0a0a0-0000-4000-8000-000000000201', 'TRF-ORIGEN-1'
);
select public.record_supplier_advance(
  'c7a0a0a0-0000-4000-8000-000000000001', 'c7a0a0a0-0000-4000-8000-000000000010',
  'c7a0a0a0-0000-4000-8000-000000000701', 'c7a0a0a0-0000-4000-8000-000000000301',
  300, '2026-12-02', 'transfer', 'Anticipo de repuestos', null,
  null::uuid, 'c7a0a0a0-0000-4000-8000-000000000201', 'TRF-ORIGEN-2'
);
-- Y un movimiento manual, que no tiene documento de origen.
insert into public.transactions (id, dealer_id, bank_account_id, type, amount, currency, note, date, origin_type, created_by)
values ('c7a0a0a0-0000-4000-8000-000000000801', 'c7a0a0a0-0000-4000-8000-000000000001', 'c7a0a0a0-0000-4000-8000-000000000201',
        'expense', 50, 'DOP', 'Comisión del banco', '2026-12-03', 'manual', 'c7a0a0a0-0000-4000-8000-000000000010');

select has_view('public', 'transaction_origins', 'la vista de orígenes existe');
select is(
  (select reloptions::text from pg_class where oid = 'public.transaction_origins'::regclass),
  '{security_invoker=true}',
  'la vista corre con los permisos de quien consulta'
);
select ok(not has_table_privilege('anon', 'public.transaction_origins', 'select'), 'anon no puede leer la vista');
select ok(has_table_privilege('authenticated', 'public.transaction_origins', 'select'), 'authenticated sí puede leerla');

set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c7a0a0a0-0000-4000-8000-000000000010"}', true);
select set_config('request.jwt.claim.sub', 'c7a0a0a0-0000-4000-8000-000000000010', true);

select is(
  (select o.origin_kind || '/' || o.origin_id::text || '/' || o.payable_id::text
   from public.transaction_origins o
   join public.payments p on p.transaction_id = o.transaction_id
   where p.id = 'c7a0a0a0-0000-4000-8000-000000000601'),
  'supplier_payment/c7a0a0a0-0000-4000-8000-000000000601/c7a0a0a0-0000-4000-8000-000000000401',
  'el movimiento de un pago de CxP apunta a su pago y a su cuenta por pagar'
);
select is(
  (select o.origin_kind || '/' || o.origin_id::text
   from public.transaction_origins o
   join public.supplier_advances a on a.transaction_id = o.transaction_id
   where a.id = 'c7a0a0a0-0000-4000-8000-000000000701'),
  'supplier_advance/c7a0a0a0-0000-4000-8000-000000000701',
  'el movimiento de un anticipo apunta a su anticipo'
);
select is(
  (select count(*)::int from public.transaction_origins where transaction_id = 'c7a0a0a0-0000-4000-8000-000000000801'),
  0,
  'un movimiento manual no tiene documento de origen'
);
select is(
  (select count(*)::int from public.transaction_origins),
  2,
  'finanzas ve los dos orígenes de su dealer'
);
select is(
  (select count(distinct dealer_id)::int from public.transaction_origins),
  1,
  'y todos son de su propio dealer'
);

select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c7a0a0a0-0000-4000-8000-000000000020"}', true);
select set_config('request.jwt.claim.sub', 'c7a0a0a0-0000-4000-8000-000000000020', true);
select is(
  (select count(*)::int from public.transaction_origins),
  0,
  'un usuario de otro dealer no ve ningún origen'
);
select is(
  (select count(*)::int from public.transaction_origins
   where transaction_id = (select transaction_id from public.transaction_origins limit 1)),
  0,
  'ni filtrando por un movimiento'
);

reset role;
select * from finish();
rollback;
