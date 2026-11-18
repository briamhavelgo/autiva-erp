-- Casos urgentes de las reclamaciones (respuestas del negocio, 2026-11-18): además de la falla mecánica grave,
-- son urgentes el vehículo inmovilizado, la falla de frenos o dirección y los documentos con error.
-- El motivo se guarda aparte para poder contar cuántas reclamaciones urgentes hay de cada tipo.

alter table public.post_sale_claims
  add column urgent_reason text check (
    urgent_reason is null
    or urgent_reason in ('severe_mechanical_failure', 'immobilized_vehicle', 'brake_or_steering_failure', 'document_error')
  );

grant update (urgent_reason) on public.post_sale_claims to authenticated;

create or replace function public.enforce_post_sale_claim()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- El plazo lo fija la base: 24 horas desde el registro, sin importar lo que envíe el cliente.
    new.due_at := pg_catalog.clock_timestamp() + interval '24 hours';
    new.first_response_at := null;
    -- Las tareas del sistema (semillas, importaciones) no tienen sesión y quedan fuera de la obligación.
    if new.assigned_to is null and auth.uid() is not null then
      raise exception 'Asigna un responsable a la reclamación' using errcode = '23514';
    end if;
    if new.category = 'warranty' and new.status in ('approved', 'rejected')
      and not public.has_role(array['owner', 'admin']) then
      raise exception 'Solo el dueño o el administrador aprueban o rechazan una garantía' using errcode = '42501';
    end if;
  else
    if new.due_at is distinct from old.due_at or new.first_response_at is distinct from old.first_response_at then
      -- Solo el trigger escribe estas fechas.
      new.due_at := old.due_at;
      new.first_response_at := old.first_response_at;
    end if;
    if new.assigned_to is null and old.assigned_to is not null and auth.uid() is not null then
      raise exception 'Una reclamación no puede quedar sin responsable' using errcode = '23514';
    end if;
    if new.category = 'warranty' and new.status in ('approved', 'rejected') and new.status is distinct from old.status
      and auth.uid() is not null and coalesce(auth.role(), '') <> 'service_role'
      and not public.has_role(array['owner', 'admin']) then
      raise exception 'Solo el dueño o el administrador aprueban o rechazan una garantía' using errcode = '42501';
    end if;
    -- La primera respuesta es el primer cambio de estado después de "abierta".
    if old.status = 'open' and new.status <> 'open' and new.first_response_at is null then
      new.first_response_at := pg_catalog.clock_timestamp();
    end if;
  end if;

  -- Un caso urgente se atiende como urgente: el motivo exige prioridad urgente.
  if new.urgent_reason is not null and new.priority <> 'urgent' then
    raise exception 'Un caso urgente debe tener prioridad urgente' using errcode = '23514';
  end if;

  if new.assigned_to is not null
    and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
    and not exists (
      select 1 from public.profiles p
      where p.id = new.assigned_to and p.dealer_id = new.dealer_id and p.is_active
        and p.role in ('owner', 'admin', 'manager', 'service')
    ) then
    raise exception 'El responsable debe ser un usuario activo de servicio o gerencia de este concesionario'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
