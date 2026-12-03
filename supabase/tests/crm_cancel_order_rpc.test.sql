create extension if not exists pgtap with schema extensions;

begin;
select plan(8);

insert into public.dealers (id, name, slug, status, plan) values
  ('c5111111-1111-4111-8111-111111111111', 'Cancel RPC A', 'cancel-rpc-a', 'active', 'pro'),
  ('c5222222-2222-4222-8222-222222222222', 'Cancel RPC B', 'cancel-rpc-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'c5111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'cancel-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c5111111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'cancel-a-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c5222222-2222-4222-8222-222222222210', 'authenticated', 'authenticated', 'cancel-b-manager@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c5111111-1111-4111-8111-111111111111', role = 'sales' where id = 'c5111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'c5111111-1111-4111-8111-111111111111', role = 'manager' where id = 'c5111111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'c5222222-2222-4222-8222-222222222222', role = 'manager' where id = 'c5222222-2222-4222-8222-222222222210';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('c5111111-1111-4111-8111-111111111201', 'c5111111-1111-4111-8111-111111111111', 'Cliente A', 'e1', 'h1');
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('c5111111-1111-4111-8111-111111111301', 'c5111111-1111-4111-8111-111111111111', 'CR-A1', 'CANCELRPCVIN0001', 'Toyota', 'Corolla', 'available');
insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total) values
  ('c5111111-1111-4111-8111-111111111401', 'c5111111-1111-4111-8111-111111111111', 'OV-CR-A1', 'c5111111-1111-4111-8111-111111111201', 'c5111111-1111-4111-8111-111111111301', 'confirmed', 100, 'DOP', 100, 0, 100);
insert into public.sale_agreements (id, dealer_id, sale_order_id, agreement_type, description, assigned_to, committed_date, idempotency_key) values
  ('c5111111-1111-4111-8111-111111111501', 'c5111111-1111-4111-8111-111111111111', 'c5111111-1111-4111-8111-111111111401', 'review', 'Revisión', 'c5111111-1111-4111-8111-111111111110', (now() at time zone 'America/Santo_Domingo')::date, 'c5111111-1111-4111-8111-111111111801');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c5111111-1111-4111-8111-111111111110","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c5111111-1111-4111-8111-111111111110', true);
select set_config('autiva.agreement_cascade', 'on', true);
select throws_ok(
  $$update public.sale_orders set status = 'cancelled' where id = 'c5111111-1111-4111-8111-111111111401'$$,
  '42501', null, 'el GUC del caller no permite cancelar ni activar la cascada'
);
select throws_ok(
  $$select public.cancel_sale_order_with_agreements('c5111111-1111-4111-8111-111111111401', 'Motivo')$$,
  '42501', null, 'sales no puede ejecutar el RPC'
);
select set_config('request.jwt.claims', '{"sub":"c5222222-2222-4222-8222-222222222210","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c5222222-2222-4222-8222-222222222210', true);
select throws_ok(
  $$select public.cancel_sale_order_with_agreements('c5111111-1111-4111-8111-111111111401', 'Motivo')$$,
  '42501', null, 'gerencia de otro dealer no cancela la venta'
);

select set_config('request.jwt.claims', '{"sub":"c5111111-1111-4111-8111-111111111120","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'c5111111-1111-4111-8111-111111111120', true);
select throws_ok(
  $$select public.cancel_sale_order_with_agreements('c5111111-1111-4111-8111-111111111401', '   ')$$,
  '23514', null, 'motivo vacío se rechaza'
);
select lives_ok(
  $$select public.cancel_sale_order_with_agreements('c5111111-1111-4111-8111-111111111401', 'Acuerdo comercial cancelado')$$,
  'gerencia cancela la venta usando el RPC'
);
select is(
  (select status::text from public.sale_orders where id = 'c5111111-1111-4111-8111-111111111401'),
  'cancelled', 'el RPC deja la venta cancelada'
);
select is(
  (select status from public.sale_agreements where id = 'c5111111-1111-4111-8111-111111111501'),
  'cancelled', 'el RPC cancela el acuerdo pendiente'
);
select is(
  (select meta->>'automatic' from public.sale_agreement_events where agreement_id = 'c5111111-1111-4111-8111-111111111501' and event_type = 'cancelled' order by created_at desc limit 1),
  'true', 'la cascada registra el historial como automático'
);

select * from finish();
rollback;
