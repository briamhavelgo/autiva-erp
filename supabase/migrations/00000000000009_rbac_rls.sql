-- =====================================================================
-- 09_rbac_rls.sql — Restricciones estrictas de permisos por rol en la BD
-- =====================================================================

-- 1. Función utilitaria para verificar si el usuario tiene uno de los roles
create or replace function public.has_role(p_roles text[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role::text = any(p_roles)
  );
$$;

-- 2. Limitar que los usuarios no puedan cambiarse el rol o dealer a sí mismos
drop policy if exists profiles_update on public.profiles;

create policy profiles_update on public.profiles
  for update to authenticated
  using (
    public.is_superadmin()
    or id = auth.uid()
    or (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin']))
  )
  with check (
    public.is_superadmin()
    or id = auth.uid()
    or (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin']))
  );

create or replace function public.check_profile_update_privileges()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Si no cambió ninguno de los campos sensibles, dejamos pasar
  if new.role = old.role and new.dealer_id is not distinct from old.dealer_id and new.is_active = old.is_active then
    return new;
  end if;

  -- Si cambió campos sensibles, debe ser superadmin o un owner/admin del dealer (y que no esté alterando a un usuario de otro dealer)
  if public.is_superadmin() then
    return new;
  end if;

  -- Si el que ejecuta el update es owner o admin, y ambos el viejo y nuevo dealer coinciden con su dealer, lo permitimos
  if public.has_role(array['owner', 'admin']) 
     and old.dealer_id = public.current_dealer_id() 
     and new.dealer_id is not distinct from public.current_dealer_id() then
    return new;
  end if;

  raise exception 'No tienes permisos para cambiar el rol, dealer_id o estado de este usuario.';
end;
$$;

drop trigger if exists enforce_profile_update_privileges on public.profiles;
create trigger enforce_profile_update_privileges
  before update on public.profiles
  for each row
  execute function public.check_profile_update_privileges();

-- 3. Actualizar políticas transaccionales para bloquear 'viewer'
-- Bloqueamos el insert, update y delete a cualquier usuario que no tenga un rol operativo.
do $$
declare t text;
begin
  foreach t in array array[
    'vehicles','vehicle_costs','vehicle_exits','suppliers','purchase_orders',
    'purchase_order_items','auctions','consignments','leads','customers',
    'sale_orders','sale_contracts','commissions','repair_orders',
    'repair_order_mechanics','repair_order_items','bank_accounts','cash_boxes',
    'cost_centers','transactions','receivables','amortizations','payables',
    'payments','ncf_sequences','invoices','invoice_lines','sops','documents',
    'audit_logs','branches'
  ] loop
    -- Quitar las políticas anteriores que eran demasiado permisivas
    execute format('drop policy if exists tenant_insert on public.%I', t);
    execute format('drop policy if exists tenant_update on public.%I', t);
    execute format('drop policy if exists tenant_delete on public.%I', t);

    -- Crear nuevas políticas restringiendo a los viewers
    execute format($p$create policy tenant_insert on public.%I for insert to authenticated with check (
      (dealer_id = public.current_dealer_id() and not public.has_role(array['viewer'])) or public.is_superadmin()
    )$p$, t);
    
    execute format($p$create policy tenant_update on public.%I for update to authenticated using (
      (dealer_id = public.current_dealer_id() and not public.has_role(array['viewer'])) or public.is_superadmin()
    ) with check (
      (dealer_id = public.current_dealer_id() and not public.has_role(array['viewer'])) or public.is_superadmin()
    )$p$, t);

    execute format($p$create policy tenant_delete on public.%I for delete to authenticated using (
      (dealer_id = public.current_dealer_id() and not public.has_role(array['viewer'])) or public.is_superadmin()
    )$p$, t);
  end loop;
end $$;
