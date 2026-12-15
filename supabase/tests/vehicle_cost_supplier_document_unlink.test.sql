create extension if not exists pgtap with schema extensions;

begin;
select plan(32);

insert into public.dealers (id, name, slug, status)
values
  ('c1700000-0000-4000-8000-000000000001', 'Cost Unlink', 'cost-unlink-16', 'active'),
  ('c1700000-0000-4000-8000-000000000002', 'Cost Unlink Other', 'cost-unlink-16-other', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
(
  '00000000-0000-0000-0000-000000000000', 'c1700000-0000-4000-8000-000000000011',
  'authenticated', 'authenticated', 'cost-unlink-finance@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Cost Unlink Finance"}', now(), now()
),
(
  '00000000-0000-0000-0000-000000000000', 'c1700000-0000-4000-8000-000000000012',
  'authenticated', 'authenticated', 'cost-unlink-viewer@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Cost Unlink Viewer"}', now(), now()
),
(
  '00000000-0000-0000-0000-000000000000', 'c1700000-0000-4000-8000-000000000013',
  'authenticated', 'authenticated', 'cost-unlink-other-finance@example.test', '', now(),
  '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Other Dealer Finance"}', now(), now()
);

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles
set dealer_id = 'c1700000-0000-4000-8000-000000000001', role = 'finance'
where id = 'c1700000-0000-4000-8000-000000000011';
update public.profiles
set dealer_id = 'c1700000-0000-4000-8000-000000000001', role = 'viewer'
where id = 'c1700000-0000-4000-8000-000000000012';
update public.profiles
set dealer_id = 'c1700000-0000-4000-8000-000000000002', role = 'finance'
where id = 'c1700000-0000-4000-8000-000000000013';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, year, source, status)
values
  ('c1700000-0000-4000-8000-000000000021', 'c1700000-0000-4000-8000-000000000001',
   'STK-UNLINK-1', '1HGBH41JXMN109136', 'Honda', 'Civic', 2023, 'dealer_purchase', 'available'),
  ('c1700000-0000-4000-8000-000000000022', 'c1700000-0000-4000-8000-000000000001',
   'STK-UNLINK-2', '1HGBH41JXMN109137', 'Honda', 'Accord', 2023, 'dealer_purchase', 'available');

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_services, amount_goods,
  itbis_facturado, source_file_path, source_mime, currency, exchange_rate,
  default_payment_form, created_by
) values
  ('c1700000-0000-4000-8000-000000000031', 'c1700000-0000-4000-8000-000000000001',
   'Proveedor unlink', 1, 'enc-cost-unlink-1', 'hash-cost-unlink-1', 'B0100000170',
   '2026-12-01', 2, 100, 0, 18, 'c1700000/606/unlink-1.pdf', 'application/pdf',
   'DOP', 1, 4, 'c1700000-0000-4000-8000-000000000011'),
  ('c1700000-0000-4000-8000-000000000032', 'c1700000-0000-4000-8000-000000000001',
   'Proveedor unlink', 1, 'enc-cost-unlink-2', 'hash-cost-unlink-2', 'B0100000171',
   '2026-12-02', 2, 100, 0, 18, 'c1700000/606/unlink-2.pdf', 'application/pdf',
   'DOP', 1, 4, 'c1700000-0000-4000-8000-000000000011');

insert into public.vehicle_cost_components (
  id, dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization,
  validation_status, accounting_status, supplier_tax_document_id
) values
  ('c1700000-0000-4000-8000-000000000041', 'c1700000-0000-4000-8000-000000000001',
   'c1700000-0000-4000-8000-000000000021', 'freight', 100, 'DOP', 100, 'capitalize',
   'validated', 'already_posted', 'c1700000-0000-4000-8000-000000000031'),
  ('c1700000-0000-4000-8000-000000000042', 'c1700000-0000-4000-8000-000000000001',
   'c1700000-0000-4000-8000-000000000022', 'repair', 100, 'DOP', 100, 'capitalize',
   'validated', 'already_posted', 'c1700000-0000-4000-8000-000000000032'),
  ('c1700000-0000-4000-8000-000000000043', 'c1700000-0000-4000-8000-000000000001',
   'c1700000-0000-4000-8000-000000000022', 'insurance', 100, 'DOP', 100, 'capitalize',
   'validated', 'already_posted', 'c1700000-0000-4000-8000-000000000032'),
  ('c1700000-0000-4000-8000-000000000044', 'c1700000-0000-4000-8000-000000000001',
   'c1700000-0000-4000-8000-000000000022', 'freight', 100, 'DOP', 100, 'capitalize',
   'pending', 'pending', 'c1700000-0000-4000-8000-000000000032'),
  ('c1700000-0000-4000-8000-000000000045', 'c1700000-0000-4000-8000-000000000001',
   'c1700000-0000-4000-8000-000000000022', 'repair', 100, 'DOP', 100, 'capitalize',
   'validated', 'failed', 'c1700000-0000-4000-8000-000000000032'),
  ('c1700000-0000-4000-8000-000000000046', 'c1700000-0000-4000-8000-000000000001',
   'c1700000-0000-4000-8000-000000000022', 'insurance', 100, 'DOP', 100, 'capitalize',
   'validated', 'already_posted', 'c1700000-0000-4000-8000-000000000032');
