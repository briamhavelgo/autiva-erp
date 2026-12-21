create extension if not exists pgtap with schema extensions;

begin;
select plan(14);

-- Reparación de los asientos invoice_cost con la base multiplicada por la tasa:
-- se reversa el original y se contabiliza uno nuevo con el mismo origen y base = importe.

insert into public.dealers (id, name, slug, status)
values
  ('e8111111-1111-4111-8111-111111111111', 'Repair cost base', 'repair-cost-base-test', 'active'),
  ('e8111111-1111-4111-8111-111111111112', 'Repair cost base sin período', 'repair-cost-base-closed-test', 'active');

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name,
   effective_from, approved_at, approver_name, approver_function, evidence_reference)
values
  ('e8111111-1111-4111-8111-111111111111', 1, 'active', 'Repair cost base', '000000001',
   'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test'),
  ('e8111111-1111-4111-8111-111111111112', 1, 'active', 'Repair cost base sin período', '000000002',
   'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type)
values
  ('e8111111-1111-4111-8111-111111111201', 'e8111111-1111-4111-8111-111111111111', '1200', 'Inventario', 'asset'),
  ('e8111111-1111-4111-8111-111111111202', 'e8111111-1111-4111-8111-111111111111', '5100', 'Costo de venta', 'expense'),
  ('e8111111-1111-4111-8111-111111111203', 'e8111111-1111-4111-8111-111111111112', '1200', 'Inventario', 'asset'),
  ('e8111111-1111-4111-8111-111111111204', 'e8111111-1111-4111-8111-111111111112', '5100', 'Costo de venta', 'expense');

-- El dealer 1 tiene período abierto hoy; el dealer 2 no.
insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('e8111111-1111-4111-8111-111111111111', 'Reparación abierto', current_date - 30, current_date + 30, 'open');

-- Asientos como los dejaba el error: importe en DOP (o en «USD» mal rotulado) y base × 60.5.
-- A: venta en DOP, base inflada.            B: venta en USD, base inflada.
-- C: ya correcto.                           D: ya reversado.
-- E: dealer sin período abierto hoy.        F: base menor que el importe (no es este error).
insert into public.journal_entries (id, dealer_id, entry_date, description, source_type, source_id)
values
  ('e8111111-1111-4111-8111-111111111301', 'e8111111-1111-4111-8111-111111111111', current_date - 3, 'Costo A', 'invoice_cost', 'e8111111-1111-4111-8111-111111111401'),
  ('e8111111-1111-4111-8111-111111111302', 'e8111111-1111-4111-8111-111111111111', current_date - 3, 'Costo B', 'invoice_cost', 'e8111111-1111-4111-8111-111111111402'),
  ('e8111111-1111-4111-8111-111111111303', 'e8111111-1111-4111-8111-111111111111', current_date - 3, 'Costo C', 'invoice_cost', 'e8111111-1111-4111-8111-111111111403'),
  ('e8111111-1111-4111-8111-111111111304', 'e8111111-1111-4111-8111-111111111111', current_date - 3, 'Costo D', 'invoice_cost', 'e8111111-1111-4111-8111-111111111404'),
  ('e8111111-1111-4111-8111-111111111305', 'e8111111-1111-4111-8111-111111111112', current_date - 3, 'Costo E', 'invoice_cost', 'e8111111-1111-4111-8111-111111111405'),
  ('e8111111-1111-4111-8111-111111111306', 'e8111111-1111-4111-8111-111111111111', current_date - 3, 'Costo F', 'invoice_cost', 'e8111111-1111-4111-8111-111111111406');

-- El dealer 2 necesita un período abierto para poder contabilizar el asiento E; luego se cierra.
insert into public.accounting_periods (id, dealer_id, name, starts_on, ends_on, status)
values ('e8111111-1111-4111-8111-111111111501', 'e8111111-1111-4111-8111-111111111112', 'Pasado', current_date - 60, current_date - 1, 'open');

insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, exchange_rate)
values
  -- A
  ('e8111111-1111-4111-8111-111111111111', 'e8111111-1111-4111-8111-111111111301', 'e8111111-1111-4111-8111-111111111202', 1000, 0, 'DOP', 60500, 0, null),
  ('e8111111-1111-4111-8111-111111111111', 'e8111111-1111-4111-8111-111111111301', 'e8111111-1111-4111-8111-111111111201', 0, 1000, 'DOP', 0, 60500, null),
  -- B
  ('e8111111-1111-4111-8111-111111111111', 'e8111111-1111-4111-8111-111111111302', 'e8111111-1111-4111-8111-111111111202', 2000, 0, 'USD', 121000, 0, 60.5),
  ('e8111111-1111-4111-8111-111111111111', 'e8111111-1111-4111-8111-111111111302', 'e8111111-1111-4111-8111-111111111201', 0, 2000, 'USD', 0, 121000, 60.5),
  -- C
  ('e8111111-1111-4111-8111-111111111111', 'e8111111-1111-4111-8111-111111111303', 'e8111111-1111-4111-8111-111111111202', 500, 0, 'DOP', 500, 0, null),
  ('e8111111-1111-4111-8111-111111111111', 'e8111111-1111-4111-8111-111111111303', 'e8111111-1111-4111-8111-111111111201', 0, 500, 'DOP', 0, 500, null),
  -- D
  ('e8111111-1111-4111-8111-111111111111', 'e8111111-1111-4111-8111-111111111304', 'e8111111-1111-4111-8111-111111111202', 700, 0, 'DOP', 42350, 0, null),
  ('e8111111-1111-4111-8111-111111111111', 'e8111111-1111-4111-8111-111111111304', 'e8111111-1111-4111-8111-111111111201', 0, 700, 'DOP', 0, 42350, null),
  -- E
  ('e8111111-1111-4111-8111-111111111112', 'e8111111-1111-4111-8111-111111111305', 'e8111111-1111-4111-8111-111111111204', 300, 0, 'DOP', 18150, 0, null),
  ('e8111111-1111-4111-8111-111111111112', 'e8111111-1111-4111-8111-111111111305', 'e8111111-1111-4111-8111-111111111203', 0, 300, 'DOP', 0, 18150, null),
  -- F
  ('e8111111-1111-4111-8111-111111111111', 'e8111111-1111-4111-8111-111111111306', 'e8111111-1111-4111-8111-111111111202', 900, 0, 'DOP', 450, 0, null),
  ('e8111111-1111-4111-8111-111111111111', 'e8111111-1111-4111-8111-111111111306', 'e8111111-1111-4111-8111-111111111201', 0, 900, 'DOP', 0, 450, null);

