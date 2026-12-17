create extension if not exists pgtap with schema extensions;

begin;
select plan(18);

insert into public.dealers (id, name, slug, status)
values ('c3610000-0000-4000-8000-000000000001', 'Superseded C36', 'superseded-c36', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'c3610000-0000-4000-8000-000000000011',
  'authenticated', 'authenticated', 'superseded-fin@example.test', '', now(),
  '', '', '', '', '', '', '', '{"provider":"email","providers":["email"]}',
  '{"full_name":"Superseded Finance"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'c3610000-0000-4000-8000-000000000001', role = 'finance'
where id = 'c3610000-0000-4000-8000-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name,
   effective_from, approved_at, approver_name, approver_function, evidence_reference)
values
  ('c3610000-0000-4000-8000-000000000001', 1, 'active', 'Superseded C36', '000000361',
   'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('c3610000-0000-4000-8000-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.accounting_accounts (id, dealer_id, code, name, type) values
  ('c3610000-0000-4000-8000-000000000101', 'c3610000-0000-4000-8000-000000000001', '1200', 'Inventario', 'asset'),
  ('c3610000-0000-4000-8000-000000000102', 'c3610000-0000-4000-8000-000000000001', '2100', 'CxP', 'liability'),
  ('c3610000-0000-4000-8000-000000000103', 'c3610000-0000-4000-8000-000000000001', '5100', 'Costo de venta', 'expense'),
  ('c3610000-0000-4000-8000-000000000104', 'c3610000-0000-4000-8000-000000000001', '1300', 'ITBIS adelantado', 'asset');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id) values
  ('c3610000-0000-4000-8000-000000000001', 'purchase_credit', 'inventory', 'c3610000-0000-4000-8000-000000000101'),
  ('c3610000-0000-4000-8000-000000000001', 'purchase_credit', 'accounts_payable', 'c3610000-0000-4000-8000-000000000102'),
  ('c3610000-0000-4000-8000-000000000001', 'purchase_credit', 'tax_receivable', 'c3610000-0000-4000-8000-000000000104'),
  ('c3610000-0000-4000-8000-000000000001', 'vehicle_cost_capitalized', 'inventory', 'c3610000-0000-4000-8000-000000000101'),
  ('c3610000-0000-4000-8000-000000000001', 'vehicle_cost_capitalized', 'accounts_payable', 'c3610000-0000-4000-8000-000000000102'),
  ('c3610000-0000-4000-8000-000000000001', 'cost_of_sale', 'cost_of_sales', 'c3610000-0000-4000-8000-000000000103'),
  ('c3610000-0000-4000-8000-000000000001', 'cost_of_sale', 'inventory', 'c3610000-0000-4000-8000-000000000101');

insert into public.suppliers (id, dealer_id, name)
values ('c3610000-0000-4000-8000-000000000201', 'c3610000-0000-4000-8000-000000000001', 'Proveedor Superseded');
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, year, source, status)
values ('c3610000-0000-4000-8000-000000000202', 'c3610000-0000-4000-8000-000000000001',
        'STK-SUP-1', '1HGBH41JXMN109361', 'Toyota', 'Corolla', 2023, 'dealer_purchase', 'available');
insert into public.purchase_orders (id, dealer_id, po_no, supplier_id, subtotal, itbis, total, currency)
values ('c3610000-0000-4000-8000-000000000203', 'c3610000-0000-4000-8000-000000000001',
        'PO-SUP-1', 'c3610000-0000-4000-8000-000000000201', 100, 0, 100, 'DOP');
insert into public.purchase_order_items (dealer_id, purchase_order_id, vehicle_id, description, amount, itbis, currency)
values ('c3610000-0000-4000-8000-000000000001', 'c3610000-0000-4000-8000-000000000203',
        'c3610000-0000-4000-8000-000000000202', 'Compra', 100, 0, 'DOP');
insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, purchase_order_id, supplier_name, supplier_document_type,
  supplier_document_enc, supplier_document_hash, ncf, source_file_path, source_mime,
  issue_date, expense_type, currency, exchange_rate, amount_goods
) values (
  'c3610000-0000-4000-8000-000000000204', 'c3610000-0000-4000-8000-000000000001',
  'c3610000-0000-4000-8000-000000000201', 'c3610000-0000-4000-8000-000000000203',
  'Proveedor Superseded', 1, 'enc-sup', 'hash-sup', 'B0100000361',
  'superseded/606.pdf', 'application/pdf', '2026-11-15', 1, 'DOP', 1, 100
);

