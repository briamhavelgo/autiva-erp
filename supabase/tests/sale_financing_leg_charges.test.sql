create extension if not exists pgtap with schema extensions;

begin;
select plan(20);

insert into public.dealers (
  id, name, slug, status, legal_name, issuer_document_type, issuer_document, address, phone, email
) values
  ('eeeeeeee-eeee-4eee-8eee-000000000001', 'Charges test', 'charges-test', 'active',
   'Charges Test SRL', 'rnc', '132000008', 'Av. Test #1', '8095550000', 'charges@example.test'),
  ('eeeeeeee-eeee-4eee-8eee-000000000002', 'Charges other', 'charges-other', 'active',
   'Charges Other SRL', 'rnc', '132000009', 'Av. Test #2', '8095550001', 'charges-other@example.test');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-eeee-4eee-8eee-000000000030', 'authenticated', 'authenticated', 'charges-admin@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Charges Admin"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'eeeeeeee-eeee-4eee-8eee-000000000031', 'authenticated', 'authenticated', 'charges-other@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Charges Other"}', now(), now());
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'eeeeeeee-eeee-4eee-8eee-000000000001', role = 'admin'
where id = 'eeeeeeee-eeee-4eee-8eee-000000000030';
update public.profiles set dealer_id = 'eeeeeeee-eeee-4eee-8eee-000000000002', role = 'admin'
where id = 'eeeeeeee-eeee-4eee-8eee-000000000031';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_financial_entities (id, dealer_id, kind, name, is_active) values
  ('eeeeeeee-eeee-4eee-8eee-000000000041', 'eeeeeeee-eeee-4eee-8eee-000000000001', 'financing', 'Alfa Global', true);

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
  perform public.approve_sale_document_policy(p_policy_id, p_actor_profile_id, 'Aprobador sintético de prueba', 'test://sale-financing-leg-charges');
  perform public.activate_sale_document_policy(p_policy_id, p_actor_profile_id);
end;
$function$;

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash)
values ('eeeeeeee-eeee-4eee-8eee-000000000003', 'eeeeeeee-eeee-4eee-8eee-000000000001', 'Cliente Cargos', 'enc-doc', 'hash-doc');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('eeeeeeee-eeee-4eee-8eee-000000000101', 'eeeeeeee-eeee-4eee-8eee-000000000001', 'CHG-1', 'CHGTESTVIN0000001', 'Toyota', 'Corolla', 'reserved'),
  ('eeeeeeee-eeee-4eee-8eee-000000000102', 'eeeeeeee-eeee-4eee-8eee-000000000001', 'CHG-2', 'CHGTESTVIN0000002', 'Toyota', 'Corolla', 'reserved');

insert into public.ncf_sequences (dealer_id, ncf_type, prefix, current)
values ('eeeeeeee-eeee-4eee-8eee-000000000001', 'B02', 'B02', 0);

insert into public.sale_orders (
  id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency,
  down_payment, financed_amount, dealer_financed_amount, term_months, interest_rate,
  dealer_term_months, dealer_interest_rate, sale_date, due_date, sale_type, ncf_type,
  payment_method, subtotal, itbis, total
)
select ('eeeeeeee-eeee-4eee-8eee-0000000002' || lpad(n::text, 2, '0'))::uuid,
       'eeeeeeee-eeee-4eee-8eee-000000000001', 'OV-CHG-' || n,
       'eeeeeeee-eeee-4eee-8eee-000000000003',
       ('eeeeeeee-eeee-4eee-8eee-0000000001' || lpad(n::text, 2, '0'))::uuid,
       'confirmed', 100000, 'DOP', 20000, 80000, 0, 24, 12, 0, 0,
       '2026-10-01', '2026-11-01', 'financed', 'B02', 'financiamiento', 100000, 0, 100000
from generate_series(1, 2) n;

