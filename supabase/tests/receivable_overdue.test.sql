create extension if not exists pgtap with schema extensions;

-- Proceso que marca las cuotas vencidas y la cuenta por cobrar vencida; cobrar y anular recalculan ese estado.
-- Las fechas son relativas al día de hoy (hora de República Dominicana) para que la prueba no caduque.
begin;
select plan(47);

insert into public.dealers (id, name, slug, status) values
  ('c9b0b0b0-0000-4000-8000-000000000001', 'Vencidas A', 'vencidas-a', 'active'),
  ('c9b0b0b0-0000-4000-8000-000000000002', 'Vencidas B', 'vencidas-b', 'active');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('00000000-0000-0000-0000-000000000000', 'c9b0b0b0-0000-4000-8000-000000000010', 'authenticated', 'authenticated',
   'vencidas-a@example.test', '', now(), '', '', '', '', '', '', '',
   '{"provider":"email","providers":["email"]}', '{"full_name":"Finanzas vencidas"}', now(), now());
select set_config('autiva.bypass_profile_trigger', 'true', true);
update public.profiles set dealer_id = 'c9b0b0b0-0000-4000-8000-000000000001', role = 'finance'
where id = 'c9b0b0b0-0000-4000-8000-000000000010';
select set_config('autiva.bypass_profile_trigger', 'false', true);

create temp table hoy as select (now() at time zone 'America/Santo_Domingo')::date as d;

insert into public.receivables (id, dealer_id, description, principal, interest, total, currency, status, start_date, term_months, next_due_date)
select v.id::uuid, v.dealer::uuid, v.descr, v.total, 0, v.total, 'DOP', v.status::public.receivable_status, hoy.d - 120, 3, hoy.d - 40
from hoy, (values
  ('c9b0b0b0-0000-4000-8000-000000000301', 'c9b0b0b0-0000-4000-8000-000000000001', 'R1 tres cuotas', 300, 'active'),
  ('c9b0b0b0-0000-4000-8000-000000000302', 'c9b0b0b0-0000-4000-8000-000000000001', 'R2 solo futura', 100, 'active'),
  ('c9b0b0b0-0000-4000-8000-000000000303', 'c9b0b0b0-0000-4000-8000-000000000001', 'R3 saldada', 100, 'paid'),
  ('c9b0b0b0-0000-4000-8000-000000000304', 'c9b0b0b0-0000-4000-8000-000000000001', 'R4 cerrada', 100, 'cancelled'),
  ('c9b0b0b0-0000-4000-8000-000000000305', 'c9b0b0b0-0000-4000-8000-000000000001', 'R5 vence hoy', 100, 'active'),
  ('c9b0b0b0-0000-4000-8000-000000000306', 'c9b0b0b0-0000-4000-8000-000000000001', 'R6 ajustada', 100, 'active'),
  ('c9b0b0b0-0000-4000-8000-000000000307', 'c9b0b0b0-0000-4000-8000-000000000002', 'R7 otro dealer', 100, 'active')
) as v(id, dealer, descr, total, status);

insert into public.amortizations (id, dealer_id, receivable_id, due_date, amount, currency, status)
select v.id::uuid, v.dealer::uuid, v.receivable::uuid, hoy.d + v.offset_days, 100, 'DOP', v.status
from hoy, (values
  ('c9b0b0b0-0000-4000-8000-000000000311', 'c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000301', -40, 'pending'),
  ('c9b0b0b0-0000-4000-8000-000000000312', 'c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000301', -10, 'pending'),
  ('c9b0b0b0-0000-4000-8000-000000000313', 'c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000301', 20, 'pending'),
  ('c9b0b0b0-0000-4000-8000-000000000314', 'c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000302', 15, 'pending'),
  ('c9b0b0b0-0000-4000-8000-000000000315', 'c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000303', -30, 'pending'),
  ('c9b0b0b0-0000-4000-8000-000000000316', 'c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000304', -30, 'pending'),
  ('c9b0b0b0-0000-4000-8000-000000000317', 'c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000305', 0, 'pending'),
  ('c9b0b0b0-0000-4000-8000-000000000318', 'c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000306', -30, 'adjusted'),
  ('c9b0b0b0-0000-4000-8000-000000000319', 'c9b0b0b0-0000-4000-8000-000000000002', 'c9b0b0b0-0000-4000-8000-000000000307', -30, 'pending')
) as v(id, dealer, receivable, offset_days, status);