insert into public.vehicle_cost_components (
  id, dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization,
  validation_status, accounting_status, payment_channel, supplier_tax_document_id
) values (
  'c3610000-0000-4000-8000-000000000301', 'c3610000-0000-4000-8000-000000000001',
  'c3610000-0000-4000-8000-000000000202', 'freight', 1, 'DOP', 1, 'capitalize',
  'validated', 'failed', 'accounts_payable', null
), (
  'c3610000-0000-4000-8000-000000000302', 'c3610000-0000-4000-8000-000000000001',
  'c3610000-0000-4000-8000-000000000202', 'freight', 1, 'DOP', 1, 'capitalize',
  'pending', 'pending', 'accounts_payable', null
);

insert into public.accounting_event_outbox (
  id, dealer_id, event_type, source_type, source_id, entry_date, description,
  amounts, currency, exchange_rate, status, attempts, last_error
) values
  ('c3610000-0000-4000-8000-000000000401', 'c3610000-0000-4000-8000-000000000001',
   'vehicle_cost_capitalized', 'vehicle_cost_component', 'c3610000-0000-4000-8000-000000000301',
   '2026-11-15', 'Costo fallido', '{"inventory":1,"accounts_payable":1}', 'DOP', 1,
   'failed', 3, 'fallo original costo'),
  ('c3610000-0000-4000-8000-000000000402', 'c3610000-0000-4000-8000-000000000001',
   'cost_of_sale', 'vehicle_cost_cogs_adjustment', 'c3610000-0000-4000-8000-000000000301',
   '2026-11-15', 'COGS fallido', '{"cost_of_sales":1,"inventory":1}', 'DOP', 1,
   'failed', 2, 'fallo original COGS'),
  ('c3610000-0000-4000-8000-000000000403', 'c3610000-0000-4000-8000-000000000001',
   'vehicle_cost_capitalized', 'vehicle_cost_component', 'c3610000-0000-4000-8000-000000000302',
   '2026-11-15', 'Costo pendiente intentado', '{"inventory":1,"accounts_payable":1}', 'DOP', 1,
   'failed', 1, 'fallo original costo pendiente'),
  ('c3610000-0000-4000-8000-000000000404', 'c3610000-0000-4000-8000-000000000001',
   'cost_of_sale', 'vehicle_cost_cogs_adjustment', 'c3610000-0000-4000-8000-000000000302',
   '2026-11-15', 'COGS pendiente intentado', '{"cost_of_sales":1,"inventory":1}', 'DOP', 1,
   'pending', 2, 'historial COGS pendiente');

select public.enqueue_accounting_event(
  'c3610000-0000-4000-8000-000000000001', 'interest_income', 'superseded_retry_control',
  'c3610000-0000-4000-8000-000000000501', '2026-11-15', 'Failed genuino conserva retry',
  '{"accounts_receivable":1,"interest_income":1}', 'DOP', 1, '{}'
);
update public.accounting_event_outbox
set status = 'failed', attempts = 4, last_error = 'failed no superseded'
where dealer_id = 'c3610000-0000-4000-8000-000000000001'
  and source_type = 'superseded_retry_control';

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select ok(
  has_function_privilege(
    'service_role',
    'public.decide_vehicle_cost_component(uuid,uuid,uuid,uuid,text,uuid,uuid,uuid,boolean,text)',
    'EXECUTE'
  )
  and not has_function_privilege(
    'service_role',
    'public.validate_vehicle_cost_component(uuid,uuid,uuid,uuid,text,uuid,uuid,uuid,boolean)',
    'EXECUTE'
  )
  and not has_function_privilege(
    'service_role',
    'public._validate_vehicle_cost_component_task1(uuid,uuid,uuid,uuid,text,uuid,uuid,uuid,boolean)',
    'EXECUTE'
  )
  and not has_function_privilege(
    'authenticated',
    'public.decide_vehicle_cost_component(uuid,uuid,uuid,uuid,text,uuid,uuid,uuid,boolean,text)',
    'EXECUTE'
  )
  and not has_function_privilege(
    'anon',
    'public.decide_vehicle_cost_component(uuid,uuid,uuid,uuid,text,uuid,uuid,uuid,boolean,text)',
    'EXECUTE'
  )
  and not has_function_privilege(
    'authenticated',
    'public.validate_vehicle_cost_component(uuid,uuid,uuid,uuid,text,uuid,uuid,uuid,boolean)',
    'EXECUTE'
  )
  and not has_function_privilege(
    'anon',
    'public.validate_vehicle_cost_component(uuid,uuid,uuid,uuid,text,uuid,uuid,uuid,boolean)',
    'EXECUTE'
  ),
  'solo service_role ejecuta la decisión auditada; la validación directa e interna no son ejecutables'
);

