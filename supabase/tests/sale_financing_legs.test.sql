create extension if not exists pgtap with schema extensions;

begin;
select plan(23);

insert into public.dealers (
  id, name, slug, status, legal_name, issuer_document_type, issuer_document, address, phone, email
) values
  ('dddddddd-dddd-4ddd-8ddd-000000000001', 'Legs test', 'legs-test', 'active',
   'Legs Test SRL', 'rnc', '132000006', 'Av. Test #1', '8095550000', 'legs@example.test'),
  ('dddddddd-dddd-4ddd-8ddd-000000000002', 'Legs other', 'legs-other', 'active',
   'Legs Other SRL', 'rnc', '132000007', 'Av. Test #2', '8095550001', 'legs-other@example.test');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000030', 'authenticated', 'authenticated', 'legs-admin@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Legs Admin"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'dddddddd-dddd-4ddd-8ddd-000000000031', 'authenticated', 'authenticated', 'legs-other@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Legs Other"}', now(), now());
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-000000000001', role = 'admin'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000030';
update public.profiles set dealer_id = 'dddddddd-dddd-4ddd-8ddd-000000000002', role = 'admin'
where id = 'dddddddd-dddd-4ddd-8ddd-000000000031';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_financial_entities (id, dealer_id, kind, name, is_active) values
  ('dddddddd-dddd-4ddd-8ddd-000000000041', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'financing', 'Banco Test', true),
  ('dddddddd-dddd-4ddd-8ddd-000000000042', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'financing', 'Alfa Global', true),
  ('dddddddd-dddd-4ddd-8ddd-000000000043', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'bank', 'Banco de pagos', true),
  ('dddddddd-dddd-4ddd-8ddd-000000000044', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'financing', 'Financiera inactiva', false),
  ('dddddddd-dddd-4ddd-8ddd-000000000045', 'dddddddd-dddd-4ddd-8ddd-000000000002', 'financing', 'Financiera de otro dealer', true);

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
  perform public.approve_sale_document_policy(p_policy_id, p_actor_profile_id, 'Aprobador sintético de prueba', 'test://sale-financing-legs');
  perform public.activate_sale_document_policy(p_policy_id, p_actor_profile_id);
end;
$function$;

insert into public.customers (id, dealer_id, full_name, cedula_enc, cedula_hash)
values ('dddddddd-dddd-4ddd-8ddd-000000000003', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'Cliente Tramos', 'enc-doc', 'hash-doc');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status)
select ('dddddddd-dddd-4ddd-8ddd-0000000001' || lpad(n::text, 2, '0'))::uuid,
       'dddddddd-dddd-4ddd-8ddd-000000000001', 'LEGS-' || n, 'LEGSTESTVIN0000' || lpad(n::text, 2, '0'),
       'Toyota', 'Corolla', 'reserved'
from generate_series(1, 5) n;

insert into public.ncf_sequences (dealer_id, ncf_type, prefix, current)
values ('dddddddd-dddd-4ddd-8ddd-000000000001', 'B02', 'B02', 0);

-- Órdenes: 1 = banco + Alfa; 2 = solo Alfa; 3 = banco + dealer; 4 = solo dealer; 5 = sin tramos (flujo anterior)
insert into public.sale_orders (
  id, dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency,
  down_payment, financed_amount, dealer_financed_amount, term_months, interest_rate,
  dealer_term_months, dealer_interest_rate, sale_date, due_date, sale_type, ncf_type,
  payment_method, subtotal, itbis, total
)
select ('dddddddd-dddd-4ddd-8ddd-0000000002' || lpad(n::text, 2, '0'))::uuid,
       'dddddddd-dddd-4ddd-8ddd-000000000001', 'OV-LEGS-' || n,
       'dddddddd-dddd-4ddd-8ddd-000000000003',
       ('dddddddd-dddd-4ddd-8ddd-0000000001' || lpad(n::text, 2, '0'))::uuid,
       'confirmed', 100000, 'DOP', 20000, 80000,
       case when n in (3, 4) then 30000 else 0 end,
       12, 12, case when n in (3, 4) then 6 else 0 end, 0,
       '2026-10-01', '2026-11-01', 'financed', 'B02', 'financiamiento', 100000, 0, 100000
