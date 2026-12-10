begin;
select plan(12);

insert into public.dealers (id, name, slug) values
  ('f3111111-1111-4111-8111-111111111111', 'Dealer Exception', 'dealer-exception'),
  ('f3222222-2222-4222-8222-222222222222', 'Dealer Other', 'dealer-other-exception');

insert into auth.users (id, email) values
  ('f3111111-1111-4111-8111-000000000001', 'manager@exception.test'),
  ('f3111111-1111-4111-8111-000000000002', 'sales@exception.test');

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'f3111111-1111-4111-8111-111111111111', full_name = 'Gerencia', role = 'manager'
where id = 'f3111111-1111-4111-8111-000000000001';
update public.profiles
set dealer_id = 'f3111111-1111-4111-8111-111111111111', full_name = 'Ventas', role = 'sales'
where id = 'f3111111-1111-4111-8111-000000000002';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.customers (id, dealer_id, full_name)
values ('f3111111-1111-4111-8111-000000000010', 'f3111111-1111-4111-8111-111111111111', 'Cliente');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status)
values ('f3111111-1111-4111-8111-000000000020', 'f3111111-1111-4111-8111-111111111111', 'STK-EX', 'VINEXCEPT1234567', 'Toyota', 'Corolla', 'available');

insert into public.sale_orders (id, dealer_id, order_no, status, sale_type, customer_id, vehicle_id, sale_price, total)
values ('f3111111-1111-4111-8111-000000000030', 'f3111111-1111-4111-8111-111111111111', 'OV-EX', 'draft', 'cash', 'f3111111-1111-4111-8111-000000000010', 'f3111111-1111-4111-8111-000000000020', 500000, 500000);

insert into public.sale_document_policies (id, dealer_id, modality, version)
values ('f3111111-1111-4111-8111-000000000040', 'f3111111-1111-4111-8111-111111111111', 'bank_cash', 1);
insert into public.sale_document_policy_requirements (dealer_id, policy_id, stage, document_code) values
  ('f3111111-1111-4111-8111-111111111111', 'f3111111-1111-4111-8111-000000000040', 'before_confirm', 'conozca_cliente'),
  ('f3111111-1111-4111-8111-111111111111', 'f3111111-1111-4111-8111-000000000040', 'before_invoice', 'conozca_cliente'),
  ('f3111111-1111-4111-8111-111111111111', 'f3111111-1111-4111-8111-000000000040', 'before_invoice', 'contrato_venta_vehiculo'),
  ('f3111111-1111-4111-8111-111111111111', 'f3111111-1111-4111-8111-000000000040', 'before_delivery', 'conduce_vehiculo');
select public.approve_sale_document_policy('f3111111-1111-4111-8111-000000000040', 'f3111111-1111-4111-8111-000000000001', 'Gerente', 'evidence://policy');
select public.activate_sale_document_policy('f3111111-1111-4111-8111-000000000040', 'f3111111-1111-4111-8111-000000000001');

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

select throws_ok(
  $$select public.grant_sale_document_exception(
    'f3111111-1111-4111-8111-111111111111', 'f3111111-1111-4111-8111-000000000002',
    'f3111111-1111-4111-8111-000000000030', 'before_confirm', 'conozca_cliente', 'Autorizado por gerencia'
  )$$,
  '42501', null, 'no gerencia role cannot grant a document exception'
);
select throws_ok(
  $$select public.grant_sale_document_exception(
    'f3111111-1111-4111-8111-111111111111', 'f3111111-1111-4111-8111-000000000001',
    'f3111111-1111-4111-8111-000000000030', 'before_confirm', 'conozca_cliente', '  '
  )$$,
  '22023', null, 'exception requires a non-empty reason'
);
select throws_ok(
  $$select public.grant_sale_document_exception(
    'f3222222-2222-4222-8222-222222222222', 'f3111111-1111-4111-8111-000000000001',
    'f3111111-1111-4111-8111-000000000030', 'before_confirm', 'conozca_cliente', 'Intento cross-tenant'
  )$$,
  '42501', null, 'exception cannot cross the actor or order tenant'
);
select throws_ok(
  $$select public.grant_sale_document_exception(
    'f3111111-1111-4111-8111-111111111111', 'f3111111-1111-4111-8111-000000000001',
    'f3111111-1111-4111-8111-000000000030', 'before_invoice', 'conozca_cliente', 'Anticipada'
  )$$,
  '23514', null, 'draft sale cannot receive an exception for the invoice stage'
);

