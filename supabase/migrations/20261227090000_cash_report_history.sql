-- Historial del registro del Reporte de Transacciones en Efectivo (RTE).
-- Base normativa: Norma General DGII 02-2018, art. 33: los registros y los resultados de los análisis se conservan
-- 10 años. Hoy el registro de una operación es una sola fila: reabrir una operación «no reportable» la borraba, y
-- guardarla de nuevo pisaba el análisis anterior. Ahora cada decisión deja un evento que no se edita ni se borra:
-- se guardó el registro, se corrigió, o se reabrió (con quién y por qué).
--
-- Los eventos los escribe la base de datos: un trigger al guardar el registro y la función reopen_cash_report al
-- reabrirlo. El borrado directo del registro queda bloqueado: solo se reabre con esa función.

create table public.cash_transaction_report_events (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete restrict,
  sale_order_id uuid not null,
  -- recorded: primer registro. updated: se corrigió. reopened: volvió a pendiente (los datos son los que tenía antes).
  event text not null check (event in ('recorded', 'updated', 'reopened')),
  status text not null check (status in ('sent', 'not_required')),
  reported_on date,
  reference text,
  amount_usd numeric(14, 2),
  -- Análisis del oficial: el motivo por el que no se reporta, o la nota del envío.
  note text,
  -- Por qué se reabrió. Solo en el evento «reopened».
  reason text,
  -- Quién lo hizo. Sin llave foránea: el evento se conserva aunque el usuario se elimine, y por eso se copia el nombre.
  actor_id uuid,
  actor_name text,
  created_at timestamptz not null default now(),
  constraint cash_transaction_report_events_order_fkey
    foreign key (dealer_id, sale_order_id) references public.sale_orders (dealer_id, id) on delete restrict,
  constraint cash_transaction_report_events_reason check (
    (event = 'reopened' and reason is not null and char_length(btrim(reason)) between 5 and 300)
    or (event <> 'reopened' and reason is null)
  )
);

create index cash_transaction_report_events_order_idx
  on public.cash_transaction_report_events (dealer_id, sale_order_id, created_at desc);

alter table public.cash_transaction_report_events enable row level security;
revoke all on table public.cash_transaction_report_events from public, anon, authenticated, service_role;
grant select on table public.cash_transaction_report_events to authenticated;
-- Ni el servidor inserta directo: los eventos nacen del trigger y de reopen_cash_report.
grant select on table public.cash_transaction_report_events to service_role;

create policy cash_transaction_report_events_select
  on public.cash_transaction_report_events for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))
  );

create function public.cash_transaction_report_events_immutable()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'El historial del reporte de efectivo no se modifica ni se elimina: se conserva 10 años (Norma 02-2018, art. 33).'
    using errcode = 'P0001';
end;
$$;
revoke all on function public.cash_transaction_report_events_immutable() from public, anon, authenticated;

create trigger cash_transaction_report_events_immutable
  before update or delete on public.cash_transaction_report_events
  for each row execute function public.cash_transaction_report_events_immutable();

-- ------------------------------- eventos al guardar el registro -------------------------------
create function public.record_cash_report_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and new.status is not distinct from old.status
     and new.reported_on is not distinct from old.reported_on
     and new.reference is not distinct from old.reference
     and new.note is not distinct from old.note
     and new.amount_usd is not distinct from old.amount_usd then
    return new;
  end if;

  insert into public.cash_transaction_report_events (
    dealer_id, sale_order_id, event, status, reported_on, reference, amount_usd, note, actor_id, actor_name
  )
  values (
    new.dealer_id, new.sale_order_id,
    case when tg_op = 'INSERT' then 'recorded' else 'updated' end,
    new.status, new.reported_on, new.reference, new.amount_usd, new.note,
    new.recorded_by,
    (select nullif(btrim(p.full_name), '') from public.profiles p where p.id = new.recorded_by)
  );
  return new;
end;
$$;
revoke all on function public.record_cash_report_event() from public, anon, authenticated;

create trigger cash_transaction_reports_record_event
  after insert or update on public.cash_transaction_reports
  for each row execute function public.record_cash_report_event();

-- ------------------------------- reabrir con su motivo -------------------------------
create function public.guard_cash_report_delete()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if coalesce(current_setting('autiva.cash_report_reopen', true), '') <> 'on' then
    raise exception 'El registro del reporte de efectivo no se borra: se reabre con su motivo (Norma 02-2018, art. 33).'
      using errcode = '42501';
  end if;
  return old;
end;
$$;
revoke all on function public.guard_cash_report_delete() from public, anon, authenticated;

create trigger cash_transaction_reports_guard_delete
  before delete on public.cash_transaction_reports
  for each row execute function public.guard_cash_report_delete();

-- Devuelve a «pendiente» una operación marcada como no reportable. Deja un evento con lo que decía el registro y el
-- motivo de la reapertura, y recién entonces lo quita. Un reporte enviado no se reabre: se corrige.
create function public.reopen_cash_report(
  p_dealer_id uuid,
  p_sale_order_id uuid,
  p_user_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_record public.cash_transaction_reports%rowtype;
  v_reason text := nullif(btrim(p_reason), '');
begin
  if v_reason is null or char_length(v_reason) < 5 or char_length(v_reason) > 300 then
    raise exception 'El motivo de la reapertura debe tener entre 5 y 300 caracteres.' using errcode = '22023';
  end if;

  select * into v_record
  from public.cash_transaction_reports
  where dealer_id = p_dealer_id and sale_order_id = p_sale_order_id
  for update;
  if not found then
    raise exception 'La operación no tiene un registro.' using errcode = 'P0002';
  end if;
  if v_record.status <> 'not_required' then
    raise exception 'Un reporte enviado no se reabre: corrige sus datos.' using errcode = '23514';
  end if;

  insert into public.cash_transaction_report_events (
    dealer_id, sale_order_id, event, status, reported_on, reference, amount_usd, note, reason, actor_id, actor_name
  )
  values (
    v_record.dealer_id, v_record.sale_order_id, 'reopened', v_record.status, v_record.reported_on, v_record.reference,
    v_record.amount_usd, v_record.note, v_reason, p_user_id,
    (select nullif(btrim(p.full_name), '') from public.profiles p where p.id = p_user_id)
  );

  perform set_config('autiva.cash_report_reopen', 'on', true);
  delete from public.cash_transaction_reports where id = v_record.id;
  perform set_config('autiva.cash_report_reopen', 'off', true);
end;
$$;
revoke all on function public.reopen_cash_report(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.reopen_cash_report(uuid, uuid, uuid, text) to service_role;

-- Los registros que ya existen empiezan su historial con su estado actual.
insert into public.cash_transaction_report_events (
  dealer_id, sale_order_id, event, status, reported_on, reference, amount_usd, note, actor_id, actor_name, created_at
)
select r.dealer_id, r.sale_order_id, 'recorded', r.status, r.reported_on, r.reference, r.amount_usd, r.note, r.recorded_by,
       (select nullif(btrim(p.full_name), '') from public.profiles p where p.id = r.recorded_by), r.updated_at
from public.cash_transaction_reports r;