insert into public.vehicle_cost_components (
  id, dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization,
  validation_status, accounting_status
) values (
  'c1700000-0000-4000-8000-000000000047', 'c1700000-0000-4000-8000-000000000001',
  'c1700000-0000-4000-8000-000000000022', 'other', 100, 'DOP', 100, 'capitalize',
  'pending', 'pending'
);

insert into public.accounting_event_outbox (
  dealer_id, event_type, source_type, source_id, entry_date, description, amounts, status,
  currency, vehicle_id, sale_order_id, invoice_id, last_error
) values
(
  'c1700000-0000-4000-8000-000000000001', 'vehicle_cost_capitalized', 'vehicle_cost_component',
  'c1700000-0000-4000-8000-000000000041', '2026-12-01', 'Costo unlink superseded',
  '{"inventory":100}', 'superseded', 'DOP', 'c1700000-0000-4000-8000-000000000021',
  null, null, null
),
(
  'c1700000-0000-4000-8000-000000000001', 'cost_of_sale', 'vehicle_cost_cogs_adjustment',
  'c1700000-0000-4000-8000-000000000043', '2026-12-02', 'Ajuste COGS pendiente',
  '{"cost_of_sales":100}', 'failed', 'DOP', 'c1700000-0000-4000-8000-000000000022',
  null, null, 'Cuenta pendiente de configurar'
),
(
  'c1700000-0000-4000-8000-000000000001', 'vehicle_cost_capitalized', 'vehicle_cost_component',
  'c1700000-0000-4000-8000-000000000044', '2026-12-03', 'Costo pending',
  '{"inventory":100}', 'pending', 'DOP', 'c1700000-0000-4000-8000-000000000022',
  null, null, null
),
(
  'c1700000-0000-4000-8000-000000000001', 'vehicle_cost_capitalized', 'vehicle_cost_component',
  'c1700000-0000-4000-8000-000000000045', '2026-12-04', 'Costo failed',
  '{"inventory":100}', 'failed', 'DOP', 'c1700000-0000-4000-8000-000000000022',
  null, null, 'Fallo de configuración'
),
(
  'c1700000-0000-4000-8000-000000000001', 'cost_of_sale', 'vehicle_cost_cogs_adjustment',
  'c1700000-0000-4000-8000-000000000046', '2026-12-05', 'Ajuste COGS pending',
  '{"cost_of_sales":100}', 'pending', 'DOP', 'c1700000-0000-4000-8000-000000000022',
  null, null, null
);