select set_config('request.jwt.claims', '{"role":"service_role"}', true);

-- A. Marcar vencidos de un dealer
select is(
  (public.refresh_receivable_overdue('c9b0b0b0-0000-4000-8000-000000000001') ->> 'installments_marked')::int,
  2,
  'marca las dos cuotas vencidas de la cuenta con cuotas atrasadas (las del dealer, no las cerradas)'
);
select is((select status from public.amortizations where id = 'c9b0b0b0-0000-4000-8000-000000000311'), 'overdue', 'la cuota atrasada hace 40 días queda vencida');
select is((select status from public.amortizations where id = 'c9b0b0b0-0000-4000-8000-000000000312'), 'overdue', 'la atrasada hace 10 días también');
select is((select status from public.amortizations where id = 'c9b0b0b0-0000-4000-8000-000000000313'), 'pending', 'la cuota futura sigue pendiente');
select is((select status from public.amortizations where id = 'c9b0b0b0-0000-4000-8000-000000000317'), 'pending', 'una cuota que vence hoy todavía no está vencida');
select is((select status from public.amortizations where id = 'c9b0b0b0-0000-4000-8000-000000000315'), 'pending', 'las cuotas de una cuenta saldada no se tocan');
select is((select status from public.amortizations where id = 'c9b0b0b0-0000-4000-8000-000000000316'), 'pending', 'ni las de una cuenta cerrada');
select is((select status from public.amortizations where id = 'c9b0b0b0-0000-4000-8000-000000000318'), 'adjusted', 'ni una cuota ajustada');
select is((select status from public.amortizations where id = 'c9b0b0b0-0000-4000-8000-000000000319'), 'pending', 'ni las de otro dealer cuando se limita a uno');

-- B. La cuenta por cobrar
select is((select status::text from public.receivables where id = 'c9b0b0b0-0000-4000-8000-000000000301'), 'defaulted', 'la cuenta con una cuota vencida pasa a vencida');
select is((select status::text from public.receivables where id = 'c9b0b0b0-0000-4000-8000-000000000302'), 'active', 'la cuenta con solo cuotas futuras sigue activa');
select is((select status::text from public.receivables where id = 'c9b0b0b0-0000-4000-8000-000000000305'), 'active', 'la que vence hoy sigue activa');
select is((select status::text from public.receivables where id = 'c9b0b0b0-0000-4000-8000-000000000306'), 'active', 'una cuota ajustada no la vuelve vencida');
select is((select status::text from public.receivables where id = 'c9b0b0b0-0000-4000-8000-000000000303'), 'paid', 'una cuenta saldada no cambia');
select is((select status::text from public.receivables where id = 'c9b0b0b0-0000-4000-8000-000000000304'), 'cancelled', 'ni una cerrada');
select is((select status::text from public.receivables where id = 'c9b0b0b0-0000-4000-8000-000000000307'), 'active', 'ni la de otro dealer cuando se limita a uno');

-- C. Idempotente, y sin dealer alcanza a todos
select is(
  public.refresh_receivable_overdue('c9b0b0b0-0000-4000-8000-000000000001') - 'as_of',
  '{"installments_marked":0,"installments_cleared":0,"receivables_defaulted":0,"receivables_restored":0}'::jsonb,
  'repetirlo no cambia nada'
);
select is(
  (public.refresh_receivable_overdue(null) ->> 'receivables_defaulted')::int >= 1,
  true,
  'sin dealer alcanza a todos los dealers'
);
select is((select status::text from public.receivables where id = 'c9b0b0b0-0000-4000-8000-000000000307'), 'defaulted', 'y marca la cuenta del otro dealer');

