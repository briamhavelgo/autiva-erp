-- Contabilidad (dic): «Agregar las financieras: no lo permite». Una financiera desactivada bloquea el alta de otra con
-- el mismo nombre (índice único por dealer, tipo y nombre) y tampoco aparece en el selector de la venta, que solo
-- lista las activas. Quien vende no podía ni crearla ni elegirla.
--
-- Este RPC reactiva una financiera del propio concesionario y nada más:
--  * Lo usan los mismos roles que pueden agregarla desde la venta (`20261130100000_financing_entities_insert_sales_roles.sql`):
--    propietario, administración, gerencia y ventas. Finanzas no: si puede crear financieras sigue siendo una pregunta
--    abierta del negocio.
--  * Solo cambia `is_active` a `true`. No renombra, no cambia el RNC y no toca bancos (`kind = 'bank'`), que gerencia y
--    ventas tampoco pueden crear.
--  * Solo ve filas del concesionario de quien llama: una financiera de otro concesionario responde igual que una que
--    no existe.
-- Renombrar, desactivar y eliminar siguen siendo de propietario y administración por las políticas de la tabla, que
-- no cambian. Por eso la función es `security definer`: gerencia y ventas no tienen política de `update`.
--
-- La columna `rnc` de `dealer_financial_entities` ya existe (`20261117170000_document_compliance_and_rules.sql`): esta
-- migración no agrega columnas.

create or replace function public.reactivate_financing_entity(p_entity_id uuid)
returns public.dealer_financial_entities
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dealer uuid := public.current_dealer_id();
  v_entity public.dealer_financial_entities;
begin
  if auth.uid() is null or v_dealer is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_role(array['owner', 'admin', 'manager', 'sales']) then
    raise exception 'Tu rol no puede reactivar financieras' using errcode = '42501';
  end if;

  select e.* into v_entity
  from public.dealer_financial_entities e
  where e.id = p_entity_id
    and e.dealer_id = v_dealer
    and e.kind = 'financing'
  for update;
  if not found then
    raise exception 'La financiera no existe en el catálogo de este concesionario' using errcode = 'P0002';
  end if;

  -- Ya activa (otra persona la reactivó antes): se devuelve tal cual, sin escribir.
  if v_entity.is_active then
    return v_entity;
  end if;

  update public.dealer_financial_entities e
  set is_active = true
  where e.id = v_entity.id
    and e.dealer_id = v_dealer
  returning e.* into v_entity;

  return v_entity;
end;
$$;

comment on function public.reactivate_financing_entity(uuid) is
  'Reactiva una financiera desactivada del concesionario de quien llama (propietario, administración, gerencia o ventas). Solo cambia is_active.';

revoke all on function public.reactivate_financing_entity(uuid) from public, anon, authenticated, service_role;
grant execute on function public.reactivate_financing_entity(uuid) to authenticated;
