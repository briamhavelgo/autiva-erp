create extension if not exists pgtap with schema extensions;

begin;
select plan(20);

insert into public.dealers (id, name, slug, status) values
  ('c1900000-0000-4000-8000-000000000001', 'Inventory Cut A', 'inventory-cut-a', 'active'),
  ('c1900000-0000-4000-8000-000000000002', 'Inventory Cut B', 'inventory-cut-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'c1900000-0000-4000-8000-000000000011',
   'authenticated', 'authenticated', 'inventory-finance@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Inventory Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c1900000-0000-4000-8000-000000000012',
   'authenticated', 'authenticated', 'inventory-viewer@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Inventory Viewer"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c1900000-0000-4000-8000-000000000013',
   'authenticated', 'authenticated', 'inventory-sales@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Inventory Sales"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c1900000-0000-4000-8000-000000000014',
   'authenticated', 'authenticated', 'inventory-owner-b@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Inventory Owner B"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c1900000-0000-4000-8000-000000000001', role = 'finance'
where id = 'c1900000-0000-4000-8000-000000000011';
update public.profiles set dealer_id = 'c1900000-0000-4000-8000-000000000001', role = 'viewer'
where id = 'c1900000-0000-4000-8000-000000000012';
update public.profiles set dealer_id = 'c1900000-0000-4000-8000-000000000001', role = 'sales'
where id = 'c1900000-0000-4000-8000-000000000013';
update public.profiles set dealer_id = 'c1900000-0000-4000-8000-000000000002', role = 'owner'
where id = 'c1900000-0000-4000-8000-000000000014';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.accounting_accounts (id, dealer_id, code, name, type) values
  ('c1900000-0000-4000-8000-000000000101', 'c1900000-0000-4000-8000-000000000001', '1200', 'Inventario principal', 'asset'),
  ('c1900000-0000-4000-8000-000000000102', 'c1900000-0000-4000-8000-000000000001', '1201', 'Inventario alterno', 'asset'),
  ('c1900000-0000-4000-8000-000000000103', 'c1900000-0000-4000-8000-000000000002', '1200', 'Inventario B', 'asset'),
  ('c1900000-0000-4000-8000-000000000104', 'c1900000-0000-4000-8000-000000000001', '2100', 'Contrapartida del fixture', 'liability');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id) values
  ('c1900000-0000-4000-8000-000000000001', 'purchase_credit', 'inventory', 'c1900000-0000-4000-8000-000000000101'),
  ('c1900000-0000-4000-8000-000000000001', 'cost_of_sale', 'inventory', 'c1900000-0000-4000-8000-000000000101'),
  ('c1900000-0000-4000-8000-000000000001', 'trade_in_received', 'inventory', 'c1900000-0000-4000-8000-000000000102'),
  ('c1900000-0000-4000-8000-000000000002', 'purchase_credit', 'inventory', 'c1900000-0000-4000-8000-000000000103');

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, status) values
  ('c1900000-0000-4000-8000-000000000201', 'c1900000-0000-4000-8000-000000000001', 'CUT-VIN', 'CUTVIN0000000001', 'Toyota', 'Corolla', 'sold'),
  ('c1900000-0000-4000-8000-000000000202', 'c1900000-0000-4000-8000-000000000001', 'CUT-NOVIN-1', '', 'Honda', 'Civic', 'available'),
  ('c1900000-0000-4000-8000-000000000203', 'c1900000-0000-4000-8000-000000000001', 'CUT-NOVIN-2', ' ', 'Kia', 'Rio', 'available');

-- El gate journal_entries_require_active_profile exige perfil contable activo para contabilizar.
insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name,
   effective_from, approved_at, approver_name, approver_function, evidence_reference)
