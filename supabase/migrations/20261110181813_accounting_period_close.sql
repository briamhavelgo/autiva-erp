alter table public.accounting_periods
  add column close_reason text,
  add column reopen_reason text;

create or replace function public.guard_closed_accounting_period_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if old.status = 'closed' then
    if new.status = 'open'
      and new.closed_at is null
      and new.closed_by is null
      and (to_jsonb(new) - 'status' - 'closed_at' - 'closed_by' - 'reopen_reason')
        = (to_jsonb(old) - 'status' - 'closed_at' - 'closed_by' - 'reopen_reason')
    then
      return new;
    end if;
    raise exception 'Un período cerrado solo se puede reabrir con su procedimiento.' using errcode = '23514';
  end if;
  return new;
end;
$function$;

create or replace function public.close_accounting_period(
  p_period_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_period public.accounting_periods%rowtype;
begin
  select * into v_period
  from public.accounting_periods
  where id = p_period_id
  for update;
  if not found then
    raise exception 'Período no encontrado.' using errcode = '22023';
  end if;

  if auth.role() <> 'service_role' then
    if not public.has_role(array['owner', 'admin', 'manager', 'finance'])
      or v_period.dealer_id is distinct from public.current_dealer_id()
    then
      raise exception 'No tienes permisos para cerrar períodos.' using errcode = '42501';
    end if;
  end if;

  if v_period.status <> 'open' then
    raise exception 'Solo un período abierto se puede cerrar.' using errcode = '23514';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'El motivo de cierre es obligatorio.' using errcode = '22023';
  end if;
  if exists (
    select 1
    from public.journal_entries e
    where e.dealer_id = v_period.dealer_id
      and e.entry_date between v_period.starts_on and v_period.ends_on
      and e.status = 'draft'
  ) then
    raise exception 'El período tiene asientos en borrador; contabilízalos o cancélalos antes de cerrar.' using errcode = '23514';
  end if;

  update public.accounting_periods
  set status = 'closed', closed_at = now(), closed_by = auth.uid(), close_reason = btrim(p_reason)
  where id = p_period_id;

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    v_period.dealer_id, auth.uid(), 'update', 'accounting_period', p_period_id::text,
    jsonb_build_object('event', 'close', 'reason', btrim(p_reason))
  );
end;
$function$;

create or replace function public.reopen_accounting_period(
  p_period_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_period public.accounting_periods%rowtype;
begin
  select * into v_period
  from public.accounting_periods
  where id = p_period_id
  for update;
  if not found then
    raise exception 'Período no encontrado.' using errcode = '22023';
  end if;

  if auth.role() <> 'service_role' then
    if not public.has_role(array['owner', 'admin', 'manager', 'finance'])
      or v_period.dealer_id is distinct from public.current_dealer_id()
    then
      raise exception 'No tienes permisos para reabrir períodos.' using errcode = '42501';
    end if;
  end if;

  if v_period.status <> 'closed' then
    raise exception 'Solo un período cerrado se puede reabrir.' using errcode = '23514';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'El motivo de reapertura es obligatorio.' using errcode = '22023';
  end if;

  update public.accounting_periods
  set status = 'open', closed_at = null, closed_by = null, reopen_reason = btrim(p_reason)
  where id = p_period_id;

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    v_period.dealer_id, auth.uid(), 'update', 'accounting_period', p_period_id::text,
    jsonb_build_object('event', 'reopen', 'reason', btrim(p_reason))
  );
end;
$function$;

revoke all on function public.close_accounting_period(uuid, text) from public, anon;
revoke all on function public.reopen_accounting_period(uuid, text) from public, anon;
grant execute on function public.close_accounting_period(uuid, text) to authenticated, service_role;
grant execute on function public.reopen_accounting_period(uuid, text) to authenticated, service_role;
