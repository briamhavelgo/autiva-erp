create extension if not exists pgtap with schema extensions;

begin;
select plan(9);

insert into public.dealers (id, name, slug, status)
values ('c1600000-0000-4000-8000-000000000001', 'Cost Audit', 'cost-audit-16', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'c1600000-0000-4000-8000-000000000011', 'authenticated', 'authenticated',
   'cost-audit-finance@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Cost Audit Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c1600000-0000-4000-8000-000000000012', 'authenticated', 'authenticated',
   'cost-audit-viewer@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Cost Audit Viewer"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c1600000-0000-4000-8000-000000000001', role = 'finance'
where id = 'c1600000-0000-4000-8000-000000000011';
update public.profiles set dealer_id = 'c1600000-0000-4000-8000-000000000001', role = 'viewer'
where id = 'c1600000-0000-4000-8000-000000000012';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, year, source, status)
values ('c1600000-0000-4000-8000-000000000021', 'c1600000-0000-4000-8000-000000000001',
        'STK-AUDIT-1', '1HGBH41JXMN109136', 'Honda', 'Civic', 2023, 'dealer_purchase', 'available');

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_services, amount_goods,
  itbis_facturado, source_file_path, source_mime, currency, exchange_rate,
  default_payment_form, created_by
) values (
  'c1600000-0000-4000-8000-000000000031', 'c1600000-0000-4000-8000-000000000001',
  'Proveedor auditoría', 1, 'enc-cost-audit', 'hash-cost-audit', 'B0100000160',
  '2026-12-01', 2, 100, 0, 18, 'c1600000/606/test.pdf', 'application/pdf',
  'DOP', 1, 4, 'c1600000-0000-4000-8000-000000000011'
);

insert into public.vehicle_cost_components (
  id, dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization,
  validation_status, accounting_status, supplier_tax_document_id
) values
  ('c1600000-0000-4000-8000-000000000041', 'c1600000-0000-4000-8000-000000000001',
   'c1600000-0000-4000-8000-000000000021', 'other', 100, 'DOP', 100, 'exclude',
   'pending', 'pending', null),
  ('c1600000-0000-4000-8000-000000000042', 'c1600000-0000-4000-8000-000000000001',
   'c1600000-0000-4000-8000-000000000021', 'repair', 100, 'DOP', 100, 'capitalize',
   'pending', 'pending', null),
  ('c1600000-0000-4000-8000-000000000043', 'c1600000-0000-4000-8000-000000000001',
   'c1600000-0000-4000-8000-000000000021', 'repair', 100, 'DOP', 100, 'capitalize',
   'validated', 'already_posted', 'c1600000-0000-4000-8000-000000000031'),
  ('c1600000-0000-4000-8000-000000000044', 'c1600000-0000-4000-8000-000000000001',
   'c1600000-0000-4000-8000-000000000021', 'other', 100, 'DOP', 100, 'exclude',
   'pending', 'pending', null),
  ('c1600000-0000-4000-8000-000000000045', 'c1600000-0000-4000-8000-000000000001',
   'c1600000-0000-4000-8000-000000000021', 'repair', 100, 'DOP', 0, 'capitalize',
   'pending', 'pending', null);

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_services, amount_goods,
  itbis_facturado, source_file_path, source_mime, currency, exchange_rate,
  default_payment_form, created_by
) values (
  'c1600000-0000-4000-8000-000000000032', 'c1600000-0000-4000-8000-000000000001',
  'Proveedor auditoría', 1, 'enc-cost-audit-failure', 'hash-cost-audit-failure', 'B0100000161',
  '2026-12-02', 2, 100, 0, 18, 'c1600000/606/audit-failure.pdf', 'application/pdf',
  'DOP', 1, 4, 'c1600000-0000-4000-8000-000000000011'
);

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select throws_ok(
  $$select public.decide_vehicle_cost_component(
    'c1600000-0000-4000-8000-000000000001', 'c1600000-0000-4000-8000-000000000011',
    'c1600000-0000-4000-8000-000000000041', 'c1600000-0000-4000-8000-000000000021',
    'accounts_payable', null, null, null, false, E' \t\n '
  )$$,
  null, null, 'excluir rechaza un motivo vacío tras trim'
);