insert into public.journal_entries (dealer_id, entry_date, description, source_type, source_id)
values (
  'c1700000-0000-4000-8000-000000000001', '2026-12-02', 'Asiento propio ya existente',
  'vehicle_cost_component', 'c1700000-0000-4000-8000-000000000042'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select throws_ok(
  $$select public.resolve_vehicle_cost_supplier_document_link(
    'c1700000-0000-4000-8000-000000000001', 'c1700000-0000-4000-8000-000000000012',
    'c1700000-0000-4000-8000-000000000041', 'c1700000-0000-4000-8000-000000000021',
    'c1700000-0000-4000-8000-000000000031', 'Actor viewer'
  )$$,
  '42501', 'El usuario no puede operar la caja de este concesionario',
  'rechaza exactamente por permiso al viewer con un vínculo elegible activo'
);

select throws_ok(
  $$select public.resolve_vehicle_cost_supplier_document_link(
    'c1700000-0000-4000-8000-000000000001', 'c1700000-0000-4000-8000-000000000013',
    'c1700000-0000-4000-8000-000000000041', 'c1700000-0000-4000-8000-000000000021',
    'c1700000-0000-4000-8000-000000000031', 'Actor de otro dealer'
  )$$,
  '42501', 'El usuario no puede operar la caja de este concesionario',
  'rechaza exactamente por permiso al actor finance ajeno con vínculo elegible activo'
);

select ok(
  (select supplier_tax_document_id = 'c1700000-0000-4000-8000-000000000031'
          and validation_status = 'validated'
          and accounting_status = 'already_posted'
   from public.vehicle_cost_components
   where dealer_id = 'c1700000-0000-4000-8000-000000000001'
     and id = 'c1700000-0000-4000-8000-000000000041')
  and not exists (
    select 1 from public.audit_logs
    where dealer_id = 'c1700000-0000-4000-8000-000000000001'
      and entity = 'vehicle_cost_component'
      and entity_id = 'c1700000-0000-4000-8000-000000000041'
  ),
  'ambos rechazos de permiso dejan intacto el vínculo elegible y no auditan'
);

select case
  when to_regprocedure('public.resolve_vehicle_cost_supplier_document_link(uuid,uuid,uuid,uuid,uuid,text)') is null
    then fail('RPC de desligado ausente: se esperaba resolve_vehicle_cost_supplier_document_link')
  else lives_ok(
    $$select public.resolve_vehicle_cost_supplier_document_link(
      'c1700000-0000-4000-8000-000000000001', 'c1700000-0000-4000-8000-000000000011',
      'c1700000-0000-4000-8000-000000000041', 'c1700000-0000-4000-8000-000000000021',
      'c1700000-0000-4000-8000-000000000031', 'Documento relacionado por error'
    )$$,
    'desliga un costo sin asiento propio con actor finance y motivo'
  )
end;

select ok(
  exists (
    select 1
    from pg_catalog.pg_locks l
    cross join lateral (
      select pg_catalog.hashtextextended(
        'c1700000-0000-4000-8000-000000000001:posting', 0
      ) as lock_key
    ) k
    where l.pid = pg_catalog.pg_backend_pid()
      and l.locktype = 'advisory'
      and l.granted
      and l.objsubid = 1
      and l.classid::bigint = ((k.lock_key >> 32) & 4294967295)
      and l.objid::bigint = (k.lock_key & 4294967295)
  ),
  'el desligado retiene el lock transaccional compartido hasta terminar la transacción'
);

select ok(
  (select validation_status = 'pending'
          and accounting_status = 'pending'
          and supplier_tax_document_id is null
   from public.vehicle_cost_components
   where dealer_id = 'c1700000-0000-4000-8000-000000000001'
     and id = 'c1700000-0000-4000-8000-000000000041'),
  'el costo queda pendiente y sin vínculo a factura'
);

select is(
  (select count(*)::int
   from public.vehicle_cost_components
   where dealer_id = 'c1700000-0000-4000-8000-000000000001'
     and supplier_tax_document_id = 'c1700000-0000-4000-8000-000000000031'),
  0,
  'la reserva del documento se libera al desligar'
);

select ok(
  exists (
    select 1 from public.audit_logs
    where dealer_id = 'c1700000-0000-4000-8000-000000000001'
      and actor_id = 'c1700000-0000-4000-8000-000000000011'
      and entity = 'vehicle_cost_component'
      and entity_id = 'c1700000-0000-4000-8000-000000000041'
      and meta::text like '%Documento relacionado por error%'
      and meta::text like '%c1700000-0000-4000-8000-000000000031%'
      and created_at is not null
  ),
  'el desligado queda auditado con actor, motivo y factura'
);

select ok(
  exists (
    select 1 from public.audit_logs
    where dealer_id = 'c1700000-0000-4000-8000-000000000001'
      and entity = 'vehicle_cost_component'
      and entity_id = 'c1700000-0000-4000-8000-000000000041'
      and meta->>'accounting_status_before' = 'already_posted'
       and meta->>'accounting_status_after' = 'pending'
       and meta->>'validation_status_before' = 'validated'
       and meta->>'validation_status_after' = 'pending'
  ),
  'la auditoría registra los estados de costo anteriores y nuevos'
);

select ok(
  (select count(*) = 1 from public.accounting_event_outbox
   where dealer_id = 'c1700000-0000-4000-8000-000000000001'
     and source_type = 'vehicle_cost_component'
     and source_id = 'c1700000-0000-4000-8000-000000000041'
     and status = 'superseded')
  and (select count(*) = 1 from public.accounting_event_outbox
       where dealer_id = 'c1700000-0000-4000-8000-000000000001'
         and source_id = 'c1700000-0000-4000-8000-000000000041')
  and (select count(*) = 0 from public.journal_entries
       where dealer_id = 'c1700000-0000-4000-8000-000000000001'
         and source_type = 'vehicle_cost_component'
         and source_id = 'c1700000-0000-4000-8000-000000000041'),
  'se conserva el evento superseded y no se crean ni alteran asientos'
);

reset role;
update public.vehicle_cost_components
set supplier_tax_document_id = 'c1700000-0000-4000-8000-000000000032'
where dealer_id = 'c1700000-0000-4000-8000-000000000001'
  and id = 'c1700000-0000-4000-8000-000000000041';
set local role service_role;
select throws_ok(
  $$select public.resolve_vehicle_cost_supplier_document_link(
    'c1700000-0000-4000-8000-000000000001', 'c1700000-0000-4000-8000-000000000011',
    'c1700000-0000-4000-8000-000000000041', 'c1700000-0000-4000-8000-000000000021',
    'c1700000-0000-4000-8000-000000000031', 'Confirmación anterior'
  )$$,
  '23514', 'El vínculo del costo cambió o la confirmación no es válida; vuelve a cargar antes de resolver.',
  'rechaza una confirmación antigua si el documento vinculado cambió'
);
select ok(
  (select supplier_tax_document_id = 'c1700000-0000-4000-8000-000000000032'
   from public.vehicle_cost_components
   where dealer_id = 'c1700000-0000-4000-8000-000000000001'
     and id = 'c1700000-0000-4000-8000-000000000041')
  and (select count(*) = 1
       from public.audit_logs
       where dealer_id = 'c1700000-0000-4000-8000-000000000001'
         and entity = 'vehicle_cost_component'
         and entity_id = 'c1700000-0000-4000-8000-000000000041'),
  'el vínculo nuevo permanece intacto y el rechazo no agrega auditoría'
);

select throws_ok(
  $$select public.resolve_vehicle_cost_supplier_document_link(
    'c1700000-0000-4000-8000-000000000001', 'c1700000-0000-4000-8000-000000000011',
    'c1700000-0000-4000-8000-000000000043', 'c1700000-0000-4000-8000-000000000022',
    'c1700000-0000-4000-8000-000000000032', 'Resolver costo COGS con evento no terminal'
  )$$,
  '23514', 'El costo o su ajuste COGS tiene asiento propio o evidencia contable no concluyente; no se puede desligar.',
  'rechaza un evento COGS fallido aún procesable como evidencia inconclusa'
);

select throws_ok(
  $$update public.vehicle_cost_components
    set validation_status = 'pending',
        accounting_status = 'pending',
        supplier_tax_document_id = null
    where dealer_id = 'c1700000-0000-4000-8000-000000000001'
      and id = 'c1700000-0000-4000-8000-000000000043'$$,
  '23514', null,
  'el update directo no puede desligar por el canal normal'
);

select ok(
  (select supplier_tax_document_id = 'c1700000-0000-4000-8000-000000000032'
          and validation_status = 'validated'
          and accounting_status = 'already_posted'
   from public.vehicle_cost_components
   where dealer_id = 'c1700000-0000-4000-8000-000000000001'
     and id = 'c1700000-0000-4000-8000-000000000043')
  and (select status = 'failed'
       from public.accounting_event_outbox
       where dealer_id = 'c1700000-0000-4000-8000-000000000001'
         and source_type = 'vehicle_cost_cogs_adjustment'
         and source_id = 'c1700000-0000-4000-8000-000000000043'),
  'el rechazo conserva vínculo y marcador COGS fallido'
);

select throws_ok(
  $$select public.resolve_vehicle_cost_supplier_document_link(
    'c1700000-0000-4000-8000-000000000001', 'c1700000-0000-4000-8000-000000000011',
    'c1700000-0000-4000-8000-000000000044', 'c1700000-0000-4000-8000-000000000022',
    'c1700000-0000-4000-8000-000000000032', 'Evento de costo pending'
  )$$,
  '23514', 'El costo o su ajuste COGS tiene asiento propio o evidencia contable no concluyente; no se puede desligar.',
  'rechaza el evento de costo pending aún procesable'
);

select throws_ok(
  $$select public.resolve_vehicle_cost_supplier_document_link(
    'c1700000-0000-4000-8000-000000000001', 'c1700000-0000-4000-8000-000000000011',
    'c1700000-0000-4000-8000-000000000045', 'c1700000-0000-4000-8000-000000000022',
    'c1700000-0000-4000-8000-000000000032', 'Evento de costo failed'
  )$$,
  '23514', 'El costo o su ajuste COGS tiene asiento propio o evidencia contable no concluyente; no se puede desligar.',
  'rechaza el evento de costo failed aún procesable'
);

select throws_ok(
  $$select public.resolve_vehicle_cost_supplier_document_link(
    'c1700000-0000-4000-8000-000000000001', 'c1700000-0000-4000-8000-000000000011',
    'c1700000-0000-4000-8000-000000000046', 'c1700000-0000-4000-8000-000000000022',
    'c1700000-0000-4000-8000-000000000032', 'Evento COGS pending'
  )$$,
  '23514', 'El costo o su ajuste COGS tiene asiento propio o evidencia contable no concluyente; no se puede desligar.',
  'rechaza el evento COGS pending aún procesable'
);

select ok(
  (select validation_status = 'pending' and accounting_status = 'pending'
          and supplier_tax_document_id = 'c1700000-0000-4000-8000-000000000032'
   from public.vehicle_cost_components
   where dealer_id = 'c1700000-0000-4000-8000-000000000001'
     and id = 'c1700000-0000-4000-8000-000000000044')
  and (select validation_status = 'validated' and accounting_status = 'failed'
              and supplier_tax_document_id = 'c1700000-0000-4000-8000-000000000032'
       from public.vehicle_cost_components
       where dealer_id = 'c1700000-0000-4000-8000-000000000001'
         and id = 'c1700000-0000-4000-8000-000000000045')
  and (select validation_status = 'validated' and accounting_status = 'already_posted'
              and supplier_tax_document_id = 'c1700000-0000-4000-8000-000000000032'
       from public.vehicle_cost_components
       where dealer_id = 'c1700000-0000-4000-8000-000000000001'
         and id = 'c1700000-0000-4000-8000-000000000046')
  and (select status = 'pending' from public.accounting_event_outbox
       where dealer_id = 'c1700000-0000-4000-8000-000000000001'
         and source_type = 'vehicle_cost_component'
         and source_id = 'c1700000-0000-4000-8000-000000000044')
  and (select status = 'failed' from public.accounting_event_outbox
       where dealer_id = 'c1700000-0000-4000-8000-000000000001'
         and source_type = 'vehicle_cost_component'
         and source_id = 'c1700000-0000-4000-8000-000000000045')
  and (select status = 'pending' from public.accounting_event_outbox
       where dealer_id = 'c1700000-0000-4000-8000-000000000001'
         and source_type = 'vehicle_cost_cogs_adjustment'
         and source_id = 'c1700000-0000-4000-8000-000000000046'),
  'rechazos por eventos costo/COGS conservan estados, vínculo y eventos'
);

select throws_ok(
  $$select public.resolve_vehicle_cost_supplier_document_link(
    'c1700000-0000-4000-8000-000000000001', 'c1700000-0000-4000-8000-000000000011',
    'c1700000-0000-4000-8000-000000000043', 'c1700000-0000-4000-8000-000000000022',
    'c1700000-0000-4000-8000-000000000032', E' \t\n '
  )$$,
  null, null,
  'rechaza desligar cuando el motivo está vacío tras trim'
);

select throws_ok(
  $$select public.resolve_vehicle_cost_supplier_document_link(
    'c1700000-0000-4000-8000-000000000001', 'c1700000-0000-4000-8000-000000000011',
    'c1700000-0000-4000-8000-000000000042', 'c1700000-0000-4000-8000-000000000022',
    'c1700000-0000-4000-8000-000000000032', 'Intento de desligar un asiento existente'
  )$$,
  null, null,
  'rechaza desligar un costo que tiene asiento propio'
);

reset role;
select ok(
  (
    select pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE')
       and not pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE')
       and not pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
       and not exists (
         select 1
         from pg_catalog.aclexplode(
           coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))
         ) a
         where a.grantee = 0 and a.privilege_type = 'EXECUTE'
       )
    from pg_catalog.pg_proc p
    where p.oid = 'public.resolve_vehicle_cost_supplier_document_link(uuid,uuid,uuid,uuid,uuid,text)'::regprocedure
  ),
  'la RPC solo concede EXECUTE a service_role, no a PUBLIC, anon ni authenticated'
);