select lives_ok(
  $$select public.decide_vehicle_cost_component(
    'c3610000-0000-4000-8000-000000000001', 'c3610000-0000-4000-8000-000000000011',
    'c3610000-0000-4000-8000-000000000301', 'c3610000-0000-4000-8000-000000000202',
    'accounts_payable', null, null, 'c3610000-0000-4000-8000-000000000204', false, null
  )$$,
  'vincular factura 606 posteada permite corregir componente failed ya validado'
);

select is(
  (select count(*) from public.accounting_event_outbox
   where dealer_id = 'c3610000-0000-4000-8000-000000000001'
     and id in ('c3610000-0000-4000-8000-000000000401', 'c3610000-0000-4000-8000-000000000402')
     and status = 'superseded'),
  2::bigint,
  'fencea a superseded tanto el evento de costo como su ajuste COGS'
);
select ok(
  (select accounting_status = 'already_posted'
      and supplier_tax_document_id = 'c3610000-0000-4000-8000-000000000204'
      and journal_entry_id is null
   from public.vehicle_cost_components
   where id = 'c3610000-0000-4000-8000-000000000301'),
  'el componente queda vinculado sin reportar un asiento propio posteado'
);
select lives_ok(
  $$select public.decide_vehicle_cost_component(
    'c3610000-0000-4000-8000-000000000001', 'c3610000-0000-4000-8000-000000000011',
    'c3610000-0000-4000-8000-000000000302', 'c3610000-0000-4000-8000-000000000202',
    'accounts_payable', null, null, 'c3610000-0000-4000-8000-000000000204', true, null
  )$$,
  'vincular costo pending con factura elegible fencea su intento propio aunque p_already_posted sea true'
);
select ok(
  (select accounting_status = 'already_posted'
      and supplier_tax_document_id = 'c3610000-0000-4000-8000-000000000204'
      and journal_entry_id is null
   from public.vehicle_cost_components
   where id = 'c3610000-0000-4000-8000-000000000302')
  and (select status = 'superseded' and attempts = 1 and last_error = 'fallo original costo pendiente'
       from public.accounting_event_outbox where id = 'c3610000-0000-4000-8000-000000000403')
  and (select status = 'superseded' and attempts = 2 and last_error = 'historial COGS pendiente'
       from public.accounting_event_outbox where id = 'c3610000-0000-4000-8000-000000000404'),
  'el vínculo pending conserva intentos/historial y deja terminales ambos outboxes sin asiento propio'
);
select is(
  (select count(*) from public.journal_entries
   where dealer_id = 'c3610000-0000-4000-8000-000000000001'
     and source_id = 'c3610000-0000-4000-8000-000000000302'
     and source_type in ('vehicle_cost_component', 'vehicle_cost_cogs_adjustment')),
  0::bigint,
  'vincular costo pending no crea asiento costo ni COGS duplicado'
);
select is(
  (select count(*)
   from public.accounting_event_outbox o
   join public.journal_entries e
     on e.dealer_id = o.dealer_id and e.id = o.processed_entry_id
   where o.dealer_id = 'c3610000-0000-4000-8000-000000000001'
     and o.event_type = 'purchase_credit'
     and o.source_type = 'supplier_tax_document'
     and o.source_id = 'c3610000-0000-4000-8000-000000000204'
     and o.status = 'processed'
     and o.attempts = 1
     and e.status = 'posted'
     and e.reversal_of is null),
  1::bigint,
  'vincular no reintenta ni altera el evento posteado de la factura 606'
);
select is(
  public.process_accounting_event('c3610000-0000-4000-8000-000000000401'),
  null::uuid,
  'procesador directo no procesa un evento superseded'
);
select lives_ok(
  $$select public.retry_accounting_event('c3610000-0000-4000-8000-000000000401')$$,
  'retry manual no rearma un evento superseded'
);
select ok(
  (select status = 'superseded' and attempts = 3 and last_error = 'fallo original costo'
   from public.accounting_event_outbox where id = 'c3610000-0000-4000-8000-000000000401')
  and (select status = 'superseded' and attempts = 2 and last_error = 'fallo original COGS'
       from public.accounting_event_outbox where id = 'c3610000-0000-4000-8000-000000000402'),
  'processor y retry preservan estado terminal e historial de ambos eventos'
);