select pg_temp.create_active_sale_document_policy(
  'eeeeeeee-eeee-4eee-8eee-000000000051', 'eeeeeeee-eeee-4eee-8eee-000000000001', 'financing', 'eeeeeeee-eeee-4eee-8eee-000000000030'
);
with inserted as (
  insert into public.documents (dealer_id, sale_order_id, name, sale_document_code, review_status, is_external_evidence)
  select 'eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000201', 'Doc de prueba', code, 'accepted', code like 'evidencia_%'
  from unnest(array['test_confirm', 'test_invoice', 'test_delivery', 'evidencia_aprobacion_bancaria', 'evidencia_comprobante_deposito']) as code
  returning id, dealer_id, sale_order_id, sale_document_code
)
insert into public.sale_document_compliance (dealer_id, sale_order_id, document_code, status, review_status, signed_document_id)
select dealer_id, sale_order_id, sale_document_code, 'accepted', 'accepted', id
from inserted;

update public.sale_orders set status = 'draft' where id = 'eeeeeeee-eeee-4eee-8eee-000000000202';

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- Tramo único de Alfa Global con tres líneas: financiada con ITBIS, pagada y condonada
select lives_ok(
  $$select public.internal_set_sale_order_financing_legs('eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000201',
    '[{"creditor_kind":"external","financial_entity_id":"eeeeeeee-eeee-4eee-8eee-000000000041","principal":80000,"annual_rate":12,"term_months":24,
       "charges":[
         {"concept":"Gastos de cierre","beneficiary_kind":"financier","basis":"fixed","basis_value":10000,"mode":"financed","interest_on_charge":true,
          "tax_treatment":"taxable","tax_rate":18,"amount_includes_tax":false,"net_amount":10000,"tax_amount":1800,"total_amount":11800},
         {"concept":"Gestión de crédito","beneficiary_kind":"third_party","beneficiary_name":"Gestor externo","basis":"fixed","basis_value":5000,"mode":"paid",
          "net_amount":5000,"tax_amount":0,"total_amount":5000,"support_ref":"REC-1"},
         {"concept":"Cargo promocional","beneficiary_kind":"dealer","basis":"percent_leg","basis_value":1,"mode":"waived",
          "net_amount":800,"tax_amount":0,"total_amount":800,"waiver_reason":"Promoción","waiver_cost_borne_by":"dealer",
          "waiver_authorized_by":"eeeeeeee-eeee-4eee-8eee-000000000030"}
       ]}]'::jsonb)$$,
  'un tramo con tres líneas de gastos de cierre'
);
select is(
  (select count(*) from public.sale_order_financing_leg_charges where sale_order_id = 'eeeeeeee-eeee-4eee-8eee-000000000201'),
  3::bigint, 'se guardan las tres líneas'
);
select is(
  public.sale_leg_financed_charges((select id from public.sale_order_financing_legs where sale_order_id = 'eeeeeeee-eeee-4eee-8eee-000000000201')),
  11800::numeric, 'solo la línea financiada suma al capital del tramo (con ITBIS)'
);
select is(
  (select waiver_authorized_by::text from public.sale_order_financing_leg_charges where sale_order_id = 'eeeeeeee-eeee-4eee-8eee-000000000201' and mode = 'waived'),
  'eeeeeeee-eeee-4eee-8eee-000000000030', 'la condonación guarda quién la autorizó'
);
select is(
  (select total_amount from public.sale_order_financing_leg_charges where sale_order_id = 'eeeeeeee-eeee-4eee-8eee-000000000201' and mode = 'waived'),
  800::numeric, 'la condonación conserva el importe original'
);

