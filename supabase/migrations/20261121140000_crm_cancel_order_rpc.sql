-- The GUC is not an authorization boundary: any SQL caller can set custom GUCs.
-- Cascaded agreement updates no longer bypass authorization; the RPC caller must
-- independently be management, and nested trigger depth is used only for history.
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
    v_system_cancel := pg_catalog.pg_trigger_depth() > 1
      and old.status = 'pending'
      and new.status = 'cancelled'
      and new.status_reason = 'Venta cancelada: el acuerdo se canceló automáticamente';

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
        if v_new_reason is null and v_has_pending then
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
      where p.id = new.assigned_to and p.dealer_id = new.dealer_id and p.is_active
        and p.role in ('owner', 'admin', 'manager', 'sales')
    ) then
    raise exception 'El responsable debe ser un usuario activo del equipo comercial del mismo concesionario'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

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
          when pg_catalog.pg_trigger_depth() > 1 and new.status = 'cancelled'
            then jsonb_build_object('automatic', true)
          else '{}'::jsonb
        end
    );
  end if;
  return null;
end;
$$;

create or replace function public.cancel_agreements_of_cancelled_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role'
    and auth.uid() is not null
    and not (select public.has_role(array['owner', 'admin', 'manager'])) then
    raise exception 'Solo owner, admin o gerente puede cancelar una venta' using errcode = '42501';
  end if;

  update public.sale_agreements
  set status = 'cancelled',
      status_reason = 'Venta cancelada: el acuerdo se canceló automáticamente'
  where dealer_id = new.dealer_id and sale_order_id = new.id and status = 'pending';
  return null;
end;
$$;

create or replace function public.cancel_sale_order_with_initial_payment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_order_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.sale_orders%rowtype;
  v_payment public.payments%rowtype;
  v_transaction public.transactions%rowtype;
  v_trade_in public.sale_trade_ins%rowtype;
  v_received_vehicle public.vehicles%rowtype;