from generate_series(1, 5) n;

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- Validaciones de los tramos
select throws_ok(
  $$select public.internal_set_sale_order_financing_legs('dddddddd-dddd-4ddd-8ddd-000000000001', 'dddddddd-dddd-4ddd-8ddd-000000000201',
    '[{"creditor_kind":"external","financial_entity_id":"dddddddd-dddd-4ddd-8ddd-000000000041","principal":50000,"annual_rate":6,"term_months":12},
      {"creditor_kind":"external","financial_entity_id":"dddddddd-dddd-4ddd-8ddd-000000000042","principal":20000,"annual_rate":0,"term_months":6}]'::jsonb)$$,
  '22023', 'La suma de los tramos no coincide con el monto financiado de la orden',
  'la suma de los tramos debe igualar el monto financiado'
);
select throws_ok(
  $$select public.internal_set_sale_order_financing_legs('dddddddd-dddd-4ddd-8ddd-000000000001', 'dddddddd-dddd-4ddd-8ddd-000000000201',
    '[{"creditor_kind":"external","financial_entity_id":"dddddddd-dddd-4ddd-8ddd-000000000044","principal":80000,"term_months":12}]'::jsonb)$$,
  '23514', 'La financiera del tramo 1 no existe o está inactiva',
  'una financiera inactiva se rechaza'
);
select throws_ok(
  $$select public.internal_set_sale_order_financing_legs('dddddddd-dddd-4ddd-8ddd-000000000001', 'dddddddd-dddd-4ddd-8ddd-000000000201',
    '[{"creditor_kind":"external","financial_entity_id":"dddddddd-dddd-4ddd-8ddd-000000000045","principal":80000,"term_months":12}]'::jsonb)$$,
  '23514', 'La financiera del tramo 1 no existe o está inactiva',
  'una financiera de otro dealer se rechaza'
);
select throws_ok(
  $$select public.internal_set_sale_order_financing_legs('dddddddd-dddd-4ddd-8ddd-000000000001', 'dddddddd-dddd-4ddd-8ddd-000000000201',
    '[{"creditor_kind":"external","financial_entity_id":"dddddddd-dddd-4ddd-8ddd-000000000043","principal":80000,"term_months":12}]'::jsonb)$$,
  '23514', 'La financiera del tramo 1 no existe o está inactiva',
  'un banco de pagos (kind bank) no es una financiera'
);
select throws_ok(
  $$select public.internal_set_sale_order_financing_legs('dddddddd-dddd-4ddd-8ddd-000000000001', 'dddddddd-dddd-4ddd-8ddd-000000000201',
    '[{"creditor_kind":"dealer","principal":80000,"term_months":12}]'::jsonb)$$,
  '22023', 'El tramo del dealer no coincide con el financiamiento directo de la orden',
  'el tramo del dealer debe coincidir con dealer_financed_amount'
);
select throws_ok(
  $$select public.internal_set_sale_order_financing_legs('dddddddd-dddd-4ddd-8ddd-000000000001', 'dddddddd-dddd-4ddd-8ddd-000000000203',
    '[{"creditor_kind":"external","financial_entity_id":"dddddddd-dddd-4ddd-8ddd-000000000041","principal":50000,"term_months":12},
      {"creditor_kind":"dealer","principal":15000,"term_months":6},
      {"creditor_kind":"dealer","principal":15000,"term_months":6}]'::jsonb)$$,
  '22023', 'Solo se admite un tramo con el dealer como acreedor',
  'solo un tramo puede tener al dealer como acreedor'
);

