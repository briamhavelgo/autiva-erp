-- Respuesta del negocio (30 nov): gerencia y ventas también agregan financieras, desde el formulario de venta.
-- Antes solo propietario y administración podían crear cualquier registro del catálogo.
--  * Propietario y administración siguen creando financieras y bancos.
--  * Gerencia y ventas solo crean financieras (`kind = 'financing'`), no bancos.
--  * Renombrar, desactivar y eliminar siguen siendo solo de propietario y administración: esas políticas no cambian.

drop policy dealer_financial_entities_insert on public.dealer_financial_entities;

create policy dealer_financial_entities_insert on public.dealer_financial_entities
  for insert to authenticated
  with check (
    (
      dealer_id = public.current_dealer_id()
      and (
        public.has_role(array['owner', 'admin'])
        or (public.has_role(array['manager', 'sales']) and kind = 'financing')
      )
    )
    or public.is_superadmin()
  );
