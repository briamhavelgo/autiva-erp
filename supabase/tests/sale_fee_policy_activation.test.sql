create extension if not exists pgtap with schema extensions;

begin;
select no_plan();

insert into public.dealers (id, name, slug, status)
values
  ('f8444444-4444-4444-8444-444444444441', 'Fee activation A', 'fee-activation-a', 'active'),
  ('f8444444-4444-4444-8444-444444444442', 'Fee activation B', 'fee-activation-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'f8444444-4444-4444-8444-444444444451', 'authenticated', 'authenticated', 'fee-activation-owner-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Fee Owner A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f8444444-4444-4444-8444-444444444452', 'authenticated', 'authenticated', 'fee-activation-manager-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Fee Manager A"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f8444444-4444-4444-8444-444444444453', 'authenticated', 'authenticated', 'fee-activation-owner-b@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Fee Owner B"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'f8444444-4444-4444-8444-444444444454', 'authenticated', 'authenticated', 'fee-activation-sales-a@example.test', '', now(), '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}', '{"full_name":"Fee Sales A"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'f8444444-4444-4444-8444-444444444441', role = 'owner'
where id = 'f8444444-4444-4444-8444-444444444451';
update public.profiles set dealer_id = 'f8444444-4444-4444-8444-444444444441', role = 'manager'
where id = 'f8444444-4444-4444-8444-444444444452';
update public.profiles set dealer_id = 'f8444444-4444-4444-8444-444444444442', role = 'owner'
where id = 'f8444444-4444-4444-8444-444444444453';
update public.profiles set dealer_id = 'f8444444-4444-4444-8444-444444444441', role = 'sales'
where id = 'f8444444-4444-4444-8444-444444444454';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, source, status)
values (
  'f8444444-4444-4444-8444-444444444461',
  'f8444444-4444-4444-8444-444444444441',
  'FEE-ACT-1', 'FEEACTIVATION0001', 'Toyota', 'Corolla', 'purchase', 'available'
), (
  'f8444444-4444-4444-8444-444444444462',
  'f8444444-4444-4444-8444-444444444441',
  'FEE-ACT-2', 'FEEACTIVATION0002', 'Honda', 'Civic', 'import', 'available'
), (
  'f8444444-4444-4444-8444-444444444463',
  'f8444444-4444-4444-8444-444444444441',
  'FEE-ACT-3', 'FEEACTIVATION0003', 'Ford', 'Focus', 'dealer_purchase', 'available'
), (
  'f8444444-4444-4444-8444-444444444464',
  'f8444444-4444-4444-8444-444444444441',
  'FEE-ACT-4', 'FEEACTIVATION0004', 'Nissan', 'Versa', 'dealer_purchase', 'available'
), (
  'f8444444-4444-4444-8444-444444444465',
  'f8444444-4444-4444-8444-444444444441',
  'FEE-ACT-5', 'FEEACTIVATION0005', 'Mazda', '3', 'consignment', 'available'
);
insert into public.customers (id, dealer_id, full_name)
values ('f8444444-4444-4444-8444-444444444471', 'f8444444-4444-4444-8444-444444444441', 'Cliente Fee');
insert into public.purchase_orders (id, dealer_id, po_no)
values ('f8444444-4444-4444-8444-444444444481', 'f8444444-4444-4444-8444-444444444441', 'FEE-ACT-PO');
insert into public.purchase_orders (id, dealer_id, po_no, currency)
values ('f8444444-4444-4444-8444-444444444482', 'f8444444-4444-4444-8444-444444444441', 'FEE-ACT-PO-DEALER', 'DOP');
update public.vehicles
set purchase_price = 0.19, purchase_currency = 'DOP'
where id = 'f8444444-4444-4444-8444-444444444463';
update public.vehicles
set purchase_price = 0.20, purchase_currency = 'DOP'
where id = 'f8444444-4444-4444-8444-444444444464';
insert into public.purchase_order_items (
  dealer_id, purchase_order_id, vehicle_id, description, amount, itbis, currency
) values (
  'f8444444-4444-4444-8444-444444444441',
  'f8444444-4444-4444-8444-444444444482',
  'f8444444-4444-4444-8444-444444444463',
  'Precio pactado sintético', 0.01, 0.18, 'DOP'
), (
  'f8444444-4444-4444-8444-444444444441',
  'f8444444-4444-4444-8444-444444444482',
  'f8444444-4444-4444-8444-444444444464',
  'Precio pactado con diferencia', 0.01, 0.18, 'DOP'
);

