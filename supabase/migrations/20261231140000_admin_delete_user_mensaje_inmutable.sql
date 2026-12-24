-- admin_delete_user: mensaje claro también cuando el historial lo protege un trigger de inmutabilidad.
--
-- Al borrar un usuario, Postgres pone en NULL su autoría en las tablas con `on delete set null`. Si una de esas filas
-- está protegida (por ejemplo un componente de costo validado, `guard_validated_cost_component`), el UPDATE implícito lo
-- rechaza el trigger con `check_violation` o `raise_exception`, no con `foreign_key_violation`. El borrado ya se
-- bloqueaba, pero el superadmin veía un mensaje técnico («Un componente de costo validado es inmutable…»).
-- Ahora esos casos también responden «desactívalo en su lugar» y el error original queda en el detalle.

create or replace function public.admin_delete_user(p_uid uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target public.profiles%rowtype;
  v_email text;
  v_is_superadmin boolean;
  v_other_owners integer;
begin
  if not public.is_superadmin() then raise exception 'superadmin required'; end if;
  if p_uid = auth.uid() then raise exception 'no puedes eliminar tu propia cuenta'; end if;

  select * into v_target from public.profiles where id = p_uid for update;
  if v_target is null then raise exception 'user not found'; end if;

  select u.email, coalesce((u.raw_app_meta_data ->> 'superadmin')::boolean, false)
    into v_email, v_is_superadmin
  from auth.users u where u.id = p_uid;

  if v_is_superadmin then
    raise exception 'Quita primero el acceso de superadmin antes de eliminar al usuario';
  end if;

  if v_target.role = 'owner' and v_target.dealer_id is not null then
    select count(*) into v_other_owners
    from public.profiles
    where dealer_id = v_target.dealer_id and role = 'owner' and id <> p_uid;
    if v_other_owners = 0 then
      raise exception 'El dealer debe conservar al menos un owner';
    end if;
  end if;

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    v_target.dealer_id, auth.uid(), 'delete', 'users', p_uid::text,
    jsonb_build_object('email', v_email, 'full_name', v_target.full_name, 'role', v_target.role, 'was_active', v_target.is_active)
  );

  begin
    delete from auth.users where id = p_uid;
  exception when foreign_key_violation or check_violation or raise_exception then
    -- Solo envuelve el DELETE: las validaciones de arriba siguen mostrando su propio mensaje. Al relanzar se revierte
    -- también la fila de bitácora insertada arriba.
    raise exception 'El usuario tiene historial registrado y no se puede eliminar. Desactívalo en su lugar.'
      using detail = sqlerrm;
  end;
end;
$$;

revoke all on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;
