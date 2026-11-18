create extension if not exists pgtap with schema extensions;

begin;
select plan(49);

insert into public.dealers (
  id, name, slug, status, legal_name, issuer_document_type, issuer_document,
  address, phone, email, ecf_enabled
) values
  (
    'a9111111-1111-4111-8111-111111111111',
    'Permuta Dealer A',
    'permuta-dealer-a',
    'active',
    'Permuta Dealer A SRL',
    'rnc',
    '131000001',
    'Av. 27 de Febrero 100',
    '809-555-0101',
    'fiscal-a@permuta.test',
    false
  ),
  (
    'a9222222-2222-4222-8222-222222222222',
    'Permuta Dealer B',
    'permuta-dealer-b',
    'active',
    'Permuta Dealer B SRL',
    'rnc',
    '131000002',
    'Av. Kennedy 200',
    '809-555-0202',
    'fiscal-b@permuta.test',
    false
  );

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'a9111111-1111-4111-8111-111111111110', 'authenticated', 'authenticated', 'permuta-sales-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Permuta Sales A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a9111111-1111-4111-8111-111111111120', 'authenticated', 'authenticated', 'permuta-finance-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Permuta Finance A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a9111111-1111-4111-8111-111111111130', 'authenticated', 'authenticated', 'permuta-mechanic-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Permuta Mechanic A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'a9222222-2222-4222-8222-222222222210', 'authenticated', 'authenticated', 'permuta-sales-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Permuta Sales B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'a9111111-1111-4111-8111-111111111111', role = 'sales' where id = 'a9111111-1111-4111-8111-111111111110';
update public.profiles set dealer_id = 'a9111111-1111-4111-8111-111111111111', role = 'finance' where id = 'a9111111-1111-4111-8111-111111111120';
update public.profiles set dealer_id = 'a9111111-1111-4111-8111-111111111111', role = 'mechanic' where id = 'a9111111-1111-4111-8111-111111111130';
update public.profiles set dealer_id = 'a9222222-2222-4222-8222-222222222222', role = 'sales' where id = 'a9222222-2222-4222-8222-222222222210';
select set_config('autiva.bypass_profile_trigger', 'false', true);

create function pg_temp.create_active_sale_document_policy(
  p_policy_id uuid, p_dealer_id uuid, p_modality text, p_actor_profile_id uuid
) returns void language plpgsql as $function$
begin
  insert into public.sale_document_policies (id, dealer_id, modality, version)
  values (p_policy_id, p_dealer_id, p_modality, 1);
  insert into public.sale_document_policy_requirements (dealer_id, policy_id, stage, document_code)
  values
    (p_dealer_id, p_policy_id, 'before_confirm', 'test_confirm'),
    (p_dealer_id, p_policy_id, 'before_invoice', 'test_invoice'),
    (p_dealer_id, p_policy_id, 'before_delivery', 'test_delivery');
  perform public.approve_sale_document_policy(p_policy_id, p_actor_profile_id, 'Aprobador sintético de prueba', 'test://sale-trade-ins');
  perform public.activate_sale_document_policy(p_policy_id, p_actor_profile_id);
end;
$function$;

create function pg_temp.attach_test_sale_documents(p_dealer_id uuid, p_order_id uuid)
returns void language sql as $function$
  with inserted as (
    insert into public.documents (dealer_id, sale_order_id, name, sale_document_code, review_status, is_external_evidence)
    values
      (p_dealer_id, p_order_id, 'Synthetic test document', 'test_confirm', 'accepted', false),
      (p_dealer_id, p_order_id, 'Synthetic test document', 'test_invoice', 'accepted', false),
      (p_dealer_id, p_order_id, 'Synthetic test document', 'test_delivery', 'accepted', false),
      (p_dealer_id, p_order_id, 'Synthetic test evidence', 'evidencia_aprobacion_bancaria', 'accepted', true),
      (p_dealer_id, p_order_id, 'Synthetic test evidence', 'evidencia_comprobante_deposito', 'accepted', true)
    returning id, dealer_id, sale_order_id, sale_document_code
  )
  insert into public.sale_document_compliance (dealer_id, sale_order_id, document_code, status, review_status, signed_document_id)
  select dealer_id, sale_order_id, sale_document_code, 'accepted', 'accepted', id
  from inserted;
$function$;

select pg_temp.create_active_sale_document_policy(
  'a9111111-1111-4111-8111-111111111801', 'a9111111-1111-4111-8111-111111111111', 'bank_cash', 'a9111111-1111-4111-8111-111111111110'
);
select pg_temp.create_active_sale_document_policy(
  'a9111111-1111-4111-8111-111111111802', 'a9111111-1111-4111-8111-111111111111', 'bank_additional', 'a9111111-1111-4111-8111-111111111110'
);
select pg_temp.create_active_sale_document_policy(
  'a9111111-1111-4111-8111-111111111803', 'a9111111-1111-4111-8111-111111111111', 'bank', 'a9111111-1111-4111-8111-111111111110'
);