-- Validaciones
select throws_ok(
  $$select public.internal_set_sale_order_financing_legs('eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000202',
    '[{"creditor_kind":"external","financial_entity_id":"eeeeeeee-eeee-4eee-8eee-000000000041","principal":80000,"term_months":24,
       "charges":[{"concept":"Cargo","beneficiary_kind":"dealer","basis":"fixed","basis_value":100,"mode":"waived","net_amount":100,"tax_amount":0,"total_amount":100}]}]'::jsonb)$$,
  '23514', NULL, 'una condonación sin motivo ni quién asume el costo se rechaza'
);
select throws_ok(
  $$select public.internal_set_sale_order_financing_legs('eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000202',
    '[{"creditor_kind":"external","financial_entity_id":"eeeeeeee-eeee-4eee-8eee-000000000041","principal":80000,"term_months":24,
       "charges":[{"concept":"Cargo","beneficiary_kind":"dealer","basis":"fixed","basis_value":100,"mode":"paid","interest_on_charge":true,"net_amount":100,"tax_amount":0,"total_amount":100}]}]'::jsonb)$$,
  '23514', NULL, 'solo un cargo financiado puede generar interés'
);
select throws_ok(
  $$select public.internal_set_sale_order_financing_legs('eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000202',
    '[{"creditor_kind":"external","financial_entity_id":"eeeeeeee-eeee-4eee-8eee-000000000041","principal":80000,"term_months":24,
       "charges":[{"concept":"Cargo","beneficiary_kind":"dealer","basis":"fixed","basis_value":100,"mode":"paid","tax_treatment":"taxable","tax_rate":0,"net_amount":100,"tax_amount":0,"total_amount":100}]}]'::jsonb)$$,
  '23514', NULL, 'un cargo gravado necesita tasa de ITBIS'
);
select throws_ok(
  $$select public.internal_set_sale_order_financing_legs('eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000202',
    '[{"creditor_kind":"external","financial_entity_id":"eeeeeeee-eeee-4eee-8eee-000000000041","principal":80000,"term_months":24,
       "charges":[{"concept":"Cargo","beneficiary_kind":"dealer","basis":"fixed","basis_value":100,"mode":"paid","net_amount":100,"tax_amount":18,"total_amount":118}]}]'::jsonb)$$,
  '23514', NULL, 'un cargo sin ITBIS no puede traer impuesto'
);
select throws_ok(
  $$select public.internal_set_sale_order_financing_legs('eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000202',
    '[{"creditor_kind":"external","financial_entity_id":"eeeeeeee-eeee-4eee-8eee-000000000041","principal":80000,"term_months":24,
       "charges":[{"concept":"Cargo","beneficiary_kind":"dealer","basis":"fixed","basis_value":100,"mode":"paid","net_amount":100,"tax_amount":0,"total_amount":150}]}]'::jsonb)$$,
  '23514', NULL, 'el total debe ser neto más impuesto'
);
select throws_ok(
  $$select public.internal_set_sale_order_financing_legs('eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000202',
    '[{"creditor_kind":"external","financial_entity_id":"eeeeeeee-eeee-4eee-8eee-000000000041","principal":80000,"term_months":24,
       "charges":[{"concept":"Cargo","beneficiary_kind":"third_party","basis":"fixed","basis_value":100,"mode":"paid","net_amount":100,"tax_amount":0,"total_amount":100}]}]'::jsonb)$$,
  '23514', NULL, 'un tercero que cobra debe tener nombre'
);
select throws_ok(
  $$select public.internal_set_sale_order_financing_legs('eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000202',
    '[{"creditor_kind":"external","financial_entity_id":"eeeeeeee-eeee-4eee-8eee-000000000041","principal":80000,"term_months":24,
       "charges":[{"concept":"Cargo","beneficiary_kind":"dealer","basis":"fixed","basis_value":100,"mode":"waived","net_amount":100,"tax_amount":0,"total_amount":100,
         "waiver_reason":"Promoción","waiver_cost_borne_by":"dealer","waiver_authorized_by":"eeeeeeee-eeee-4eee-8eee-000000000031"}]}]'::jsonb)$$,
  '23514', 'Quien autoriza la condonación no pertenece a este dealer', 'quien autoriza debe ser del mismo dealer'
);

