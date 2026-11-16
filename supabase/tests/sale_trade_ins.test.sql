create extension if not exists pgtap with schema extensions;

begin;
select plan(26);

select has_table('public', 'sale_trade_ins', 'trade-ins have a persisted operational link');
select has_column('public', 'sale_trade_ins', 'dealer_id', 'trade-in belongs to a dealer');
select has_column('public', 'sale_trade_ins', 'sale_order_id', 'trade-in references the original sale');
select has_column('public', 'sale_trade_ins', 'vehicle_id', 'trade-in references the received vehicle');
select has_column('public', 'sale_trade_ins', 'owner_id', 'trade-in references the owner');
select has_column('public', 'sale_trade_ins', 'agreed_value', 'trade-in records its agreed value');
select has_column('public', 'sale_trade_ins', 'currency', 'trade-in records its currency');
select has_column('public', 'sale_trade_ins', 'received_at', 'trade-in records its reception');
select has_column('public', 'sale_trade_ins', 'document_id', 'trade-in references the acquisition document');

insert into public.dealers (id, name, slug, status) values
  ('abcd0000-0000-4000-8000-000000000001', 'Trade-in A', 'test-trade-in-a', 'active'),
  ('abcd0000-0000-4000-8000-000000000002', 'Trade-in B', 'test-trade-in-b', 'active');
update public.dealers set setup_completed_at = now() where id = 'abcd0000-0000-4000-8000-000000000001';
insert into public.sale_orders (id, dealer_id, order_no, status) values
  ('abcd0000-0000-4000-8000-000000000011', 'abcd0000-0000-4000-8000-000000000001', 'TRADE-1', 'draft'),
  ('abcd0000-0000-4000-8000-000000000012', 'abcd0000-0000-4000-8000-000000000002', 'TRADE-2', 'draft'),
  ('abcd0000-0000-4000-8000-000000000013', 'abcd0000-0000-4000-8000-000000000001', 'TRADE-3', 'draft'),
  ('abcd0000-0000-4000-8000-000000000014', 'abcd0000-0000-4000-8000-000000000001', 'TRADE-INVOICED', 'draft');
update public.sale_orders set status = 'cancelled' where id = 'abcd0000-0000-4000-8000-000000000013';
insert into public.customers (id, dealer_id, full_name) values
  ('abcd0000-0000-4000-8000-000000000021', 'abcd0000-0000-4000-8000-000000000001', 'Owner test');
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('abcd0000-0000-4000-8000-000000000031', 'abcd0000-0000-4000-8000-000000000001', 'TRADE-1', 'TESTVINTRADE00001', 'Test', 'Test', 'available'),
  ('abcd0000-0000-4000-8000-000000000032', 'abcd0000-0000-4000-8000-000000000001', 'TRADE-2', 'TESTVINTRADE00002', 'Test', 'Test', 'available'),
  ('abcd0000-0000-4000-8000-000000000033', 'abcd0000-0000-4000-8000-000000000001', 'TRADE-3', 'TESTVINTRADE00003', 'Test', 'Test', 'available'),
  ('abcd0000-0000-4000-8000-000000000034', 'abcd0000-0000-4000-8000-000000000001', 'TRADE-4', 'TESTVINTRADE00004', 'Test', 'Test', 'available'),
  ('abcd0000-0000-4000-8000-000000000035', 'abcd0000-0000-4000-8000-000000000001', 'TRADE-5', 'TESTVINTRADE00005', 'Test', 'Test', 'available');
update public.sale_orders set vehicle_id = 'abcd0000-0000-4000-8000-000000000032'
where id = 'abcd0000-0000-4000-8000-000000000011';
insert into public.documents (id, dealer_id, sale_order_id, name, file_path) values
  ('abcd0000-0000-4000-8000-000000000041', 'abcd0000-0000-4000-8000-000000000001', 'abcd0000-0000-4000-8000-000000000011', 'Test acquisition', 'test/acquisition.pdf'),
  ('abcd0000-0000-4000-8000-000000000042', 'abcd0000-0000-4000-8000-000000000001', 'abcd0000-0000-4000-8000-000000000013', 'Test acquisition', 'test/acquisition-2.pdf'),
  ('abcd0000-0000-4000-8000-000000000043', 'abcd0000-0000-4000-8000-000000000001', 'abcd0000-0000-4000-8000-000000000014', 'Test acquisition', 'test/acquisition-3.pdf');

