create extension if not exists pgtap with schema extensions;

begin;
select plan(55);

insert into public.dealers (id, name, slug, status)
values ('c3600000-0000-4000-8000-000000000001', 'C36 Dealer', 'c36-dealer', 'active');

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('c3600000-0000-4000-8000-000000000001', 1, 'active', 'C36 Dealer', '000000036', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '00000000-0000-0000-0000-000000000000', 'c3600000-0000-4000-8000-000000000011',
  'authenticated', 'authenticated', 'c36-fin@example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"C36 Fin"}', now(), now()
);
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c3600000-0000-4000-8000-000000000001', role = 'finance'
where id = 'c3600000-0000-4000-8000-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.accounting_accounts (id, dealer_id, code, name, type) values
  ('c3600000-0000-4000-8000-000000000101', 'c3600000-0000-4000-8000-000000000001', '1100', 'CxC', 'asset'),
  ('c3600000-0000-4000-8000-000000000102', 'c3600000-0000-4000-8000-000000000001', '1200', 'Inventario', 'asset'),
  ('c3600000-0000-4000-8000-000000000103', 'c3600000-0000-4000-8000-000000000001', '2100', 'CxP', 'liability'),
  ('c3600000-0000-4000-8000-000000000104', 'c3600000-0000-4000-8000-000000000001', '2200', 'ITBIS por pagar', 'liability'),
  ('c3600000-0000-4000-8000-000000000105', 'c3600000-0000-4000-8000-000000000001', '4100', 'Ingresos', 'income'),
  ('c3600000-0000-4000-8000-000000000106', 'c3600000-0000-4000-8000-000000000001', '5100', 'Costo de venta', 'expense'),
  ('c3600000-0000-4000-8000-000000000107', 'c3600000-0000-4000-8000-000000000001', '1300', 'ITBIS adelantado', 'asset'),
  ('c3600000-0000-4000-8000-000000000108', 'c3600000-0000-4000-8000-000000000001', '1100-C', 'Caja', 'asset');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('c3600000-0000-4000-8000-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id) values
  ('c3600000-0000-4000-8000-000000000001', 'sale_credit', 'accounts_receivable', 'c3600000-0000-4000-8000-000000000101'),
  ('c3600000-0000-4000-8000-000000000001', 'sale_credit', 'sales_revenue', 'c3600000-0000-4000-8000-000000000105'),
  ('c3600000-0000-4000-8000-000000000001', 'sale_credit', 'tax_payable', 'c3600000-0000-4000-8000-000000000104'),
  ('c3600000-0000-4000-8000-000000000001', 'cost_of_sale', 'cost_of_sales', 'c3600000-0000-4000-8000-000000000106'),
  ('c3600000-0000-4000-8000-000000000001', 'cost_of_sale', 'inventory', 'c3600000-0000-4000-8000-000000000102'),
  ('c3600000-0000-4000-8000-000000000001', 'purchase_credit', 'inventory', 'c3600000-0000-4000-8000-000000000102'),
  ('c3600000-0000-4000-8000-000000000001', 'purchase_credit', 'tax_receivable', 'c3600000-0000-4000-8000-000000000107'),
  ('c3600000-0000-4000-8000-000000000001', 'purchase_credit', 'accounts_payable', 'c3600000-0000-4000-8000-000000000103'),
  ('c3600000-0000-4000-8000-000000000001', 'vehicle_cost_capitalized', 'inventory', 'c3600000-0000-4000-8000-000000000102'),
  ('c3600000-0000-4000-8000-000000000001', 'vehicle_cost_capitalized', 'accounts_payable', 'c3600000-0000-4000-8000-000000000103'),
  ('c3600000-0000-4000-8000-000000000001', 'vehicle_cost_capitalized', 'cash', 'c3600000-0000-4000-8000-000000000108'),
  ('c3600000-0000-4000-8000-000000000001', 'vehicle_cost_expensed', 'cost_of_sales', 'c3600000-0000-4000-8000-000000000106'),
  ('c3600000-0000-4000-8000-000000000001', 'vehicle_cost_expensed', 'accounts_payable', 'c3600000-0000-4000-8000-000000000103'),
  ('c3600000-0000-4000-8000-000000000001', 'vehicle_cost_expensed', 'cash', 'c3600000-0000-4000-8000-000000000108'),
  ('c3600000-0000-4000-8000-000000000001', 'trade_in_received', 'inventory', 'c3600000-0000-4000-8000-000000000102'),
  ('c3600000-0000-4000-8000-000000000001', 'trade_in_received', 'accounts_receivable', 'c3600000-0000-4000-8000-000000000101');

insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, open_at, accounting_account_id)
values ('c3600000-0000-4000-8000-000000000201', 'c3600000-0000-4000-8000-000000000001', 'Caja C36', 'DOP', 500000, 500000, now(), 'c3600000-0000-4000-8000-000000000108');

insert into public.suppliers (id, dealer_id, name)
values
  ('c3600000-0000-4000-8000-000000000301', 'c3600000-0000-4000-8000-000000000001', 'Dealer Proveedor C36'),
  ('c3600000-0000-4000-8000-000000000303', 'c3600000-0000-4000-8000-000000000001', 'Otro proveedor C36');

insert into public.customers (id, dealer_id, full_name)
values ('c3600000-0000-4000-8000-000000000302', 'c3600000-0000-4000-8000-000000000001', 'Cliente C36');

-- Vehículo 1: compra con OC + 606 + costos capitalizados + venta en USD (sin doble FX)
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, year, source, status)
values
  ('c3600000-0000-4000-8000-000000000401', 'c3600000-0000-4000-8000-000000000001', 'STK-C36-1', '1HGBH41JXMN109136', 'Toyota', 'Corolla', 2023, 'dealer_purchase', 'available'),
  ('c3600000-0000-4000-8000-000000000402', 'c3600000-0000-4000-8000-000000000001', 'STK-C36-2', '1HGBH41JXMN109137', 'Toyota', 'Corolla', 2023, 'dealer_purchase', 'available');

insert into public.purchase_orders (id, dealer_id, po_no, supplier_id, subtotal, itbis, total, currency)
values ('c3600000-0000-4000-8000-000000000411', 'c3600000-0000-4000-8000-000000000001', 'PO-C36-1', 'c3600000-0000-4000-8000-000000000301', 1000000, 180000, 1180000, 'DOP');

insert into public.purchase_order_items (dealer_id, purchase_order_id, vehicle_id, description, amount, itbis, currency)
values ('c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000411', 'c3600000-0000-4000-8000-000000000401', 'Compra unidad', 1000000, 180000, 'DOP');

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, purchase_order_id, supplier_name, supplier_document_type,
  supplier_document_enc, supplier_document_hash, ncf, source_file_path, source_mime,
  issue_date, expense_type, currency, exchange_rate, amount_goods, itbis_facturado
) values (
  'c3600000-0000-4000-8000-000000000421', 'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000301', 'c3600000-0000-4000-8000-000000000411',
  'Dealer Proveedor C36', 1, 'enc-c36', 'hash-c36', 'B0100000936',
  'c36/606/po.pdf', 'application/pdf', '2026-11-15', 1, 'DOP', 1, 1000000, 180000
);

