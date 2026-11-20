create extension if not exists pgtap with schema extensions;

begin;
select plan(12);

insert into public.dealers (id, name, slug, status, plan) values
  ('f7111111-1111-4111-8111-111111111111', 'Reschedule A', 'reschedule-a', 'active', 'pro'),
  ('f7222222-2222-4222-8222-222222222222', 'Reschedule B', 'reschedule-b', 'active', 'pro');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f7111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'rs-a-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RS A Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f7222222-2222-4222-8222-222222222210', 'authenticated', 'authenticated', 'rs-b-sales@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"RS B Sales"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f7111111-1111-4111-8111-111111111111', role = 'sales' where id = 'f7111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'f7222222-2222-4222-8222-222222222222', role = 'sales' where id = 'f7222222-2222-4222-8222-222222222210';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('f7111111-1111-4111-8111-111111111201', 'f7111111-1111-4111-8111-111111111111', 'Cliente A', 'e1', 'h1'),
  ('f7222222-2222-4222-8222-222222222201', 'f7222222-2222-4222-8222-222222222222', 'Cliente B', 'e2', 'h2');
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('f7111111-1111-4111-8111-111111111301', 'f7111111-1111-4111-8111-111111111111', 'RS-A1', 'RESCHEDVIN000A001', 'Toyota', 'Corolla', 'available'),
  ('f7222222-2222-4222-8222-222222222301', 'f7222222-2222-4222-8222-222222222222', 'RS-B1', 'RESCHEDVIN000B001', 'Kia', 'Rio', 'available');
insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency, subtotal, itbis, total) values
  ('f7111111-1111-4111-8111-111111111401', 'f7111111-1111-4111-8111-111111111111', 'OV-RS-A1', 'f7111111-1111-4111-8111-111111111201', 'f7111111-1111-4111-8111-111111111301', 'confirmed', 100, 'DOP', 100, 0, 100),
  ('f7222222-2222-4222-8222-222222222401', 'f7222222-2222-4222-8222-222222222222', 'OV-RS-B1', 'f7222222-2222-4222-8222-222222222201', 'f7222222-2222-4222-8222-222222222301', 'confirmed', 100, 'DOP', 100, 0, 100);
insert into public.sale_agreements (id, dealer_id, sale_order_id, agreement_type, description, assigned_to, committed_date, idempotency_key) values
  ('f7111111-1111-4111-8111-111111111501', 'f7111111-1111-4111-8111-111111111111', 'f7111111-1111-4111-8111-111111111401', 'review', 'Revisión', 'f7111111-1111-4111-8111-111111111110', '2026-12-01', 'f7111111-1111-4111-8111-111111111801'),
  ('f7111111-1111-4111-8111-111111111502', 'f7111111-1111-4111-8111-111111111111', 'f7111111-1111-4111-8111-111111111401', 'gift', 'Regalo', 'f7111111-1111-4111-8111-111111111110', '2026-12-05', 'f7111111-1111-4111-8111-111111111802'),
  ('f7222222-2222-4222-8222-222222222501', 'f7222222-2222-4222-8222-222222222222', 'f7222222-2222-4222-8222-222222222401', 'review', 'Revisión B', 'f7222222-2222-4222-8222-222222222210', '2026-12-01', 'f7222222-2222-4222-8222-222222222801');

select is(
  (select original_committed_date from public.sale_agreements where id = 'f7111111-1111-4111-8111-111111111501'),
  '2026-12-01'::date, 'al registrar un acuerdo se guarda la fecha original'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f7111111-1111-4111-8111-111111111110', true);

select throws_ok(
  $$update public.sale_agreements set committed_date = '2026-12-20' where id = 'f7111111-1111-4111-8111-111111111501'$$,
  '23514', 'Indica el motivo de la reprogramación', 'reprogramar exige motivo'
);
select lives_ok(
  $$update public.sale_agreements set committed_date = '2026-12-20', reschedule_reason = 'El cliente viaja hasta el 15' where id = 'f7111111-1111-4111-8111-111111111501'$$,
  'reprogramar con motivo funciona'
);
select is(
  (select committed_date::text || '/' || original_committed_date::text from public.sale_agreements where id = 'f7111111-1111-4111-8111-111111111501'),
  '2026-12-20/2026-12-01', 'la fecha cambia y la original se conserva'
);
select is(
  (select reschedule_reason from public.sale_agreements where id = 'f7111111-1111-4111-8111-111111111501'),
  null::text, 'el motivo no queda guardado en el acuerdo, solo en el historial'
);
select is(
  (select reason || ' | ' || (meta->>'from') || ' -> ' || (meta->>'to') || ' | ' || (actor_id = 'f7111111-1111-4111-8111-111111111110')::text
   from public.sale_agreement_events where agreement_id = 'f7111111-1111-4111-8111-111111111501' and event_type = 'rescheduled'),
  'El cliente viaja hasta el 15 | 2026-12-01 -> 2026-12-20 | true',
  'el historial conserva el motivo, la fecha anterior, la nueva y quién lo hizo'
);
select lives_ok(
  $$update public.sale_agreements set description = 'Revisión completa', reschedule_reason = 'sin cambio de fecha' where id = 'f7111111-1111-4111-8111-111111111501'$$,
  'editar sin cambiar la fecha no exige motivo'
);
select is(
  (select count(*) from public.sale_agreement_events where agreement_id = 'f7111111-1111-4111-8111-111111111501' and event_type = 'rescheduled'),
  1::bigint, 'editar sin cambiar la fecha no genera una reprogramación'
);
select throws_ok(
  $$update public.sale_agreements set original_committed_date = '2026-01-01' where id = 'f7111111-1111-4111-8111-111111111501'$$,
  '42501', null, 'la fecha original no se puede modificar'
);

-- Un acuerdo cerrado no se reprograma.
select throws_ok(
  $$update public.sale_agreements set status = 'cancelled', status_reason = 'Renunció' where id = 'f7111111-1111-4111-8111-111111111502'$$,
  '42501', 'Solo el gerente o el administrador puede cancelar un acuerdo', 'un vendedor no cancela el segundo acuerdo'
);
reset role;
select set_config('request.jwt.claim.sub', '', true);
select lives_ok(
  $$update public.sale_agreements set status = 'cancelled', status_reason = 'Renunció' where id = 'f7111111-1111-4111-8111-111111111502'$$,
  'se cancela el segundo acuerdo'
);
set local role authenticated;
select set_config('request.jwt.claim.sub', 'f7111111-1111-4111-8111-111111111110', true);
select throws_ok(
  $$update public.sale_agreements set committed_date = '2026-12-30', reschedule_reason = 'Intento' where id = 'f7111111-1111-4111-8111-111111111502'$$,
  '42501', null, 'un acuerdo cerrado no se reprograma'
);

select * from finish();
rollback;
