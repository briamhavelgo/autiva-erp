create extension if not exists pgtap with schema extensions;

begin;
select plan(17);

-- D3: la tasa de una orden facturada no cambia; si la factura se anula y la orden se reabre, vuelve a ser editable.

insert into public.dealers (id, name, slug, status)
values ('d3d3d3d3-d3d3-4d3d-8d3d-100000000001', 'Tasa Congelada Dealer', 'tasa-congelada-dealer', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000',
  'd3d3d3d3-d3d3-4d3d-8d3d-100000000010',
  'authenticated', 'authenticated', 'tasa-congelada-manager@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Tasa Congelada Manager"}', now(), now()
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'd3d3d3d3-d3d3-4d3d-8d3d-100000000001', role = 'manager'
where id = 'd3d3d3d3-d3d3-4d3d-8d3d-100000000010';
select set_config('autiva.bypass_profile_trigger', 'false', true);

-- X: orden con factura. Y: orden antigua marcada como facturada, sin fecha ni fuente de tasa.
insert into public.sale_orders (id, dealer_id, order_no, status, sale_currency, exchange_rate, exchange_rate_date, exchange_rate_source) values
  ('d3d3d3d3-d3d3-4d3d-8d3d-100000000401', 'd3d3d3d3-d3d3-4d3d-8d3d-100000000001', 'OV-TF-X', 'draft', 'USD', 61.25, '2026-12-10', 'banco_central');
insert into public.sale_orders (id, dealer_id, order_no, status, sale_currency, exchange_rate) values
  ('d3d3d3d3-d3d3-4d3d-8d3d-100000000402', 'd3d3d3d3-d3d3-4d3d-8d3d-100000000001', 'OV-TF-Y', 'draft', 'USD', 60.5);

-- Sin factura la tasa se puede corregir.
select lives_ok(
  $$update public.sale_orders set exchange_rate = 62 where id = 'd3d3d3d3-d3d3-4d3d-8d3d-100000000401'$$,
  'una orden sin factura permite cambiar la tasa'
);
select is(
  (select exchange_rate from public.sale_orders where id = 'd3d3d3d3-d3d3-4d3d-8d3d-100000000401'),
  62::numeric,
  'la tasa corregida queda guardada'
);
select lives_ok(
  $$update public.sale_orders set exchange_rate_date = '2026-12-11', exchange_rate_source = 'manual'
    where id = 'd3d3d3d3-d3d3-4d3d-8d3d-100000000401'$$,
  'una orden sin factura permite cambiar la fecha y la fuente de la tasa'
);

-- Emisión simulada: la factura real nace del RPC protegido, que ya tiene su propia prueba.
insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name, order_id)
values ('d3d3d3d3-d3d3-4d3d-8d3d-100000000501', 'd3d3d3d3-d3d3-4d3d-8d3d-100000000001', 'INV-TF-X', 'B02', 'B0200000951', 'Cliente de tasa', 'd3d3d3d3-d3d3-4d3d-8d3d-100000000401');
set local session_replication_role = replica;
update public.sale_orders set status = 'invoiced'
where id in ('d3d3d3d3-d3d3-4d3d-8d3d-100000000401', 'd3d3d3d3-d3d3-4d3d-8d3d-100000000402');
set local session_replication_role = origin;

