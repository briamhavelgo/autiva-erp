-- Fecha de compromiso de calendario y auditoría de cambios de negocio en los acuerdos CRM.
alter table public.sale_agreement_events
  drop constraint sale_agreement_events_event_type_check;
alter table public.sale_agreement_events
  add constraint sale_agreement_events_event_type_check check (event_type in (
    'created', 'step_added', 'step_done', 'step_reopened', 'evidence_added',
    'fulfilled', 'cancelled', 'reopened', 'rescheduled', 'edited'
  ));

create function public.enforce_sale_agreement_committed_date()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.committed_date < (now() at time zone 'America/Santo_Domingo')::date then
      raise exception 'La fecha comprometida no puede ser pasada' using errcode = '23514';
    end if;
  elsif new.committed_date is distinct from old.committed_date
    and new.committed_date < (now() at time zone 'America/Santo_Domingo')::date then
    raise exception 'La fecha comprometida no puede ser pasada' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_sale_agreement_committed_date() from public, anon, authenticated, service_role;

create trigger sale_agreements_committed_date_not_past
  before insert or update of committed_date on public.sale_agreements
  for each row execute function public.enforce_sale_agreement_committed_date();

create function public.record_sale_agreement_edit_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_changed_fields text[] := array[]::text[];
  v_changes jsonb := '{}'::jsonb;
begin
  if new.agreement_type is distinct from old.agreement_type then
    v_changed_fields := array_append(v_changed_fields, 'agreement_type');
    v_changes := v_changes || jsonb_build_object('agreement_type', jsonb_build_object('from', old.agreement_type, 'to', new.agreement_type));
  end if;
  if new.description is distinct from old.description then
    v_changed_fields := array_append(v_changed_fields, 'description');
    v_changes := v_changes || jsonb_build_object('description', jsonb_build_object('from', old.description, 'to', new.description));
  end if;
  if new.conditions is distinct from old.conditions then
    v_changed_fields := array_append(v_changed_fields, 'conditions');
    v_changes := v_changes || jsonb_build_object('conditions', jsonb_build_object('from', old.conditions, 'to', new.conditions));
  end if;
  if new.assigned_to is distinct from old.assigned_to then
    v_changed_fields := array_append(v_changed_fields, 'assigned_to');
    v_changes := v_changes || jsonb_build_object('assigned_to', jsonb_build_object('from', old.assigned_to, 'to', new.assigned_to));
  end if;

  if cardinality(v_changed_fields) = 0 then
    return null;
  end if;

  if new.committed_date is distinct from old.committed_date then
    -- The existing BEFORE trigger already logged the reschedule; enrich that event rather than duplicating it.
    update public.sale_agreement_events e
    set meta = e.meta || jsonb_build_object('changed_fields', to_jsonb(v_changed_fields), 'changes', v_changes)
    where e.id = (
      select latest.id
      from public.sale_agreement_events latest
      where latest.dealer_id = new.dealer_id
        and latest.agreement_id = new.id
        and latest.event_type = 'rescheduled'
        and latest.meta @> jsonb_build_object('from', old.committed_date, 'to', new.committed_date)
      order by latest.created_at desc, latest.id desc
      limit 1
    );
  else
    perform public.log_sale_agreement_event(
      new.dealer_id, new.id, 'edited', null,
      jsonb_build_object('changed_fields', to_jsonb(v_changed_fields), 'changes', v_changes)
    );
  end if;
  return null;
end;
$$;
revoke all on function public.record_sale_agreement_edit_event() from public, anon, authenticated, service_role;

create trigger sale_agreements_record_edit_event
  after update of agreement_type, description, conditions, assigned_to, committed_date
  on public.sale_agreements
  for each row execute function public.record_sale_agreement_edit_event();