values
  ('c1900000-0000-4000-8000-000000000001', 1, 'active', 'Inventory Cut', '000000019',
   'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('c1900000-0000-4000-8000-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

-- El original pasa a reversed, pero sigue formando parte de cortes anteriores al asiento compensatorio.
insert into public.journal_entries (id, dealer_id, entry_date, description, status, vehicle_id, reversal_of) values
  ('c1900000-0000-4000-8000-000000000301', 'c1900000-0000-4000-8000-000000000001', '2026-03-31', 'Compra vehículo VIN', 'draft', 'c1900000-0000-4000-8000-000000000201', null),
  ('c1900000-0000-4000-8000-000000000302', 'c1900000-0000-4000-8000-000000000001', '2026-03-31', 'Compra vehículo sin VIN 1', 'draft', 'c1900000-0000-4000-8000-000000000202', null),
  ('c1900000-0000-4000-8000-000000000303', 'c1900000-0000-4000-8000-000000000001', '2026-03-31', 'Partida sin vehículo', 'draft', null, null),
  ('c1900000-0000-4000-8000-000000000304', 'c1900000-0000-4000-8000-000000000001', '2026-03-31', 'Saldo cuenta alterna', 'draft', 'c1900000-0000-4000-8000-000000000203', null),
  ('c1900000-0000-4000-8000-000000000305', 'c1900000-0000-4000-8000-000000000001', '2026-04-02', 'Reverso parcial', 'draft', 'c1900000-0000-4000-8000-000000000201', 'c1900000-0000-4000-8000-000000000301'),
  ('c1900000-0000-4000-8000-000000000306', 'c1900000-0000-4000-8000-000000000001', '2026-04-01', 'Movimiento posterior al corte', 'draft', null, null),
  ('c1900000-0000-4000-8000-000000000307', 'c1900000-0000-4000-8000-000000000001', '2026-03-31', 'Borrador fuera del mayor', 'draft', null, null),
  ('c1900000-0000-4000-8000-000000000308', 'c1900000-0000-4000-8000-000000000001', '2026-04-03', 'Límite de precisión', 'draft', null, null);

insert into public.journal_lines (id, dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit) values
  ('c1900000-0000-4000-8000-000000000401', 'c1900000-0000-4000-8000-000000000001', 'c1900000-0000-4000-8000-000000000301', 'c1900000-0000-4000-8000-000000000101', 10500.15, 0, 'DOP', 10500.15, 0),
  ('c1900000-0000-4000-8000-000000000402', 'c1900000-0000-4000-8000-000000000001', 'c1900000-0000-4000-8000-000000000302', 'c1900000-0000-4000-8000-000000000101', 250.25, 0, 'DOP', 250.25, 0),
  ('c1900000-0000-4000-8000-000000000403', 'c1900000-0000-4000-8000-000000000001', 'c1900000-0000-4000-8000-000000000303', 'c1900000-0000-4000-8000-000000000101', 100.10, 0, 'DOP', 100.10, 0),
  ('c1900000-0000-4000-8000-000000000404', 'c1900000-0000-4000-8000-000000000001', 'c1900000-0000-4000-8000-000000000304', 'c1900000-0000-4000-8000-000000000102', 0, 25.05, 'DOP', 0, 25.05),
  ('c1900000-0000-4000-8000-000000000405', 'c1900000-0000-4000-8000-000000000001', 'c1900000-0000-4000-8000-000000000305', 'c1900000-0000-4000-8000-000000000101', 0, 500.05, 'DOP', 0, 500.05),
  ('c1900000-0000-4000-8000-000000000406', 'c1900000-0000-4000-8000-000000000001', 'c1900000-0000-4000-8000-000000000306', 'c1900000-0000-4000-8000-000000000101', 777.00, 0, 'DOP', 777.00, 0),
  ('c1900000-0000-4000-8000-000000000407', 'c1900000-0000-4000-8000-000000000001', 'c1900000-0000-4000-8000-000000000307', 'c1900000-0000-4000-8000-000000000101', 999.00, 0, 'DOP', 999.00, 0),
  ('c1900000-0000-4000-8000-000000000408', 'c1900000-0000-4000-8000-000000000001', 'c1900000-0000-4000-8000-000000000308', 'c1900000-0000-4000-8000-000000000101', 9999999999999999.99, 0, 'DOP', 9999999999999999.99, 0);

-- Balancea cada asiento sin añadir líneas a las cuentas de inventario bajo prueba.
insert into public.journal_lines
  (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit)
select dealer_id, entry_id, 'c1900000-0000-4000-8000-000000000104',
       credit, debit, currency, base_credit, base_debit
from public.journal_lines
where dealer_id = 'c1900000-0000-4000-8000-000000000001';

-- Contabiliza primero el original y su compensación; luego marca el original.
update public.journal_entries
set status = 'posted'
where dealer_id = 'c1900000-0000-4000-8000-000000000001'
  and id in (
    'c1900000-0000-4000-8000-000000000301',
    'c1900000-0000-4000-8000-000000000302',
    'c1900000-0000-4000-8000-000000000303',
    'c1900000-0000-4000-8000-000000000304',
    'c1900000-0000-4000-8000-000000000305',
    'c1900000-0000-4000-8000-000000000306',
    'c1900000-0000-4000-8000-000000000308'
  );

update public.journal_entries
set status = 'reversed'
where dealer_id = 'c1900000-0000-4000-8000-000000000001'
  and id = 'c1900000-0000-4000-8000-000000000301';

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c1900000-0000-4000-8000-000000000011","role":"authenticated"}', true);

select is(
  (select sum(base_debit::numeric - base_credit::numeric)
   from public.get_vehicle_inventory_gl_reconciliation_as_of_date(
     'c1900000-0000-4000-8000-000000000001', '2026-03-31')),
  10825.45::numeric,
  'el control al 31-03 incluye exactamente todas las líneas posted y reversed de las cuentas inventory actuales'
);
select is(
  (select sum(base_debit::numeric - base_credit::numeric)
   from public.get_vehicle_inventory_gl_reconciliation_as_of_date(
     'c1900000-0000-4000-8000-000000000001', '2026-04-02')),
   11102.40::numeric,
   'al 02-04 se incluye el movimiento del 01-04 y el reverso reduce desde su propia fecha'
);
select is(
  (select count(*) from public.get_vehicle_inventory_gl_reconciliation_as_of_date(
     'c1900000-0000-4000-8000-000000000001', '2026-03-31')),
  4::bigint,
  'al corte no aparecen ni el movimiento posterior ni el asiento draft'
);
select is(
  (select sum(base_debit::numeric - base_credit::numeric)
   from public.get_vehicle_inventory_gl_reconciliation_as_of_date(
     'c1900000-0000-4000-8000-000000000001', '2026-03-31')
   where account_id = 'c1900000-0000-4000-8000-000000000102'),
  -25.05::numeric,
  'la segunda cuenta inventory actual forma parte del control'
);
select is(
  (select sum(base_debit::numeric - base_credit::numeric)
   from public.get_vehicle_inventory_gl_reconciliation_as_of_date(
     'c1900000-0000-4000-8000-000000000001', '2026-03-31')
   where vehicle_id = 'c1900000-0000-4000-8000-000000000201'),
  10500.15::numeric,
  'el original reversed sigue incluido antes de la fecha de su reverso'
);
select is(
  (select sum(base_debit::numeric - base_credit::numeric)
   from public.get_vehicle_inventory_gl_reconciliation_as_of_date(
     'c1900000-0000-4000-8000-000000000001', '2026-03-31')
   where vehicle_id is null),
  100.10::numeric,
  'las líneas sin vehicle_id se conservan como partidas del control'
);
select is(
  (select count(distinct vehicle_id)
   from public.get_vehicle_inventory_gl_reconciliation_as_of_date(
     'c1900000-0000-4000-8000-000000000001', '2026-03-31')
   where vehicle_id is not null and nullif(btrim(vin), '') is null),
  2::bigint,
  'dos vehicle_id distintos sin VIN mantienen buckets separados'
);
select is(
  (select sum(base_debit::numeric - base_credit::numeric)
   from public.get_vehicle_inventory_gl_reconciliation_as_of_date(
     'c1900000-0000-4000-8000-000000000001', '2026-03-31')
   where vehicle_id is not null)
  + (select sum(base_debit::numeric - base_credit::numeric)
     from public.get_vehicle_inventory_gl_reconciliation_as_of_date(
       'c1900000-0000-4000-8000-000000000001', '2026-03-31')
     where vehicle_id is null),
  10825.45::numeric,
  'la suma de buckets por vehículo y sin vehículo cuadra con el control'
);
select ok(
  not exists (
    with mapped_accounts as (
      select distinct account_id
      from public.accounting_posting_rules
      where dealer_id = 'c1900000-0000-4000-8000-000000000001'
        and role = 'inventory'
    ),
    ledger_by_account as (
      select l.account_id, sum(l.base_debit - l.base_credit) as net
      from public.journal_entries e
      join public.journal_lines l
        on l.dealer_id = e.dealer_id and l.entry_id = e.id
      join mapped_accounts ma on ma.account_id = l.account_id
      where e.dealer_id = 'c1900000-0000-4000-8000-000000000001'
        and e.entry_date <= '2026-03-31'
        and e.status in ('posted', 'reversed')
      group by l.account_id
    ),
    rpc_by_account as (
      select account_id, sum(base_debit::numeric - base_credit::numeric) as net
      from public.get_vehicle_inventory_gl_reconciliation_as_of_date(
        'c1900000-0000-4000-8000-000000000001', '2026-03-31')
      group by account_id
    ),
    mismatches as (
      (select account_id, net from ledger_by_account
       except
       select account_id, net from rpc_by_account)
      union all
      (select account_id, net from rpc_by_account
       except
       select account_id, net from ledger_by_account)
    )
    select 1 from mismatches
  ),
  'el saldo del RPC por cuenta coincide con el mayor independiente'
);
select is(
  (select sum(base_debit::numeric - base_credit::numeric)
   from public.get_vehicle_inventory_gl_reconciliation_as_of_date(
     'c1900000-0000-4000-8000-000000000001', '2026-03-31')
   where account_id = 'c1900000-0000-4000-8000-000000000101'),
  10850.50::numeric,
  'reglas inventory duplicadas para una cuenta no duplican sus importes'
);
select is(
  (select base_debit
   from public.get_vehicle_inventory_gl_reconciliation_as_of_date(
     'c1900000-0000-4000-8000-000000000001', '2026-04-03')
   where journal_line_id = 'c1900000-0000-4000-8000-000000000408'),
  '9999999999999999.99',
  'numeric de precisión máxima conserva sus decimales como texto'
);
select is(
  (select count(distinct journal_line_id)
   from public.get_vehicle_inventory_gl_reconciliation_as_of_date(
     'c1900000-0000-4000-8000-000000000001', '2026-03-31')),
  4::bigint,
  'cada journal_line_id se devuelve una sola vez'
);
select ok(
  not exists (
    select 1 from public.get_vehicle_inventory_gl_reconciliation_as_of_date(
      'c1900000-0000-4000-8000-000000000001', '2026-03-31')
    where entry_date > '2026-03-31' or source_id = 'c1900000-0000-4000-8000-000000000307'
  ),
  'la fecha de asiento propia determina inclusión y corte inclusivo'
);
select ok(
  not exists (
    select 1
    from pg_proc p
    cross join lateral unnest(p.proargnames) as output_column(name)
    where p.oid = 'public.get_vehicle_inventory_gl_reconciliation_as_of_date(uuid,date)'::regprocedure
      and output_column.name in (
        'vehicle_status', 'expected_inventory_dop', 'capitalized_cost_dop', 'variance_dop'
      )
  ),
  'la RPC no expone estado operativo ni valuación esperada actual'
);
select ok(
  not has_function_privilege('anon',
    'public.get_vehicle_inventory_gl_reconciliation_as_of_date(uuid,date)', 'execute'),
  'anon no tiene EXECUTE sobre la RPC con fecha'
);
select ok(
  has_function_privilege('authenticated',
    'public.get_vehicle_inventory_gl_reconciliation_as_of_date(uuid,date)', 'execute'),
  'authenticated tiene EXECUTE explícito sobre la RPC con fecha'
);
select ok(
  has_function_privilege('service_role',
    'public.get_vehicle_inventory_gl_reconciliation_as_of_date(uuid,date)', 'execute'),
  'service_role puede ejecutar la RPC con fecha'
);
select throws_ok(
  $$select * from public.get_vehicle_inventory_gl_reconciliation_as_of_date(
      'c1900000-0000-4000-8000-000000000002', '2026-03-31')$$,
  '42501', null,
  'rechaza el dealer B para usuario del dealer A'
);

select set_config('request.jwt.claims',
  '{"sub":"c1900000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select ok(
  (select count(*) = 4 from public.get_vehicle_inventory_gl_reconciliation_as_of_date(
    'c1900000-0000-4000-8000-000000000001', '2026-03-31')),
  'viewer del dealer puede consultar sus líneas al corte'
);
select set_config('request.jwt.claims',
  '{"sub":"c1900000-0000-4000-8000-000000000013","role":"authenticated"}', true);
select throws_ok(
  $$select * from public.get_vehicle_inventory_gl_reconciliation_as_of_date(
      'c1900000-0000-4000-8000-000000000001', '2026-03-31')$$,
  '42501', null,
  'rechaza un rol no autorizado del mismo dealer'
);

reset role;
select * from finish();
rollback;
