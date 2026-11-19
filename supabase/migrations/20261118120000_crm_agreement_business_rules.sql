-- Reglas de negocio de los acuerdos de venta (#35/#36), respondidas por el negocio el 2026-11-18:
--  A2  beneficios y regalos llevan monto, cantidad, kilometraje límite y vigencia.
--  A5  solo el responsable, quien registró el acuerdo y la gerencia lo crean o modifican.
--  A8  si se cancela la venta, sus acuerdos pendientes se cancelan solos.
--  B1  un beneficio o regalo solo se cumple con evidencia adjunta.
--  B2  cerrar un acuerdo con pasos pendientes solo lo autoriza la gerencia.
--  B4  cancelar un acuerdo lo hacen el gerente o el administrador.

-- ---------------------------------------------------------------------------------------------
-- A2: datos del beneficio o regalo (todos opcionales)
-- ---------------------------------------------------------------------------------------------
alter table public.sale_agreements
  add column benefit_amount numeric(12, 2) check (benefit_amount is null or benefit_amount >= 0),
  add column benefit_quantity integer check (benefit_quantity is null or benefit_quantity between 1 and 10000),
  add column benefit_km_limit integer check (benefit_km_limit is null or benefit_km_limit between 1 and 10000000),
  add column valid_until date;

grant insert (benefit_amount, benefit_quantity, benefit_km_limit, valid_until) on public.sale_agreements to authenticated;
grant update (benefit_amount, benefit_quantity, benefit_km_limit, valid_until) on public.sale_agreements to authenticated;

-- ---------------------------------------------------------------------------------------------
-- A5: quién gestiona un acuerdo
-- ---------------------------------------------------------------------------------------------
create function public.can_manage_sale_agreement(p_assigned_to uuid, p_created_by uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- coalesce: un acuerdo sin creador (perfil eliminado) o sin responsable no debe devolver nulo.
  select coalesce(
    coalesce(auth.role(), '') = 'service_role'
      or auth.uid() is null
      or (select public.has_role(array['owner', 'admin', 'manager']))
      or auth.uid() = p_assigned_to
      or auth.uid() = p_created_by,
    false
  );
$$;
revoke all on function public.can_manage_sale_agreement(uuid, uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Reglas del acuerdo (reemplaza la función de #33)
-- ---------------------------------------------------------------------------------------------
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
  v_system_cancel boolean := false;
  v_manager boolean;
begin
  -- Sin usuario (tareas del sistema) o con service_role se actúa como gerencia; con sesión, solo owner, admin y gerente.
  v_manager := coalesce(auth.role(), '') = 'service_role' or auth.uid() is null or (select public.has_role(array['owner', 'admin', 'manager']));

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
    -- Cancelación automática al cancelar la venta (trigger de sale_orders): no depende de quién cancela la venta.
    v_system_cancel := coalesce(pg_catalog.current_setting('autiva.agreement_cascade', true), '') = 'on'
      and old.status = 'pending' and new.status = 'cancelled';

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

    if not v_system_cancel and not public.can_manage_sale_agreement(old.assigned_to, old.created_by) then
      raise exception 'Solo el responsable, quien registró el acuerdo o la gerencia pueden modificarlo' using errcode = '42501';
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
        if new.agreement_type in ('benefit', 'gift') and not exists (
          select 1 from public.sale_agreement_evidence e
          where e.dealer_id = new.dealer_id and e.agreement_id = new.id
        ) then
          raise exception 'Adjunta la evidencia (foto o documento firmado) antes de cumplir un beneficio o regalo'
            using errcode = '23514';
        end if;
        select exists (
          select 1 from public.sale_agreement_steps s
          where s.dealer_id = new.dealer_id and s.agreement_id = new.id and s.status = 'pending'
        ) into v_has_pending;
        if v_has_pending and not v_manager then
          raise exception 'Hay pasos pendientes: solo la gerencia puede autorizar el cierre del acuerdo' using errcode = '42501';
        end if;
        if v_has_pending and v_new_reason is null then
          raise exception 'Hay pasos pendientes: indica el motivo para cerrar el acuerdo' using errcode = '23514';
        end if;
        if not v_has_pending and v_new_reason is null then
          new.status_reason := null;
        end if;
      elsif old.status = 'pending' and new.status = 'cancelled' then
        if not v_system_cancel and not v_manager then
          raise exception 'Solo el gerente o el administrador puede cancelar un acuerdo' using errcode = '42501';
        end if;
        if not v_system_cancel and v_new_reason is null then
          raise exception 'Indica el motivo de la cancelación' using errcode = '23514';
        end if;
      elsif old.status in ('fulfilled', 'cancelled') and new.status = 'pending' then
        if not v_manager then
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
        or new.benefit_amount is distinct from old.benefit_amount
        or new.benefit_quantity is distinct from old.benefit_quantity
        or new.benefit_km_limit is distinct from old.benefit_km_limit
        or new.valid_until is distinct from old.valid_until
      ) then
        raise exception 'Un acuerdo cumplido o cancelado no se puede editar' using errcode = '42501';
      end if;
    end if;

    new.updated_by := auth.uid();
    new.updated_at := pg_catalog.clock_timestamp();
  end if;

  -- Monto, cantidad, kilometraje y vigencia solo aplican a beneficios y regalos.
  if new.agreement_type not in ('benefit', 'gift') and (
    new.benefit_amount is not null or new.benefit_quantity is not null
    or new.benefit_km_limit is not null or new.valid_until is not null
  ) then
    raise exception 'El monto, la cantidad, el kilometraje y la vigencia solo aplican a beneficios y regalos'
      using errcode = '23514';
  end if;
  if new.valid_until is not null and new.valid_until < new.committed_date then
    raise exception 'La vigencia no puede ser anterior a la fecha comprometida' using errcode = '23514';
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

-- El historial distingue la cancelación automática por venta cancelada.
create or replace function public.record_sale_agreement_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_sale_agreement_event(new.dealer_id, new.id, 'created', null, jsonb_build_object('sale_order_id', new.sale_order_id));
  elsif new.status is distinct from old.status then
    perform public.log_sale_agreement_event(
      new.dealer_id, new.id,
      case when new.status = 'fulfilled' then 'fulfilled' when new.status = 'cancelled' then 'cancelled' else 'reopened' end,
      new.status_reason,
      jsonb_build_object('from', old.status, 'to', new.status, 'fulfilled_on', new.fulfilled_on)
        || case
          when coalesce(pg_catalog.current_setting('autiva.agreement_cascade', true), '') = 'on' and new.status = 'cancelled'
            then jsonb_build_object('automatic', true)
          else '{}'::jsonb
        end
    );
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Pasos y evidencia: los gestionan los mismos que el acuerdo (el responsable del paso también el suyo)
-- ---------------------------------------------------------------------------------------------
create or replace function public.enforce_sale_agreement_step()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_assigned_to uuid;
  v_created_by uuid;
begin
  select a.status, a.assigned_to, a.created_by into v_status, v_assigned_to, v_created_by
  from public.sale_agreements a
  where a.id = new.agreement_id and a.dealer_id = new.dealer_id
  for update;

  if not found then
    raise exception 'El acuerdo no existe para este concesionario' using errcode = '23503';
  end if;
  if v_status <> 'pending' then
    raise exception 'Solo se gestionan pasos de un acuerdo pendiente' using errcode = '23514';
  end if;
  if not public.can_manage_sale_agreement(v_assigned_to, v_created_by)
    -- coalesce: un paso sin responsable (assigned_to nulo) no debe dejar pasar a cualquier vendedor.
    and not (tg_op = 'UPDATE' and coalesce(auth.uid() = old.assigned_to, false)) then
    raise exception 'Solo el responsable, quien registró el acuerdo o la gerencia pueden gestionar sus pasos' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.completed_at := null;
    new.completed_by := null;
    select coalesce(max(s.position), 0) + 1 into new.position
    from public.sale_agreement_steps s
    where s.dealer_id = new.dealer_id and s.agreement_id = new.agreement_id;
  else
    if new.id is distinct from old.id
      or new.dealer_id is distinct from old.dealer_id
      or new.agreement_id is distinct from old.agreement_id
      or new.position is distinct from old.position
      or new.created_by is distinct from old.created_by
      or new.created_at is distinct from old.created_at then
      raise exception 'Los campos de identidad del paso no se pueden modificar' using errcode = '42501';
    end if;
    if new.status is distinct from old.status then
      if new.status = 'done' then
        new.completed_at := pg_catalog.clock_timestamp();
        new.completed_by := auth.uid();
      else
        new.completed_at := null;
        new.completed_by := null;
      end if;
    else
      new.completed_at := old.completed_at;
      new.completed_by := old.completed_by;
    end if;
  end if;

  if new.assigned_to is not null
    and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
    and not exists (
      select 1 from public.profiles p
      where p.id = new.assigned_to and p.dealer_id = new.dealer_id and p.is_active
        and p.role in ('owner', 'admin', 'manager', 'sales')
    ) then
    raise exception 'El responsable debe ser un usuario activo del equipo comercial del mismo concesionario'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create or replace function public.enforce_sale_agreement_evidence()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_assigned_to uuid;
  v_created_by uuid;
begin
  select a.status, a.assigned_to, a.created_by into v_status, v_assigned_to, v_created_by
  from public.sale_agreements a
  where a.id = new.agreement_id and a.dealer_id = new.dealer_id
  for update;

  if not found then
    raise exception 'El acuerdo no existe para este concesionario' using errcode = '23503';
  end if;
  if v_status = 'cancelled' then
    raise exception 'No se adjunta evidencia a un acuerdo cancelado' using errcode = '23514';
  end if;
  if not public.can_manage_sale_agreement(v_assigned_to, v_created_by) then
    raise exception 'Solo el responsable, quien registró el acuerdo o la gerencia pueden adjuntar evidencia' using errcode = '42501';
  end if;
  if new.file_path not like new.dealer_id::text || '/' || new.agreement_id::text || '/%' then
    raise exception 'La ruta del archivo no corresponde al acuerdo' using errcode = '23514';
  end if;
  if new.step_id is not null and not exists (
    select 1 from public.sale_agreement_steps s
    where s.id = new.step_id and s.dealer_id = new.dealer_id and s.agreement_id = new.agreement_id
  ) then
    raise exception 'El paso no pertenece a este acuerdo' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- A8: al cancelar la venta, sus acuerdos pendientes se cancelan solos
-- ---------------------------------------------------------------------------------------------
create function public.cancel_agreements_of_cancelled_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_catalog.set_config('autiva.agreement_cascade', 'on', true);
  update public.sale_agreements
  set status = 'cancelled',
      status_reason = 'Venta cancelada: el acuerdo se canceló automáticamente'
  where dealer_id = new.dealer_id and sale_order_id = new.id and status = 'pending';
  perform pg_catalog.set_config('autiva.agreement_cascade', 'off', true);
  return null;
end;
$$;
revoke all on function public.cancel_agreements_of_cancelled_order() from public, anon, authenticated, service_role;

create trigger sale_orders_cancel_agreements
  after update of status on public.sale_orders
  for each row
  when (new.status = 'cancelled' and old.status is distinct from new.status)
  execute function public.cancel_agreements_of_cancelled_order();