insert into storage.objects (bucket_id, name, metadata)
values (
  'tax-documents',
  'f8444444-4444-4444-8444-444444444441/sale-fee-policy/approval.pdf',
  '{"mimetype":"application/pdf","size":128}'::jsonb
), (
  'tax-documents',
  'f8444444-4444-4444-8444-444444444441/sale-fee-policy/approval-image.pdf',
  '{"mimetype":"image/jpeg","size":128}'::jsonb
), (
  'tax-documents',
  'f8444444-4444-4444-8444-444444444441/purchases/FEE-ACT-PO-DEALER/agreement.pdf',
  '{"mimetype":"application/pdf","size":256}'::jsonb
);

create temp table fee_activation_state (key text primary key, version_id uuid);
grant all on table fee_activation_state to service_role;
create temp table fee_activation_rules (key text primary key, rules jsonb);
insert into fee_activation_rules values (
  'valid',
  '{
    "schema_version":2,
    "proposal_reference":["F-01","F-02"],
    "review_status":"pending_professional_review",
    "concept_origin_mapping":"complete",
    "effective":false,
    "origin_rules":{
      "purchase":"local",
      "import":"imported",
      "dealer_purchase":"dealer_purchase",
      "consignment":"excluded"
    },
    "rules":{
      "imported":{"proposal":"additional"},
      "local":{"proposal":"no_automatic_charge"},
      "dealer_purchase":{"proposal":"included","requirements":["supporting_evidence","agreed_price"]},
      "additional":{"proposal":"additional","requirements":["reason","finance_approval"],"currently_blocked":true}
    }
  }'::jsonb
);
grant select on table fee_activation_rules to service_role;