insert into public.ncf_sequences (dealer_id, ncf_type, prefix, current) values
  ('a9111111-1111-4111-8111-111111111111', 'B02', 'B02', 0);

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash) values
  ('a9111111-1111-4111-8111-111111111201', 'a9111111-1111-4111-8111-111111111111', 'Comprador Permuta', 'enc:00112345678', 'hash:00112345678'),
  ('a9111111-1111-4111-8111-111111111202', 'a9111111-1111-4111-8111-111111111111', 'Tercero Titular', 'enc:00198765432', 'hash:00198765432'),
  ('a9222222-2222-4222-8222-222222222201', 'a9222222-2222-4222-8222-222222222222', 'Cliente Dealer B', 'enc:00211111111', 'hash:00211111111');

insert into public.cash_boxes (id, dealer_id, name, currency, is_active, open_at, opening_balance) values
  ('a9111111-1111-4111-8111-111111111601', 'a9111111-1111-4111-8111-111111111111', 'Caja Principal', 'DOP', true, now(), 0);

insert into public.bank_accounts (id, dealer_id, name, account_type, account_no, currency, is_active) values
  ('a9111111-1111-4111-8111-111111111701', 'a9111111-1111-4111-8111-111111111111', 'Banco A DOP', 'checking', '1234', 'DOP', true);

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, year, status, source, list_price, list_currency) values
  ('a9111111-1111-4111-8111-111111111301', 'a9111111-1111-4111-8111-111111111111', 'PM-V01', 'PERMUTASOLDVIN001', 'Toyota', 'RAV4', 2024, 'available', 'purchase', 1180000, 'DOP'),
  ('a9111111-1111-4111-8111-111111111302', 'a9111111-1111-4111-8111-111111111111', 'PM-V02', 'PERMUTASOLDVIN002', 'Honda', 'CR-V', 2024, 'available', 'purchase', 1180000, 'DOP'),
  ('a9111111-1111-4111-8111-111111111303', 'a9111111-1111-4111-8111-111111111111', 'PM-V03', 'PERMUTASOLDVIN003', 'Hyundai', 'Tucson', 2024, 'available', 'purchase', 1000000, 'DOP'),
  ('a9111111-1111-4111-8111-111111111304', 'a9111111-1111-4111-8111-111111111111', 'PM-V04', 'PERMUTASOLDVIN004', 'Kia', 'Sportage', 2024, 'available', 'purchase', 900000, 'DOP'),
  ('a9111111-1111-4111-8111-111111111305', 'a9111111-1111-4111-8111-111111111111', 'PM-EX1', 'PERMUTAEXISTIN005', 'Nissan', 'Kicks', 2021, 'available', 'trade_in', 500000, 'DOP');

-- 1-6. Privilegios de RPC y tabla
select ok(
  not has_function_privilege('authenticated', 'public.register_sale_trade_in(uuid, uuid, uuid, jsonb)', 'execute'),
  'authenticated no ejecuta register_sale_trade_in'
);
select ok(
  not has_function_privilege('authenticated', 'public.void_sale_trade_in(uuid, uuid, uuid, text)', 'execute'),
  'authenticated no ejecuta void_sale_trade_in'
);
select ok(
  not has_function_privilege('service_role', 'public.internal_record_sale_trade_in(uuid, uuid, uuid, jsonb)', 'execute'),
  'internal_record_sale_trade_in no queda expuesta ni a service_role'
);
select ok(
  has_function_privilege('service_role', 'public.register_sale_trade_in(uuid, uuid, uuid, jsonb)', 'execute')
  and has_function_privilege('service_role', 'public.void_sale_trade_in(uuid, uuid, uuid, text)', 'execute'),
  'service_role sí ejecuta register_sale_trade_in y void_sale_trade_in'
);
select ok(
  not has_table_privilege('authenticated', 'public.sale_trade_ins', 'INSERT')
  and not has_table_privilege('authenticated', 'public.sale_trade_ins', 'UPDATE')
  and not has_table_privilege('authenticated', 'public.sale_trade_ins', 'DELETE'),
  'authenticated no tiene permisos de escritura directa sobre sale_trade_ins'
);

-- 6. Ejemplo 1: Venta al contado con permuta (total 1,180,000 = 780,000 banco + 400,000 permuta)
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