begin
  if auth.role() <> 'service_role' and not (
    auth.uid() = p_actor_id
    and exists (
      select 1 from public.profiles p
      where p.id = p_actor_id and p.dealer_id = p_dealer_id
        and p.is_active and p.role::text in ('owner', 'admin', 'manager')
    )
  ) then
    raise exception 'Only the server sales flow or dealer management may cancel sale orders' using errcode = '42501';
  end if;
  if not exists (
    select 1
    from public.profiles p
    where p.id = p_actor_id
      and p.dealer_id = p_dealer_id
      and p.is_active
      and p.role::text in ('owner', 'admin', 'manager', 'sales')
  ) then
    raise exception 'El usuario no puede cancelar ventas para este concesionario' using errcode = '42501';
  end if;

  select * into v_order
  from public.sale_orders o
  where o.id = p_order_id and o.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'La orden no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_order.status not in ('draft', 'confirmed') then
    raise exception 'Solo se pueden cancelar órdenes sin factura' using errcode = '23514';
  end if;

  select * into v_trade_in
  from public.sale_trade_ins sti
  where sti.dealer_id = p_dealer_id
    and sti.sale_order_id = p_order_id
    and sti.status = 'active'
  for update;
  if found then
    select * into v_received_vehicle
    from public.vehicles v
    where v.id = v_trade_in.vehicle_id and v.dealer_id = p_dealer_id
    for update;

    if v_received_vehicle.status::text = 'sold' then
      raise exception 'No puedes cancelar la orden porque la unidad recibida en permuta ya fue vendida' using errcode = '23514';
    end if;
    if exists (
      select 1
      from public.sale_orders so
      where so.dealer_id = p_dealer_id
        and so.vehicle_id = v_trade_in.vehicle_id
        and so.id <> p_order_id
        and so.status::text <> 'cancelled'
    ) then
      raise exception 'No puedes cancelar la orden porque la unidad recibida en permuta tiene otra orden de venta activa' using errcode = '23514';
    end if;
    if exists (
      select 1
      from public.repair_orders ro
      where ro.dealer_id = p_dealer_id
        and ro.vehicle_id = v_trade_in.vehicle_id
        and ro.status::text <> 'cancelled'
    ) then
      raise exception 'No puedes cancelar la orden porque la unidad recibida en permuta tiene una orden de taller activa' using errcode = '23514';
    end if;

    update public.sale_trade_ins
    set status = 'void',
        voided_at = now(),
        voided_by = p_actor_id,
        void_reason = 'Orden de venta cancelada antes de facturar'
    where id = v_trade_in.id and dealer_id = p_dealer_id;

    update public.purchase_orders
    set status = 'cancelled'::public.purchase_status
    where id = v_trade_in.purchase_order_id and dealer_id = p_dealer_id;

    delete from public.vehicle_costs
    where dealer_id = p_dealer_id
      and vehicle_id = v_trade_in.vehicle_id
      and source_type = 'vehicle_purchase'
      and source_id = v_trade_in.vehicle_id;

    update public.vehicles
    set status = 'returned'::public.vehicle_status
    where id = v_trade_in.vehicle_id and dealer_id = p_dealer_id;

    insert into public.audit_logs (
      dealer_id, actor_id, action, entity, entity_id, meta
    ) values (
      p_dealer_id, p_actor_id, 'trade_in_voided_on_order_cancel', 'sale_trade_ins', v_trade_in.id::text,
      jsonb_build_object(
        'sale_order_id', p_order_id,
        'order_no', v_order.order_no,
        'vehicle_id', v_trade_in.vehicle_id,
        'purchase_order_id', v_trade_in.purchase_order_id
      )
    );
  end if;

  select * into v_payment
  from public.payments p
  where p.sale_order_id = p_order_id and p.dealer_id = p_dealer_id
  for update;
  if found and v_payment.record_status = 'active' then
    select * into v_transaction
    from public.transactions t
    where t.sale_order_id = p_order_id and t.dealer_id = p_dealer_id
    for update;
    if not found or v_transaction.record_status <> 'active' then
      raise exception 'El cobro inicial no tiene un movimiento activo conciliable' using errcode = '23514';
    end if;

    update public.transactions
    set record_status = 'voided',
        void_reason = 'Orden cancelada antes de facturar',
        voided_at = now(),
        voided_by = p_actor_id
    where id = v_transaction.id and dealer_id = p_dealer_id;

    update public.payments
    set record_status = 'voided',
        void_reason = 'Orden cancelada antes de facturar',
        voided_at = now(),
        voided_by = p_actor_id
    where id = v_payment.id and dealer_id = p_dealer_id;
  elsif found then
    if exists (
      select 1 from public.transactions t
      where t.sale_order_id = p_order_id and t.dealer_id = p_dealer_id and t.record_status = 'active'
    ) then
      raise exception 'El cobro inicial tiene un movimiento activo sin pago vigente' using errcode = '23514';
    end if;
  end if;

  update public.sale_orders
  set status = 'cancelled'::public.order_status,
      trade_in_amount = 0
  where id = p_order_id and dealer_id = p_dealer_id;

  if v_order.vehicle_id is not null then
    update public.vehicles
    set status = 'available'
    where id = v_order.vehicle_id and dealer_id = p_dealer_id;
  end if;
end;
$function$;

create or replace function public.cancel_sale_order_with_agreements(
  p_order_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_dealer_id uuid;
begin
  if v_actor_id is null then
    raise exception 'Solo usuarios autenticados pueden cancelar ventas' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'Indica el motivo de la cancelación' using errcode = '23514';
  end if;

  select p.dealer_id into v_dealer_id
  from public.profiles p
  where p.id = v_actor_id and p.is_active
    and p.role::text in ('owner', 'admin', 'manager');
  if not found then
    raise exception 'Solo owner, admin o gerente puede cancelar una venta' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.sale_orders o
    where o.id = p_order_id and o.dealer_id = v_dealer_id
  ) then
    raise exception 'La orden no existe para este concesionario' using errcode = '42501';
  end if;

  perform public.cancel_sale_order_with_initial_payment(v_dealer_id, v_actor_id, p_order_id);
end;
$$;

revoke all on function public.cancel_sale_order_with_agreements(uuid, text) from public, anon;
grant execute on function public.cancel_sale_order_with_agreements(uuid, text) to authenticated;
