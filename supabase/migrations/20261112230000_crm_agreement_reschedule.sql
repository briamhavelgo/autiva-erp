-- Tarjeta #33: calendario de entregas y acuerdos. Reprogramar un acuerdo exige motivo y conserva la
-- fecha anterior, la fecha original y quién lo hizo.

alter table public.sale_agreements
  add column original_committed_date date,
  add column reschedule_reason text check (reschedule_reason is null or char_length(btrim(reschedule_reason)) between 1 and 1000);

update public.sale_agreements set original_committed_date = committed_date where original_committed_date is null;
alter table public.sale_agreements alter column original_committed_date set not null;

-- reschedule_reason solo viaja con el cambio de fecha: el trigger lo vacía después de registrar el historial.
grant update (reschedule_reason) on public.sale_agreements to authenticated;

alter table public.sale_agreement_events drop constraint sale_agreement_events_event_type_check;
alter table public.sale_agreement_events add constraint sale_agreement_events_event_type_check check (event_type in (
  'created', 'step_added', 'step_done', 'step_reopened', 'evidence_added', 'fulfilled', 'cancelled', 'reopened', 'rescheduled'
));

create or replace function public.enforce_sale_agreement_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
  v_has_pending boolean;
  v_reason text;
  v_new_reason text;
begin
  if tg_op = 'INSERT' then
    select o.customer_id, o.vehicle_id, o.status::text as status
    into v_order
    from public.sale_orders o
    where o.id = new.sale_order_id and o.dealer_id = new.dealer_id;

    if not found then
      raise exception 'La venta no existe para este concesionario' using errcode = '23503';
    end if;
    if v_order.status = 'cancelled' then
      raise exception 'No se pueden registrar acuerdos sobre una venta cancelada' using errcode = '23514';
    end if;
    if new.status <> 'pending' then
      raise exception 'Los acuerdos nuevos deben iniciar pendientes' using errcode = '42501';
    end if;

    new.customer_id := v_order.customer_id;
    new.vehicle_id := v_order.vehicle_id;
    new.fulfilled_on := null;
    new.status_reason := null;
    new.original_committed_date := new.committed_date;
    new.reschedule_reason := null;
  else
    if new.id is distinct from old.id
      or new.dealer_id is distinct from old.dealer_id
      or new.sale_order_id is distinct from old.sale_order_id
      or new.customer_id is distinct from old.customer_id
      or new.vehicle_id is distinct from old.vehicle_id
      or new.idempotency_key is distinct from old.idempotency_key
      or new.created_by is distinct from old.created_by
      or new.created_at is distinct from old.created_at then
      raise exception 'Los campos de identidad del acuerdo no se pueden modificar' using errcode = '42501';
    end if;

    if new.original_committed_date is distinct from old.original_committed_date then
      raise exception 'La fecha original del acuerdo no se puede modificar' using errcode = '42501';
    end if;

    -- Reprogramar exige motivo y conserva la fecha anterior en el historial.
    if new.committed_date is distinct from old.committed_date then
      if old.status <> 'pending' or new.status <> 'pending' then
        raise exception 'Un acuerdo cerrado no se puede reprogramar' using errcode = '42501';
      end if;
      if nullif(btrim(coalesce(new.reschedule_reason, '')), '') is null then
        raise exception 'Indica el motivo de la reprogramación' using errcode = '23514';
      end if;
      perform public.log_sale_agreement_event(
        new.dealer_id, new.id, 'rescheduled', btrim(new.reschedule_reason),
        jsonb_build_object('from', old.committed_date, 'to', new.committed_date)
      );
    end if;
    new.reschedule_reason := null;

    v_reason := nullif(btrim(coalesce(new.status_reason, '')), '');
    -- Solo cuenta como motivo del cambio uno escrito en este cambio, no el que quedó de uno anterior.
    v_new_reason := case when new.status_reason is distinct from old.status_reason then v_reason end;

    if new.status is distinct from old.status then
      if old.status = 'pending' and new.status = 'fulfilled' then
        if new.fulfilled_on is null then
          raise exception 'Indica la fecha real de cumplimiento' using errcode = '23514';
        end if;
        if new.fulfilled_on > (now() at time zone 'America/Santo_Domingo')::date then
          raise exception 'La fecha de cumplimiento no puede ser futura' using errcode = '23514';
        end if;
        select exists (
          select 1 from public.sale_agreement_steps s
          where s.dealer_id = new.dealer_id and s.agreement_id = new.id and s.status = 'pending'
        ) into v_has_pending;
        if v_has_pending and v_new_reason is null then
          raise exception 'Hay pasos pendientes: indica el motivo para cerrar el acuerdo' using errcode = '23514';
        end if;
        if not v_has_pending and v_new_reason is null then
          new.status_reason := null;
        end if;
      elsif old.status = 'pending' and new.status = 'cancelled' then
        if v_new_reason is null then
          raise exception 'Indica el motivo de la cancelación' using errcode = '23514';
        end if;
      elsif old.status in ('fulfilled', 'cancelled') and new.status = 'pending' then
        if coalesce(auth.role(), '') <> 'service_role'
          and not (select public.has_role(array['owner', 'admin', 'manager'])) then
          raise exception 'Solo owner, admin o gerente puede reabrir un acuerdo' using errcode = '42501';
        end if;
        if v_new_reason is null then
          raise exception 'Indica el motivo de la reapertura' using errcode = '23514';
        end if;
        new.fulfilled_on := null;
      else
        raise exception 'Transición de estado inválida' using errcode = '42501';
      end if;
      new.status_changed_at := pg_catalog.clock_timestamp();
      new.status_changed_by := auth.uid();
    else
      if new.fulfilled_on is distinct from old.fulfilled_on or new.status_reason is distinct from old.status_reason then
        raise exception 'La fecha real y el motivo solo cambian junto con el estado' using errcode = '42501';
      end if;
      if old.status <> 'pending' and (
        new.agreement_type is distinct from old.agreement_type
        or new.description is distinct from old.description
        or new.conditions is distinct from old.conditions
        or new.assigned_to is distinct from old.assigned_to
        or new.committed_date is distinct from old.committed_date
      ) then
        raise exception 'Un acuerdo cumplido o cancelado no se puede editar' using errcode = '42501';
      end if;
    end if;

    new.updated_by := auth.uid();
    new.updated_at := pg_catalog.clock_timestamp();
  end if;

  if new.assigned_to is not null
    and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
    and not exists (
      select 1 from public.profiles p
      where p.id = new.assigned_to
        and p.dealer_id = new.dealer_id
        and p.is_active
        and p.role in ('owner', 'admin', 'manager', 'sales')
    ) then
    raise exception 'El responsable debe ser un usuario activo del equipo comercial del mismo concesionario'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