select ok(
  not exists (
    select 1 from private.vehicle_cost_component_remediation_capabilities
    where backend_pid = pg_catalog.pg_backend_pid()
      and transaction_id = pg_catalog.txid_current()
      and dealer_id = 'c1700000-0000-4000-8000-000000000001'
      and component_id = 'c1700000-0000-4000-8000-000000000041'
      and operation = 'resolve_supplier_document_link'
  ),
  'la capacidad interna del desligado se consume una sola vez'
);
delete from public.accounting_event_outbox
where dealer_id = 'c1700000-0000-4000-8000-000000000001'
  and source_type = 'vehicle_cost_cogs_adjustment'
  and source_id = 'c1700000-0000-4000-8000-000000000043';

insert into private.vehicle_cost_component_remediation_capabilities (
  backend_pid, transaction_id, dealer_id, component_id, operation
) values (
  pg_catalog.pg_backend_pid(), pg_catalog.txid_current(),
  'c1700000-0000-4000-8000-000000000001',
  'c1700000-0000-4000-8000-000000000043',
  'remediate_failed_supplier_document'
);

select throws_ok(
  $$update public.vehicle_cost_components
    set validation_status = 'pending',
        accounting_status = 'pending',
        supplier_tax_document_id = null
    where dealer_id = 'c1700000-0000-4000-8000-000000000001'
      and id = 'c1700000-0000-4000-8000-000000000043'$$,
  '23514', null,
  'la capacidad anterior solo permite remediar failed, no desligar already_posted'
);
delete from private.vehicle_cost_component_remediation_capabilities
where backend_pid = pg_catalog.pg_backend_pid()
  and transaction_id = pg_catalog.txid_current()
  and dealer_id = 'c1700000-0000-4000-8000-000000000001'
  and component_id = 'c1700000-0000-4000-8000-000000000043'
  and operation = 'remediate_failed_supplier_document';

