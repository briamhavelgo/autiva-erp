-- Un vendedor ajeno al acuerdo podía completar, reabrir o renombrar un paso SIN responsable.
--
-- En enforce_sale_agreement_step la excepción «el responsable del paso gestiona el suyo» comparaba
-- auth.uid() = old.assigned_to sin tratar el nulo: con assigned_to nulo la comparación da nulo, el
-- `not (...)` también, la condición completa no se cumplía y el trigger no rechazaba la operación.
-- Por la API (PATCH con el token de otro vendedor) respondía 204. En pantalla no se veía porque los
-- botones no aparecen. Mismo tipo de error que en can_manage_sale_agreement.
--
-- Es una migración nueva y no una edición de 20261118120000 porque esa ya está aplicada en main.
-- Solo reemplaza el cuerpo de la función: los permisos de ejecución y el trigger no cambian.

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