-- Tramos válidos
select lives_ok(
  $$select public.internal_set_sale_order_financing_legs('dddddddd-dddd-4ddd-8ddd-000000000001', 'dddddddd-dddd-4ddd-8ddd-000000000201',
    '[{"creditor_kind":"external","financial_entity_id":"dddddddd-dddd-4ddd-8ddd-000000000041","principal":50000,"annual_rate":6,"term_months":12,"contract_ref":"BT-1"},
      {"creditor_kind":"external","financial_entity_id":"dddddddd-dddd-4ddd-8ddd-000000000042","principal":30000,"annual_rate":0,"term_months":6}]'::jsonb)$$,
  'banco + Alfa Global como dos financieras externas'
);
select is(
  (select count(*) from public.sale_order_financing_legs where sale_order_id = 'dddddddd-dddd-4ddd-8ddd-000000000201'),
  2::bigint, 'la orden tiene dos tramos'
);
select is(
  (select entity_name from public.sale_order_financing_legs where sale_order_id = 'dddddddd-dddd-4ddd-8ddd-000000000201' and position = 2),
  'Alfa Global', 'el tramo guarda el nombre de la financiera'
);
select is(
  (select creditor_kind from public.sale_order_financing_legs where sale_order_id = 'dddddddd-dddd-4ddd-8ddd-000000000201' and position = 2),
  'external', 'Alfa Global es acreedor externo, no el dealer'
);
select lives_ok(
  $$select public.internal_set_sale_order_financing_legs('dddddddd-dddd-4ddd-8ddd-000000000001', 'dddddddd-dddd-4ddd-8ddd-000000000202',
    '[{"creditor_kind":"external","financial_entity_id":"dddddddd-dddd-4ddd-8ddd-000000000042","principal":80000,"term_months":24}]'::jsonb)$$,
  'solo Alfa Global'
);
select lives_ok(
  $$select public.internal_set_sale_order_financing_legs('dddddddd-dddd-4ddd-8ddd-000000000001', 'dddddddd-dddd-4ddd-8ddd-000000000203',
    '[{"creditor_kind":"external","financial_entity_id":"dddddddd-dddd-4ddd-8ddd-000000000041","principal":50000,"term_months":12},
      {"creditor_kind":"dealer","principal":30000,"term_months":6}]'::jsonb)$$,
  'banco + tramo del dealer'
);
select lives_ok(
  $$select public.internal_set_sale_order_financing_legs('dddddddd-dddd-4ddd-8ddd-000000000001', 'dddddddd-dddd-4ddd-8ddd-000000000204',
    '[{"creditor_kind":"external","financial_entity_id":"dddddddd-dddd-4ddd-8ddd-000000000041","principal":50000,"term_months":12},
      {"creditor_kind":"dealer","principal":30000,"term_months":6}]'::jsonb)$$,
  'otra orden con banco + tramo del dealer'
);

-- Modalidad documental por tramos (sin políticas activas, el mensaje nombra las modalidades requeridas)
select ok(
  public.validate_sale_order_documents('dddddddd-dddd-4ddd-8ddd-000000000201', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'before_confirm')->>'message' like '%bank, bank_additional%',
  'banco + Alfa externa exige expediente de banco con pago adicional'
);
select ok(
  public.validate_sale_order_documents('dddddddd-dddd-4ddd-8ddd-000000000202', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'before_confirm')->>'message' like '%financing%',
  'solo Alfa Global usa la modalidad financing'
);
select ok(
  public.validate_sale_order_documents('dddddddd-dddd-4ddd-8ddd-000000000203', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'before_confirm')->>'message' like '%bank, bank_additional%',
  'banco + tramo del dealer mantiene banco con pago adicional'
);

-- Emisión: una cuenta por cobrar por tramo, ligada al tramo
select pg_temp.create_active_sale_document_policy(
  'dddddddd-dddd-4ddd-8ddd-000000000051', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'bank', 'dddddddd-dddd-4ddd-8ddd-000000000030'
);
select pg_temp.create_active_sale_document_policy(
  'dddddddd-dddd-4ddd-8ddd-000000000052', 'dddddddd-dddd-4ddd-8ddd-000000000001', 'bank_additional', 'dddddddd-dddd-4ddd-8ddd-000000000030'
);
with inserted as (
  insert into public.documents (dealer_id, sale_order_id, name, sale_document_code, review_status, is_external_evidence)
  select 'dddddddd-dddd-4ddd-8ddd-000000000001', ('dddddddd-dddd-4ddd-8ddd-0000000002' || lpad(n::text, 2, '0'))::uuid, 'Doc de prueba', code, 'accepted', code like 'evidencia_%'
  from generate_series(1, 1) n, unnest(array['test_confirm', 'test_invoice', 'test_delivery', 'evidencia_aprobacion_bancaria', 'evidencia_comprobante_deposito']) as code
  returning id, dealer_id, sale_order_id, sale_document_code
)
insert into public.sale_document_compliance (dealer_id, sale_order_id, document_code, status, review_status, signed_document_id)
select dealer_id, sale_order_id, sale_document_code, 'accepted', 'accepted', id
from inserted;