-- Volver a guardar los tramos reemplaza las líneas
select lives_ok(
  $$select public.internal_set_sale_order_financing_legs('eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000202',
    '[{"creditor_kind":"external","financial_entity_id":"eeeeeeee-eeee-4eee-8eee-000000000041","principal":80000,"term_months":24,
       "charges":[{"concept":"Cargo","beneficiary_kind":"dealer","basis":"fixed","basis_value":100,"mode":"paid","net_amount":100,"tax_amount":0,"total_amount":100}]}]'::jsonb)$$,
  'una orden con un cargo pagado'
);
select lives_ok(
  $$select public.internal_set_sale_order_financing_legs('eeeeeeee-eeee-4eee-8eee-000000000001', 'eeeeeeee-eeee-4eee-8eee-000000000202',
    '[{"creditor_kind":"external","financial_entity_id":"eeeeeeee-eeee-4eee-8eee-000000000041","principal":80000,"term_months":24}]'::jsonb)$$,
  'volver a guardar sin cargos'
);

-- Emisión: el capital amortizado incluye los cargos financiados
select throws_ok(
  format($f$select public.emit_invoice_transaction('eeeeeeee-eeee-4eee-8eee-000000000201', 'eeeeeeee-eeee-4eee-8eee-000000000001', %L::jsonb)$f$,
    jsonb_build_object(
      'customer_name', 'Cliente Cargos', 'ncf_type', 'B02',
      'lines', jsonb_build_array(jsonb_build_object('description', 'Vehículo', 'qty', 1, 'unit_price', 100000, 'amount', 100000, 'itbis', 0, 'itbis_rate', 0, 'is_exempt', false)),
      'financing_legs', (select jsonb_agg(jsonb_build_object('leg_id', l.id, 'description', 'x', 'principal', 80000, 'interest', 0, 'total', 80000, 'months', 24, 'start_date', '2026-10-01', 'next_due_date', '2026-11-01', 'amortizations', '[]'::jsonb)) from public.sale_order_financing_legs l where l.sale_order_id = 'eeeeeeee-eeee-4eee-8eee-000000000201')
    )::text),
  'P0001', 'El monto del tramo de financiamiento 1 no coincide con la orden.',
  'sin sumar el cargo financiado la emisión se rechaza'
);
select is(
  public.emit_invoice_transaction(
    'eeeeeeee-eeee-4eee-8eee-000000000201', 'eeeeeeee-eeee-4eee-8eee-000000000001',
    jsonb_build_object(
      'customer_name', 'Cliente Cargos', 'ncf_type', 'B02',
      'lines', jsonb_build_array(jsonb_build_object('description', 'Vehículo', 'qty', 1, 'unit_price', 100000, 'amount', 100000, 'itbis', 0, 'itbis_rate', 0, 'is_exempt', false)),
      'financing_legs', (select jsonb_agg(jsonb_build_object('leg_id', l.id, 'description', 'x', 'principal', 91800, 'interest', 0, 'total', 91800, 'months', 24, 'start_date', '2026-10-01', 'next_due_date', '2026-11-01', 'amortizations', '[]'::jsonb)) from public.sale_order_financing_legs l where l.sale_order_id = 'eeeeeeee-eeee-4eee-8eee-000000000201')
    )
  )->>'ncf',
  'B0200000001', 'con el cargo financiado sumado la emisión funciona'
);

select throws_ok(
  $$delete from public.sale_order_financing_leg_charges where sale_order_id = 'eeeeeeee-eeee-4eee-8eee-000000000201'$$,
  '42501', NULL, 'el rol de servidor no borra cargos de una orden'
);
reset role;
select throws_ok(
  $$delete from public.sale_order_financing_leg_charges where sale_order_id = 'eeeeeeee-eeee-4eee-8eee-000000000201'$$,
  '23514', 'Los tramos de financiamiento solo se modifican mientras la orden es borrador',
  'los cargos de una orden facturada no se borran'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-eeee-4eee-8eee-000000000031","role":"authenticated"}', true);
select is(
  (select count(*) from public.sale_order_financing_leg_charges),
  0::bigint, 'otro dealer no ve cargos ajenos'
);

reset role;
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-eeee-4eee-8eee-000000000030","role":"authenticated"}', true);
set local role authenticated;
select ok(
  (select count(*) from public.sale_order_financing_leg_charges) >= 3,
  'el admin del dealer ve los cargos de sus órdenes'
);

select * from finish();
rollback;