select lives_ok(
  $$select public.grant_sale_document_exception(
    'f3111111-1111-4111-8111-111111111111', 'f3111111-1111-4111-8111-000000000001',
    'f3111111-1111-4111-8111-000000000030', 'before_confirm', 'conozca_cliente', 'Excepción aprobada'
  )$$,
  'gerencia can grant an exception for an active policy requirement'
);
select is(
  (public.validate_sale_order_documents('f3111111-1111-4111-8111-000000000030', 'f3111111-1111-4111-8111-111111111111', 'before_confirm')->>'allowed')::boolean,
  true,
  'current exception waives only its exact policy requirement'
);
select ok(
  'contrato_venta_vehiculo' = any(array(
    select jsonb_array_elements_text(public.validate_sale_order_documents(
      'f3111111-1111-4111-8111-000000000030', 'f3111111-1111-4111-8111-111111111111', 'before_invoice'
    )->'missing_codes')
  )),
  'exception does not waive another stage requirement'
);
select is(
  (select count(*)::int from public.sale_document_exceptions
   where dealer_id = 'f3111111-1111-4111-8111-111111111111'
     and sale_order_id = 'f3111111-1111-4111-8111-000000000030'
     and policy_id = 'f3111111-1111-4111-8111-000000000040'
     and stage = 'before_confirm' and document_code = 'conozca_cliente'
     and actor_profile_id = 'f3111111-1111-4111-8111-000000000001'
     and reason = 'Excepción aprobada'
     and created_at is not null),
  1,
  'exception persists dealer, sale, modality policy, requirement, reason, actor and timestamp'
);
select ok(
  exists (
    select 1 from public.audit_logs
    where dealer_id = 'f3111111-1111-4111-8111-111111111111'
      and actor_id = 'f3111111-1111-4111-8111-000000000001'
      and entity = 'sale_document_exception'
      and meta->>'reason' = 'Excepción aprobada'
      and meta->>'stage' = 'before_confirm'
      and meta->>'document_code' = 'conozca_cliente'
  ),
  'exception writes the reason and exact scope to the audit log'
);
select ok(
  not has_function_privilege('authenticated', 'public.grant_sale_document_exception(uuid, uuid, uuid, text, text, text)', 'EXECUTE')
  and has_function_privilege('service_role', 'public.grant_sale_document_exception(uuid, uuid, uuid, text, text, text)', 'EXECUTE'),
  'exception RPC is explicitly restricted to the trusted server role'
);

reset role;
insert into public.sale_document_policies (id, dealer_id, modality, version)
values ('f3111111-1111-4111-8111-000000000041', 'f3111111-1111-4111-8111-111111111111', 'bank_cash', 2);
insert into public.sale_document_policy_requirements (dealer_id, policy_id, stage, document_code) values
  ('f3111111-1111-4111-8111-111111111111', 'f3111111-1111-4111-8111-000000000041', 'before_confirm', 'conozca_cliente'),
  ('f3111111-1111-4111-8111-111111111111', 'f3111111-1111-4111-8111-000000000041', 'before_invoice', 'contrato_venta_vehiculo'),
  ('f3111111-1111-4111-8111-111111111111', 'f3111111-1111-4111-8111-000000000041', 'before_delivery', 'conduce_vehiculo');
select public.approve_sale_document_policy('f3111111-1111-4111-8111-000000000041', 'f3111111-1111-4111-8111-000000000001', 'Gerente', 'evidence://policy-v2');
select public.activate_sale_document_policy('f3111111-1111-4111-8111-000000000041', 'f3111111-1111-4111-8111-000000000001');
select is(
  (public.validate_sale_order_documents('f3111111-1111-4111-8111-000000000030', 'f3111111-1111-4111-8111-111111111111', 'before_confirm')->>'allowed')::boolean,
  false,
  'exception for retired policy is unusable after the active policy changes'
);
update public.sale_orders set sale_type = 'financed'
where id = 'f3111111-1111-4111-8111-000000000030';
select is(
  (public.validate_sale_order_documents('f3111111-1111-4111-8111-000000000030', 'f3111111-1111-4111-8111-111111111111', 'before_confirm')->>'allowed')::boolean,
  false,
  'exception does not carry over when the sale modality changes'
);

select * from finish();
rollback;
