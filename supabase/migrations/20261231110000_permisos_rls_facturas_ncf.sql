-- Permisos granulares: las políticas de escritura de facturas y series de NCF dejan de aceptar a cualquier usuario
-- que pueda escribir algo (`has_any_write()`).
--
-- Hoy el rol `authenticated` no tiene INSERT/UPDATE/DELETE sobre estas tablas (20261019150000_rbac_fiscal_immutability),
-- así que las políticas no se alcanzan. Se alinean para que sigan cerradas si algún día se concede ese privilegio.
-- Todas las escrituras reales pasan por funciones `security definer` (`emit_invoice_transaction`,
-- `cancel_invoice_transaction`, `next_ncf`, `update_ncf_sequence`), que no dependen de ellas, y la app solo lee
-- estas tablas directamente.
--
--   * `ncf_sequences`: escribir exige `ncf.series` (la misma clave que gobierna la pantalla de series fiscales).
--   * `invoices` e `invoice_lines`: sin escritura directa para usuarios; solo el superadmin. La emisión y la
--     anulación siguen exigiendo `sales.invoice` y `ncf.cancel_invoice` en la app y en sus funciones.
--   * Lectura sin cambios. `audit_logs` conserva `has_any_write()`: toda acción con escritura debe poder dejar rastro.

alter policy "tenant_insert" on public."ncf_sequences"
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_permission('ncf.series'))) OR is_superadmin()));

alter policy "tenant_update" on public."ncf_sequences"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('ncf.series'))) OR is_superadmin()))
  with check ((((dealer_id = current_dealer_id()) AND (select public.has_permission('ncf.series'))) OR is_superadmin()));

alter policy "tenant_delete" on public."ncf_sequences"
  using ((((dealer_id = current_dealer_id()) AND (select public.has_permission('ncf.series'))) OR is_superadmin()));

alter policy "tenant_insert" on public."invoices"
  with check (is_superadmin());

alter policy "tenant_update" on public."invoices"
  using (is_superadmin())
  with check (is_superadmin());

alter policy "tenant_delete" on public."invoices"
  using (is_superadmin());

alter policy "tenant_insert" on public."invoice_lines"
  with check (is_superadmin());

alter policy "tenant_update" on public."invoice_lines"
  using (is_superadmin())
  with check (is_superadmin());

alter policy "tenant_delete" on public."invoice_lines"
  using (is_superadmin());