-- D. Cobrar una cuenta vencida
select is(
  public.record_receivable_payment(
    'c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000010',
    'c9b0b0b0-0000-4000-8000-000000000401', 'c9b0b0b0-0000-4000-8000-000000000301',
    'c9b0b0b0-0000-4000-8000-000000000311', 40, 0, 'other', (select d from hoy), null
  ),
  'c9b0b0b0-0000-4000-8000-000000000401'::uuid,
  'una cuenta vencida admite cobros'
);
select is((select status from public.amortizations where id = 'c9b0b0b0-0000-4000-8000-000000000311'), 'overdue', 'un abono parcial no saca a la cuota de vencida');
select is((select status::text from public.receivables where id = 'c9b0b0b0-0000-4000-8000-000000000301'), 'defaulted', 'ni a la cuenta');
select public.record_receivable_payment(
  'c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000010',
  'c9b0b0b0-0000-4000-8000-000000000402', 'c9b0b0b0-0000-4000-8000-000000000301',
  'c9b0b0b0-0000-4000-8000-000000000311', 60, 0, 'other', (select d from hoy), null
);
select is((select status from public.amortizations where id = 'c9b0b0b0-0000-4000-8000-000000000311'), 'paid', 'saldar la cuota vencida la deja saldada');
select is((select status::text from public.receivables where id = 'c9b0b0b0-0000-4000-8000-000000000301'), 'defaulted', 'la cuenta sigue vencida mientras quede otra cuota vencida');
select public.record_receivable_payment(
  'c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000010',
  'c9b0b0b0-0000-4000-8000-000000000403', 'c9b0b0b0-0000-4000-8000-000000000301',
  'c9b0b0b0-0000-4000-8000-000000000312', 100, 0, 'other', (select d from hoy), null
);
select is((select status::text from public.receivables where id = 'c9b0b0b0-0000-4000-8000-000000000301'), 'active', 'al saldar la última cuota vencida la cuenta vuelve a activa');
select is((select status from public.amortizations where id = 'c9b0b0b0-0000-4000-8000-000000000313'), 'pending', 'y la cuota futura sigue pendiente');

-- E. Anular un cobro devuelve el vencimiento
select void_receivable_payment('c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000010', 'c9b0b0b0-0000-4000-8000-000000000403', 'Error de cobro');
select is((select status from public.amortizations where id = 'c9b0b0b0-0000-4000-8000-000000000312'), 'overdue', 'al anular el cobro la cuota vuelve a estar vencida');
select is((select status::text from public.receivables where id = 'c9b0b0b0-0000-4000-8000-000000000301'), 'defaulted', 'y la cuenta, vencida');

-- F. Una cuota que deja de estar vencida vuelve a pendiente
update public.amortizations set due_date = (select d + 30 from hoy) where id = 'c9b0b0b0-0000-4000-8000-000000000312';
select is(
  (public.refresh_receivable_overdue('c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000301') ->> 'installments_cleared')::int,
  1,
  'una cuota vencida cuya fecha se movió al futuro vuelve a pendiente'
);
select is((select status::text from public.receivables where id = 'c9b0b0b0-0000-4000-8000-000000000301'), 'active', 'y la cuenta vuelve a activa');

-- G. Permisos
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select throws_ok(
  $$select public.refresh_receivable_overdue('c9b0b0b0-0000-4000-8000-000000000001')$$,
  '42501', null, 'solo el servidor puede ejecutar el proceso'
);
select ok(
  not has_function_privilege('authenticated', 'public.refresh_receivable_overdue(uuid, uuid, date)', 'execute')
  and not has_function_privilege('anon', 'public.refresh_receivable_overdue(uuid, uuid, date)', 'execute'),
  'los roles de la aplicación no tienen permiso de ejecución'
);