create temporary table superseded_recovery_result as
select public.recover_failed_accounting_events('c3610000-0000-4000-8000-000000000001', 10) as result;
select is(
  ((select result from superseded_recovery_result)->>'attempted')::integer,
  1,
  'recovery solo intenta el failed genuino que nunca fue superseded'
);
select is(
  (select count(*) from public.journal_entries
   where dealer_id = 'c3610000-0000-4000-8000-000000000001'
     and source_id = 'c3610000-0000-4000-8000-000000000301'
     and source_type in ('vehicle_cost_component', 'vehicle_cost_cogs_adjustment')),
  0::bigint,
  'ni el componente ni el COGS generan asiento duplicado al vincular o recuperar'
);
select is(
  (select count(*) from public.accounting_event_outbox
   where dealer_id = 'c3610000-0000-4000-8000-000000000001'
     and source_id = 'c3610000-0000-4000-8000-000000000301'
     and status in ('pending', 'failed')),
  0::bigint,
  'los eventos superseded no quedan en la cola retryable que bloquea cierres'
);

reset role;
alter table public.vehicle_cost_components
  disable trigger vehicle_cost_components_validated_immutable;
update public.vehicle_cost_components
set supplier_tax_document_id = null, validation_status = 'pending', accounting_status = 'pending'
where id = 'c3610000-0000-4000-8000-000000000301';
alter table public.vehicle_cost_components
  enable trigger vehicle_cost_components_validated_immutable;
set local role service_role;

select throws_ok(
  $$select public.decide_vehicle_cost_component(
    'c3610000-0000-4000-8000-000000000001', 'c3610000-0000-4000-8000-000000000011',
    'c3610000-0000-4000-8000-000000000301', 'c3610000-0000-4000-8000-000000000202',
    'accounts_payable', null, null, null, false, null
  )$$,
  '23514', null,
  'desvincular no permite revalidar sin factura cuando su outbox ya es terminal'
);
select ok(
  (select validation_status = 'pending' and accounting_status = 'pending'
      and supplier_tax_document_id is null and journal_entry_id is null
   from public.vehicle_cost_components where id = 'c3610000-0000-4000-8000-000000000301')
  and (select count(*) = 2 and bool_and(status = 'superseded')
       from public.accounting_event_outbox
       where id in ('c3610000-0000-4000-8000-000000000401', 'c3610000-0000-4000-8000-000000000402'))
  and not exists (
    select 1 from public.journal_entries
    where dealer_id = 'c3610000-0000-4000-8000-000000000001'
      and source_id = 'c3610000-0000-4000-8000-000000000301'
      and source_type in ('vehicle_cost_component', 'vehicle_cost_cogs_adjustment')
  ),
  'desvincular deja el componente corregible, pero no rearma outboxes ni crea asiento'
);
select is(
  (select count(*) from public.accounting_event_outbox
   where dealer_id = 'c3610000-0000-4000-8000-000000000001'
     and source_type = 'superseded_retry_control'
     and source_id = 'c3610000-0000-4000-8000-000000000501'
     and status = 'failed' and attempts = 5),
  1::bigint,
  'un failed genuino conserva su outbox original e historial de intentos tras recovery'
);
select public.retry_accounting_event(
  (select id from public.accounting_event_outbox where source_type = 'superseded_retry_control')
);
select is(
  (select count(*) from public.accounting_event_outbox
   where dealer_id = 'c3610000-0000-4000-8000-000000000001'
     and source_type = 'superseded_retry_control'
     and source_id = 'c3610000-0000-4000-8000-000000000501'
     and status = 'pending' and attempts = 5),
  1::bigint,
  'retry normal sigue habilitado y reutiliza el mismo evento failed nunca superseded'
);

select * from finish();
rollback;
