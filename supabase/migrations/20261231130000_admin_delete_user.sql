-- Eliminar usuarios del sistema: solo el superadmin, y por una función admin_*.
--
-- Hasta ahora nadie podía borrar usuarios: `authenticated` no tiene DELETE sobre `profiles` y no existía una función
-- que borrara en `auth.users`. Esta función abre esa puerta únicamente al superadmin, con las mismas salvaguardas que
-- `admin_set_user_active`. Los dueños y administradores del dealer siguen sin poder borrar a nadie.
--
-- Un usuario con historial fiscal o financiero (autorizaciones e-CF, caja chica, solicitudes de pago, comisiones,
-- excepciones de documentos…) no se puede borrar: las claves foráneas lo impiden y se devuelve un mensaje que sugiere
-- desactivarlo. Para el resto, la bitácora conserva quién era (correo, nombre, rol) y quién lo eliminó.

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
  exception when foreign_key_violation then
    raise exception 'El usuario tiene historial registrado y no se puede eliminar. Desactívalo en su lugar.';
  end;
end;
$$;

revoke all on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;

-- Borrarse a sí mismo tampoco: solo el superadmin borra filas de `profiles`.
drop policy if exists profiles_delete on public.profiles;
create policy profiles_delete on public.profiles
  for delete to authenticated using (public.is_superadmin());