-- H. Independencia de zona horaria del servidor con p_as_of = NULL y corte medianoche RD
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into public.receivables (id, dealer_id, description, principal, interest, total, currency, status, start_date, term_months, next_due_date)
select 'c9b0b0b0-0000-4000-8000-000000000390', 'c9b0b0b0-0000-4000-8000-000000000001', 'R8 tz check', 200, 0, 200, 'DOP', 'active', hoy.d - 10, 2, hoy.d - 1
from hoy;
insert into public.amortizations (id, dealer_id, receivable_id, due_date, amount, currency, status)
select v.id::uuid, 'c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000390', hoy.d + v.off, 100, 'DOP', 'pending'
from hoy, (values
  ('c9b0b0b0-0000-4000-8000-000000000391', -1),
  ('c9b0b0b0-0000-4000-8000-000000000392', 0)
) as v(id, off);

set local time zone 'UTC';
select is(
  (public.refresh_receivable_overdue('c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000390', null) ->> 'as_of')::date,
  (select d from hoy),
  'con sesión en UTC y p_as_of=NULL usa la fecha de Santo Domingo'
);
select is((select status from public.amortizations where id = 'c9b0b0b0-0000-4000-8000-000000000391'), 'overdue', 'UTC: cuota que venció ayer RD queda overdue');
select is((select status from public.amortizations where id = 'c9b0b0b0-0000-4000-8000-000000000392'), 'pending', 'UTC: cuota que vence hoy RD sigue pending');

set local time zone 'Asia/Tokyo';
select is(
  (public.refresh_receivable_overdue('c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000390', null) ->> 'as_of')::date,
  (select d from hoy),
  'con sesión en Asia/Tokyo y p_as_of=NULL sigue usando la fecha de Santo Domingo'
);
set local time zone default;

select is(('2026-12-08 03:59:59+00'::timestamptz at time zone 'America/Santo_Domingo')::date, '2026-12-07'::date, '03:59:59+00 en RD aún es 2026-12-07');
select is(('2026-12-08 04:00:00+00'::timestamptz at time zone 'America/Santo_Domingo')::date, '2026-12-08'::date, '04:00:00+00 en RD ya es 2026-12-08');

insert into public.receivables (id, dealer_id, description, principal, interest, total, currency, status, start_date, term_months, next_due_date)
values ('c9b0b0b0-0000-4000-8000-000000000393', 'c9b0b0b0-0000-4000-8000-000000000001', 'R9 corte fijo', 100, 0, 100, 'DOP', 'active', '2026-11-01', 1, '2026-12-07');
insert into public.amortizations (id, dealer_id, receivable_id, due_date, amount, currency, status)
values ('c9b0b0b0-0000-4000-8000-000000000394', 'c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000393', '2026-12-07', 100, 'DOP', 'pending');
select public.refresh_receivable_overdue('c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000393', '2026-12-07'::date);
select is((select status from public.amortizations where id = 'c9b0b0b0-0000-4000-8000-000000000394'), 'pending', 'en corte 2026-12-07 la cuota del día sigue pending');
select public.refresh_receivable_overdue('c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000393', '2026-12-08'::date);
select is((select status from public.amortizations where id = 'c9b0b0b0-0000-4000-8000-000000000394'), 'overdue', 'al cruzar medianoche (2026-12-08) pasa a overdue');

-- I. Atomicidad real ante fallo intermedio dentro de refresh_receivable_overdue
insert into public.receivables (id, dealer_id, description, principal, interest, total, currency, status, start_date, term_months, next_due_date)
select 'c9b0b0b0-0000-4000-8000-000000000399', 'c9b0b0b0-0000-4000-8000-000000000001', 'R10 rollback', 100, 0, 100, 'DOP', 'active', hoy.d - 20, 1, hoy.d - 5 from hoy;
insert into public.amortizations (id, dealer_id, receivable_id, due_date, amount, currency, status)
select 'c9b0b0b0-0000-4000-8000-000000000398', 'c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000399', hoy.d - 5, 100, 'DOP', 'pending' from hoy;

create function pg_temp.abort_overdue_receivable() returns trigger language plpgsql as $$
begin
  if new.id = 'c9b0b0b0-0000-4000-8000-000000000399' then
    raise exception 'Simulated DB failure mid-refresh' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger zz_abort_overdue_test
  before update on public.receivables
  for each row execute function pg_temp.abort_overdue_receivable();