insert into private.vehicle_cost_component_remediation_capabilities (
  backend_pid, transaction_id, dealer_id, component_id, operation, document_id
) values (
  pg_catalog.pg_backend_pid(), pg_catalog.txid_current(),
  'c1700000-0000-4000-8000-000000000001',
  'c1700000-0000-4000-8000-000000000043',
  'resolve_supplier_document_link',
  'c1700000-0000-4000-8000-000000000032'
);

select throws_ok(
  $$update public.vehicle_cost_components
    set validation_status = 'pending',
        accounting_status = 'pending',
        supplier_tax_document_id = null,
        concept = 'other'
    where dealer_id = 'c1700000-0000-4000-8000-000000000001'
      and id = 'c1700000-0000-4000-8000-000000000043'$$,
  '23514', null,
  'la capacidad unlink no permite cambiar otros campos del componente'
);
delete from private.vehicle_cost_component_remediation_capabilities
where backend_pid = pg_catalog.pg_backend_pid()
  and transaction_id = pg_catalog.txid_current()
  and dealer_id = 'c1700000-0000-4000-8000-000000000001'
  and component_id = 'c1700000-0000-4000-8000-000000000043'
  and operation = 'resolve_supplier_document_link';

insert into private.vehicle_cost_component_remediation_capabilities (
  backend_pid, transaction_id, dealer_id, component_id, operation, document_id
) values (
  pg_catalog.pg_backend_pid(), pg_catalog.txid_current(),
  'c1700000-0000-4000-8000-000000000001',
  'c1700000-0000-4000-8000-000000000043',
  'resolve_supplier_document_link',
  'c1700000-0000-4000-8000-000000000032'
);
select throws_ok(
  $$delete from public.vehicle_cost_components
    where dealer_id = 'c1700000-0000-4000-8000-000000000001'
      and id = 'c1700000-0000-4000-8000-000000000043'$$,
  '23514', null,
  'la capacidad unlink nunca autoriza borrar el componente'
);
select throws_ok(
  $$delete from public.vehicle_cost_components
    where dealer_id = 'c1700000-0000-4000-8000-000000000001'
      and id = 'c1700000-0000-4000-8000-000000000044'$$,
  '23514', 'Un componente con factura o evidencia contable debe resolverse mediante el flujo auditado.',
  'un DELETE directo no omite el desligado auditado de un costo con factura activa'
);
select lives_ok(
  $$delete from public.vehicle_cost_components
    where dealer_id = 'c1700000-0000-4000-8000-000000000001'
      and id = 'c1700000-0000-4000-8000-000000000047'$$,
  'permite borrar un costo pendiente sin vínculo ni evidencia contable'
);
select ok(
  not exists (
    select 1 from public.vehicle_cost_components
    where dealer_id = 'c1700000-0000-4000-8000-000000000001'
      and id = 'c1700000-0000-4000-8000-000000000047'
  ),
  'el costo pendiente autorizado realmente queda eliminado'
);
delete from private.vehicle_cost_component_remediation_capabilities
where backend_pid = pg_catalog.pg_backend_pid()
  and transaction_id = pg_catalog.txid_current()
  and dealer_id = 'c1700000-0000-4000-8000-000000000001'
  and component_id = 'c1700000-0000-4000-8000-000000000043'
  and operation = 'resolve_supplier_document_link';