select throws_ok(
  $$update public.sale_orders set exchange_rate = 70 where id = 'd3d3d3d3-d3d3-4d3d-8d3d-100000000401'$$,
  '23514', 'La tasa de cambio de una orden facturada no se puede modificar. Anula la factura para corregirla.',
  'la tasa de una orden facturada no cambia'
);
select throws_ok(
  $$update public.sale_orders set exchange_rate_date = '2026-12-01' where id = 'd3d3d3d3-d3d3-4d3d-8d3d-100000000401'$$,
  '23514', 'La tasa de cambio de una orden facturada no se puede modificar. Anula la factura para corregirla.',
  'la fecha de la tasa de una orden facturada no cambia'
);
select throws_ok(
  $$update public.sale_orders set exchange_rate_source = 'banco_central' where id = 'd3d3d3d3-d3d3-4d3d-8d3d-100000000401'$$,
  '23514', 'La tasa de cambio de una orden facturada no se puede modificar. Anula la factura para corregirla.',
  'la fuente de la tasa de una orden facturada no cambia'
);
select throws_ok(
  $$update public.sale_orders set exchange_rate = null, exchange_rate_date = null, exchange_rate_source = null
    where id = 'd3d3d3d3-d3d3-4d3d-8d3d-100000000401'$$,
  '23514', 'La tasa de cambio de una orden facturada no se puede modificar. Anula la factura para corregirla.',
  'una orden facturada tampoco puede borrar su tasa'
);
select lives_ok(
  $$update public.sale_orders set exchange_rate = 62 where id = 'd3d3d3d3-d3d3-4d3d-8d3d-100000000401'$$,
  'reescribir el mismo valor de la tasa no es un cambio'
);
select lives_ok(
  $$update public.sale_orders set notes = 'Nota posterior a la factura' where id = 'd3d3d3d3-d3d3-4d3d-8d3d-100000000401'$$,
  'el resto de la orden facturada sigue siendo actualizable'
);
select is(
  (select exchange_rate from public.sale_orders where id = 'd3d3d3d3-d3d3-4d3d-8d3d-100000000401'),
  62::numeric,
  'los intentos rechazados no alteraron la tasa'
);

-- Orden antigua facturada sin fecha ni fuente: tampoco se completan después de facturar.
select throws_ok(
  $$update public.sale_orders set exchange_rate_date = '2026-12-01', exchange_rate_source = 'manual'
    where id = 'd3d3d3d3-d3d3-4d3d-8d3d-100000000402'$$,
  '23514', 'La tasa de cambio de una orden facturada no se puede modificar. Anula la factura para corregirla.',
  'una orden facturada sin factura visible también queda congelada por su estado'
);
select throws_ok(
  $$update public.sale_orders set exchange_rate = 61 where id = 'd3d3d3d3-d3d3-4d3d-8d3d-100000000402'$$,
  '23514', 'La tasa de cambio de una orden facturada no se puede modificar. Anula la factura para corregirla.',
  'la tasa de una orden facturada antigua no cambia'
);

-- Anulación por el flujo oficial: la factura queda anulada y la orden cancelada.
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select lives_ok(
  $$select public.cancel_invoice_transaction(
    'd3d3d3d3-d3d3-4d3d-8d3d-100000000001',
    'd3d3d3d3-d3d3-4d3d-8d3d-100000000501',
    'd3d3d3d3-d3d3-4d3d-8d3d-100000000010',
    4::smallint,
    'Cliente desistió de la compra'
  )$$,
  'se anula la factura de la orden'
);
reset role;
select set_config('request.jwt.claims', '', true);

select throws_ok(
  $$update public.sale_orders set exchange_rate = 70 where id = 'd3d3d3d3-d3d3-4d3d-8d3d-100000000402'$$,
  '23514', 'La tasa de cambio de una orden facturada no se puede modificar. Anula la factura para corregirla.',
  'la anulación de otra orden no libera la tasa de una orden facturada'
);

-- Orden cancelada con su factura anulada y reabierta como borrador: la tasa vuelve a ser editable.
update public.sale_orders set status = 'draft' where id = 'd3d3d3d3-d3d3-4d3d-8d3d-100000000401';
select lives_ok(
  $$update public.sale_orders set exchange_rate = 63, exchange_rate_date = '2026-12-12', exchange_rate_source = 'manual'
    where id = 'd3d3d3d3-d3d3-4d3d-8d3d-100000000401'$$,
  'con la factura anulada y la orden reabierta se puede corregir la tasa'
);
select is(
  (select exchange_rate from public.invoices where id = 'd3d3d3d3-d3d3-4d3d-8d3d-100000000501'),
  null::numeric,
  'la corrección de la orden no toca la factura anulada'
);

select ok(
  not has_function_privilege('authenticated', 'public.guard_sale_order_exchange_rate_frozen()', 'execute'),
  'la función del trigger no es ejecutable por usuarios autenticados'
);

select * from finish();
rollback;