select ok(
  to_regclass('public.purchase_order_support_documents') is not null,
  'purchase order support documents table exists'
);
select ok(
  coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.purchase_order_support_documents')), false),
  'purchase order support documents have RLS enabled'
);
select ok(
  case when to_regprocedure('public.activate_dealer_sale_fee_policy(uuid,uuid,uuid,text,text,date,text,text)') is null
    then false
    else has_function_privilege('service_role', 'public.activate_dealer_sale_fee_policy(uuid,uuid,uuid,text,text,date,text,text)', 'execute')
  end,
  'service_role can execute the activation RPC'
);
select ok(
  case when to_regprocedure('public.activate_dealer_sale_fee_policy(uuid,uuid,uuid,text,text,date,text,text)') is null
    then true
    else not has_function_privilege('authenticated', 'public.activate_dealer_sale_fee_policy(uuid,uuid,uuid,text,text,date,text,text)', 'execute')
  end,
  'authenticated cannot execute the activation RPC'
);
select ok(
  case when to_regclass('public.purchase_order_support_documents') is null then false
    else not has_table_privilege('authenticated', 'public.purchase_order_support_documents', 'insert')
      and not has_table_privilege('authenticated', 'public.purchase_order_support_documents', 'update')
      and not has_table_privilege('authenticated', 'public.purchase_order_support_documents', 'delete')
  end,
  'authenticated cannot write purchase order support documents directly'
);
select has_column('public', 'dealer_sale_fee_policy_versions', 'activated_at', 'policy versions record activation time');
select has_column('public', 'dealer_sale_fee_policy_versions', 'superseded_at', 'policy versions record supersession time');
select has_column('public', 'dealer_sale_fee_policy_versions', 'approver_name', 'policy versions record the declared approver');
select has_column('public', 'dealer_sale_fee_policy_versions', 'approver_function', 'policy versions record the declared approver function');
select has_column('public', 'dealer_sale_fee_policy_versions', 'approval_date', 'policy versions record approval date');
select has_column('public', 'dealer_sale_fee_policy_versions', 'evidence_reference', 'policy versions record evidence reference');
select has_column('public', 'dealer_sale_fee_policy_versions', 'evidence_file_path', 'policy versions record evidence path');
select has_column('public', 'dealer_sale_fee_policy_versions', 'activated_by', 'policy versions record activation actor');
select ok(
  exists (
    select 1 from pg_constraint
    where conrelid = 'public.dealer_sale_fee_policy_versions'::regclass
      and pg_get_constraintdef(oid) like '%active%'
  ),
  'policy version status constraint supports activation lifecycle'
);
select ok(
  case when to_regprocedure('public.create_sale_order_with_initial_payment_and_fees(uuid,uuid,jsonb,uuid,text,uuid,uuid,jsonb)') is null
    then false
    else has_function_privilege('service_role', 'public.create_sale_order_with_initial_payment_and_fees(uuid,uuid,jsonb,uuid,text,uuid,uuid,jsonb)', 'execute')
      and not has_function_privilege('authenticated', 'public.create_sale_order_with_initial_payment_and_fees(uuid,uuid,jsonb,uuid,text,uuid,uuid,jsonb)', 'execute')
  end,
  'normal sale RPC keeps its server-only signature'
);
select ok(
  case when to_regprocedure('public.create_sale_order_from_lead_with_quote_and_fees(uuid,uuid,jsonb,uuid,text,uuid,uuid,uuid,uuid,jsonb)') is null
    then false
    else has_function_privilege('service_role', 'public.create_sale_order_from_lead_with_quote_and_fees(uuid,uuid,jsonb,uuid,text,uuid,uuid,uuid,uuid,jsonb)', 'execute')
      and not has_function_privilege('authenticated', 'public.create_sale_order_from_lead_with_quote_and_fees(uuid,uuid,jsonb,uuid,text,uuid,uuid,uuid,uuid,jsonb)', 'execute')
  end,
  'CRM handoff RPC keeps its server-only signature'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into public.purchase_order_support_documents (
  id, dealer_id, purchase_order_id, support_type, reference, source_file_path,
  source_mime, created_by
) values (
  'f8444444-4444-4444-8444-444444444491',
  'f8444444-4444-4444-8444-444444444441',
  'f8444444-4444-4444-8444-444444444482',
  'purchase_agreement', 'CONTRATO-1',
  'f8444444-4444-4444-8444-444444444441/purchases/FEE-ACT-PO-DEALER/agreement.pdf',
  'application/pdf',
  'f8444444-4444-4444-8444-444444444451'
);

select lives_ok(
  $$insert into pg_temp.fee_activation_state
    select 'v1', (public.create_dealer_sale_fee_policy_draft(
      'f8444444-4444-4444-8444-444444444441',
      'f8444444-4444-4444-8444-444444444451',
      '{"schema_version":1,"origin_rules":[]}'::jsonb, null, null
    )->>'id')::uuid$$,
  'legacy v1 draft can still be created'
);
select throws_ok(
  $$select public.activate_dealer_sale_fee_policy(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444451',
    (select version_id from pg_temp.fee_activation_state where key = 'v1'),
    'Profesional', 'Contadora', current_date, 'ACTA-1',
    'f8444444-4444-4444-8444-444444444441/sale-fee-policy/approval.pdf'
  )$$,
  '23514', null,
  'v1 drafts cannot be activated'
);

select lives_ok(
  $$insert into pg_temp.fee_activation_state
    select 'v2', (public.create_dealer_sale_fee_policy_draft(
      'f8444444-4444-4444-8444-444444444441',
      'f8444444-4444-4444-8444-444444444451',
      (select rules from pg_temp.fee_activation_rules where key = 'valid'),
      null, null
    )->>'id')::uuid$$,
  'v2 policy draft can be created without changing the v1 format'
);
select lives_ok(
  $$insert into pg_temp.fee_activation_state
    select 'incomplete_rules', (public.create_dealer_sale_fee_policy_draft(
      'f8444444-4444-4444-8444-444444444441',
      'f8444444-4444-4444-8444-444444444451',
      jsonb_set((select rules from pg_temp.fee_activation_rules where key = 'valid'),
        '{rules,imported,proposal}', '"included"'::jsonb),
      null, null
    )->>'id')::uuid$$,
  'a v2 draft with altered mode proposals can be saved for review'
);
select throws_ok(
  $$select public.activate_dealer_sale_fee_policy(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444451',
    (select version_id from pg_temp.fee_activation_state where key = 'incomplete_rules'),
    'Profesional', 'Contadora', current_date, 'ACTA-2',
    'f8444444-4444-4444-8444-444444444441/sale-fee-policy/approval.pdf'
  )$$,
  '23514', null,
  'activation rejects v2 rules whose approved mode proposals were altered'
);
select lives_ok(
  $$insert into pg_temp.fee_activation_state
    select 'unclassified', (public.create_dealer_sale_fee_policy_draft(
      'f8444444-4444-4444-8444-444444444441',
      'f8444444-4444-4444-8444-444444444451',
      jsonb_set((select rules from pg_temp.fee_activation_rules where key = 'valid'),
        '{origin_rules}', '{}'::jsonb),
      null, null
    )->>'id')::uuid$$,
  'unclassified map can be saved as a draft for correction'
);
select throws_ok(
  $$select public.activate_dealer_sale_fee_policy(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444451',
    (select version_id from pg_temp.fee_activation_state where key = 'unclassified'),
    'Profesional', 'Contadora', current_date, 'ACTA-2',
    'f8444444-4444-4444-8444-444444444441/sale-fee-policy/approval.pdf'
  )$$,
  '23514', null,
  'activation rejects a map missing a currently sellable source'
);
select lives_ok(
  $$insert into pg_temp.fee_activation_state
    select 'additional_unblocked', (public.create_dealer_sale_fee_policy_draft(
      'f8444444-4444-4444-8444-444444444441',
      'f8444444-4444-4444-8444-444444444451',
      jsonb_set((select rules from pg_temp.fee_activation_rules where key = 'valid'),
        '{rules,additional,currently_blocked}', 'false'::jsonb),
      null, null
    )->>'id')::uuid$$,
  'a draft can preserve an explicitly unblocked proposal for rejection at activation'
);
select throws_ok(
  $$select public.activate_dealer_sale_fee_policy(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444451',
    (select version_id from pg_temp.fee_activation_state where key = 'additional_unblocked'),
    'Profesional', 'Contadora', current_date, 'ACTA-2',
    'f8444444-4444-4444-8444-444444444441/sale-fee-policy/approval.pdf'
  )$$,
  '23514', null,
  'activation rejects a draft that enables additional charges'
);

select throws_ok(
  $$select public.activate_dealer_sale_fee_policy(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444452',
    (select version_id from pg_temp.fee_activation_state where key = 'v2'),
    'Profesional', 'Contadora', current_date, 'ACTA-2',
    'f8444444-4444-4444-8444-444444444441/sale-fee-policy/approval.pdf'
  )$$,
  '42501', null,
  'manager cannot activate a dealer policy'
);
select throws_ok(
  $$select public.activate_dealer_sale_fee_policy(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444451',
    (select version_id from pg_temp.fee_activation_state where key = 'v2'),
    ' ', 'Contadora', current_date, 'ACTA-2',
    'f8444444-4444-4444-8444-444444444441/sale-fee-policy/approval.pdf'
  )$$,
  '23514', null,
  'activation requires complete professional declaration fields'
);
select throws_ok(
  $$select public.activate_dealer_sale_fee_policy(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444451',
    (select version_id from pg_temp.fee_activation_state where key = 'v2'),
    'Profesional', 'Contadora', current_date, 'ACTA-2',
    'f8444444-4444-4444-8444-444444444441/sale-fee-policy/missing.pdf'
  )$$,
  '23514', null,
  'activation requires a private PDF evidence object'
);
select throws_ok(
  $$select public.activate_dealer_sale_fee_policy(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444451',
    (select version_id from pg_temp.fee_activation_state where key = 'v2'),
    'Profesional', 'Contadora', current_date, 'ACTA-2',
    'f8444444-4444-4444-8444-444444444441/sale-fee-policy/approval-image.pdf'
  )$$,
  '23514', null,
  'activation rejects a PDF path whose stored MIME is not PDF'
);
select throws_ok(
  $$select public.activate_dealer_sale_fee_policy(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444453',
    (select version_id from pg_temp.fee_activation_state where key = 'v2'),
    'Profesional', 'Contadora', current_date, 'ACTA-2',
    'f8444444-4444-4444-8444-444444444441/sale-fee-policy/approval.pdf'
  )$$,
  '42501', null,
  'another dealer actor cannot activate this dealer policy'
);

select lives_ok(
  $$select public.activate_dealer_sale_fee_policy(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444451',
    (select version_id from pg_temp.fee_activation_state where key = 'v2'),
    'Profesional Declarado', 'Contadora Pública', current_date, 'ACTA-2',
    'f8444444-4444-4444-8444-444444444441/sale-fee-policy/approval.pdf'
  )$$,
  'complete v2 policy with declared professional evidence activates immediately'
);
select is(
  (select count(*)::integer from public.dealer_sale_fee_policy_versions
   where dealer_id = 'f8444444-4444-4444-8444-444444444441' and status = 'active'),
  1,
  'dealer has exactly one active policy version'
);
select is(
  (select to_jsonb(v)->>'approver_name' from public.dealer_sale_fee_policy_versions v
   where v.id = (select version_id from pg_temp.fee_activation_state where key = 'v2')),
  'Profesional Declarado',
  'activation stores the declared approver without asserting external verification'
);

select lives_ok(
  $$insert into pg_temp.fee_activation_state
    select 'v2_second', (public.create_dealer_sale_fee_policy_draft(
      'f8444444-4444-4444-8444-444444444441',
      'f8444444-4444-4444-8444-444444444451',
      (select rules from pg_temp.fee_activation_rules where key = 'valid'),
      null, null
    )->>'id')::uuid$$,
  'a second v2 version can be prepared'
);
select lives_ok(
  $$select public.activate_dealer_sale_fee_policy(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444451',
    (select version_id from pg_temp.fee_activation_state where key = 'v2_second'),
    'Profesional Declarado', 'Contadora Pública', current_date, 'ACTA-3',
    'f8444444-4444-4444-8444-444444444441/sale-fee-policy/approval.pdf'
  )$$,
  'a later activation atomically supersedes the prior version'
);
select is(
  (select status from public.dealer_sale_fee_policy_versions
   where id = (select version_id from pg_temp.fee_activation_state where key = 'v2')),
  'superseded',
  'the prior active version remains in history as superseded'
);
select ok(
  (select superseded_at is not null and activated_at <= superseded_at
   from public.dealer_sale_fee_policy_versions
   where id = (select version_id from pg_temp.fee_activation_state where key = 'v2')),
  'supersession timestamp does not precede activation'
);
select is(
  (select count(*)::integer from public.dealer_sale_fee_policy_versions
   where dealer_id = 'f8444444-4444-4444-8444-444444444441' and status = 'active'),
  1,
  'only one policy version remains active after replacement'
);

select throws_ok(
  $$select public.create_sale_order_with_initial_payment_and_fees(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444454',
    jsonb_build_object(
      'order_no', 'FEE-ACT-STALE',
      'customer_id', 'f8444444-4444-4444-8444-444444444471',
      'vehicle_id', 'f8444444-4444-4444-8444-444444444461',
      'sale_currency', 'DOP', 'sale_type', 'financed',
      'sale_price', 100000, 'subtotal', 100000, 'itbis', 0, 'total', 100000,
      'down_payment', 0, 'financed_amount', 100000,
      'fee_policy_id', (select version_id from pg_temp.fee_activation_state where key = 'v2'),
      'expected_vehicle_updated_at', (select updated_at from public.vehicles where id = 'f8444444-4444-4444-8444-444444444461')
    ),
    null, null, null, null, '[]'::jsonb
  )$$,
  '40001', null,
  'normal sale RPC rejects a stale policy version before creating an order'
);
select throws_ok(
  $$select public.create_sale_order_with_initial_payment_and_fees(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444454',
    jsonb_build_object(
      'order_no', 'FEE-ACT-STALE-VEHICLE',
      'customer_id', 'f8444444-4444-4444-8444-444444444471',
      'vehicle_id', 'f8444444-4444-4444-8444-444444444461',
      'sale_currency', 'DOP', 'sale_type', 'financed',
      'sale_price', 100000, 'subtotal', 100000, 'itbis', 0, 'total', 100000,
      'down_payment', 0, 'financed_amount', 100000,
      'fee_policy_id', (select version_id from pg_temp.fee_activation_state where key = 'v2_second'),
      'expected_vehicle_updated_at', now() - interval '1 day'
    ),
    null, null, null, null, '[]'::jsonb
  )$$,
  '40001', null,
  'normal sale RPC rejects a vehicle changed since the server read it'
);
select throws_ok(
  $$select public.create_sale_order_from_lead_with_quote_and_fees(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444454',
    jsonb_build_object(
      'vehicle_id', 'f8444444-4444-4444-8444-444444444462',
      'fee_policy_id', (select version_id from pg_temp.fee_activation_state where key = 'v2'),
      'expected_vehicle_updated_at', (select updated_at from public.vehicles where id = 'f8444444-4444-4444-8444-444444444462')
    ),
    null, null, null, null,
    'f8444444-4444-4444-8444-444444444492',
    'f8444444-4444-4444-8444-444444444493',
    '[]'::jsonb
  )$$,
  '40001', null,
  'CRM handoff RPC also rejects a stale policy version'
);
select throws_ok(
  $$select public.create_sale_order_with_initial_payment_and_fees(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444454',
    jsonb_build_object(
      'order_no', 'FEE-ACT-NON-CHARGEABLE',
      'customer_id', 'f8444444-4444-4444-8444-444444444471',
      'vehicle_id', 'f8444444-4444-4444-8444-444444444462',
      'sale_currency', 'DOP', 'sale_type', 'financed',
      'sale_price', 100000, 'subtotal', 100000, 'itbis', 0, 'total', 100000,
      'down_payment', 0, 'financed_amount', 100000,
      'fee_policy_id', (select version_id from pg_temp.fee_activation_state where key = 'v2_second'),
      'expected_vehicle_updated_at', (select updated_at from public.vehicles where id = 'f8444444-4444-4444-8444-444444444462')
    ),
    null, null, null, null,
    '[{"concept":"co2","amount":10,"currency":"DOP","mode":"informational","base_amount":10}]'::jsonb
  )$$,
  '23514', 'Los cargos de vehículos importados deben ser cobrables',
  'active sale RPC rejects informational imported fees'
);
select lives_ok(
  $$select public.create_sale_order_with_initial_payment_and_fees(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444454',
    jsonb_build_object(
      'order_no', 'FEE-ACT-LOCAL',
      'customer_id', 'f8444444-4444-4444-8444-444444444471',
      'vehicle_id', 'f8444444-4444-4444-8444-444444444461',
      'sale_currency', 'DOP', 'sale_type', 'financed',
      'sale_price', 100000, 'subtotal', 100000, 'itbis', 0, 'total', 100000,
      'down_payment', 0, 'financed_amount', 100000,
      'placa_amount', 5, 'marbete_amount', 6, 'co2_amount', 7,
      'fee_policy_id', (select version_id from pg_temp.fee_activation_state where key = 'v2_second'),
      'expected_vehicle_updated_at', (select updated_at from public.vehicles where id = 'f8444444-4444-4444-8444-444444444461')
    ),
    null, null, null, null, '[]'::jsonb
  )$$,
  'a local vehicle sale proceeds without automatic fee lines'
);
select is(
  (select placa_amount + marbete_amount + co2_amount
   from public.sale_orders where order_no = 'FEE-ACT-LOCAL'),
  0::numeric,
  'active local policy clears client-supplied charge amounts'
);
select lives_ok(
  $$select public.create_sale_order_with_initial_payment_and_fees(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444454',
    jsonb_build_object(
      'order_no', 'FEE-ACT-IMPORT',
      'customer_id', 'f8444444-4444-4444-8444-444444444471',
      'vehicle_id', 'f8444444-4444-4444-8444-444444444462',
      'sale_currency', 'DOP', 'sale_type', 'financed',
      'sale_price', 100000, 'subtotal', 100000, 'itbis', 0, 'total', 100000,
      'down_payment', 0, 'financed_amount', 100000,
      'fee_policy_id', (select version_id from pg_temp.fee_activation_state where key = 'v2_second'),
      'expected_vehicle_updated_at', (select updated_at from public.vehicles where id = 'f8444444-4444-4444-8444-444444444462')
    ),
    null, null, null, null,
    '[{"concept":"placa","amount":10,"currency":"DOP","mode":"additional","base_amount":10,"policy_version":"client-value","sort_order":1}]'::jsonb
  )$$,
  'imported vehicle sale stores chargeable charges'
);
select is(
  (select placa_amount from public.sale_orders where order_no = 'FEE-ACT-IMPORT'),
  10.00::numeric,
  'chargeable imported fees populate the order charge columns'
);
select is(
  (select mode from public.sale_order_fees
   where sale_order_id = (select id from public.sale_orders where order_no = 'FEE-ACT-IMPORT')
     and concept = 'placa'),
  'additional'::text,
  'imported fee lines persist the chargeable mode'
);
select is(
  (select policy_version from public.sale_order_fees
   where sale_order_id = (select id from public.sale_orders where order_no = 'FEE-ACT-IMPORT')
     and concept = 'placa'),
  (select version_id::text from pg_temp.fee_activation_state where key = 'v2_second'),
  'the database stamps the active policy id instead of trusting the fee payload'
);
select throws_ok(
  $$select public.create_sale_order_with_initial_payment_and_fees(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444454',
    jsonb_build_object(
      'order_no', 'FEE-ACT-DEALER-PRICE-MISMATCH',
      'customer_id', 'f8444444-4444-4444-8444-444444444471',
      'vehicle_id', 'f8444444-4444-4444-8444-444444444464',
      'sale_currency', 'DOP', 'sale_type', 'financed',
      'sale_price', 100000, 'subtotal', 100000, 'itbis', 0, 'total', 100000,
      'down_payment', 0, 'financed_amount', 100000,
      'fee_policy_id', (select version_id from pg_temp.fee_activation_state where key = 'v2_second'),
      'expected_vehicle_updated_at', (select updated_at from public.vehicles where id = 'f8444444-4444-4444-8444-444444444464')
    ),
    null, null, null, null,
    '[{"concept":"placa","amount":10,"currency":"DOP","mode":"included","base_amount":10}]'::jsonb
  )$$,
  '23514', null,
  'dealer purchase rejects a one-cent difference from the unique purchase item'
);
select lives_ok(
  $$select public.create_sale_order_with_initial_payment_and_fees(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444454',
    jsonb_build_object(
      'order_no', 'FEE-ACT-DEALER-VALID',
      'customer_id', 'f8444444-4444-4444-8444-444444444471',
      'vehicle_id', 'f8444444-4444-4444-8444-444444444463',
      'sale_currency', 'DOP', 'sale_type', 'financed',
      'sale_price', 100000, 'subtotal', 100000, 'itbis', 0, 'total', 100000,
      'down_payment', 0, 'financed_amount', 100000,
      'fee_policy_id', (select version_id from pg_temp.fee_activation_state where key = 'v2_second'),
      'expected_vehicle_updated_at', (select updated_at from public.vehicles where id = 'f8444444-4444-4444-8444-444444444463')
    ),
    null, null, null, null,
    '[{"concept":"placa","amount":10,"currency":"DOP","mode":"included","base_amount":10,"policy_version":"client-value"}]'::jsonb
  )$$,
  'dealer purchase accepts exact .01 + .18 = .19 price with active private support'
);
select is(
  (select policy_version from public.sale_order_fees
   where sale_order_id = (select id from public.sale_orders where order_no = 'FEE-ACT-DEALER-VALID')
     and concept = 'placa'),
  (select version_id::text from pg_temp.fee_activation_state where key = 'v2_second'),
  'dealer purchase included charge records the active policy version'
);
select throws_ok(
  $$select public.create_sale_order_with_initial_payment_and_fees(
    'f8444444-4444-4444-8444-444444444441',
    'f8444444-4444-4444-8444-444444444454',
    jsonb_build_object(
      'order_no', 'FEE-ACT-CONSIGNMENT',
      'customer_id', 'f8444444-4444-4444-8444-444444444471',
      'vehicle_id', 'f8444444-4444-4444-8444-444444444465',
      'sale_currency', 'DOP', 'sale_type', 'financed',
      'sale_price', 100000, 'subtotal', 100000, 'itbis', 0, 'total', 100000,
      'down_payment', 0, 'financed_amount', 100000,
      'fee_policy_id', (select version_id from pg_temp.fee_activation_state where key = 'v2_second'),
      'expected_vehicle_updated_at', (select updated_at from public.vehicles where id = 'f8444444-4444-4444-8444-444444444465')
    ),
    null, null, null, null, '[]'::jsonb
  )$$,
  '23514', null,
  'active policy rejects an excluded consignment source'
);
insert into public.invoices (dealer_id, invoice_no, ncf_type, ncf, customer_name, order_id)
values (
  'f8444444-4444-4444-8444-444444444441',
  'FEE-ACT-INV', 'B02', 'B0200000091', 'Cliente Fee',
  (select id from public.sale_orders where order_no = 'FEE-ACT-IMPORT')
);
select is(
  (select fee_breakdown -> 0 ->> 'policy_version' from public.invoices where invoice_no = 'FEE-ACT-INV'),
  (select version_id::text from pg_temp.fee_activation_state where key = 'v2_second'),
  'invoice snapshot preserves the active policy version reference'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', 'f8444444-4444-4444-8444-444444444451', true);
select is(
  (select count(*) from public.purchase_order_support_documents),
  1::bigint,
  'dealer A owner can read its purchase order support documents'
);
select set_config('request.jwt.claim.sub', 'f8444444-4444-4444-8444-444444444453', true);
select is(
  (select count(*) from public.purchase_order_support_documents),
  0::bigint,
  'dealer B owner cannot read dealer A support documents'
);
select set_config('request.jwt.claim.sub', 'f8444444-4444-4444-8444-444444444452', true);
select is(
  (select count(*) from public.purchase_order_support_documents),
  1::bigint,
  'dealer manager can read tenant purchase support without policy mutation rights'
);
select set_config('request.jwt.claim.sub', 'f8444444-4444-4444-8444-444444444454', true);
select is(
  (select count(*) from public.purchase_order_support_documents),
  1::bigint,
  'dealer sales can read support documents granted by purchases permission'
);
select throws_ok(
  $$insert into public.purchase_order_support_documents (
      dealer_id, purchase_order_id, support_type, source_file_path, source_mime
    ) values (
      'f8444444-4444-4444-8444-444444444441',
      'f8444444-4444-4444-8444-444444444481',
      'other', 'forged.pdf', 'application/pdf'
    )$$,
  '42501', null,
  'authenticated cannot write purchase support metadata directly'
);

reset role;
select * from finish();
rollback;
