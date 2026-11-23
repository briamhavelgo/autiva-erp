create extension if not exists pgtap with schema extensions;

begin;
select plan(10);

insert into public.dealers (
  id, name, slug, status, legal_name, issuer_document_type, issuer_document, address, phone, email
) values (
  'cccccccc-cccc-4ccc-8ccc-000000000001', 'Split test', 'split-test', 'active',
  'Split Test SRL', 'rnc', '132000005', 'Av. Test #1', '8095550000', 'split@example.test'
);

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'cccccccc-cccc-4ccc-8ccc-000000000030', 'authenticated', 'authenticated', 'split-approver@example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Synthetic Test Approver"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'cccccccc-cccc-4ccc-8ccc-000000000001', role = 'admin'
where id = 'cccccccc-cccc-4ccc-8ccc-000000000030';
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
  perform public.approve_sale_document_policy(p_policy_id, p_actor_profile_id, 'Aprobador sintético de prueba', 'test://sales-financing-split');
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
      (p_dealer_id, p_order_id, 'Synthetic bank approval', 'evidencia_aprobacion_bancaria', 'accepted', true),
      (p_dealer_id, p_order_id, 'Synthetic deposit receipt', 'evidencia_comprobante_deposito', 'accepted', true)
    returning id, dealer_id, sale_order_id, sale_document_code
  )
  insert into public.sale_document_compliance (dealer_id, sale_order_id, document_code, status, review_status, signed_document_id)
  select dealer_id, sale_order_id, sale_document_code, 'accepted', 'accepted', id from inserted;
$function$;

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash)
values ('cccccccc-cccc-4ccc-8ccc-000000000002', 'cccccccc-cccc-4ccc-8ccc-000000000001', 'Cliente Split', 'enc-doc', 'hash-doc');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status)
values
  ('cccccccc-cccc-4ccc-8ccc-000000000003', 'cccccccc-cccc-4ccc-8ccc-000000000001', 'SPLIT-1', 'SPLITTESTVIN00001', 'Toyota', 'Corolla', 'reserved'),
  ('cccccccc-cccc-4ccc-8ccc-000000000011', 'cccccccc-cccc-4ccc-8ccc-000000000001', 'SPLIT-2', 'SPLITTESTVIN00002', 'Toyota', 'Corolla', 'reserved'),
  ('cccccccc-cccc-4ccc-8ccc-000000000021', 'cccccccc-cccc-4ccc-8ccc-000000000001', 'SPLIT-3', 'SPLITTESTVIN00003', 'Toyota', 'Corolla', 'reserved');

insert into public.ncf_sequences (dealer_id, ncf_type, prefix, current)
values ('cccccccc-cccc-4ccc-8ccc-000000000001', 'B02', 'B02', 0);

insert into public.sale_orders (
  id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency,
  down_payment, financed_amount, dealer_financed_amount, term_months, interest_rate,
  dealer_term_months, dealer_interest_rate, sale_date, due_date, sale_type, ncf_type,
  payment_method, subtotal, itbis, total
) values
  ('cccccccc-cccc-4ccc-8ccc-000000000004', 'cccccccc-cccc-4ccc-8ccc-000000000001', 'OV-SPLIT-1',
   'cccccccc-cccc-4ccc-8ccc-000000000002', 'cccccccc-cccc-4ccc-8ccc-000000000003', 'confirmed',
   100000, 'DOP', 20000, 80000, 30000, 12, 12, 6, 0, '2026-10-01', '2026-11-01', 'financed', 'B02',
   'financiamiento', 100000, 0, 100000),
  ('cccccccc-cccc-4ccc-8ccc-000000000012', 'cccccccc-cccc-4ccc-8ccc-000000000001', 'OV-SPLIT-2',
   'cccccccc-cccc-4ccc-8ccc-000000000002', 'cccccccc-cccc-4ccc-8ccc-000000000011', 'confirmed',
   100000, 'DOP', 20000, 80000, 90000, 12, 12, 6, 0, '2026-10-01', '2026-11-01', 'financed', 'B02',
   'financiamiento', 100000, 0, 100000),
  ('cccccccc-cccc-4ccc-8ccc-000000000022', 'cccccccc-cccc-4ccc-8ccc-000000000001', 'OV-SPLIT-3',
   'cccccccc-cccc-4ccc-8ccc-000000000002', 'cccccccc-cccc-4ccc-8ccc-000000000021', 'confirmed',
   100000, 'DOP', 50000, 50000, 0, 12, 12, 0, 0, '2026-10-01', '2026-11-01', 'financed', 'B02',
   'financiamiento', 100000, 0, 100000);