select throws_ok(
  $$select public.decide_vehicle_cost_component(
    'c1600000-0000-4000-8000-000000000001', 'c1600000-0000-4000-8000-000000000011',
    'c1600000-0000-4000-8000-000000000045', 'c1600000-0000-4000-8000-000000000021',
    'accounts_payable', null, null, null, false, null
  )$$,
  null, null, 'base_amount cero exige motivo aunque capitalization no sea exclude'
);

select throws_ok(
  $$select public.decide_vehicle_cost_component(
    'c1600000-0000-4000-8000-000000000001', 'c1600000-0000-4000-8000-000000000011',
    'c1600000-0000-4000-8000-000000000042', 'c1600000-0000-4000-8000-000000000021',
    'accounts_payable', null, null, null, true, null
  )$$,
  null, null, 'already_posted sin factura rechaza un motivo ausente'
);

select throws_ok(
  $$select public.decide_vehicle_cost_component(
    'c1600000-0000-4000-8000-000000000001', 'c1600000-0000-4000-8000-000000000012',
    'c1600000-0000-4000-8000-000000000041', 'c1600000-0000-4000-8000-000000000021',
    'accounts_payable', null, null, null, false, 'Intento no autorizado'
  )$$,
  null, null, 'un actor sin rol finance no puede decidir el costo'
);

select public.decide_vehicle_cost_component(
  'c1600000-0000-4000-8000-000000000001', 'c1600000-0000-4000-8000-000000000011',
  'c1600000-0000-4000-8000-000000000041', 'c1600000-0000-4000-8000-000000000021',
  'accounts_payable', null, null, null, false, E' \tExclusión aprobada\n '
);
select public.decide_vehicle_cost_component(
  'c1600000-0000-4000-8000-000000000001', 'c1600000-0000-4000-8000-000000000011',
  'c1600000-0000-4000-8000-000000000042', 'c1600000-0000-4000-8000-000000000021',
  'accounts_payable', null, null, null, true, 'Ya contabilizado fuera del sistema'
);
select ok(
  exists (
    select 1
    from public.audit_logs
    where dealer_id = 'c1600000-0000-4000-8000-000000000001'
      and actor_id = 'c1600000-0000-4000-8000-000000000011'
      and entity = 'vehicle_cost_component'
      and entity_id = 'c1600000-0000-4000-8000-000000000041'
       and action <> ''
       and created_at is not null
       and meta->>'reason' = 'Exclusión aprobada'
      -- Contract documents decision and reason in meta, but not its JSON key layout.
      and meta::text like '%exclude%'
      and meta::text like '%Exclusión aprobada%'
  )
  and (select validation_status = 'validated' and accounting_status = 'excluded'
       from public.vehicle_cost_components where id = 'c1600000-0000-4000-8000-000000000041')
  and (select validation_status = 'validated' and accounting_status = 'already_posted'
       from public.vehicle_cost_components where id = 'c1600000-0000-4000-8000-000000000042'),
  'una decisión con motivo registra actor/tipo/fecha y already_posted sin factura es permitido con motivo'
);

