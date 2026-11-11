create extension if not exists pgtap with schema extensions;

begin;
select plan(12);

insert into public.dealers (id, name, slug, status) values
  ('c8111111-1111-4111-8111-111111111111', 'Consignment Terms Dealer A', 'consignment-terms-dealer-a', 'active'),
  ('c8222222-2222-4222-8222-222222222222', 'Consignment Terms Dealer B', 'consignment-terms-dealer-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  'c8111111-1111-4111-8111-111111111110',
  'authenticated', 'authenticated', 'consignment-terms-sales@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Consignment Terms Seller"}', now(), now()
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'c8111111-1111-4111-8111-111111111111', role = 'sales'
where id = 'c8111111-1111-4111-8111-111111111110';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status, source, list_price, list_currency, purchase_price) values
  ('c8111111-1111-4111-8111-111111111301', 'c8111111-1111-4111-8111-111111111111', 'CT-001', 'CONSIGNTERMVIN0001', 'Toyota', 'Corolla', 'available', 'consignment', 1000000, 'DOP', null),
  ('c8111111-1111-4111-8111-111111111302', 'c8111111-1111-4111-8111-111111111111', 'CT-002', 'CONSIGNTERMVIN0002', 'Honda', 'Civic', 'available', 'consignment', 900000, 'DOP', null),
  ('c8111111-1111-4111-8111-111111111303', 'c8111111-1111-4111-8111-111111111111', 'CT-003', 'CONSIGNTERMVIN0003', 'Kia', 'Rio', 'available', 'consignment', 700000, 'DOP', null),
  ('c8222222-2222-4222-8222-222222222301', 'c8222222-2222-4222-8222-222222222222', 'CT-B01', 'CONSIGNTERMVINB001', 'Hyundai', 'Elantra', 'available', 'consignment', 800000, 'DOP', null);

-- Valores por defecto: solo propietario.
insert into public.consignments (id, dealer_id, vehicle_id, owner_name) values
  ('c8111111-1111-4111-8111-111111111401', 'c8111111-1111-4111-8111-111111111111', 'c8111111-1111-4111-8111-111111111301', 'Propietario A'),
  ('c8222222-2222-4222-8222-222222222401', 'c8222222-2222-4222-8222-222222222222', 'c8222222-2222-4222-8222-222222222301', 'Propietario B');

select is(
  (select received_at from public.consignments where id = 'c8111111-1111-4111-8111-111111111401'),
  current_date,
  'la fecha de recepción toma hoy por defecto'
);
select is(
  (select agreed_currency::text from public.consignments where id = 'c8111111-1111-4111-8111-111111111401'),
  'DOP',
  'la moneda toma DOP por defecto'
);

-- Restricciones.
select throws_ok(
  $$insert into public.consignments (dealer_id, vehicle_id, owner_name, agreed_amount)
    values ('c8111111-1111-4111-8111-111111111111', 'c8111111-1111-4111-8111-111111111302', 'X', -1)$$,
  '23514', null, 'el monto acordado no puede ser negativo'
);
select throws_ok(
  $$insert into public.consignments (dealer_id, vehicle_id, owner_name, list_price)
    values ('c8111111-1111-4111-8111-111111111111', 'c8111111-1111-4111-8111-111111111302', 'X', -1)$$,
  '23514', null, 'el precio de venta no puede ser negativo'
);
select throws_ok(
  $$insert into public.consignments (dealer_id, vehicle_id, owner_name, commission_rate)
    values ('c8111111-1111-4111-8111-111111111111', 'c8111111-1111-4111-8111-111111111302', 'X', 101)$$,
  '23514', null, 'la comisión no puede superar 100'
);
select throws_ok(
  $$insert into public.consignments (dealer_id, vehicle_id, owner_name, contract_ref)
    values ('c8111111-1111-4111-8111-111111111111', 'c8111111-1111-4111-8111-111111111302', 'X', repeat('x', 121))$$,
  '23514', null, 'la referencia del contrato no puede superar 120 caracteres'
);

-- Condiciones completas.
select lives_ok(
  $$insert into public.consignments (id, dealer_id, vehicle_id, owner_name, received_at, agreed_amount, agreed_currency, list_price, commission_rate, contract_ref)
    values ('c8111111-1111-4111-8111-111111111402', 'c8111111-1111-4111-8111-111111111111', 'c8111111-1111-4111-8111-111111111302', 'Propietario A2', '2026-11-05', 950000, 'USD', 1000000, 5, 'CON-0002')$$,
  'se registran las condiciones completas de la consignación'
);

-- Datos del tercero: no cambian la valoración de la unidad.
select is(
  (select list_price::text || '/' || coalesce(purchase_price::text, 'null') from public.vehicles where id = 'c8111111-1111-4111-8111-111111111302'),
  '900000.00/null',
  'el monto acordado no modifica el precio ni el costo del vehículo'
);

-- Permisos por dealer.
select set_config('request.jwt.claims', '{"role":"authenticated","sub":"c8111111-1111-4111-8111-111111111110"}', true);
select set_config('request.jwt.claim.sub', 'c8111111-1111-4111-8111-111111111110', true);
set local role authenticated;

select is(
  (select agreed_amount from public.consignments where id = 'c8111111-1111-4111-8111-111111111402'),
  950000.00::numeric,
  'el usuario del dealer consulta las condiciones de sus consignaciones'
);
select is(
  (select count(*)::int from public.consignments where dealer_id = 'c8222222-2222-4222-8222-222222222222'),
  0,
  'el usuario no ve consignaciones de otro dealer'
);
update public.consignments set agreed_amount = 1 where id = 'c8222222-2222-4222-8222-222222222401';
update public.consignments set agreed_amount = 960000 where id = 'c8111111-1111-4111-8111-111111111402';
select is(
  (select agreed_amount from public.consignments where id = 'c8111111-1111-4111-8111-111111111402'),
  960000.00::numeric,
  'el usuario edita las condiciones de su propia consignación'
);

reset role;
select is(
  (select agreed_amount from public.consignments where id = 'c8222222-2222-4222-8222-222222222401'),
  null::numeric,
  'el usuario no puede editar condiciones de otro dealer'
);

select * from finish();
rollback;