update public.journal_entries set status = 'posted', posted_at = now()
where id between 'e8111111-1111-4111-8111-111111111301' and 'e8111111-1111-4111-8111-111111111306';
-- Estas pruebas contabilizan como servicio: sin claim de rol se exige accounting.post.
select set_config('request.jwt.claims', '{"role":"service_role"}', false);
select public.reverse_journal_entry(
  'e8111111-1111-4111-8111-111111111304', current_date, 'Reverso de prueba'
);

-- Cerrar el período del dealer 2: hoy ya no tiene período abierto.
update public.accounting_periods set status = 'closed' where id = 'e8111111-1111-4111-8111-111111111501';

create temporary table expected_d_entries on commit drop as
select id, status, reversal_of
from public.journal_entries
where source_type = 'invoice_cost' and source_id = 'e8111111-1111-4111-8111-111111111404';

select is(
  public.repair_invoice_cost_base(),
  2,
  'repara solo A y B: C está bien, D ya está reversado, E no tiene período abierto y F no es este error'
);

select is(
  (select status from public.journal_entries where id = 'e8111111-1111-4111-8111-111111111301'),
  'reversed',
  'el asiento A original queda reversado'
);

select is(
  (select count(*)::integer from public.journal_entries
   where source_type = 'invoice_cost' and source_id = 'e8111111-1111-4111-8111-111111111401'
     and reversal_of is null and status = 'posted'),
  1,
  'A tiene un asiento nuevo contabilizado con el mismo origen'
);