insert into public.invoices (id, dealer_id, invoice_no, order_id, ncf_type, ncf, customer_id, customer_name, total, status)
values ('abcd0000-0000-4000-8000-000000000044', 'abcd0000-0000-4000-8000-000000000001', 'QA-INVOICED-1', 'abcd0000-0000-4000-8000-000000000014', 'B01', 'B0199990002', 'abcd0000-0000-4000-8000-000000000021', 'Owner test', 100, 'emitted');

select throws_ok($$insert into public.sale_trade_ins (dealer_id, sale_order_id, vehicle_id, owner_id, document_id, agreed_value, currency, received_at)
  values ('abcd0000-0000-4000-8000-000000000001', 'abcd0000-0000-4000-8000-000000000012', 'abcd0000-0000-4000-8000-000000000031', 'abcd0000-0000-4000-8000-000000000021', 'abcd0000-0000-4000-8000-000000000041', 100, 'DOP', now())$$,
  '23503', null, 'another dealer sale cannot be linked');
select throws_ok($$insert into public.sale_trade_ins (dealer_id, sale_order_id, vehicle_id, owner_id, document_id, agreed_value, currency, received_at)
  values ('abcd0000-0000-4000-8000-000000000001', 'abcd0000-0000-4000-8000-000000000011', 'abcd0000-0000-4000-8000-000000000032', 'abcd0000-0000-4000-8000-000000000021', 'abcd0000-0000-4000-8000-000000000041', 100, 'DOP', now())$$,
  '23514', null, 'the sold vehicle cannot be received as its own trade-in');
select throws_ok($$insert into public.sale_trade_ins (dealer_id, sale_order_id, vehicle_id, owner_id, document_id, agreed_value, currency, received_at)
  values ('abcd0000-0000-4000-8000-000000000001', 'abcd0000-0000-4000-8000-000000000013', 'abcd0000-0000-4000-8000-000000000033', 'abcd0000-0000-4000-8000-000000000021', 'abcd0000-0000-4000-8000-000000000042', 100, 'DOP', now())$$,
  '23514', 'No se puede registrar una permuta en una venta cancelada.', 'a cancelled sale cannot receive a trade-in');
select lives_ok($$insert into public.sale_trade_ins (dealer_id, sale_order_id, vehicle_id, owner_id, document_id, agreed_value, currency, received_at)
  values ('abcd0000-0000-4000-8000-000000000001', 'abcd0000-0000-4000-8000-000000000011', 'abcd0000-0000-4000-8000-000000000031', 'abcd0000-0000-4000-8000-000000000021', 'abcd0000-0000-4000-8000-000000000041', 100, 'DOP', now())$$,
  'same-dealer trade-in with acquisition document can be recorded');
select throws_ok($$insert into public.invoices (id, dealer_id, invoice_no, order_id, ncf_type, ncf, customer_id, customer_name, total, status)
  values ('abcd0000-0000-4000-8000-000000000045', 'abcd0000-0000-4000-8000-000000000001', 'QA-INVOICED-2', 'abcd0000-0000-4000-8000-000000000011', 'B01', 'B0199990003', 'abcd0000-0000-4000-8000-000000000021', 'Owner test', 100, 'emitted')$$,
  '23514', 'La venta tiene una permuta registrada; aplica su valor antes de facturar.', 'a sale with a trade-in cannot be invoiced before applying its value');
select throws_ok($$insert into public.sale_trade_ins (dealer_id, sale_order_id, vehicle_id, owner_id, document_id, agreed_value, currency, received_at)
  values ('abcd0000-0000-4000-8000-000000000001', 'abcd0000-0000-4000-8000-000000000014', 'abcd0000-0000-4000-8000-000000000035', 'abcd0000-0000-4000-8000-000000000021', 'abcd0000-0000-4000-8000-000000000043', 100, 'DOP', now())$$,
  '23514', 'La venta ya tiene factura; la permuta debe registrarse antes de facturar.', 'an invoiced sale cannot receive a trade-in');
select throws_ok($$update public.sale_orders set vehicle_id = 'abcd0000-0000-4000-8000-000000000031'
  where id = 'abcd0000-0000-4000-8000-000000000011'$$,
  '23514', null, 'changing the sale cannot make its received vehicle the sold vehicle');