select pg_temp.create_active_sale_document_policy(
  'cccccccc-cccc-4ccc-8ccc-000000000031', 'cccccccc-cccc-4ccc-8ccc-000000000001', 'bank', 'cccccccc-cccc-4ccc-8ccc-000000000030'
);
select pg_temp.create_active_sale_document_policy(
  'cccccccc-cccc-4ccc-8ccc-000000000032', 'cccccccc-cccc-4ccc-8ccc-000000000001', 'bank_additional', 'cccccccc-cccc-4ccc-8ccc-000000000030'
);
select pg_temp.attach_test_sale_documents('cccccccc-cccc-4ccc-8ccc-000000000001', 'cccccccc-cccc-4ccc-8ccc-000000000004');
select pg_temp.attach_test_sale_documents('cccccccc-cccc-4ccc-8ccc-000000000001', 'cccccccc-cccc-4ccc-8ccc-000000000012');
select pg_temp.attach_test_sale_documents('cccccccc-cccc-4ccc-8ccc-000000000001', 'cccccccc-cccc-4ccc-8ccc-000000000022');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select is(
  (public.emit_invoice_transaction(
    'cccccccc-cccc-4ccc-8ccc-000000000004',
    'cccccccc-cccc-4ccc-8ccc-000000000001',
    jsonb_build_object(
      'customer_name', 'Cliente Split',
      'ncf_type', 'B02',
      'lines', jsonb_build_array(jsonb_build_object(
        'description', 'Vehículo Toyota Corolla 2026',
        'qty', 1, 'unit_price', 100000, 'amount', 100000,
        'itbis', 0, 'itbis_rate', 0, 'is_exempt', false
      )),
      'has_financing', true,
      'financing', jsonb_build_object(
        'description', 'Financiamiento bancario OV-SPLIT-1 — Banco Test',
        'principal', 50000, 'interest', 3000, 'total', 53000, 'months', 12,
        'start_date', '2026-10-01', 'next_due_date', '2026-11-01'
      ),
      'amortizations', (
        select jsonb_agg(jsonb_build_object('due_date', '2026-11-01', 'amount', 4416.67))
        from generate_series(1, 12)
      ),
      'has_dealer_financing', true,
      'dealer_financing', jsonb_build_object(
        'description', 'Financiamiento directo OV-SPLIT-1',
        'principal', 30000, 'interest', 0, 'total', 30000, 'months', 6,
        'start_date', '2026-10-01', 'next_due_date', '2026-11-01'
      ),
      'dealer_amortizations', (
        select jsonb_agg(jsonb_build_object('due_date', '2026-11-01', 'amount', 5000))
        from generate_series(1, 6)
      )
    )
  )->>'ncf'),
  'B0200000001',
  'emission returns the NCF'
);

select is(
  (select count(*) from public.receivables where sale_order_id = 'cccccccc-cccc-4ccc-8ccc-000000000004'),
  2::bigint,
  'split financing creates two receivables'
);
select is(
  (select principal from public.receivables where sale_order_id = 'cccccccc-cccc-4ccc-8ccc-000000000004' and description like 'Financiamiento bancario%'),
  50000::numeric,
  'bank receivable keeps the bank principal'
);
select is(
  (select principal from public.receivables where sale_order_id = 'cccccccc-cccc-4ccc-8ccc-000000000004' and description like 'Financiamiento directo%'),
  30000::numeric,
  'dealer receivable keeps the dealer principal'
);
select is(
  (select count(*) from public.amortizations a join public.receivables r on r.id = a.receivable_id
   where r.sale_order_id = 'cccccccc-cccc-4ccc-8ccc-000000000004' and r.description like 'Financiamiento bancario%'),
  12::bigint,
  'bank portion has its own amortizations'
);
select is(
  (select count(*) from public.amortizations a join public.receivables r on r.id = a.receivable_id
   where r.sale_order_id = 'cccccccc-cccc-4ccc-8ccc-000000000004' and r.description like 'Financiamiento directo%'),
  6::bigint,
  'dealer portion has its own amortizations'
);
select is(
  (select status from public.vehicles where id = 'cccccccc-cccc-4ccc-8ccc-000000000003'),
  'sold',
  'vehicle is marked sold'
);
select throws_ok(
  $$select public.emit_invoice_transaction(
    'cccccccc-cccc-4ccc-8ccc-000000000012',
    'cccccccc-cccc-4ccc-8ccc-000000000001',
    '{"ncf_type":"B02","lines":[{"description":"Vehículo","qty":1,"unit_price":100000,"amount":100000,"itbis":0,"itbis_rate":0,"is_exempt":false}],"has_financing":true,"financing":{"description":"Banco","principal":80000,"interest":0,"total":80000,"months":12,"start_date":"2026-10-01","next_due_date":"2026-11-01"},"amortizations":[{"due_date":"2026-11-01","amount":6666.67}],"has_dealer_financing":true,"dealer_financing":{"description":"Dealer","principal":90000,"interest":0,"total":90000,"months":6,"start_date":"2026-10-01","next_due_date":"2026-11-01"},"dealer_amortizations":[{"due_date":"2026-11-01","amount":15000}]}'::jsonb
  )$$,
  'P0001', 'El financiamiento directo no puede superar el monto financiado.',
  'dealer amount above the financed amount is rejected'
);

select is(
  (public.emit_invoice_transaction(
    'cccccccc-cccc-4ccc-8ccc-000000000022',
    'cccccccc-cccc-4ccc-8ccc-000000000001',
    jsonb_build_object(
      'customer_name', 'Cliente Split',
      'ncf_type', 'B02',
      'lines', jsonb_build_array(jsonb_build_object(
        'description', 'Vehículo Toyota Corolla 2026',
        'qty', 1, 'unit_price', 100000, 'amount', 100000,
        'itbis', 0, 'itbis_rate', 0, 'is_exempt', false
      )),
      'has_financing', true,
      'financing', jsonb_build_object(
        'description', 'Financiamiento bancario OV-SPLIT-3',
        'principal', 50000, 'interest', 0, 'total', 50000, 'months', 12,
        'start_date', '2026-10-01', 'next_due_date', '2026-11-01'
      ),
      'amortizations', (
        select jsonb_agg(jsonb_build_object('due_date', '2026-11-01', 'amount', 4166.67))
        from generate_series(1, 12)
      )
    )
  )->>'ncf'),
  'B0200000002',
  'emission without dealer portion still works'
);
select is(
  (select count(*) from public.receivables where sale_order_id = 'cccccccc-cccc-4ccc-8ccc-000000000022'),
  1::bigint,
  'orders without dealer financing keep a single receivable'
);

reset role;
select * from finish();
rollback;