select is(
  (select sum(l.base_debit - l.base_credit)::numeric from public.journal_entries e
   join public.journal_lines l on l.entry_id = e.id and l.dealer_id = e.dealer_id
   where e.source_id = 'e8111111-1111-4111-8111-111111111401' and e.status in ('posted', 'reversed')
     and l.account_id = 'e8111111-1111-4111-8111-111111111202'),
  1000::numeric,
  'A: el costo de venta neto queda en 1000, no en 60500'
);

select is(
  (select sum(l.base_debit - l.base_credit)::numeric from public.journal_entries e
   join public.journal_lines l on l.entry_id = e.id and l.dealer_id = e.dealer_id
   where e.source_id = 'e8111111-1111-4111-8111-111111111401' and e.status in ('posted', 'reversed')
     and l.account_id = 'e8111111-1111-4111-8111-111111111201'),
  -1000::numeric,
  'A: el inventario neto queda en -1000 (sale una sola vez)'
);

select is(
  (select base_debit from public.journal_lines l join public.journal_entries e on e.id = l.entry_id
   where e.source_id = 'e8111111-1111-4111-8111-111111111402' and e.status = 'posted' and e.reversal_of is null
     and l.account_id = 'e8111111-1111-4111-8111-111111111202'),
  2000::numeric,
  'B: la base del asiento nuevo es el importe en DOP (2000), no 2000 × 60.5'
);

select is(
  (select l.currency::text || '/' || coalesce(l.exchange_rate::text, 'sin tasa')
   from public.journal_lines l join public.journal_entries e on e.id = l.entry_id
   where e.source_id = 'e8111111-1111-4111-8111-111111111402' and e.status = 'posted' and e.reversal_of is null
     and l.account_id = 'e8111111-1111-4111-8111-111111111202'),
  'DOP/sin tasa',
  'B: el asiento nuevo queda en DOP y sin tasa, aunque el original decía USD'
);

select is(
  (select count(*)::integer from public.journal_entries
   where source_id = 'e8111111-1111-4111-8111-111111111402' and reversal_of is not null and status = 'posted'),
  1,
  'B: el reverso del original está contabilizado'
);

select is(
  (select count(*)::integer from public.journal_entries where source_id = 'e8111111-1111-4111-8111-111111111403'),
  1,
  'C (ya correcto) no se toca'
);

select ok(
  (select count(*) from expected_d_entries) = 2
  and exists (
    select 1 from expected_d_entries
    where id = 'e8111111-1111-4111-8111-111111111304'
      and status = 'reversed' and reversal_of is null
  )
  and exists (
    select 1 from expected_d_entries
    where reversal_of = 'e8111111-1111-4111-8111-111111111304' and status = 'posted'
  )
  and not exists (
    select id, status, reversal_of from expected_d_entries
    except
    select id, status, reversal_of from public.journal_entries
    where source_type = 'invoice_cost' and source_id = 'e8111111-1111-4111-8111-111111111404'
  )
  and not exists (
    select id, status, reversal_of from public.journal_entries
    where source_type = 'invoice_cost' and source_id = 'e8111111-1111-4111-8111-111111111404'
    except
    select id, status, reversal_of from expected_d_entries
  ),
  'D conserva exactamente el original reversado y su reverso posteado, sin asientos extra'
);

select is(
  (select status from public.journal_entries where id = 'e8111111-1111-4111-8111-111111111305'),
  'posted',
  'E: un dealer sin período abierto hoy se omite y su asiento sigue contabilizado'
);

select is(
  (select count(*)::integer from public.journal_entries where source_id = 'e8111111-1111-4111-8111-111111111406'),
  1,
  'F (base menor que el importe) no se toca'
);

select is(
  public.repair_invoice_cost_base(),
  0,
  'una segunda llamada no repara nada: es idempotente'
);

select ok(
  not has_function_privilege('authenticated', 'public.repair_invoice_cost_base(uuid)', 'execute')
  and has_function_privilege('service_role', 'public.repair_invoice_cost_base(uuid)', 'execute'),
  'solo service_role puede ejecutar la reparación'
);

select * from finish();
rollback;