create temp table overdue_rb_err (msg text);
do $$
begin
  begin
    perform public.refresh_receivable_overdue('c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000399');
  exception when others then
    insert into overdue_rb_err (msg) values (SQLERRM);
  end;
end $$;
drop trigger zz_abort_overdue_test on public.receivables;

select is((select msg from overdue_rb_err), 'Simulated DB failure mid-refresh', 'fallo en actualización intermedia aborta el refresh');
select is((select status from public.amortizations where id = 'c9b0b0b0-0000-4000-8000-000000000398'), 'pending', 'rollback revierte la cuota a pending');
select is((select status::text from public.receivables where id = 'c9b0b0b0-0000-4000-8000-000000000399'), 'active', 'rollback mantiene la cuenta en active');

-- J. Recibo multiforma (#184) sobre cuenta defaulted + replay + anulación
insert into public.receivables (id, dealer_id, description, principal, interest, total, currency, status, start_date, term_months, next_due_date)
select 'c9b0b0b0-0000-4000-8000-000000000395', 'c9b0b0b0-0000-4000-8000-000000000001', 'R11 recibo vencida', 200, 0, 200, 'DOP', 'active', hoy.d - 30, 2, hoy.d - 10 from hoy;
insert into public.amortizations (id, dealer_id, receivable_id, due_date, amount, currency, status)
select v.id::uuid, 'c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000395', hoy.d + v.off, 100, 'DOP', 'pending'
from hoy, (values
  ('c9b0b0b0-0000-4000-8000-000000000396', -10),
  ('c9b0b0b0-0000-4000-8000-000000000397', 15)
) as v(id, off);
select public.refresh_receivable_overdue('c9b0b0b0-0000-4000-8000-000000000001', 'c9b0b0b0-0000-4000-8000-000000000395');

select is(
  public.record_receivable_receipt(
    'c9b0b0b0-0000-4000-8000-000000000001',
    'c9b0b0b0-0000-4000-8000-000000000010',
    'c9b0b0b0-0000-4000-8000-000000000501',
    'c9b0b0b0-0000-4000-8000-000000000395',
    'c9b0b0b0-0000-4000-8000-000000000396',
    (select d from hoy),
    'Recibo vencida',
    0,
    '[{"payment_id":"c9b0b0b0-0000-4000-8000-000000000601","method":"other","amount":40},
      {"payment_id":"c9b0b0b0-0000-4000-8000-000000000602","method":"other","amount":60}]'::jsonb
  ),
  jsonb_build_object('receipt_id', 'c9b0b0b0-0000-4000-8000-000000000501'::uuid, 'created', true),
  'recibo multiforma sobre cuenta defaulted se registra y reporta created=true'
);
select is(
  (public.record_receivable_receipt(
    'c9b0b0b0-0000-4000-8000-000000000001',
    'c9b0b0b0-0000-4000-8000-000000000010',
    'c9b0b0b0-0000-4000-8000-000000000501',
    'c9b0b0b0-0000-4000-8000-000000000395',
    'c9b0b0b0-0000-4000-8000-000000000396',
    (select d from hoy),
    'Recibo vencida',
    0,
    '[{"payment_id":"c9b0b0b0-0000-4000-8000-000000000601","method":"other","amount":40},
      {"payment_id":"c9b0b0b0-0000-4000-8000-000000000602","method":"other","amount":60}]'::jsonb
  ) ->> 'created')::boolean,
  false,
  'reintento idempotente del recibo sobre vencida retorna created=false'
);
select is((select status::text from public.receivables where id = 'c9b0b0b0-0000-4000-8000-000000000395'), 'active', 'al saldar la única cuota vencida con recibo la cuenta vuelve a active');

select void_receivable_receipt(
  'c9b0b0b0-0000-4000-8000-000000000001',
  'c9b0b0b0-0000-4000-8000-000000000010',
  'c9b0b0b0-0000-4000-8000-000000000501',
  'Reversar recibo vencida'
);
select is((select status::text from public.receivables where id = 'c9b0b0b0-0000-4000-8000-000000000395'), 'defaulted', 'al anular el recibo la cuenta vuelve a defaulted');

select * from finish();
rollback;