select lives_ok(
  $$select public.create_sale_order_with_initial_payment(
    'a9111111-1111-4111-8111-111111111111',
    'a9111111-1111-4111-8111-111111111110',
    jsonb_build_object(
      'order_no', 'OV-PERM-01',
      'customer_id', 'a9111111-1111-4111-8111-111111111201',
      'vehicle_id', 'a9111111-1111-4111-8111-111111111301',
      'sale_price', 1180000,
      'sale_currency', 'DOP',
      'subtotal', 1000000,
      'itbis', 180000,
      'total', 1180000,
      'down_payment', 780000,
      'trade_in_amount', 400000,
      'financed_amount', 0,
      'sale_type', 'cash',
      'payment_method', 'transferencia',
      'trade_in', jsonb_build_object(
        'mode', 'new',
        'new_vehicle', jsonb_build_object(
          'stock_no', 'TI-001',
          'vin', 'TRADEINREC0000001',
          'make', 'Mazda',
          'model', 'CX-5',
          'year', 2021,
          'color', 'Gris',
          'mileage', 38000
        ),
        'owner_id', 'a9111111-1111-4111-8111-111111111201',
        'acquisition_doc_ref', 'ACT-PERM-001',
        'agreed_value', 400000,
        'currency', 'DOP',
        'applied_amount', 400000,
        'received_at', current_date
      )
    ),
    'a9111111-1111-4111-8111-111111111801',
    'transfer',
    null,
    'a9111111-1111-4111-8111-111111111701'
  )$$,
  'se crea orden al contado con permuta nueva'
);
reset role;

select is(
  (select down_payment::text || '/' || trade_in_amount::text || '/' || financed_amount::text from public.sale_orders where order_no = 'OV-PERM-01'),
  '780000.00/400000.00/0.00',
  'orden al contado guarda inicial monetario 780k, permuta 400k y financiado 0'
);
select is(
  (select coalesce(sum(amount), 0)::numeric(14,2) from public.payments p join public.sale_orders o on o.id = p.sale_order_id where o.order_no = 'OV-PERM-01'),
  780000.00::numeric(14,2),
  'payments registra únicamente la diferencia monetaria de 780k (no simula efectivo por permuta)'
);
select is(
  (select coalesce(sum(amount), 0)::numeric(14,2) from public.transactions t join public.sale_orders o on o.id = t.sale_order_id where o.order_no = 'OV-PERM-01'),
  780000.00::numeric(14,2),
  'transactions registra únicamente el ingreso bancario de 780k'
);
select is(
  (select po.status::text || '/' || po.total::text || '/' || po.dealer_invoice_no || '/' || s.name
   from public.sale_trade_ins sti
   join public.sale_orders o on o.id = sti.sale_order_id
   join public.purchase_orders po on po.id = sti.purchase_order_id
   join public.suppliers s on s.id = po.supplier_id
   where o.order_no = 'OV-PERM-01'),
  'received/400000.00/ACT-PERM-001/Trade-in Clientes',
  'la permuta genera su orden de compra recibida con comprobante ACT-PERM-001'
);
select is(
  (select vc.source_type || '/' || vc.amount::text
   from public.sale_trade_ins sti
   join public.sale_orders o on o.id = sti.sale_order_id
   join public.vehicle_costs vc on vc.vehicle_id = sti.vehicle_id and vc.source_type = 'vehicle_purchase'
   where o.order_no = 'OV-PERM-01'),
  'vehicle_purchase/400000.00',
  'el vehículo recibido hereda costo base automático vehicle_purchase por 400k'
);
select is(
  (select v.status::text || '/' || v.source
   from public.sale_trade_ins sti
   join public.sale_orders o on o.id = sti.sale_order_id
   join public.vehicles v on v.id = sti.vehicle_id
   where o.order_no = 'OV-PERM-01'),
  'in_stock/trade_in',
  'la unidad recibida queda in_stock (source=trade_in) antes de facturar'
);