create function pg_temp.fail_synthetic_vehicle_cost_unlink_audit() returns trigger
language plpgsql
as $$
begin
  if new.dealer_id = 'c1700000-0000-4000-8000-000000000001'
     and new.entity = 'vehicle_cost_component'
     and new.entity_id = 'c1700000-0000-4000-8000-000000000043' then
    raise exception 'forced synthetic unlink audit failure';
  end if;
  return new;
end;
$$;
create trigger fail_synthetic_vehicle_cost_unlink_audit
before insert on public.audit_logs
for each row execute function pg_temp.fail_synthetic_vehicle_cost_unlink_audit();

set local role service_role;
select throws_like(
  $$select public.resolve_vehicle_cost_supplier_document_link(
    'c1700000-0000-4000-8000-000000000001', 'c1700000-0000-4000-8000-000000000011',
    'c1700000-0000-4000-8000-000000000043', 'c1700000-0000-4000-8000-000000000022',
    'c1700000-0000-4000-8000-000000000032', 'Auditar resolución fallida'
  )$$,
  '%forced synthetic unlink audit failure%',
  'el error al auditar aborta el desligado'
);

reset role;
drop trigger fail_synthetic_vehicle_cost_unlink_audit on public.audit_logs;
drop function pg_temp.fail_synthetic_vehicle_cost_unlink_audit();

