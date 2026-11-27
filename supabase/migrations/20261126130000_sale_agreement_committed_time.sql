-- Hora opcional del compromiso de un acuerdo.
--
-- Respuesta del negocio (26 nov): la fecha es obligatoria y la hora es opcional; puede volverse obligatoria
-- para ciertos tipos (la regla por tipo vive en la aplicación). Solo se agrega una columna; la fecha
-- comprometida, su validación y la reprogramación no cambian. Un cambio de hora sin cambio de fecha no es una
-- reprogramación: queda en el historial como edición.

alter table public.sale_agreements add column committed_time time;

grant insert (committed_time), update (committed_time) on public.sale_agreements to authenticated;

-- Un acuerdo cumplido o cancelado no se edita, tampoco su hora. El permiso para editar un acuerdo pendiente
-- (responsable, creador o gerencia) lo sigue decidiendo enforce_sale_agreement_integrity.
create function public.enforce_sale_agreement_committed_time()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.committed_time is distinct from old.committed_time and (old.status <> 'pending' or new.status <> 'pending') then
    raise exception 'Un acuerdo cumplido o cancelado no se puede editar' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_sale_agreement_committed_time() from public, anon, authenticated, service_role;

create trigger sale_agreements_committed_time_guard
  before update of committed_time on public.sale_agreements
  for each row execute function public.enforce_sale_agreement_committed_time();

-- La auditoría de ediciones incluye la hora.
create or replace function public.record_sale_agreement_edit_event()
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

  if new.committed_time is distinct from old.committed_time then
    v_changed_fields := array_append(v_changed_fields, 'committed_time');
    v_changes := v_changes || jsonb_build_object('committed_time', jsonb_build_object('from', old.committed_time, 'to', new.committed_time));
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

drop trigger sale_agreements_record_edit_event on public.sale_agreements;
create trigger sale_agreements_record_edit_event
  after update of agreement_type, description, conditions, assigned_to, committed_date, committed_time
  on public.sale_agreements
  for each row execute function public.record_sale_agreement_edit_event();
