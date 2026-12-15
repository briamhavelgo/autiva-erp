create extension if not exists pgtap with schema extensions;

begin;
select plan(14);

insert into public.dealers (id, name, slug, status) values
  ('c1910000-0000-4000-8000-000000000001', 'Inventory Payload A', 'inventory-payload-a', 'active'),
  ('c1910000-0000-4000-8000-000000000002', 'Inventory Payload B', 'inventory-payload-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'c1910000-0000-4000-8000-000000000011',
   'authenticated', 'authenticated', 'inventory-payload-finance@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Inventory Payload Finance"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c1910000-0000-4000-8000-000000000012',
   'authenticated', 'authenticated', 'inventory-payload-viewer@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Inventory Payload Viewer"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c1910000-0000-4000-8000-000000000013',
   'authenticated', 'authenticated', 'inventory-payload-sales@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Inventory Payload Sales"}', now(), now());

select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c1910000-0000-4000-8000-000000000001', role = 'finance'
where id = 'c1910000-0000-4000-8000-000000000011';
update public.profiles set dealer_id = 'c1910000-0000-4000-8000-000000000001', role = 'viewer'
where id = 'c1910000-0000-4000-8000-000000000012';
update public.profiles set dealer_id = 'c1910000-0000-4000-8000-000000000001', role = 'sales'
where id = 'c1910000-0000-4000-8000-000000000013';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.accounting_accounts (id, dealer_id, code, name, type) values
  ('c1910000-0000-4000-8000-000000000101', 'c1910000-0000-4000-8000-000000000001', '1200', 'Inventario payload', 'asset'),
  ('c1910000-0000-4000-8000-000000000102', 'c1910000-0000-4000-8000-000000000001', '2100', 'Contrapartida payload', 'liability');

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id) values
  ('c1910000-0000-4000-8000-000000000001', 'purchase_credit', 'inventory', 'c1910000-0000-4000-8000-000000000101');

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name,
   effective_from, approved_at, approver_name, approver_function, evidence_reference)
