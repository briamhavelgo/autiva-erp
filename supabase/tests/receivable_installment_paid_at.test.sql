create extension if not exists pgtap with schema extensions;

begin;
select plan(7);

insert into public.dealers (id, name, slug, status) values
  ('c8b0b0b0-0000-4000-8000-000000000001', 'Fecha pago A', 'fecha-pago-a', 'active'),
  ('c8b0b0b0-0000-4000-8000-000000000002', 'Fecha pago B', 'fecha-pago-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'c8b0b0b0-0000-4000-8000-000000000010', 'authenticated', 'authenticated',
   'fecha-pago@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas cobro banco"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', 'c8b0b0b0-0000-4000-8000-000000000011', 'authenticated', 'authenticated',
   'fecha-pago-b@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas otro dealer"}', now(), now());
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c8b0b0b0-0000-4000-8000-000000000001', role = 'finance'
where id = 'c8b0b0b0-0000-4000-8000-000000000010';
update public.profiles set dealer_id = 'c8b0b0b0-0000-4000-8000-000000000002', role = 'finance'
where id = 'c8b0b0b0-0000-4000-8000-000000000011';
select set_config('autiva.bypass_profile_trigger', 'false', true);

insert into public.dealer_accounting_profiles
  (dealer_id, version, status, legal_name, document_number, framework_code, framework_name, effective_from, approved_at, approver_name, approver_function, evidence_reference)
values ('c8b0b0b0-0000-4000-8000-000000000001', 1, 'active', 'Fecha pago A', '000000001', 'niif_pymes', 'NIIF para Pymes', current_date, now(), 'QA', 'QA', 'test');

insert into public.accounting_accounts (id, dealer_id, code, name, type) values
  ('c8b0b0b0-0000-4000-8000-000000000101', 'c8b0b0b0-0000-4000-8000-000000000001', '1200', 'CxC', 'asset'),
  ('c8b0b0b0-0000-4000-8000-000000000102', 'c8b0b0b0-0000-4000-8000-000000000001', '1100', 'Banco genérico', 'asset'),
  ('c8b0b0b0-0000-4000-8000-000000000103', 'c8b0b0b0-0000-4000-8000-000000000001', '1400', 'ITBIS por cobrar', 'asset'),
  ('c8b0b0b0-0000-4000-8000-000000000104', 'c8b0b0b0-0000-4000-8000-000000000001', '1101', 'Banco BHD', 'asset'),
  ('c8b0b0b0-0000-4000-8000-000000000105', 'c8b0b0b0-0000-4000-8000-000000000001', '1102', 'Caja principal', 'asset');

insert into public.accounting_periods (dealer_id, name, starts_on, ends_on, status)
values ('c8b0b0b0-0000-4000-8000-000000000001', '2026', '2026-01-01', '2026-12-31', 'open');

-- Sin regla `cash`: la caja se debita por su cuenta propia.
insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id) values
  ('c8b0b0b0-0000-4000-8000-000000000001', 'customer_collection', 'bank', 'c8b0b0b0-0000-4000-8000-000000000102'),
  ('c8b0b0b0-0000-4000-8000-000000000001', 'customer_collection', 'accounts_receivable', 'c8b0b0b0-0000-4000-8000-000000000101'),
  ('c8b0b0b0-0000-4000-8000-000000000001', 'customer_collection', 'tax_receivable', 'c8b0b0b0-0000-4000-8000-000000000103');

insert into public.bank_accounts (id, dealer_id, name, currency, balance, accounting_account_id, is_active) values
  ('c8b0b0b0-0000-4000-8000-000000000201', 'c8b0b0b0-0000-4000-8000-000000000001', 'BHD DOP', 'DOP', 1000, 'c8b0b0b0-0000-4000-8000-000000000104', true),
  ('c8b0b0b0-0000-4000-8000-000000000202', 'c8b0b0b0-0000-4000-8000-000000000001', 'BHD USD', 'USD', 500, null, true),
  ('c8b0b0b0-0000-4000-8000-000000000203', 'c8b0b0b0-0000-4000-8000-000000000002', 'Banco de otro dealer', 'DOP', 100, null, true),
  ('c8b0b0b0-0000-4000-8000-000000000204', 'c8b0b0b0-0000-4000-8000-000000000001', 'Banco inactivo', 'DOP', 100, null, false);

insert into public.cash_boxes (id, dealer_id, name, currency, balance, opening_balance, open_at, accounting_account_id)
values ('c8b0b0b0-0000-4000-8000-000000000211', 'c8b0b0b0-0000-4000-8000-000000000001', 'Caja DOP', 'DOP', 100, 100, now(), 'c8b0b0b0-0000-4000-8000-000000000105');

insert into public.receivables (id, dealer_id, description, principal, interest, total, currency, status, start_date, term_months, next_due_date) values
  ('c8b0b0b0-0000-4000-8000-000000000301', 'c8b0b0b0-0000-4000-8000-000000000001', 'Financiamiento dos cuotas', 400, 0, 400, 'DOP', 'active', '2026-09-01', 2, '2026-10-01'),
  ('c8b0b0b0-0000-4000-8000-000000000302', 'c8b0b0b0-0000-4000-8000-000000000001', 'Financiamiento una cuota', 100, 0, 100, 'DOP', 'active', '2026-09-01', 1, '2026-10-15');