select throws_like(
  $$select public.void_supplier_tax_document(
    'c1600000-0000-4000-8000-000000000031', 'c1600000-0000-4000-8000-000000000001',
    'c1600000-0000-4000-8000-000000000011', 'No procede'
  )$$,
  '%1HGBH41JXMN109136%repair%',
  'un vínculo already_posted bloquea anulación y el error identifica VIN y costo'
);
select ok(
  (select record_status = 'active'
   from public.supplier_tax_documents
   where dealer_id = 'c1600000-0000-4000-8000-000000000001'
     and id = 'c1600000-0000-4000-8000-000000000031')
  and (select supplier_tax_document_id = 'c1600000-0000-4000-8000-000000000031'
       from public.vehicle_cost_components
       where dealer_id = 'c1600000-0000-4000-8000-000000000001'
         and id = 'c1600000-0000-4000-8000-000000000043')
  and not exists (
    select 1 from public.accounting_event_outbox
    where dealer_id = 'c1600000-0000-4000-8000-000000000001'
      and event_type = 'source_reversal'
      and source_type = 'supplier_tax_document'
      and source_id = 'c1600000-0000-4000-8000-000000000031'
  ),
  'el rechazo no anula el documento, no desliga el costo ni crea reversión'
);

reset role;
-- Fallo de auditoría estrictamente confinado al dealer y componente sintéticos.
create function pg_temp.fail_synthetic_vehicle_cost_audit() returns trigger
language plpgsql
as $$
begin
  if new.dealer_id = 'c1600000-0000-4000-8000-000000000001'
     and new.entity = 'vehicle_cost_component'
     and new.entity_id = 'c1600000-0000-4000-8000-000000000044' then
    raise exception 'forced synthetic vehicle cost audit failure';
  end if;
  return new;
end;
$$;
create trigger fail_synthetic_vehicle_cost_audit
before insert on public.audit_logs
for each row execute function pg_temp.fail_synthetic_vehicle_cost_audit();

set local role service_role;
select throws_like(
  $$select public.decide_vehicle_cost_component(
    'c1600000-0000-4000-8000-000000000001', 'c1600000-0000-4000-8000-000000000011',
    'c1600000-0000-4000-8000-000000000044', 'c1600000-0000-4000-8000-000000000021',
    'accounts_payable', null, null, null, false,
    'No se contabilizó el gasto'
  )$$,
  '%forced synthetic vehicle cost audit failure%',
  'el fallo al insertar auditoría aborta la decisión'
);

reset role;
drop trigger fail_synthetic_vehicle_cost_audit on public.audit_logs;
drop function pg_temp.fail_synthetic_vehicle_cost_audit();

select ok(
  (select validation_status = 'pending'
          and accounting_status = 'pending'
          and supplier_tax_document_id is null
   from public.vehicle_cost_components
   where dealer_id = 'c1600000-0000-4000-8000-000000000001'
     and id = 'c1600000-0000-4000-8000-000000000044')
  and not exists (
    select 1 from public.vehicle_cost_components
    where dealer_id = 'c1600000-0000-4000-8000-000000000001'
      and supplier_tax_document_id = 'c1600000-0000-4000-8000-000000000032'
  )
  and not exists (
    select 1 from public.audit_logs
    where dealer_id = 'c1600000-0000-4000-8000-000000000001'
      and entity = 'vehicle_cost_component'
      and entity_id = 'c1600000-0000-4000-8000-000000000044'
  )
  and not exists (
    select 1 from public.accounting_event_outbox
    where dealer_id = 'c1600000-0000-4000-8000-000000000001'
      and source_type = 'vehicle_cost_component'
      and source_id = 'c1600000-0000-4000-8000-000000000044'
  )
  and not exists (
    select 1 from public.journal_entries
    where dealer_id = 'c1600000-0000-4000-8000-000000000001'
      and source_type = 'vehicle_cost_component'
      and source_id = 'c1600000-0000-4000-8000-000000000044'
  )
  and not exists (
    select 1 from public.transactions
    where dealer_id = 'c1600000-0000-4000-8000-000000000001'
      and note like '%AUDIT-FAIL-ONLY%'
  )
  and coalesce((
    select sum(base_amount) from public.vehicle_cost_components
    where dealer_id = 'c1600000-0000-4000-8000-000000000001'
      and supplier_tax_document_id = 'c1600000-0000-4000-8000-000000000032'
  ), 0) = 0,
  'el rollback conserva el componente y evita auditoría y efectos contables'
);

select * from finish();
rollback;