select ok(
  (select supplier_tax_document_id = 'c1700000-0000-4000-8000-000000000032'
          and validation_status = 'validated'
          and accounting_status = 'already_posted'
   from public.vehicle_cost_components
   where dealer_id = 'c1700000-0000-4000-8000-000000000001'
     and id = 'c1700000-0000-4000-8000-000000000043')
  and not exists (
    select 1 from public.audit_logs
    where dealer_id = 'c1700000-0000-4000-8000-000000000001'
      and entity = 'vehicle_cost_component'
      and entity_id = 'c1700000-0000-4000-8000-000000000043'
  ),
  'el fallo de auditoría revierte el estado y no deja auditoría parcial'
);

select ok(
  (
    select pg_catalog.strpos(definition, 'pg_advisory_xact_lock')
         < pg_catalog.strpos(definition, 'select d.* into v_document')
       and pg_catalog.strpos(definition, 'select d.* into v_document')
         < pg_catalog.strpos(definition, 'perform c.id')
       and pg_catalog.strpos(definition, 'perform c.id')
         < pg_catalog.strpos(definition, 'perform o.id')
       and definition like '%order by c.id%'
       and definition like '%order by o.id%'
    from (
      select pg_catalog.pg_get_functiondef(
        'public.resolve_vehicle_cost_supplier_document_link(uuid,uuid,uuid,uuid,uuid,text)'::regprocedure
      ) as definition
    ) f
  ),
  'la definición conserva el orden de locks; la carrera de dos sesiones queda para QA'
);

reset role;
select * from finish();
rollback;
