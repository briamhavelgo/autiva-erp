-- Finanzas puede crear y editar proveedores.
--
-- Quien registra las facturas de gasto y las cuentas por pagar (finanzas) no podía crear al
-- proveedor: las políticas de escritura de `suppliers` solo dejaban a propietario,
-- administración, gerencia y ventas, y ventas no ve Finanzas. Se agrega `finance` a insertar y
-- actualizar. Eliminar sigue siendo de propietario, administración, gerencia y ventas.
--
-- La lectura ya incluía a finanzas (`20261104120000_read_rbac_hardening.sql`).

drop policy if exists tenant_insert on public.suppliers;
drop policy if exists tenant_update on public.suppliers;

create policy tenant_insert on public.suppliers
  for insert to authenticated
  with check (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'sales', 'finance']))
    or public.is_superadmin()
  );

create policy tenant_update on public.suppliers
  for update to authenticated
  using (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'sales', 'finance']))
    or public.is_superadmin()
  )
  with check (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'sales', 'finance']))
    or public.is_superadmin()
  );