select is(
  (select status from public.journal_entries where source_type = 'supplier_tax_document' and source_id = 'c3600000-0000-4000-8000-000000000421'),
  'posted',
  '1) 606 vinculada a orden de compra contabiliza asiento posted'
);

select is(
  (select vehicle_id from public.journal_entries where source_type = 'supplier_tax_document' and source_id = 'c3600000-0000-4000-8000-000000000421'),
  'c3600000-0000-4000-8000-000000000401'::uuid,
  '2) asiento de 606 vinculada a OC hereda vehicle_id desde purchase_order_items'
);

-- Componentes de costo del vehículo 1:
-- comp A: compra ya en 606 (1,000,000) -> already_posted (sin duplicar asiento)
-- comp B: flete capitalizable por caja (50,000) -> posted + transacción + debita caja
-- comp C: reparación capitalizable por CxP (30,000) -> posted
insert into public.vehicle_cost_components (id, dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization, validation_status)
values
  ('c3600000-0000-4000-8000-000000000501', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000401', 'purchase', 1000000, 'DOP', 1000000, 'capitalize', 'pending'),
  ('c3600000-0000-4000-8000-000000000502', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000401', 'freight', 50000, 'DOP', 50000, 'capitalize', 'pending'),
  ('c3600000-0000-4000-8000-000000000503', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000401', 'repair', 30000, 'DOP', 30000, 'capitalize', 'pending'),
  ('c3600000-0000-4000-8000-000000000505', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000401', 'other', 0.01, 'DOP', 0.01, 'capitalize', 'pending'),
  ('c3600000-0000-4000-8000-000000000506', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000401', 'other', 1000000, 'USD', 1000000, 'capitalize', 'pending'),
  ('c3600000-0000-4000-8000-000000000507', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000401', 'other', 1000000, 'DOP', 1000000, 'capitalize', 'pending'),
  ('c3600000-0000-4000-8000-000000000508', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000401', 'other', 1000000, 'DOP', 1000000, 'capitalize', 'pending'),
  ('c3600000-0000-4000-8000-000000000509', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000401', 'other', 1000000, 'DOP', 1000000, 'capitalize', 'pending'),
  ('c3600000-0000-4000-8000-000000000510', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000401', 'other', 1000000, 'DOP', 1000000, 'capitalize', 'pending'),
  ('c3600000-0000-4000-8000-000000000512', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000401', 'other', 1000000, 'DOP', 1000000, 'capitalize', 'pending'),
  ('c3600000-0000-4000-8000-000000000514', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000401', 'other', 1000000, 'DOP', 1000000, 'capitalize', 'pending'),
  ('c3600000-0000-4000-8000-000000000515', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000402', 'other', 1000000, 'DOP', 1000000, 'capitalize', 'pending');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

create function pg_temp.rejects_legacy_other_vin_assignment()
returns void
language plpgsql
as $legacy_conflict$
begin
  insert into public.vehicle_cost_components (
    id, dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization,
    validation_status, accounting_status, supplier_tax_document_id
  ) values (
    'c3600000-0000-4000-8000-000000000513',
    'c3600000-0000-4000-8000-000000000001',
    'c3600000-0000-4000-8000-000000000402', 'other', 0, 'DOP', 0, 'exclude',
    'pending', 'already_posted', 'c3600000-0000-4000-8000-000000000421'
  );
  perform public.decide_vehicle_cost_component(
    'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
    'c3600000-0000-4000-8000-000000000514', 'c3600000-0000-4000-8000-000000000401',
    'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000421', true,
    'Legacy vehicle-cost decision'
  );
end;
$legacy_conflict$;

select ok(
  exists (
    select 1
    from public.accounting_event_outbox o
    join public.journal_entries e
      on e.id = o.processed_entry_id and e.dealer_id = o.dealer_id
    join public.purchase_orders po
      on po.id = 'c3600000-0000-4000-8000-000000000411' and po.dealer_id = o.dealer_id
    where o.dealer_id = 'c3600000-0000-4000-8000-000000000001'
      and o.event_type = 'purchase_credit'
      and o.source_type = 'supplier_tax_document'
      and o.source_id = 'c3600000-0000-4000-8000-000000000421'
      and o.status = 'processed'
      and e.status = 'posted'
      and e.reversal_of is null
      and e.vehicle_id = 'c3600000-0000-4000-8000-000000000401'
      and o.vehicle_id = e.vehicle_id
      and o.currency = po.currency
      and (o.amounts->>'inventory')::numeric = 1000000
      and o.metadata->>'purchase_order_id' = po.id::text
      and o.metadata->>'supplier_id' = po.supplier_id::text
      and o.metadata->>'vehicle_id' = 'c3600000-0000-4000-8000-000000000401'
      and po.subtotal = 1000000
      and (select count(*) from public.purchase_order_items poi
           where poi.dealer_id = po.dealer_id and poi.purchase_order_id = po.id) = 1
      and (select sum(poi.amount) from public.purchase_order_items poi
           where poi.dealer_id = po.dealer_id and poi.purchase_order_id = po.id) = po.subtotal
      and not exists (
        select 1 from public.purchase_order_items poi
        where poi.dealer_id = po.dealer_id and poi.purchase_order_id = po.id
          and (poi.vehicle_id is distinct from 'c3600000-0000-4000-8000-000000000401'::uuid
            or poi.currency is distinct from o.currency)
      )
      and (select coalesce(sum(l.base_debit - l.base_credit), 0)
           from public.journal_lines l
           where l.dealer_id = e.dealer_id and l.entry_id = e.id
             and l.account_id = 'c3600000-0000-4000-8000-000000000102') = 1000000
  ),
  'el fixture demuestra evento 606 posteado, base exacta y atribución completa a proveedor, moneda y VIN'
);

update public.purchase_order_items
set vehicle_id = 'c3600000-0000-4000-8000-000000000402'
where dealer_id = 'c3600000-0000-4000-8000-000000000001'
  and purchase_order_id = 'c3600000-0000-4000-8000-000000000411';
update public.accounting_event_outbox
set vehicle_id = 'c3600000-0000-4000-8000-000000000402',
    metadata = jsonb_set(metadata, '{vehicle_id}', to_jsonb('c3600000-0000-4000-8000-000000000402'::text))
where dealer_id = 'c3600000-0000-4000-8000-000000000001'
  and event_type = 'purchase_credit'
  and source_type = 'supplier_tax_document'
  and source_id = 'c3600000-0000-4000-8000-000000000421';
select throws_ok(
  $throws$
  do $assert$
  begin
    perform public.decide_vehicle_cost_component(
      'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
      'c3600000-0000-4000-8000-000000000515', 'c3600000-0000-4000-8000-000000000402',
      'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000421', true
    , 'Legacy vehicle-cost decision');
    raise exception 'unexpected success' using errcode = 'P0001';
  end;
  $assert$;
  $throws$,
  '23514', null, 'rechaza si la OC y el snapshot mutable señalan otro VIN pero el asiento inmutable conserva el original'
);
update public.accounting_event_outbox
set vehicle_id = 'c3600000-0000-4000-8000-000000000401',
    metadata = jsonb_set(metadata, '{vehicle_id}', to_jsonb('c3600000-0000-4000-8000-000000000401'::text))
where dealer_id = 'c3600000-0000-4000-8000-000000000001'
  and event_type = 'purchase_credit'
  and source_type = 'supplier_tax_document'
  and source_id = 'c3600000-0000-4000-8000-000000000421';
update public.purchase_order_items
set vehicle_id = 'c3600000-0000-4000-8000-000000000401'
where dealer_id = 'c3600000-0000-4000-8000-000000000001'
  and purchase_order_id = 'c3600000-0000-4000-8000-000000000411';

update public.purchase_order_items
set amount = 500000, itbis = 90000
where dealer_id = 'c3600000-0000-4000-8000-000000000001'
  and purchase_order_id = 'c3600000-0000-4000-8000-000000000411';
insert into public.purchase_order_items (
  id, dealer_id, purchase_order_id, vehicle_id, description, amount, itbis, currency
) values (
  'c3600000-0000-4000-8000-000000000412', 'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000411', 'c3600000-0000-4000-8000-000000000401',
  'Compra unidad', 500000, 90000, 'DOP'
);
select throws_ok(
  $throws$
  do $assert$
  begin
    perform public.decide_vehicle_cost_component(
      'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
      'c3600000-0000-4000-8000-000000000512', 'c3600000-0000-4000-8000-000000000401',
      'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000421', true
    , 'Legacy vehicle-cost decision');
    raise exception 'unexpected success' using errcode = 'P0001';
  end;
  $assert$;
  $throws$,
  '23514', null, 'rechaza partidas económicas repetidas aunque sumen el subtotal y el VIN coincida'
);
delete from public.purchase_order_items
where id = 'c3600000-0000-4000-8000-000000000412';
update public.purchase_order_items
set amount = 1000000, itbis = 180000
where dealer_id = 'c3600000-0000-4000-8000-000000000001'
  and purchase_order_id = 'c3600000-0000-4000-8000-000000000411';

select throws_ok(
  $$select pg_temp.rejects_legacy_other_vin_assignment()$$,
  '23514', 'La factura 606 ya tiene una asignación persistida a otro VIN.',
  'rechaza nueva asignación si ya existe vínculo legacy del documento a otro VIN'
);

create function pg_temp.vehicle_cost_supplier_selector_contract()
returns table (rpc_exists boolean, only_exact_candidate boolean, exact_base_and_balance boolean)
language plpgsql
as $eligible_documents$
declare
  v_count bigint;
  v_candidate record;
begin
  if to_regprocedure('public.list_eligible_vehicle_cost_supplier_documents(uuid,uuid)') is null then
    return query select false, false, false;
    return;
  end if;

  execute $query$
    select count(*)
    from public.list_eligible_vehicle_cost_supplier_documents(
      'c3600000-0000-4000-8000-000000000001',
      'c3600000-0000-4000-8000-000000000505'
    )
  $query$ into v_count;

  execute $query$
    select ncf, supplier_name, purchase_order_no, vehicle_vin, currency,
           historical_base, allocated_amount, available_amount
    from public.list_eligible_vehicle_cost_supplier_documents(
      'c3600000-0000-4000-8000-000000000001',
      'c3600000-0000-4000-8000-000000000505'
    )
  $query$ into v_candidate;
  return query select
    true,
    v_count = 1,
    v_candidate.ncf = 'B0100000936'
      and v_candidate.supplier_name = 'Dealer Proveedor C36'
      and v_candidate.purchase_order_no = 'PO-C36-1'
      and v_candidate.vehicle_vin = '1HGBH41JXMN109136'
      and v_candidate.currency = 'DOP'
      and v_candidate.historical_base = 1000000
      and v_candidate.allocated_amount = 0
      and v_candidate.available_amount = 1000000;
end
$eligible_documents$;

select ok(
  (select rpc_exists from pg_temp.vehicle_cost_supplier_selector_contract()),
  'existe la consulta RPC de facturas elegibles para un componente'
);
select ok(
  (select only_exact_candidate from pg_temp.vehicle_cost_supplier_selector_contract()),
  'la consulta ofrece solo la factura 606 demostrable, no candidatos aproximados'
);
select ok(
  (select exact_base_and_balance from pg_temp.vehicle_cost_supplier_selector_contract()),
  'la opción publica base histórica y saldo exactos en moneda original'
);

select public.decide_vehicle_cost_component(
  'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000011',
  'c3600000-0000-4000-8000-000000000501',
  'c3600000-0000-4000-8000-000000000401',
  'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000421', true
, 'Legacy vehicle-cost decision');

select throws_ok(
  $$select public.decide_vehicle_cost_component(
    'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
    'c3600000-0000-4000-8000-000000000505', 'c3600000-0000-4000-8000-000000000401',
    'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000421', true
  , 'Legacy vehicle-cost decision')$$,
  '23514', null, 'rechaza exceso acumulado de 0.01 tras agotar la base con la primera asignación'
);

select throws_ok(
  $$select public.decide_vehicle_cost_component(
    'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
    'c3600000-0000-4000-8000-000000000506', 'c3600000-0000-4000-8000-000000000401',
    'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000421', true
  , 'Legacy vehicle-cost decision')$$,
  '23514', null, 'rechaza una asignación en moneda distinta a la factura'
);

update public.purchase_orders
set supplier_id = 'c3600000-0000-4000-8000-000000000303'
where id = 'c3600000-0000-4000-8000-000000000411';
select throws_ok(
  $$select public.decide_vehicle_cost_component(
    'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
    'c3600000-0000-4000-8000-000000000507', 'c3600000-0000-4000-8000-000000000401',
    'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000421', true
  , 'Legacy vehicle-cost decision')$$,
  '23514', null, 'rechaza factura cuyo proveedor no concuerda con la orden de compra'
);
update public.purchase_orders
set supplier_id = 'c3600000-0000-4000-8000-000000000301'
where id = 'c3600000-0000-4000-8000-000000000411';

update public.purchase_order_items
set vehicle_id = 'c3600000-0000-4000-8000-000000000402'
where dealer_id = 'c3600000-0000-4000-8000-000000000001'
  and purchase_order_id = 'c3600000-0000-4000-8000-000000000411';
select throws_ok(
  $$select public.decide_vehicle_cost_component(
    'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
    'c3600000-0000-4000-8000-000000000508', 'c3600000-0000-4000-8000-000000000401',
    'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000421', true
  , 'Legacy vehicle-cost decision')$$,
  '23514', null, 'rechaza OC cuya partida económica apunta a otro VIN'
);
update public.purchase_order_items
set vehicle_id = 'c3600000-0000-4000-8000-000000000401'
where dealer_id = 'c3600000-0000-4000-8000-000000000001'
  and purchase_order_id = 'c3600000-0000-4000-8000-000000000411';

update public.accounting_event_outbox
set processed_entry_id = null
where dealer_id = 'c3600000-0000-4000-8000-000000000001'
  and event_type = 'purchase_credit'
  and source_type = 'supplier_tax_document'
  and source_id = 'c3600000-0000-4000-8000-000000000421';
select throws_ok(
  $$select public.decide_vehicle_cost_component(
    'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
    'c3600000-0000-4000-8000-000000000510', 'c3600000-0000-4000-8000-000000000401',
    'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000421', true
  , 'Legacy vehicle-cost decision')$$,
  '23514', null, 'rechaza evento procesado sin asiento contable referido'
);
update public.accounting_event_outbox
set processed_entry_id = (
  select e.id from public.journal_entries e
  where e.dealer_id = 'c3600000-0000-4000-8000-000000000001'
    and e.source_type = 'supplier_tax_document'
    and e.source_id = 'c3600000-0000-4000-8000-000000000421'
    and e.reversal_of is null
)
where dealer_id = 'c3600000-0000-4000-8000-000000000001'
  and event_type = 'purchase_credit'
  and source_type = 'supplier_tax_document'
  and source_id = 'c3600000-0000-4000-8000-000000000421';

update public.accounting_event_outbox
set status = 'pending'
where dealer_id = 'c3600000-0000-4000-8000-000000000001'
  and event_type = 'purchase_credit'
  and source_type = 'supplier_tax_document'
  and source_id = 'c3600000-0000-4000-8000-000000000421';
select throws_ok(
  $$select public.decide_vehicle_cost_component(
    'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
    'c3600000-0000-4000-8000-000000000509', 'c3600000-0000-4000-8000-000000000401',
    'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000421', true
  , 'Legacy vehicle-cost decision')$$,
  '23514', null, 'rechaza documento cuyo evento histórico no está procesado'
);
update public.accounting_event_outbox
set status = 'processed'
where dealer_id = 'c3600000-0000-4000-8000-000000000001'
  and event_type = 'purchase_credit'
  and source_type = 'supplier_tax_document'
  and source_id = 'c3600000-0000-4000-8000-000000000421';

select ok(
  not exists (
    select 1 from public.vehicle_cost_components c
    where c.id in (
      'c3600000-0000-4000-8000-000000000505',
      'c3600000-0000-4000-8000-000000000506',
      'c3600000-0000-4000-8000-000000000507',
      'c3600000-0000-4000-8000-000000000508',
      'c3600000-0000-4000-8000-000000000509',
      'c3600000-0000-4000-8000-000000000510',
      'c3600000-0000-4000-8000-000000000512',
      'c3600000-0000-4000-8000-000000000514',
      'c3600000-0000-4000-8000-000000000515'
    )
      and (c.validation_status <> 'pending'
        or c.accounting_status <> 'pending'
        or c.supplier_tax_document_id is not null
        or c.journal_entry_id is not null)
  )
  and not exists (
    select 1 from public.accounting_event_outbox o
    where o.dealer_id = 'c3600000-0000-4000-8000-000000000001'
      and o.source_type = 'vehicle_cost_component'
      and o.source_id in (
        'c3600000-0000-4000-8000-000000000505',
        'c3600000-0000-4000-8000-000000000506',
        'c3600000-0000-4000-8000-000000000507',
        'c3600000-0000-4000-8000-000000000508',
        'c3600000-0000-4000-8000-000000000509',
        'c3600000-0000-4000-8000-000000000510',
        'c3600000-0000-4000-8000-000000000512',
        'c3600000-0000-4000-8000-000000000514',
        'c3600000-0000-4000-8000-000000000515'
      )
  )
  and not exists (
    select 1 from public.accounting_event_outbox o
    where o.dealer_id = 'c3600000-0000-4000-8000-000000000001'
      and o.source_type = 'vehicle_cost_component'
      and o.source_id = 'c3600000-0000-4000-8000-000000000501'
  )
  and (select o.attempts from public.accounting_event_outbox o
       where o.dealer_id = 'c3600000-0000-4000-8000-000000000001'
         and o.event_type = 'purchase_credit'
         and o.source_type = 'supplier_tax_document'
         and o.source_id = 'c3600000-0000-4000-8000-000000000421') = 1
  and (select count(*) from public.journal_entries e
       where e.dealer_id = 'c3600000-0000-4000-8000-000000000001'
         and e.source_type = 'supplier_tax_document'
         and e.source_id = 'c3600000-0000-4000-8000-000000000421'
         and e.reversal_of is null) = 1,
  'rechazar vínculos inválidos no modifica componentes ni crea efectos; el vínculo válido no repite el evento 606 ni crea asiento propio'
);

delete from public.vehicle_cost_components
where id in (
  'c3600000-0000-4000-8000-000000000505',
  'c3600000-0000-4000-8000-000000000506',
  'c3600000-0000-4000-8000-000000000507',
  'c3600000-0000-4000-8000-000000000508',
  'c3600000-0000-4000-8000-000000000509',
  'c3600000-0000-4000-8000-000000000510',
  'c3600000-0000-4000-8000-000000000512',
  'c3600000-0000-4000-8000-000000000514',
  'c3600000-0000-4000-8000-000000000515'
);

insert into public.purchase_orders (
  id, dealer_id, po_no, supplier_id, subtotal, itbis, total, currency
) values (
  'c3600000-0000-4000-8000-000000000422', 'c3600000-0000-4000-8000-000000000001',
  'PO-C36-USD', 'c3600000-0000-4000-8000-000000000301', 1000, 0, 1000, 'USD'
);
insert into public.purchase_order_items (
  dealer_id, purchase_order_id, vehicle_id, description, amount, itbis, currency
) values (
  'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000422',
  'c3600000-0000-4000-8000-000000000402', 'Compra unidad USD', 1000, 0, 'USD'
);
insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, purchase_order_id, supplier_name, supplier_document_type,
  supplier_document_enc, supplier_document_hash, ncf, source_file_path, source_mime,
  issue_date, expense_type, currency, exchange_rate, amount_goods
) values (
  'c3600000-0000-4000-8000-000000000423', 'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000301', 'c3600000-0000-4000-8000-000000000422',
  'Dealer Proveedor C36', 1, 'enc-c36-usd', 'hash-c36-usd', 'B0100001937',
  'c36/606/usd.pdf', 'application/pdf', '2026-11-16', 1, 'USD', 60, 1000
);
insert into public.vehicle_cost_components (
  id, dealer_id, vehicle_id, concept, amount, currency, base_amount, exchange_rate, capitalization, validation_status
) values
  ('c3600000-0000-4000-8000-000000000521', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000402', 'other', 100, 'USD', 6000, 55, 'capitalize', 'pending'),
  ('c3600000-0000-4000-8000-000000000522', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000402', 'other', 100, 'USD', 5999.99, 60, 'capitalize', 'pending');

select lives_ok(
  $$select public.decide_vehicle_cost_component(
    'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
    'c3600000-0000-4000-8000-000000000521', 'c3600000-0000-4000-8000-000000000402',
    'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000423', false
  , 'Legacy vehicle-cost decision')$$,
  'acepta base DOP parcial calculada con FX histórico del asiento, no con el FX del componente'
);
insert into public.vehicle_cost_components (
  id, dealer_id, vehicle_id, concept, amount, currency, base_amount, exchange_rate, capitalization, validation_status
) values (
  'c3600000-0000-4000-8000-000000000542', 'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000402', 'other', 1, 'USD', 60, 60, 'exclude', 'pending'
);
select lives_ok(
  $$select public.decide_vehicle_cost_component(
    'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
    'c3600000-0000-4000-8000-000000000542', 'c3600000-0000-4000-8000-000000000402',
    'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000423', true
  , 'Legacy vehicle-cost decision')$$,
  'vincula una factura 606 válida a un componente exclude sin crear asiento propio'
);
reset role;
select ok(
  exists (
    select 1
    from private.vehicle_cost_supplier_document_allocations a
    where a.dealer_id = 'c3600000-0000-4000-8000-000000000001'
      and a.component_id = 'c3600000-0000-4000-8000-000000000542'
      and a.document_id = 'c3600000-0000-4000-8000-000000000423'
      and a.amount = 1 and a.currency = 'USD' and a.base_amount = 60
  ),
  'la validación exclude registra el marcador histórico exacto de su vínculo persistido'
);
set local role service_role;
select ok(
  exists (
    select 1
    from public.list_eligible_vehicle_cost_supplier_documents(
      'c3600000-0000-4000-8000-000000000001',
      'c3600000-0000-4000-8000-000000000542'
    ) option
    where option.document_id = 'c3600000-0000-4000-8000-000000000423'
      and option.ncf = 'B0100001937'
      and option.historical_base = 1000
      and option.allocated_amount = 100
      and option.available_amount = 900
  ),
  'el selector recupera como opción exacta la 606 persistida en costo exclude'
);
insert into public.vehicle_cost_components (
  id, dealer_id, vehicle_id, concept, amount, currency, base_amount, exchange_rate, capitalization, validation_status
) values (
  'c3600000-0000-4000-8000-000000000543', 'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000402', 'other', 1, 'USD', 60, 60, 'exclude', 'pending'
);
select lives_ok(
  $$select public.decide_vehicle_cost_component(
    'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
    'c3600000-0000-4000-8000-000000000543', 'c3600000-0000-4000-8000-000000000402',
    'accounts_payable', null, null, null, true
  , 'Legacy vehicle-cost decision')$$,
  'valida un componente exclude sin factura vinculada'
);
reset role;
select ok(
  exists (
    select 1
    from public.vehicle_cost_components c
    where c.id = 'c3600000-0000-4000-8000-000000000543'
      and c.validation_status = 'validated'
      and c.accounting_status = 'excluded'
      and c.supplier_tax_document_id is null
      and c.journal_entry_id is null
  )
  and not exists (
    select 1
    from private.vehicle_cost_supplier_document_allocations a
    where a.dealer_id = 'c3600000-0000-4000-8000-000000000001'
      and a.component_id = 'c3600000-0000-4000-8000-000000000543'
  )
  and not exists (
    select 1
    from public.accounting_event_outbox o
    where o.dealer_id = 'c3600000-0000-4000-8000-000000000001'
      and o.source_type = 'vehicle_cost_component'
      and o.source_id = 'c3600000-0000-4000-8000-000000000543'
  ),
  'exclude sin factura no crea marcador ni asiento/outbox propio'
);
set local role service_role;
select throws_ok(
  $throws$
  do $assert$
  begin
    perform public.decide_vehicle_cost_component(
      'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
      'c3600000-0000-4000-8000-000000000522', 'c3600000-0000-4000-8000-000000000402',
      'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000423', false
    , 'Legacy vehicle-cost decision');
    raise exception 'unexpected success' using errcode = 'P0001';
  end;
  $assert$;
  $throws$,
  '23514', null, 'rechaza discrepancia FX DOP de 0.01 frente al prorrateo histórico del asiento'
);
select ok(
  (select validation_status = 'pending'
      and accounting_status = 'pending'
      and supplier_tax_document_id is null
      and journal_entry_id is null
   from public.vehicle_cost_components
   where id = 'c3600000-0000-4000-8000-000000000522')
  and not exists (
    select 1 from public.accounting_event_outbox
    where dealer_id = 'c3600000-0000-4000-8000-000000000001'
      and source_type = 'vehicle_cost_component'
      and source_id = 'c3600000-0000-4000-8000-000000000522'
  ),
  'rechazar FX incorrecto deja el componente intacto y no crea asiento propio'
);

insert into public.purchase_orders (
  id, dealer_id, po_no, supplier_id, subtotal, itbis, total, currency
) values (
  'c3600000-0000-4000-8000-000000000424', 'c3600000-0000-4000-8000-000000000001',
  'PO-C36-USD-ROUND', 'c3600000-0000-4000-8000-000000000301', 0.03, 0, 0.03, 'USD'
);
insert into public.purchase_order_items (
  dealer_id, purchase_order_id, vehicle_id, description, amount, itbis, currency
) values (
  'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000424',
  'c3600000-0000-4000-8000-000000000402', 'Compra fraccionaria', 0.03, 0, 'USD'
);
insert into public.supplier_tax_documents (
  id, dealer_id, supplier_id, purchase_order_id, supplier_name, supplier_document_type,
  supplier_document_enc, supplier_document_hash, ncf, source_file_path, source_mime,
  issue_date, expense_type, currency, exchange_rate, amount_goods
) values (
  'c3600000-0000-4000-8000-000000000424', 'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000301', 'c3600000-0000-4000-8000-000000000424',
  'Dealer Proveedor C36', 1, 'enc-c36-usd-round', 'hash-c36-usd-round', 'B0100001938',
  'c36/606/usd-round.pdf', 'application/pdf', '2026-11-16', 1, 'USD', 1.666667, 0.03
);
select ok(
  exists (
    select 1
    from public.accounting_event_outbox o
    join public.journal_entries e
      on e.dealer_id = o.dealer_id and e.id = o.processed_entry_id
    join public.journal_lines l
      on l.dealer_id = e.dealer_id and l.entry_id = e.id
    where o.dealer_id = 'c3600000-0000-4000-8000-000000000001'
      and o.event_type = 'purchase_credit'
      and o.source_type = 'supplier_tax_document'
      and o.source_id = 'c3600000-0000-4000-8000-000000000424'
      and o.status = 'processed'
      and o.currency = 'USD'
      and o.exchange_rate = 1.666667
      and o.amounts->>'inventory' = '0.03'
      and o.metadata->>'purchase_order_id' = 'c3600000-0000-4000-8000-000000000424'
      and o.metadata->>'supplier_id' = 'c3600000-0000-4000-8000-000000000301'
      and o.metadata->>'document_kind' = 'invoice'
      and o.metadata->>'vehicle_id' = 'c3600000-0000-4000-8000-000000000402'
      and e.source_type = 'supplier_tax_document'
      and e.source_id = o.source_id
      and e.status = 'posted'
      and e.vehicle_id = 'c3600000-0000-4000-8000-000000000402'
      and l.account_id = 'c3600000-0000-4000-8000-000000000102'
      and l.currency = 'USD'
      and l.debit = 0.03
      and l.base_debit = 0.05
      and l.exchange_rate = 1.666667
  ),
  'el trigger genera el evento y asiento únicos para USD 0.03 con FX histórico 1.666667 y base DOP 0.05'
);
insert into public.vehicle_cost_components (
  id, dealer_id, vehicle_id, concept, amount, currency, base_amount, exchange_rate, capitalization, validation_status
) values
  ('c3600000-0000-4000-8000-000000000524', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000402', 'other', 0.01, 'USD', 0.02, 1.666667, 'capitalize', 'pending'),
  ('c3600000-0000-4000-8000-000000000525', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000402', 'other', 0.01, 'USD', 0.01, 1.666667, 'capitalize', 'pending'),
  ('c3600000-0000-4000-8000-000000000526', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000402', 'other', 0.01, 'USD', 0.02, 1.666667, 'capitalize', 'pending');

select throws_ok(
  $throws$
  do $legacy_reservation$
  begin
    insert into public.vehicle_cost_components (
      id, dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization,
      validation_status, accounting_status, supplier_tax_document_id
    ) values (
      'c3600000-0000-4000-8000-000000000527', 'c3600000-0000-4000-8000-000000000001',
      'c3600000-0000-4000-8000-000000000402', 'other', 0.01, 'USD', 0.01,
      'capitalize', 'validated', 'already_posted', 'c3600000-0000-4000-8000-000000000424'
    );
    insert into public.vehicle_cost_components (
      id, dealer_id, vehicle_id, concept, amount, currency, base_amount, exchange_rate,
      capitalization, validation_status
    ) values (
      'c3600000-0000-4000-8000-000000000528', 'c3600000-0000-4000-8000-000000000001',
      'c3600000-0000-4000-8000-000000000402', 'other', 0.01, 'USD', 0.01,
      1.666667, 'capitalize', 'pending'
    );
    perform public.decide_vehicle_cost_component(
      'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
      'c3600000-0000-4000-8000-000000000528', 'c3600000-0000-4000-8000-000000000402',
      'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000424', false
    , 'Legacy vehicle-cost decision');
  end;
  $legacy_reservation$;
  $throws$,
  '23514', null, 'rechaza reserva legacy DOP 0.01/USD 0.01 que está bajo topes pero no es proporcional'
);
select ok(
  not exists (
    select 1 from public.vehicle_cost_components
    where id in (
      'c3600000-0000-4000-8000-000000000527',
      'c3600000-0000-4000-8000-000000000528'
    )
  ),
  'throws_ok revierte los componentes legacy sintéticos de la subtransacción'
);

select lives_ok(
  $$select public.decide_vehicle_cost_component(
    'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
    'c3600000-0000-4000-8000-000000000524', 'c3600000-0000-4000-8000-000000000402',
    'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000424', false
  , 'Legacy vehicle-cost decision')$$,
  'primera asignación de USD 0.01 usa DOP 0.02 del total histórico DOP 0.05'
);
select lives_ok(
  $$select public.decide_vehicle_cost_component(
    'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
    'c3600000-0000-4000-8000-000000000525', 'c3600000-0000-4000-8000-000000000402',
    'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000424', false
  , 'Legacy vehicle-cost decision')$$,
  'segunda asignación USD 0.01 reserva solo DOP 0.01 incremental'
);
select lives_ok(
  $$select public.decide_vehicle_cost_component(
    'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
    'c3600000-0000-4000-8000-000000000526', 'c3600000-0000-4000-8000-000000000402',
    'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000424', false
  , 'Legacy vehicle-cost decision')$$,
  'tercera asignación USD 0.01 consume el DOP 0.02 residual, sin superar el asiento histórico'
);
select is(
  (select sum(base_amount) from public.vehicle_cost_components
   where dealer_id = 'c3600000-0000-4000-8000-000000000001'
     and supplier_tax_document_id = 'c3600000-0000-4000-8000-000000000424'),
  0.05::numeric,
  'las tres asignaciones suman exactamente la base DOP del asiento y no la exceden'
);
reset role;
alter table public.vehicle_cost_components
  disable trigger vehicle_cost_components_validated_immutable;
update public.vehicle_cost_components
set supplier_tax_document_id = null
where id = 'c3600000-0000-4000-8000-000000000525';
update public.vehicle_cost_components
set validation_status = 'pending',
    accounting_status = 'pending'
where id = 'c3600000-0000-4000-8000-000000000525';
alter table public.vehicle_cost_components
  enable trigger vehicle_cost_components_validated_immutable;
set local role service_role;
select ok(
  exists (
    select 1
    from public.list_eligible_vehicle_cost_supplier_documents(
      'c3600000-0000-4000-8000-000000000001',
      'c3600000-0000-4000-8000-000000000524'
    ) option
    where option.document_id = 'c3600000-0000-4000-8000-000000000424'
      and option.historical_base = 0.03
      and option.allocated_amount = 0.01
      and option.available_amount = 0.02
  ),
  'recupera el marcador propio USD 0.01/DOP 0.02 tras liberar reserva sin recalcular el residuo DOP'
);
reset role;
alter table public.vehicle_cost_components
  disable trigger vehicle_cost_components_validated_immutable;
update public.vehicle_cost_components
set supplier_tax_document_id = null,
    validation_status = 'pending',
    accounting_status = 'pending'
where id in (
  'c3600000-0000-4000-8000-000000000524',
  'c3600000-0000-4000-8000-000000000526'
);
alter table public.vehicle_cost_components
  enable trigger vehicle_cost_components_validated_immutable;
set local role service_role;
select ok(
  not exists (
    select 1
    from public.list_eligible_vehicle_cost_supplier_documents(
      'c3600000-0000-4000-8000-000000000001',
      'c3600000-0000-4000-8000-000000000525'
    ) option
    where option.document_id = 'c3600000-0000-4000-8000-000000000424'
  ),
  'un marcador previo DOP 0.01 no habilita nueva asignación cuando el saldo marginal exige DOP 0.02'
);
update public.vehicle_cost_components
set base_amount = 0.02
where dealer_id = 'c3600000-0000-4000-8000-000000000001'
  and id = 'c3600000-0000-4000-8000-000000000525';
select lives_ok(
  $$select public.decide_vehicle_cost_component(
    'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
    'c3600000-0000-4000-8000-000000000525', 'c3600000-0000-4000-8000-000000000402',
    'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000424', false
  , 'Legacy vehicle-cost decision')$$,
  'revincula al mismo documento con la base DOP incremental tras liberar las reservas anteriores'
);
reset role;
select ok(
  exists (
    select 1
    from private.vehicle_cost_supplier_document_allocations a
    where a.dealer_id = 'c3600000-0000-4000-8000-000000000001'
      and a.component_id = 'c3600000-0000-4000-8000-000000000525'
      and a.document_id = 'c3600000-0000-4000-8000-000000000424'
      and a.amount = 0.01 and a.currency = 'USD' and a.base_amount = 0.01
  )
  and exists (
    select 1
    from private.vehicle_cost_supplier_document_allocations a
    where a.dealer_id = 'c3600000-0000-4000-8000-000000000001'
      and a.component_id = 'c3600000-0000-4000-8000-000000000525'
      and a.document_id = 'c3600000-0000-4000-8000-000000000424'
      and a.amount = 0.01 and a.currency = 'USD' and a.base_amount = 0.02
  ),
  'conserva el marcador DOP 0.01 previo y agrega el nuevo marcador validado DOP 0.02'
);
set local role service_role;
select ok(
  exists (
    select 1
    from public.list_eligible_vehicle_cost_supplier_documents(
      'c3600000-0000-4000-8000-000000000001',
      'c3600000-0000-4000-8000-000000000525'
    ) option
    where option.document_id = 'c3600000-0000-4000-8000-000000000424'
      and option.historical_base = 0.03
      and option.allocated_amount = 0
      and option.available_amount = 0.03
  ),
  'recupera el vínculo actual already_posted por su marcador exacto aunque conserve un marcador previo del mismo documento'
);
insert into public.vehicle_cost_components (
  id, dealer_id, vehicle_id, concept, amount, currency, base_amount, exchange_rate, capitalization, validation_status
) values (
  'c3600000-0000-4000-8000-000000000529', 'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000402', 'other', 0.01, 'USD', 0.01,
  1.666667, 'capitalize', 'pending'
);
select lives_ok(
  $$select public.decide_vehicle_cost_component(
    'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
    'c3600000-0000-4000-8000-000000000529', 'c3600000-0000-4000-8000-000000000402',
    'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000424', false
  , 'Legacy vehicle-cost decision')$$,
  'acepta nueva asignación tras desvincular una reserva moderna legítima intermedia del triplete'
);
reset role;
alter table public.vehicle_cost_components
  disable trigger vehicle_cost_components_validated_immutable;
update public.vehicle_cost_components
set supplier_tax_document_id = null,
    validation_status = 'pending',
    accounting_status = 'pending',
    amount = 1,
    base_amount = 60
where id = 'c3600000-0000-4000-8000-000000000529';
alter table public.vehicle_cost_components
  enable trigger vehicle_cost_components_validated_immutable;
set local role service_role;
select lives_ok(
  $$select public.decide_vehicle_cost_component(
    'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011',
    'c3600000-0000-4000-8000-000000000529', 'c3600000-0000-4000-8000-000000000402',
    'accounts_payable', null, null, 'c3600000-0000-4000-8000-000000000423', false
  , 'Legacy vehicle-cost decision')$$,
  'permite revincular a otra factura elegible tras revalidar importe y base, sin usar el marcador anterior'
);
reset role;
select is(
  (select count(*)
   from private.vehicle_cost_supplier_document_allocations
   where dealer_id = 'c3600000-0000-4000-8000-000000000001'
     and component_id = 'c3600000-0000-4000-8000-000000000529'
     and (
       (document_id = 'c3600000-0000-4000-8000-000000000424'
         and amount = 0.01 and base_amount = 0.01)
       or (document_id = 'c3600000-0000-4000-8000-000000000423'
         and amount = 1 and base_amount = 60)
     )),
  2::bigint,
  'conserva evidencia de ambos documentos y sus valores validados para el mismo componente'
 );
 set local role service_role;

insert into public.vehicle_cost_components (
  id, dealer_id, vehicle_id, concept, amount, currency, base_amount, exchange_rate,
  capitalization, validation_status, journal_entry_id
) values (
  'c3600000-0000-4000-8000-000000000530', 'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000402', 'other', 0.01, 'USD', 0.60, 60,
  'capitalize', 'pending',
  (select o.processed_entry_id
   from public.accounting_event_outbox o
   where o.dealer_id = 'c3600000-0000-4000-8000-000000000001'
     and o.source_type = 'supplier_tax_document'
     and o.source_id = 'c3600000-0000-4000-8000-000000000423')
);
insert into public.vehicle_cost_components (
  id, dealer_id, vehicle_id, concept, amount, currency, base_amount, exchange_rate,
  capitalization, validation_status
) values (
  'c3600000-0000-4000-8000-000000000531', 'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000402', 'other', 0.01, 'USD', 0.60, 60,
  'capitalize', 'pending'
);
insert into public.accounting_event_outbox (
  id, dealer_id, event_type, source_type, source_id, entry_date, description,
  amounts, currency, exchange_rate, status, processed_entry_id
) values (
  'c3600000-0000-4000-8000-000000000541',
  'c3600000-0000-4000-8000-000000000001',
  'cost_of_sale', 'vehicle_cost_cogs_adjustment', 'c3600000-0000-4000-8000-000000000531',
  current_date, 'fixture COGS propio procesado',
  '{"cost_of_sales":0.60,"inventory":0.60}', 'DOP', 1, 'processed',
  (select o.processed_entry_id
   from public.accounting_event_outbox o
   where o.dealer_id = 'c3600000-0000-4000-8000-000000000001'
     and o.source_type = 'supplier_tax_document'
     and o.source_id = 'c3600000-0000-4000-8000-000000000423')
);
select ok(
  not exists (
    select 1
    from public.list_eligible_vehicle_cost_supplier_documents(
      'c3600000-0000-4000-8000-000000000001',
      'c3600000-0000-4000-8000-000000000530'
    )
    union all
    select 1
    from public.list_eligible_vehicle_cost_supplier_documents(
      'c3600000-0000-4000-8000-000000000001',
      'c3600000-0000-4000-8000-000000000531'
    )
  ),
  'no ofrece factura si el componente tiene asiento propio o un outbox COGS procesado'
);

select public.decide_vehicle_cost_component(
  'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000011',
  'c3600000-0000-4000-8000-000000000502',
  'c3600000-0000-4000-8000-000000000401',
  'cash', 'c3600000-0000-4000-8000-000000000201', null, null, false
, 'Legacy vehicle-cost decision');
select public.decide_vehicle_cost_component(
  'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000011',
  'c3600000-0000-4000-8000-000000000503',
  'c3600000-0000-4000-8000-000000000401',
  'accounts_payable', null, null, null, false
, 'Legacy vehicle-cost decision');

select is(
  (select accounting_status from public.vehicle_cost_components where id = 'c3600000-0000-4000-8000-000000000501'),
  'already_posted',
  '3) componente marcado ya en 606 queda already_posted sin duplicar asiento'
);

select is(
  (select accounting_status from public.vehicle_cost_components where id = 'c3600000-0000-4000-8000-000000000502'),
  'posted',
  '4) componente pagado en caja queda posted'
);

select is(
  (select balance from public.cash_boxes where id = 'c3600000-0000-4000-8000-000000000201'),
  450000.00::numeric,
  '5) validar costo por caja crea transacción automática y debita saldo de caja'
);

select is(
  (select variance_dop from public.get_vehicle_inventory_gl_reconciliation('c3600000-0000-4000-8000-000000000001') where vehicle_id = 'c3600000-0000-4000-8000-000000000401'),
  0.00::numeric,
  '6) conciliación VIN vs GL da diferencia 0 cuando compra 606 + costos validados coinciden (1,080,000)'
);

-- Venta en USD (tasa 60): el COGS debe quedar en base_debit = 1,080,000.00 DOP (NO 1,080,000 * 60)
insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, sale_type, sale_currency, exchange_rate, status)
values ('c3600000-0000-4000-8000-000000000601', 'c3600000-0000-4000-8000-000000000001', 'SO-C36-USD', 'c3600000-0000-4000-8000-000000000302', 'c3600000-0000-4000-8000-000000000401', 'financed', 'USD', 60, 'confirmed');

insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name, order_id, customer_id, issue_date, subtotal, itbis, total, currency, status)
values ('c3600000-0000-4000-8000-000000000611', 'c3600000-0000-4000-8000-000000000001', 'FAC-C36-USD', 'B01', 'B0100001936', 'Cliente C36', 'c3600000-0000-4000-8000-000000000601', 'c3600000-0000-4000-8000-000000000302', '2026-11-20', 20000, 3600, 23600, 'USD', 'emitted');


select is(
  (select coalesce(sum(l.base_debit), 0)
   from public.journal_entries e
   join public.journal_lines l on l.entry_id = e.id and l.dealer_id = e.dealer_id
   where e.dealer_id = 'c3600000-0000-4000-8000-000000000001'
     and e.source_type = 'invoice_cost' and e.source_id = 'c3600000-0000-4000-8000-000000000611'),
  1080000.00::numeric,
  '7) COGS en venta USD se contabiliza en DOP sin doble multiplicación por tasa'
);

-- Costo tardío validado después de la venta: genera ajuste COGS y mantiene varianza 0 cuando vehículo está sold
update public.vehicles set status = 'sold' where id = 'c3600000-0000-4000-8000-000000000401';
insert into public.vehicle_cost_components (id, dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization, validation_status)
values ('c3600000-0000-4000-8000-000000000504', 'c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000401', 'transport', 10000, 'DOP', 10000, 'capitalize', 'pending');

set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.decide_vehicle_cost_component(
  'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000011',
  'c3600000-0000-4000-8000-000000000504',
  'c3600000-0000-4000-8000-000000000401',
  'accounts_payable', null, null, null, false
, 'Legacy vehicle-cost decision');


select is(
  (select status from public.journal_entries where source_type = 'vehicle_cost_cogs_adjustment' and source_id = 'c3600000-0000-4000-8000-000000000504'),
  'posted',
  '8) costo tardío capitalizado tras la venta genera ajuste COGS automático'
);

select is(
  (select variance_dop from public.get_vehicle_inventory_gl_reconciliation('c3600000-0000-4000-8000-000000000001') where vehicle_id = 'c3600000-0000-4000-8000-000000000401'),
  0.00::numeric,
  '9) vehículo vendido con ajuste COGS mantiene saldo GL inventario 0 y diferencia 0'
);

-- Permuta recibida en nueva orden y factura: asiento trade_in_received + purchase component + reverso al anular factura
insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, year, source, status)
values
  ('c3600000-0000-4000-8000-000000000701', 'c3600000-0000-4000-8000-000000000001', 'STK-C36-SALE', '1HGBH41JXMN109701', 'Honda', 'CR-V', 2024, 'dealer_purchase', 'available'),
  ('c3600000-0000-4000-8000-000000000702', 'c3600000-0000-4000-8000-000000000001', 'STK-C36-TI', '1HGBH41JXMN109702', 'Kia', 'Sportage', 2020, 'trade_in', 'available');

insert into public.purchase_orders (id, dealer_id, po_no, status, currency)
values ('c3600000-0000-4000-8000-000000000711', 'c3600000-0000-4000-8000-000000000001', 'PO-C36-TI', 'received', 'DOP');

insert into public.sale_orders (id, dealer_id, order_no, customer_id, vehicle_id, sale_type, sale_currency, exchange_rate, status)
values ('c3600000-0000-4000-8000-000000000721', 'c3600000-0000-4000-8000-000000000001', 'SO-C36-TI', 'c3600000-0000-4000-8000-000000000302', 'c3600000-0000-4000-8000-000000000701', 'financed', 'DOP', 1, 'confirmed');

insert into public.sale_trade_ins (
  id, dealer_id, sale_order_id, vehicle_id, purchase_order_id, owner_id,
  agreed_value, applied_amount, currency, acquisition_doc_ref, status
) values (
  'c3600000-0000-4000-8000-000000000731', 'c3600000-0000-4000-8000-000000000001',
  'c3600000-0000-4000-8000-000000000721', 'c3600000-0000-4000-8000-000000000702',
  'c3600000-0000-4000-8000-000000000711', 'c3600000-0000-4000-8000-000000000302',
  400000, 400000, 'DOP', 'ACTA-TI-001', 'active'
);

insert into public.invoices (id, dealer_id, invoice_no, ncf_type, ncf, customer_name, order_id, customer_id, issue_date, subtotal, itbis, total, currency, status)
values ('c3600000-0000-4000-8000-000000000741', 'c3600000-0000-4000-8000-000000000001', 'FAC-C36-TI', 'B01', 'B0100002936', 'Cliente C36', 'c3600000-0000-4000-8000-000000000721', 'c3600000-0000-4000-8000-000000000302', '2026-11-22', 1000000, 180000, 1180000, 'DOP', 'emitted');

select is(
  (select status from public.journal_entries where source_type = 'trade_in_received' and source_id = 'c3600000-0000-4000-8000-000000000731' and reversal_of is null),
  'posted',
  '10) facturar orden con permuta contabiliza trade_in_received'
);

select is(
  (select count(*) from public.vehicle_cost_components where vehicle_id = 'c3600000-0000-4000-8000-000000000702' and concept = 'purchase' and validation_status = 'validated' and base_amount = 400000),
  1::bigint,
  '11) permuta crea componente purchase validado en el vehículo recibido'
);

select is(
  (select variance_dop from public.get_vehicle_inventory_gl_reconciliation('c3600000-0000-4000-8000-000000000001') where vehicle_id = 'c3600000-0000-4000-8000-000000000702'),
  0.00::numeric,
  '12) vehículo recibido en permuta concilia con saldo GL inventario (400,000)'
);

-- Anular factura reversa asiento de permuta
update public.invoices set status = 'cancelled', cancelled_at = now(), cancellation_type = 1 where id = 'c3600000-0000-4000-8000-000000000741';

select is(
  (select status from public.journal_entries where source_type = 'trade_in_received' and source_id = 'c3600000-0000-4000-8000-000000000731' and reversal_of is null),
  'reversed',
  '13) anular la factura reversa el asiento de permuta'
);


-- Usuario authenticated puede consultar get_vehicle_inventory_gl_reconciliation de su dealer
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c3600000-0000-4000-8000-000000000011","role":"authenticated"}', true);

select is(
  (select count(*) >= 1 from public.get_vehicle_inventory_gl_reconciliation('c3600000-0000-4000-8000-000000000001')),
  true,
  '15) usuario finance del dealer puede consultar conciliación VIN vs GL'
);

-- Validación RLS: otro dealer es rechazado
select throws_ok(
  $$select * from public.get_vehicle_inventory_gl_reconciliation('00000000-0000-4000-8000-000000000099')$$,
  '42501',
  null,
  '16) rechaza conciliación VIN vs GL de otro concesionario'
);

-- Usuario authenticated no puede ejecutar validate_vehicle_cost_component directamente
select throws_ok(
  $$select public.validate_vehicle_cost_component('c3600000-0000-4000-8000-000000000001', 'c3600000-0000-4000-8000-000000000011', 'c3600000-0000-4000-8000-000000000501', 'c3600000-0000-4000-8000-000000000401')$$,
  '42501',
  null,
  '17) authenticated no puede ejecutar validate_vehicle_cost_component'
);

reset role;


select ok(
  not has_function_privilege(
    'service_role',
    'public.validate_vehicle_cost_component(uuid,uuid,uuid,uuid,text,uuid,uuid,uuid,boolean)',
    'EXECUTE'
  )
  and has_function_privilege(
    'service_role',
    'public.decide_vehicle_cost_component(uuid,uuid,uuid,uuid,text,uuid,uuid,uuid,boolean,text)',
    'EXECUTE'
  ),
  'service_role ejecuta decide_vehicle_cost_component, no el validador interno'
);


select * from finish();
rollback;









