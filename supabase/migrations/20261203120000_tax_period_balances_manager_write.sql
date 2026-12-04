-- El gerente puede guardar el saldo a favor de ITBIS del IT-1.
--
-- La matriz de permisos de la app deja al gerente editar el módulo de impuestos (`ncf`),
-- la pantalla del IT-1 se le abre y la política de lectura ya lo incluye, pero las
-- políticas de insert y update de `tax_period_balances` solo admitían owner, admin y
-- finance. Al guardar, la acción pasaba la validación y la base la rechazaba.
-- Se agrega `manager` a ambas; el resto de las condiciones no cambia.

drop policy if exists tax_period_balances_insert on public.tax_period_balances;
create policy tax_period_balances_insert on public.tax_period_balances
  for insert to authenticated
  with check (
    (dealer_id = (select public.current_dealer_id())
      and updated_by = (select auth.uid())
      and (select public.has_role(array['owner', 'admin', 'manager', 'finance'])))
    or (select public.is_superadmin())
  );

drop policy if exists tax_period_balances_update on public.tax_period_balances;
create policy tax_period_balances_update on public.tax_period_balances
  for update to authenticated
  using (
    (dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'finance'])))
    or (select public.is_superadmin())
  )
  with check (
    (dealer_id = (select public.current_dealer_id())
      and updated_by = (select auth.uid())
      and (select public.has_role(array['owner', 'admin', 'manager', 'finance'])))
    or (select public.is_superadmin())
  );