insert into public.amortizations (id, dealer_id, receivable_id, due_date, amount, currency, status) values
  ('c8b0b0b0-0000-4000-8000-000000000311', 'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000301', '2026-10-01', 200, 'DOP', 'pending'),
  ('c8b0b0b0-0000-4000-8000-000000000312', 'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000301', '2026-11-01', 200, 'DOP', 'pending'),
  ('c8b0b0b0-0000-4000-8000-000000000313', 'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000302', '2026-10-15', 100, 'DOP', 'pending');

-- Líneas contables de cada cobro (asiento original y su reverso).
create temp view lineas as
select p.id as payment_id, j.source_type, j.status, j.reversal_of, l.account_id, l.debit, l.credit
from public.payments p
join public.journal_entries j
  on j.dealer_id = p.dealer_id and j.source_id = p.id
 and j.source_type in ('payment_collection', 'payment_collection:reversal')
join public.journal_lines l on l.entry_id = j.id and l.dealer_id = j.dealer_id
where p.dealer_id = 'c8b0b0b0-0000-4000-8000-000000000001';

select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- Abono parcial (cuota de 200): no completa la cuota, así que no tiene fecha de pago.
select public.record_receivable_payment(
  'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010',
  'c8b0b0b0-0000-4000-8000-000000000401', 'c8b0b0b0-0000-4000-8000-000000000301',
  'c8b0b0b0-0000-4000-8000-000000000311'::uuid, 140, 10, 'transfer', '2026-10-02', 'Abono',
  null::uuid, 'c8b0b0b0-0000-4000-8000-000000000201', 'TRF-1'
);
select is(
  (select paid_at from public.amortizations where id = 'c8b0b0b0-0000-4000-8000-000000000311'),
  null::timestamptz,
  'un abono que no completa la cuota no le pone fecha de pago'
);
select is(
  coalesce((
    select sum(a.itbis_retained)
    from public.amortizations a
    where a.dealer_id = 'c8b0b0b0-0000-4000-8000-000000000001'
      and a.paid_at >= '2026-10-01' and a.paid_at < '2026-11-01'
  ), 0::numeric),
  0::numeric,
  'el ITBIS retenido de un abono parcial no entra al IT-1 de octubre'
);

-- El pago que completa la cuota ocurre en noviembre; la retención acumulada entra en ese período.
select public.record_receivable_payment(
  'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010',
  'c8b0b0b0-0000-4000-8000-000000000402', 'c8b0b0b0-0000-4000-8000-000000000301',
  'c8b0b0b0-0000-4000-8000-000000000311'::uuid, 40, 10, 'transfer', '2026-11-01', 'Resto',
  null::uuid, 'c8b0b0b0-0000-4000-8000-000000000201', 'TRF-2'
);
select is(
  (select (paid_at at time zone 'America/Santo_Domingo')::date from public.amortizations where id = 'c8b0b0b0-0000-4000-8000-000000000311'),
  '2026-11-01'::date,
  'la fecha de pago de la cuota es la fecha del cobro en República Dominicana'
);
select is(
  coalesce((
    select sum(a.itbis_retained)
    from public.amortizations a
    where a.dealer_id = 'c8b0b0b0-0000-4000-8000-000000000001'
      and a.paid_at >= '2026-11-01' and a.paid_at < '2026-12-01'
  ), 0::numeric),
  20::numeric,
  'al completar la cuota, el IT-1 de noviembre incluye el retenido acumulado'
);

-- Cobro del último día del mes: también cae en ese mes al leerlo en UTC (período del IT-1).
select public.record_receivable_payment(
  'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010',
  'c8b0b0b0-0000-4000-8000-000000000403', 'c8b0b0b0-0000-4000-8000-000000000302',
  'c8b0b0b0-0000-4000-8000-000000000313'::uuid, 100, 0, 'transfer', '2026-11-30', 'Fin de mes',
  null::uuid, 'c8b0b0b0-0000-4000-8000-000000000201', 'TRF-3'
);
select is(
  (select (paid_at at time zone 'UTC')::date from public.amortizations where id = 'c8b0b0b0-0000-4000-8000-000000000313'),
  '2026-11-30'::date,
  'un cobro del 30 de noviembre no se corre a diciembre en UTC'
);
select is(
  (select status from public.amortizations where id = 'c8b0b0b0-0000-4000-8000-000000000313'),
  'paid',
  'la cuota queda pagada'
);

-- Anular el pago que completó la cuota la devuelve a pendiente y borra la fecha de pago.
select public.void_receivable_payment(
  'c8b0b0b0-0000-4000-8000-000000000001', 'c8b0b0b0-0000-4000-8000-000000000010',
  'c8b0b0b0-0000-4000-8000-000000000403', 'Error de captura'
);
select is(
  (select paid_at from public.amortizations where id = 'c8b0b0b0-0000-4000-8000-000000000313'),
  null::timestamptz,
  'al anular el cobro, la cuota vuelve a pendiente sin fecha de pago'
);

select * from finish();
rollback;