select throws_ok(
  format($f$select public.emit_invoice_transaction('dddddddd-dddd-4ddd-8ddd-000000000201', 'dddddddd-dddd-4ddd-8ddd-000000000001',
    %L::jsonb)$f$,
    jsonb_build_object(
      'customer_name', 'Cliente Tramos', 'ncf_type', 'B02',
      'lines', jsonb_build_array(jsonb_build_object('description', 'Vehículo', 'qty', 1, 'unit_price', 100000, 'amount', 100000, 'itbis', 0, 'itbis_rate', 0, 'is_exempt', false)),
      'financing_legs', jsonb_build_array()
    )::text),
  'P0001', 'Falta el calendario del tramo de financiamiento 1',
  'sin calendario por tramo la emisión falla'
);

select is(
  public.emit_invoice_transaction(
    'dddddddd-dddd-4ddd-8ddd-000000000201', 'dddddddd-dddd-4ddd-8ddd-000000000001',
    jsonb_build_object(
      'customer_name', 'Cliente Tramos', 'ncf_type', 'B02',
      'lines', jsonb_build_array(jsonb_build_object('description', 'Vehículo', 'qty', 1, 'unit_price', 100000, 'amount', 100000, 'itbis', 0, 'itbis_rate', 0, 'is_exempt', false)),
      'financing_legs', (
        select jsonb_agg(x.leg order by x.position)
        from (
          select l.position, jsonb_build_object(
            'leg_id', l.id, 'description', 'Financiamiento ' || l.entity_name,
            'principal', l.principal, 'interest', 0, 'total', l.principal, 'months', l.term_months,
            'start_date', '2026-10-01', 'next_due_date', '2026-11-01',
            'amortizations', am.items
          ) as leg
          from public.sale_order_financing_legs l
          cross join lateral (
            select jsonb_agg(jsonb_build_object('due_date', '2026-11-01', 'amount', round(v.p / v.t, 2))) as items
            from (select l.principal as p, l.term_months as t) v, generate_series(1, v.t) g
          ) am
          where l.sale_order_id = 'dddddddd-dddd-4ddd-8ddd-000000000201'
        ) x
      )
    )
  )->>'ncf',
  'B0200000001', 'la emisión con dos tramos externos funciona'
);
select is(
  (select count(*) from public.receivables where sale_order_id = 'dddddddd-dddd-4ddd-8ddd-000000000201' and financing_leg_id is not null),
  2::bigint, 'hay una cuenta por cobrar por tramo, ligada a su tramo'
);
select is(
  (select count(*) from public.amortizations a join public.receivables r on r.id = a.receivable_id where r.sale_order_id = 'dddddddd-dddd-4ddd-8ddd-000000000201'),
  18::bigint, 'se crean las cuotas de ambos tramos (12 + 6)'
);

-- Con la orden ya facturada los tramos no se modifican
reset role;
select throws_ok(
  $$delete from public.sale_order_financing_legs where sale_order_id = 'dddddddd-dddd-4ddd-8ddd-000000000201'$$,
  '23514', 'Los tramos de financiamiento solo se modifican mientras la orden es borrador',
  'los tramos de una orden facturada no se borran'
);

-- Aislamiento: otro dealer no ve los tramos
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-000000000031","role":"authenticated"}', true);
select is(
  (select count(*) from public.sale_order_financing_legs),
  0::bigint, 'otro dealer no ve tramos ajenos'
);

reset role;
select set_config('request.jwt.claims', '{"sub":"dddddddd-dddd-4ddd-8ddd-000000000030","role":"authenticated"}', true);
set local role authenticated;
select ok(
  (select count(*) from public.sale_order_financing_legs) >= 6,
  'el admin del dealer ve los tramos de sus órdenes'
);

select * from finish();
rollback;