values
  ('c1910000-0000-4000-8000-000000000001', 1, 'active', 'Inventory Payload', '000000020',
   'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'payload-test');

insert into public.journal_entries (id, dealer_id, entry_date, description, status, vehicle_id, reversal_of) values
  ('c1910000-0000-4000-8000-000000000301', 'c1910000-0000-4000-8000-000000000001',
   '2026-03-31', 'Fixture completo payload', 'draft', null, null),
  ('c1910000-0000-4000-8000-000000000302', 'c1910000-0000-4000-8000-000000000001',
   '2026-03-31', 'Original luego reversed', 'draft', null, null),
  ('c1910000-0000-4000-8000-000000000303', 'c1910000-0000-4000-8000-000000000001',
   '2026-03-31', 'Compensación posted', 'draft', null, 'c1910000-0000-4000-8000-000000000302');

-- 998 renglones pequeños más el límite textual; un original reversed y su compensación posted completan 1001.
insert into public.journal_lines
  (id, dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit)
select
  md5('inventory-payload-line-' || series.n::text)::uuid,
  'c1910000-0000-4000-8000-000000000001',
  'c1910000-0000-4000-8000-000000000301',
  'c1910000-0000-4000-8000-000000000101',
  0.01, 0, 'DOP', 0.01, 0
from generate_series(1, 998) as series(n);

insert into public.journal_lines
  (id, dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit)
values
  ('c1910000-0000-4000-8000-000000000401', 'c1910000-0000-4000-8000-000000000001',
   'c1910000-0000-4000-8000-000000000301', 'c1910000-0000-4000-8000-000000000101',
   9999999999999999.99, 0, 'DOP', 9999999999999999.99, 0),
  ('c1910000-0000-4000-8000-000000000402', 'c1910000-0000-4000-8000-000000000001',
   'c1910000-0000-4000-8000-000000000301', 'c1910000-0000-4000-8000-000000000102',
   0, 9999999999999999.99, 'DOP', 0, 9999999999999999.99),
  ('c1910000-0000-4000-8000-000000000403', 'c1910000-0000-4000-8000-000000000001',
   'c1910000-0000-4000-8000-000000000301', 'c1910000-0000-4000-8000-000000000102',
   0, 9.98, 'DOP', 0, 9.98),
  ('c1910000-0000-4000-8000-000000000404', 'c1910000-0000-4000-8000-000000000001',
   'c1910000-0000-4000-8000-000000000302', 'c1910000-0000-4000-8000-000000000101',
   0.01, 0, 'DOP', 0.01, 0),
  ('c1910000-0000-4000-8000-000000000405', 'c1910000-0000-4000-8000-000000000001',
   'c1910000-0000-4000-8000-000000000302', 'c1910000-0000-4000-8000-000000000102',
   0, 0.01, 'DOP', 0, 0.01),
  ('c1910000-0000-4000-8000-000000000406', 'c1910000-0000-4000-8000-000000000001',
   'c1910000-0000-4000-8000-000000000303', 'c1910000-0000-4000-8000-000000000101',
   0, 0.01, 'DOP', 0, 0.01),
  ('c1910000-0000-4000-8000-000000000407', 'c1910000-0000-4000-8000-000000000001',
   'c1910000-0000-4000-8000-000000000303', 'c1910000-0000-4000-8000-000000000102',
   0.01, 0, 'DOP', 0.01, 0);

update public.journal_entries
set status = case id
insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('c1910000-0000-4000-8000-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

update public.journal_entries
set status = 'posted'
where dealer_id = 'c1910000-0000-4000-8000-000000000001'
  and id in (
    'c1910000-0000-4000-8000-000000000301',
    'c1910000-0000-4000-8000-000000000302',
    'c1910000-0000-4000-8000-000000000303'
  );

update public.journal_entries
set status = 'reversed'
where dealer_id = 'c1910000-0000-4000-8000-000000000001'
  and id = 'c1910000-0000-4000-8000-000000000302';

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c1910000-0000-4000-8000-000000000011","role":"authenticated"}', true);

select ok(
  exists (
    select 1 from pg_catalog.pg_proc p
    where p.oid = 'public.get_vehicle_inventory_gl_reconciliation_payload_as_of_date(uuid,date)'::regprocedure
      and not p.proretset
      and p.prorettype = 'pg_catalog.jsonb'::regtype
      and not p.prosecdef
  ),
  'el wrapper es SECURITY INVOKER y devuelve un único escalar jsonb'
);
select is(
  (public.get_vehicle_inventory_gl_reconciliation_payload_as_of_date(
    'c1910000-0000-4000-8000-000000000001', '2026-03-31')->>'row_count')::bigint,
  1001::bigint,
  'el escalar incluye las 1001 líneas del mayor, sin truncamiento de filas'
);
select is(
  pg_catalog.jsonb_array_length(public.get_vehicle_inventory_gl_reconciliation_payload_as_of_date(
    'c1910000-0000-4000-8000-000000000001', '2026-03-31')->'lines'),
  1001,
  'la longitud del payload coincide con el row_count declarado'
);
select is(
  (select count(*)::bigint
   from pg_catalog.jsonb_array_elements(
     public.get_vehicle_inventory_gl_reconciliation_payload_as_of_date(
       'c1910000-0000-4000-8000-000000000001', '2026-03-31')->'lines'
   ) as line(value)
   where line.value->>'entry_id' = 'c1910000-0000-4000-8000-000000000302'),
  1::bigint,
  'el wrapper incluye la línea del asiento original reversed'
);
select ok(
  (select count(distinct line.value->>'journal_line_id') = 1001
   from pg_catalog.jsonb_array_elements(
     public.get_vehicle_inventory_gl_reconciliation_payload_as_of_date(
       'c1910000-0000-4000-8000-000000000001', '2026-03-31')->'lines'
   ) as line(value)),
  'los 1001 journal_line_id llegan exactamente una vez'
);
select is(
  (select pg_catalog.array_agg(line.value->>'journal_line_id' order by line.ordinality)
   from pg_catalog.jsonb_array_elements(
     public.get_vehicle_inventory_gl_reconciliation_payload_as_of_date(
       'c1910000-0000-4000-8000-000000000001', '2026-03-31')->'lines'
   ) with ordinality as line(value, ordinality)),
  (select pg_catalog.array_agg(gl.journal_line_id::text
                               order by gl.entry_date, gl.entry_id, gl.journal_line_id)
   from public.get_vehicle_inventory_gl_reconciliation_as_of_date(
     'c1910000-0000-4000-8000-000000000001', '2026-03-31') as gl),
  'el orden del arreglo coincide con la clave total fecha/asiento/línea de la RPC base'
);
select is(
  (select line.value->>'base_debit'
   from pg_catalog.jsonb_array_elements(
     public.get_vehicle_inventory_gl_reconciliation_payload_as_of_date(
       'c1910000-0000-4000-8000-000000000001', '2026-03-31')->'lines'
   ) as line(value)
   where line.value->>'journal_line_id' = 'c1910000-0000-4000-8000-000000000401'),
  '9999999999999999.99',
  'el monto numeric máximo conserva exactamente el texto decimal dentro del JSON'
);
select is(
  (public.get_vehicle_inventory_gl_reconciliation_payload_as_of_date(
    'c1910000-0000-4000-8000-000000000001', '2026-03-30')->>'row_count')::bigint,
  0::bigint,
  'el wrapper conserva el corte inclusivo al delegar a la RPC base'
);
select ok(
  not has_function_privilege('anon',
    'public.get_vehicle_inventory_gl_reconciliation_payload_as_of_date(uuid,date)', 'execute'),
  'anon no tiene EXECUTE sobre el wrapper'
);
select ok(
  has_function_privilege('authenticated',
    'public.get_vehicle_inventory_gl_reconciliation_payload_as_of_date(uuid,date)', 'execute'),
  'authenticated puede ejecutar el wrapper'
);
select ok(
  has_function_privilege('service_role',
    'public.get_vehicle_inventory_gl_reconciliation_payload_as_of_date(uuid,date)', 'execute'),
  'service_role puede ejecutar el wrapper'
);
select throws_ok(
  $$select public.get_vehicle_inventory_gl_reconciliation_payload_as_of_date(
      'c1910000-0000-4000-8000-000000000002', '2026-03-31')$$,
  '42501', null,
  'el wrapper reutiliza la validación de dealer de la RPC base'
);
select set_config('request.jwt.claims',
  '{"sub":"c1910000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select is(
  (public.get_vehicle_inventory_gl_reconciliation_payload_as_of_date(
    'c1910000-0000-4000-8000-000000000001', '2026-03-31')->>'row_count')::bigint,
  1001::bigint,
  'viewer autorizado reutiliza el permiso y obtiene el payload completo'
);
select set_config('request.jwt.claims',
  '{"sub":"c1910000-0000-4000-8000-000000000013","role":"authenticated"}', true);
select throws_ok(
  $$select public.get_vehicle_inventory_gl_reconciliation_payload_as_of_date(
      'c1910000-0000-4000-8000-000000000001', '2026-03-31')$$,
  '42501', null,
  'el wrapper reutiliza el rechazo del rol no autorizado'
);

reset role;
select * from finish();
rollback;