-- RLS: Dealer A sales/finance leen; mechanic y Dealer B no leen
select set_config('request.jwt.claims', '{"sub":"a9111111-1111-4111-8111-111111111110","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.sale_trade_ins), 1, 'sales del mismo dealer lee sus permutas');
reset role;

select set_config('request.jwt.claims', '{"sub":"a9111111-1111-4111-8111-111111111120","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.sale_trade_ins), 1, 'finance del mismo dealer lee sus permutas');
reset role;

select set_config('request.jwt.claims', '{"sub":"a9111111-1111-4111-8111-111111111130","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.sale_trade_ins), 0, 'mechanic no lee registros de sale_trade_ins');
reset role;

select set_config('request.jwt.claims', '{"sub":"a9222222-2222-4222-8222-222222222210","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.sale_trade_ins), 0, 'sales de otro dealer está aislado por RLS');
reset role;

-- 16. Ejemplo 3: Financiado Banco (780k) + Dealer (150k) + Permuta USD ($4,000 * 62.50 = 250k) con inicial monetario 0 y titular tercero autorizado
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

select lives_ok(
  $$select public.create_sale_order_with_initial_payment(
    'a9111111-1111-4111-8111-111111111111',
    'a9111111-1111-4111-8111-111111111110',
    jsonb_build_object(
      'order_no', 'OV-PERM-02',
      'customer_id', 'a9111111-1111-4111-8111-111111111201',
      'vehicle_id', 'a9111111-1111-4111-8111-111111111302',
      'sale_price', 1180000,
      'sale_currency', 'DOP',
      'subtotal', 1000000,
      'itbis', 180000,
      'total', 1180000,
      'down_payment', 0,
      'trade_in_amount', 250000,
      'financed_amount', 930000,
      'dealer_financed_amount', 150000,
      'dealer_term_months', 12,
      'dealer_interest_rate', 18,
      'term_months', 48,
      'interest_rate', 12,
      'sale_type', 'financed',
      'due_date', (current_date + 30)::text,
      'payment_method', 'financiamiento',
      'trade_in', jsonb_build_object(
        'mode', 'existing',
        'vehicle_id', 'a9111111-1111-4111-8111-111111111305',
        'owner_id', 'a9111111-1111-4111-8111-111111111202',
        'owner_authorization_ref', 'AUT-PERM-008',
        'acquisition_doc_ref', 'ACT-PERM-002',
        'agreed_value', 4000,
        'currency', 'USD',
        'exchange_rate', 62.5,
        'applied_amount', 250000,
        'received_at', current_date
      )
    ),
    null, null, null, null
  )$$,
  'se crea orden financiada banco + dealer + permuta USD con titular tercero y cero efectivo'
);
reset role;

select is(
  (select count(*)::int from public.payments p join public.sale_orders o on o.id = p.sale_order_id where o.order_no = 'OV-PERM-02'),
  0,
  'orden financiada cubierta 100% de inicial por permuta no exige ni crea pagos monetarios'
);
select is(
  (select sti.currency::text || '/' || sti.agreed_value::text || '/' || sti.applied_amount::text || '/' || sti.owner_authorization_ref
   from public.sale_trade_ins sti
   join public.sale_orders o on o.id = sti.sale_order_id
   where o.order_no = 'OV-PERM-02'),
  'USD/4000.00/250000.00/AUT-PERM-008',
  'conversión USD -> DOP y autorización de titular tercero quedan persistidas'
);

-- 19-20. Facturar OV-PERM-01 y OV-PERM-02: crea 2 CxC independientes y libera vehículos recibidos a available
select pg_temp.attach_test_sale_documents('a9111111-1111-4111-8111-111111111111', (select id from public.sale_orders where order_no = 'OV-PERM-01'));
select pg_temp.attach_test_sale_documents('a9111111-1111-4111-8111-111111111111', (select id from public.sale_orders where order_no = 'OV-PERM-02'));
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
select lives_ok(
  $$select public.emit_invoice_transaction(
    (select id from public.sale_orders where order_no = 'OV-PERM-01'),
    'a9111111-1111-4111-8111-111111111111',
    jsonb_build_object(
      'ncf_type', 'B02',
      'lines', jsonb_build_array(
        jsonb_build_object('description', 'Toyota RAV4 2024', 'qty', 1, 'unit_price', 1000000, 'amount', 1000000, 'itbis', 180000, 'itbis_rate', 0.18, 'is_exempt', false)
      ),
      'has_financing', false,
      'has_dealer_financing', false,
      'has_commission', false
    )
  )$$,
  'factura orden al contado con permuta'
);
select lives_ok(
  $$select public.emit_invoice_transaction(
    (select id from public.sale_orders where order_no = 'OV-PERM-02'),
    'a9111111-1111-4111-8111-111111111111',
    jsonb_build_object(
      'ncf_type', 'B02',
      'lines', jsonb_build_array(
        jsonb_build_object('description', 'Honda CR-V 2024', 'qty', 1, 'unit_price', 1000000, 'amount', 1000000, 'itbis', 180000, 'itbis_rate', 0.18, 'is_exempt', false)
      ),
      'has_financing', true,
      'financing', jsonb_build_object(
        'description', 'Banco Popular 48m',
        'principal', 780000,
        'interest', 205938.72,
        'total', 985938.72,
        'months', 1,
        'start_date', current_date::text,
        'next_due_date', (current_date + 30)::text
      ),
      'amortizations', jsonb_build_array(
        jsonb_build_object('due_date', (current_date + 30)::text, 'amount', 985938.72)
      ),
      'has_dealer_financing', true,
      'dealer_financing', jsonb_build_object(
        'description', 'Financiamiento directo dealer 12m',
        'principal', 150000,
        'interest', 15024,
        'total', 165024,
        'months', 1,
        'start_date', current_date::text,
        'next_due_date', (current_date + 30)::text
      ),
      'dealer_amortizations', jsonb_build_array(
        jsonb_build_object('due_date', (current_date + 30)::text, 'amount', 165024)
      ),
      'has_commission', false
    )
  )$$,
  'factura orden financiada banco + dealer + permuta'
);
reset role;

select is(
  (select count(*)::int || '/' || sum(principal)::numeric(14,2)::text
   from public.receivables r
   join public.sale_orders o on o.id = r.sale_order_id
   where o.order_no = 'OV-PERM-02'),
  '2/930000.00',
  'facturación crea 2 CxC independientes (780k banco + 150k dealer = 930k)'
);
select is(
  (select v.status::text from public.vehicles v where v.vin = 'TRADEINREC0000001'),
  'available',
  'tras facturar OV-PERM-01 el vehículo recibido pasa automáticamente a available para reventa'
);
select is(
  (select v.status::text from public.vehicles v where v.id = 'a9111111-1111-4111-8111-111111111305'),
  'available',
  'tras facturar OV-PERM-02 la unidad existente recibida también pasa a available'
);
select is(
  (select i.payment_method from public.invoices i join public.sale_orders o on o.id = i.order_id where o.order_no = 'OV-PERM-01'),
  'transferencia',
  'factura conserva el método de pago de la diferencia monetaria'
);

-- 26-27. Inmutabilidad de sale_trade_ins
select set_config('request.jwt.claims', '', true);
select throws_ok(
  $$update public.sale_trade_ins set agreed_value = 1 where acquisition_doc_ref = 'ACT-PERM-001'$$,
  '42501', 'Los datos de la permuta no se pueden modificar',
  'no se editan los datos valorados de sale_trade_ins'
);
select throws_ok(
  $$delete from public.sale_trade_ins where acquisition_doc_ref = 'ACT-PERM-001'$$,
  '42501', 'Las permutas no se eliminan; se anulan',
  'sale_trade_ins no se elimina directamente'
);

-- 27-35. Rechazos de validación e integridad
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

select throws_ok(
  $$select public.create_sale_order_with_initial_payment(
    'a9111111-1111-4111-8111-111111111111', 'a9111111-1111-4111-8111-111111111110',
    jsonb_build_object(
      'order_no', 'OV-PERM-BAD1',
      'customer_id', 'a9111111-1111-4111-8111-111111111201',
      'vehicle_id', 'a9111111-1111-4111-8111-111111111303',
      'sale_price', 1000000, 'sale_currency', 'DOP', 'total', 1000000,
      'down_payment', 0, 'trade_in_amount', 200000, 'financed_amount', 800000,
      'sale_type', 'financed',
      'trade_in', jsonb_build_object(
        'mode', 'new',
        'new_vehicle', jsonb_build_object('stock_no', 'TI-B1', 'vin', 'BADTRADEINVIN0001', 'make', 'Kia', 'model', 'Rio'),
        'owner_id', 'a9111111-1111-4111-8111-111111111202',
        'acquisition_doc_ref', 'ACT-BAD-01',
        'agreed_value', 200000, 'currency', 'DOP', 'received_at', current_date
      )
    ),
    null, null, null, null
  )$$,
  '23514', null,
  'rechaza titular distinto del comprador sin referencia de autorización'
);

select throws_ok(
  $$select public.create_sale_order_with_initial_payment(
    'a9111111-1111-4111-8111-111111111111', 'a9111111-1111-4111-8111-111111111110',
    jsonb_build_object(
      'order_no', 'OV-PERM-BAD2',
      'customer_id', 'a9111111-1111-4111-8111-111111111201',
      'vehicle_id', 'a9111111-1111-4111-8111-111111111303',
      'sale_price', 1000000, 'sale_currency', 'DOP', 'total', 1000000,
      'down_payment', 0, 'trade_in_amount', 1200000, 'financed_amount', 0,
      'sale_type', 'cash',
      'trade_in', jsonb_build_object(
        'mode', 'new',
        'new_vehicle', jsonb_build_object('stock_no', 'TI-B2', 'vin', 'BADTRADEINVIN0002', 'make', 'Kia', 'model', 'Rio'),
        'owner_id', 'a9111111-1111-4111-8111-111111111201',
        'acquisition_doc_ref', 'ACT-BAD-02',
        'agreed_value', 1200000, 'currency', 'DOP', 'received_at', current_date
      )
    ),
    null, null, null, null
  )$$,
  '22023', null,
  'rechaza permuta superior al total de la venta (sin saldo a favor)'
);

select throws_ok(
  $$select public.create_sale_order_with_initial_payment(
    'a9111111-1111-4111-8111-111111111111', 'a9111111-1111-4111-8111-111111111110',
    jsonb_build_object(
      'order_no', 'OV-PERM-BAD3',
      'customer_id', 'a9111111-1111-4111-8111-111111111201',
      'vehicle_id', 'a9111111-1111-4111-8111-111111111303',
      'sale_price', 1000000, 'sale_currency', 'DOP', 'total', 1000000,
      'down_payment', 300000, 'trade_in_amount', 400000, 'financed_amount', 300000,
      'dealer_financed_amount', 350000,
      'sale_type', 'financed',
      'trade_in', jsonb_build_object(
        'mode', 'new',
        'new_vehicle', jsonb_build_object('stock_no', 'TI-B3', 'vin', 'BADTRADEINVIN0003', 'make', 'Kia', 'model', 'Rio'),
        'owner_id', 'a9111111-1111-4111-8111-111111111201',
        'acquisition_doc_ref', 'ACT-BAD-03',
        'agreed_value', 400000, 'currency', 'DOP', 'received_at', current_date
      )
    ),
    'a9111111-1111-4111-8111-111111111802', 'cash', 'a9111111-1111-4111-8111-111111111601', null
  )$$,
  '22023', null,
  'rechaza sobreasignación de inicial + permuta + financiamiento dealer > total'
);

select throws_ok(
  $$select public.create_sale_order_with_initial_payment(
    'a9111111-1111-4111-8111-111111111111', 'a9111111-1111-4111-8111-111111111110',
    jsonb_build_object(
      'order_no', 'OV-PERM-BAD4',
      'customer_id', 'a9111111-1111-4111-8111-111111111201',
      'vehicle_id', 'a9111111-1111-4111-8111-111111111305',
      'sale_price', 500000, 'sale_currency', 'DOP', 'total', 500000,
      'down_payment', 0, 'trade_in_amount', 200000, 'financed_amount', 300000,
      'sale_type', 'financed',
      'trade_in', jsonb_build_object(
        'mode', 'existing',
        'vehicle_id', 'a9111111-1111-4111-8111-111111111305',
        'owner_id', 'a9111111-1111-4111-8111-111111111201',
        'acquisition_doc_ref', 'ACT-BAD-04',
        'agreed_value', 200000, 'currency', 'DOP', 'received_at', current_date
      )
    ),
    null, null, null, null
  )$$,
  '23514', 'El vehículo recibido en permuta no puede ser el mismo vehículo vendido',
  'rechaza usar la misma unidad vendida como permuta'
);

select throws_ok(
  $$select public.create_sale_order_with_initial_payment(
    'a9111111-1111-4111-8111-111111111111', 'a9111111-1111-4111-8111-111111111110',
    jsonb_build_object(
      'order_no', 'OV-PERM-BAD5',
      'customer_id', 'a9111111-1111-4111-8111-111111111201',
      'vehicle_id', 'a9111111-1111-4111-8111-111111111303',
      'sale_price', 1000000, 'sale_currency', 'DOP', 'total', 1000000,
      'down_payment', 0, 'trade_in_amount', 200000, 'financed_amount', 800000,
      'sale_type', 'financed',
      'trade_in', jsonb_build_object(
        'mode', 'existing',
        'vehicle_id', 'a9111111-1111-4111-8111-111111111305',
        'owner_id', 'a9111111-1111-4111-8111-111111111201',
        'acquisition_doc_ref', 'ACT-BAD-05',
        'agreed_value', 200000, 'currency', 'DOP', 'received_at', current_date
      )
    ),
    null, null, null, null
  )$$,
  '23505', 'La unidad recibida ya está vinculada a otra permuta activa',
  'rechaza duplicar permuta activa sobre la misma unidad recibida'
);

select throws_ok(
  $$select public.create_sale_order_with_initial_payment(
    'a9111111-1111-4111-8111-111111111111', 'a9111111-1111-4111-8111-111111111110',
    jsonb_build_object(
      'order_no', 'OV-PERM-BAD6',
      'customer_id', 'a9111111-1111-4111-8111-111111111201',
      'vehicle_id', 'a9111111-1111-4111-8111-111111111303',
      'sale_price', 1000000, 'sale_currency', 'DOP', 'total', 1000000,
      'down_payment', 0, 'trade_in_amount', 200000, 'financed_amount', 800000,
      'sale_type', 'financed',
      'trade_in', jsonb_build_object(
        'mode', 'new',
        'new_vehicle', jsonb_build_object('stock_no', 'TI-B6', 'vin', 'BADTRADEINVIN0006', 'make', 'Kia', 'model', 'Rio'),
        'owner_id', 'a9222222-2222-4222-8222-222222222201',
        'owner_authorization_ref', 'AUT-CROSS-DEALER',
        'acquisition_doc_ref', 'ACT-BAD-06',
        'agreed_value', 200000, 'currency', 'DOP', 'received_at', current_date
      )
    ),
    null, null, null, null
  )$$,
  'P0002', 'El titular del vehículo recibido no pertenece a este concesionario',
  'rechaza titular perteneciente a otro dealer'
);

-- 33-38. Flujo OV-PERM-03: crear orden financiada sin permuta -> registrar permuta -> verificar saldo -> anular permuta -> verificar devolución y reversa
select lives_ok(
  $$select public.create_sale_order_with_initial_payment(
    'a9111111-1111-4111-8111-111111111111', 'a9111111-1111-4111-8111-111111111110',
    jsonb_build_object(
      'order_no', 'OV-PERM-03',
      'customer_id', 'a9111111-1111-4111-8111-111111111201',
      'vehicle_id', 'a9111111-1111-4111-8111-111111111303',
      'sale_price', 1000000, 'sale_currency', 'DOP', 'total', 1000000,
      'down_payment', 100000, 'trade_in_amount', 0, 'financed_amount', 900000,
      'dealer_financed_amount', 200000, 'dealer_term_months', 12,
      'sale_type', 'financed'
    ),
    'a9111111-1111-4111-8111-111111111803', 'cash', 'a9111111-1111-4111-8111-111111111601', null
  )$$,
  'se crea orden financiada con cobro inicial en caja 100k'
);

select lives_ok(
  $$select public.register_sale_trade_in(
    'a9111111-1111-4111-8111-111111111111',
    'a9111111-1111-4111-8111-111111111110',
    (select id from public.sale_orders where order_no = 'OV-PERM-03'),
    jsonb_build_object(
      'mode', 'new',
      'new_vehicle', jsonb_build_object('stock_no', 'TI-003', 'vin', 'TRADEINREC0000003', 'make', 'Toyota', 'model', 'Yaris', 'year', 2020),
      'owner_id', 'a9111111-1111-4111-8111-111111111201',
      'acquisition_doc_ref', 'ACT-PERM-003',
      'agreed_value', 300000,
      'currency', 'DOP',
      'received_at', current_date
    )
  )$$,
  'register_sale_trade_in vincula permuta de 300k a orden abierta'
);

select throws_ok(
  $$select public.register_sale_trade_in(
    'a9111111-1111-4111-8111-111111111111',
    'a9111111-1111-4111-8111-111111111110',
    (select id from public.sale_orders where order_no = 'OV-PERM-03'),
    jsonb_build_object(
      'mode', 'new',
      'new_vehicle', jsonb_build_object('stock_no', 'TI-DUP', 'vin', 'TRADEINREC0000999', 'make', 'Kia', 'model', 'Picanto'),
      'owner_id', 'a9111111-1111-4111-8111-111111111201',
      'acquisition_doc_ref', 'ACT-DUP-003',
      'agreed_value', 100000, 'currency', 'DOP', 'received_at', current_date
    )
  )$$,
  '23505', 'La orden ya tiene una permuta activa',
  'rechaza registrar una segunda permuta activa en la misma orden'
);

select throws_ok(
  $$update public.sale_orders
    set vehicle_id = (select id from public.vehicles where vin = 'TRADEINREC0000003')
    where order_no = 'OV-PERM-03'$$,
  '23514', 'El vehículo recibido en permuta no puede ser el mismo vehículo vendido',
  'trigger impide cambiar el vehículo vendido para igualar la permuta'
);
reset role;

select is(
  (select down_payment::text || '/' || trade_in_amount::text || '/' || financed_amount::text from public.sale_orders where order_no = 'OV-PERM-03'),
  '100000.00/300000.00/600000.00',
  'register_sale_trade_in ajusta trade_in_amount=300k y financed_amount=600k conservando cobro 100k'
);

set local role service_role;
select lives_ok(
  $$select public.void_sale_trade_in(
    'a9111111-1111-4111-8111-111111111111',
    'a9111111-1111-4111-8111-111111111110',
    (select id from public.sale_orders where order_no = 'OV-PERM-03'),
    'Cliente desistió de entregar vehículo en permuta'
  )$$,
  'void_sale_trade_in anula la permuta antes de facturar'
);
reset role;

select is(
  (select trade_in_amount::text || '/' || financed_amount::text from public.sale_orders where order_no = 'OV-PERM-03'),
  '0.00/900000.00',
  'tras anular permuta en orden financiada, financed_amount vuelve a 900k y cobro inicial intacto'
);
select is(
  (select sti.status || '/' || po.status::text || '/' || v.status::text
   from public.sale_trade_ins sti
   join public.purchase_orders po on po.id = sti.purchase_order_id
   join public.vehicles v on v.id = sti.vehicle_id
   join public.sale_orders o on o.id = sti.sale_order_id
   where o.order_no = 'OV-PERM-03' and sti.acquisition_doc_ref = 'ACT-PERM-003'),
  'void/cancelled/returned',
  'void_sale_trade_in marca permuta void, PO cancelled y vehículo recibido returned'
);
select is(
  (select count(*)::int from public.vehicle_costs vc join public.vehicles v on v.id = vc.vehicle_id where v.vin = 'TRADEINREC0000003' and vc.source_type = 'vehicle_purchase'),
  0,
  'void_sale_trade_in elimina el costo base automático vehicle_purchase'
);
select is(
  (select p.record_status from public.payments p join public.sale_orders o on o.id = p.sale_order_id where o.order_no = 'OV-PERM-03'),
  'active',
  'el cobro inicial en efectivo (100k) sigue active al anular solo la permuta'
);

-- 42-47. Bloqueo por operación de taller en unidad recibida + cancel_sale_order_with_initial_payment limpia todo
set local role service_role;
select lives_ok(
  $$select public.create_sale_order_with_initial_payment(
    'a9111111-1111-4111-8111-111111111111', 'a9111111-1111-4111-8111-111111111110',
    jsonb_build_object(
      'order_no', 'OV-PERM-04',
      'customer_id', 'a9111111-1111-4111-8111-111111111201',
      'vehicle_id', 'a9111111-1111-4111-8111-111111111304',
      'sale_price', 900000, 'sale_currency', 'DOP', 'total', 900000,
      'down_payment', 200000, 'trade_in_amount', 300000, 'financed_amount', 400000,
      'sale_type', 'financed',
      'trade_in', jsonb_build_object(
        'mode', 'new',
        'new_vehicle', jsonb_build_object('stock_no', 'TI-004', 'vin', 'TRADEINREC0000004', 'make', 'Suzuki', 'model', 'Vitara', 'year', 2019),
        'owner_id', 'a9111111-1111-4111-8111-111111111201',
        'acquisition_doc_ref', 'ACT-PERM-004',
        'agreed_value', 300000, 'currency', 'DOP', 'received_at', current_date
      )
    ),
    'a9111111-1111-4111-8111-111111111804', 'cash', 'a9111111-1111-4111-8111-111111111601', null
  )$$,
  'se crea orden OV-PERM-04 con inicial 200k y permuta 300k'
);
reset role;

insert into public.repair_orders (id, dealer_id, vehicle_id, ro_no, status) values
  ('a9111111-1111-4111-8111-111111111901', 'a9111111-1111-4111-8111-111111111111', (select id from public.vehicles where vin = 'TRADEINREC0000004'), 'RO-PERM-01', 'received');

set local role service_role;
select throws_ok(
  $$select public.cancel_sale_order_with_initial_payment(
    'a9111111-1111-4111-8111-111111111111',
    'a9111111-1111-4111-8111-111111111110',
    (select id from public.sale_orders where order_no = 'OV-PERM-04')
  )$$,
  '23514', 'No puedes cancelar la orden porque la unidad recibida en permuta tiene una orden de taller activa',
  'bloquea cancelar orden si la unidad recibida tiene orden de taller activa'
);
reset role;

update public.repair_orders set status = 'cancelled' where id = 'a9111111-1111-4111-8111-111111111901';

set local role service_role;
select lives_ok(
  $$select public.cancel_sale_order_with_initial_payment(
    'a9111111-1111-4111-8111-111111111111',
    'a9111111-1111-4111-8111-111111111110',
    (select id from public.sale_orders where order_no = 'OV-PERM-04')
  )$$,
  'cancel_sale_order_with_initial_payment cancela orden cuando no hay bloqueos'
);
reset role;

select is(
  (select o.status::text || '/' || o.trade_in_amount::text || '/' || p.record_status || '/' || t.record_status
   from public.sale_orders o
   join public.payments p on p.sale_order_id = o.id
   join public.transactions t on t.sale_order_id = o.id
   where o.order_no = 'OV-PERM-04'),
  'cancelled/0.00/voided/voided',
  'cancelación anula orden, trade_in_amount=0, pago y movimiento monetario'
);
select is(
  (select sti.status || '/' || po.status::text || '/' || rcv.status::text || '/' || soldv.status::text
   from public.sale_trade_ins sti
   join public.purchase_orders po on po.id = sti.purchase_order_id
   join public.vehicles rcv on rcv.id = sti.vehicle_id
   join public.sale_orders o on o.id = sti.sale_order_id
   join public.vehicles soldv on soldv.id = o.vehicle_id
   where o.order_no = 'OV-PERM-04'),
  'void/cancelled/returned/available',
  'cancelación anula permuta, cancela PO, marca recibido returned y libera vendido available'
);
select is(
  (select count(*)::int from public.vehicle_costs vc join public.vehicles v on v.id = vc.vehicle_id where v.vin = 'TRADEINREC0000004' and vc.source_type = 'vehicle_purchase'),
  0,
  'cancelación elimina costo base automático vehicle_purchase de la unidad recibida'
);

select * from finish();
rollback;