select throws_ok($$update public.sale_orders set status = 'cancelled'
  where id = 'abcd0000-0000-4000-8000-000000000011'$$,
  '23514', 'La venta tiene una permuta registrada; requiere resolución autorizada antes de cancelarla.',
  'a sale with a received trade-in cannot be cancelled without resolving it');
select throws_ok($$insert into public.sale_trade_ins (dealer_id, sale_order_id, vehicle_id, owner_id, document_id, agreed_value, currency, received_at)
  values ('abcd0000-0000-4000-8000-000000000001', 'abcd0000-0000-4000-8000-000000000011', 'abcd0000-0000-4000-8000-000000000031', 'abcd0000-0000-4000-8000-000000000021', 'abcd0000-0000-4000-8000-000000000041', 100, 'DOP', now())$$,
  '23505', null, 'the same received vehicle cannot be linked twice');
select ok(case when to_regclass('public.sale_trade_ins') is null then false else not has_table_privilege('authenticated', 'public.sale_trade_ins', 'INSERT') end, 'direct client inserts remain disabled until the authorized workflow exists');
select ok(case when to_regclass('public.sale_trade_ins') is null then false else has_table_privilege('authenticated', 'public.sale_trade_ins', 'SELECT') end, 'authenticated users can read same-dealer trade-ins for the sale panel');
select ok(case when to_regclass('public.sale_trade_ins') is null then false else not has_table_privilege('authenticated', 'public.sale_trade_ins', 'UPDATE') end, 'direct client updates remain disabled');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change, phone_change_token,
  email_change_token_current, reauthentication_token, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-000000000000', 'abcd0000-0000-4000-8000-000000000099',
  'authenticated', 'authenticated', 'trade-in-test@example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Sales test"}', now(), now());
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'abcd0000-0000-4000-8000-000000000001', role = 'sales'
where id = 'abcd0000-0000-4000-8000-000000000099';
select set_config('autiva.bypass_profile_trigger', 'false', true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"abcd0000-0000-4000-8000-000000000099","role":"authenticated"}', true);

select throws_ok($$select public.register_sale_trade_in('abcd0000-0000-4000-8000-000000000012',
  'abcd0000-0000-4000-8000-000000000033', 'abcd0000-0000-4000-8000-000000000021',
  'abcd0000-0000-4000-8000-000000000041', 100, 'DOP', now())$$,
  '23503', null, 'authorized function rejects another dealer sale');
select lives_ok($$select public.register_sale_trade_in('abcd0000-0000-4000-8000-000000000011',
  'abcd0000-0000-4000-8000-000000000033', 'abcd0000-0000-4000-8000-000000000021',
  'abcd0000-0000-4000-8000-000000000041', 100, 'DOP', now())$$,
  'sales user registers a same-dealer trade-in through the authorized function');
reset role;
select is((select count(*) from public.audit_logs a join public.sale_trade_ins t on t.id::text = a.entity_id
  where t.vehicle_id = 'abcd0000-0000-4000-8000-000000000033'
    and a.dealer_id = t.dealer_id and a.actor_id = 'abcd0000-0000-4000-8000-000000000099'
    and a.action = 'create' and a.entity = 'sale_trade_in'), 1::bigint,
  'successful registration writes one audit event with the real actor and dealer');
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set role = 'viewer' where id = 'abcd0000-0000-4000-8000-000000000099';
select set_config('autiva.bypass_profile_trigger', 'false', true);
set local role authenticated;
select throws_ok($$select public.register_sale_trade_in('abcd0000-0000-4000-8000-000000000011',
  'abcd0000-0000-4000-8000-000000000033', 'abcd0000-0000-4000-8000-000000000021',
  'abcd0000-0000-4000-8000-000000000041', 100, 'DOP', now())$$,
  '42501', null, 'viewer cannot register a trade-in');
reset role;
select ok(case when to_regprocedure('public.register_sale_trade_in(uuid,uuid,uuid,uuid,numeric,public.currency,timestamp with time zone)') is null then false else not has_function_privilege('anon', 'public.register_sale_trade_in(uuid,uuid,uuid,uuid,numeric,public.currency,timestamp with time zone)', 'execute') end, 'anonymous role cannot call the registration function');

select * from finish();
rollback;
