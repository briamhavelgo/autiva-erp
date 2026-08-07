-- =====================================================================
-- 07_admin_rpc.sql — Panel de administración (superadmin) para landing.
-- RPCs security definer: auth.users no es accesible por RLS, así que toda
-- mutación administrativa pasa por funciones con guard is_superadmin().
-- Cada RPC mutador inserta su fila de auditoría (dealer_id puede ser null
-- para acciones a nivel plataforma).
-- =====================================================================

-- Auditoría a nivel plataforma: el superadmin no tiene dealer propio.
alter table public.audit_logs alter column dealer_id drop not null;

-- Bloquea escalada de privilegios: solo superadmin cambia plan/estado de un
-- dealer (owner/admin podían usar la policy dealers_update para auto-activarse
-- el plan 'pro'). El trigger dispara también dentro de security definer porque
-- auth.jwt() refleja al usuario real.
create or replace function public.dealers_plan_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_superadmin()
     and (new.plan is distinct from old.plan or new.status is distinct from old.status) then
    raise exception 'solo el superadmin puede cambiar plan o estado';
  end if;
  return new;
end;
$$;

create trigger dealers_plan_guard
  before update on public.dealers
  for each row execute function public.dealers_plan_guard();

-- ----------------------------- listado -------------------------------
create or replace function public.admin_list_users()
returns table (
  id uuid,
  email text,
  full_name text,
  dealer_id uuid,
  dealer_name text,
  role public.user_role,
  is_active boolean,
  is_superadmin boolean,
  created_at timestamptz
)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_superadmin() then raise exception 'superadmin required'; end if;
  return query
    select
      u.id,
      u.email::text,
      coalesce(p.full_name, ''),
      p.dealer_id,
      d.name,
      coalesce(p.role, 'viewer'::public.user_role),
      coalesce(p.is_active, true),
      coalesce((u.raw_app_meta_data ->> 'superadmin')::boolean, false),
      u.created_at
    from auth.users u
    left join public.profiles p on p.id = u.id
    left join public.dealers d on d.id = p.dealer_id
    order by u.created_at desc;
end;
$$;

-- ----------------------------- usuarios ------------------------------
create or replace function public.admin_set_user_active(p_uid uuid, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_dealer uuid;
begin
  if not public.is_superadmin() then raise exception 'superadmin required'; end if;
  if p_uid = auth.uid() then raise exception 'no puedes desactivar tu propia cuenta'; end if;
  if not exists (select 1 from public.profiles where id = p_uid) then raise exception 'user not found'; end if;

  update public.profiles set is_active = p_active where id = p_uid;
  select dealer_id into v_dealer from public.profiles where id = p_uid;
  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (v_dealer, null, 'status_change', 'users', p_uid::text, jsonb_build_object('is_active', p_active));
end;
$$;

create or replace function public.admin_toggle_superadmin(p_uid uuid, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_meta jsonb;
  v_dealer uuid;
begin
  if not public.is_superadmin() then raise exception 'superadmin required'; end if;
  if p_uid = auth.uid() then raise exception 'no puedes cambiar tu propio acceso'; end if;
  if not exists (select 1 from auth.users where id = p_uid) then raise exception 'user not found'; end if;

  select raw_app_meta_data into v_meta from auth.users where id = p_uid;
  v_meta := jsonb_set(coalesce(v_meta, '{}'::jsonb), '{superadmin}', to_jsonb(p_active));
  update auth.users set raw_app_meta_data = v_meta, updated_at = now() where id = p_uid;

  select dealer_id into v_dealer from public.profiles where id = p_uid;
  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (v_dealer, null, 'status_change', 'users', p_uid::text, jsonb_build_object('superadmin', p_active));
end;
$$;

create or replace function public.admin_reset_password(p_uid uuid, p_password text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_dealer uuid;
begin
  if not public.is_superadmin() then raise exception 'superadmin required'; end if;
  if p_password is null or length(p_password) < 8 then raise exception 'password too short'; end if;
  if not exists (select 1 from auth.users where id = p_uid) then raise exception 'user not found'; end if;

  update auth.users
  set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
      updated_at = now()
  where id = p_uid;

  select dealer_id into v_dealer from public.profiles where id = p_uid;
  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (v_dealer, null, 'custom', 'users', p_uid::text, jsonb_build_object('password_reset', true));
end;
$$;

-- ----------------------------- dealers -------------------------------
create or replace function public.admin_update_dealer(
  p_dealer_id uuid,
  p_plan text default null,
  p_status text default null,
  p_name text default null
)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_old public.dealers%rowtype;
  v_plan text;
  v_status public.dealer_status;
  v_name text;
begin
  if not public.is_superadmin() then raise exception 'superadmin required'; end if;
  if p_plan is not null and p_plan not in ('starter', 'pro') then raise exception 'invalid plan'; end if;
  if p_status is not null and p_status not in ('trial', 'active', 'suspended') then raise exception 'invalid status'; end if;

  select * into v_old from public.dealers where id = p_dealer_id;
  if v_old is null then raise exception 'dealer not found'; end if;

  v_plan := coalesce(p_plan, v_old.plan);
  v_status := coalesce(p_status::public.dealer_status, v_old.status);
  v_name := coalesce(p_name, v_old.name);

  if v_plan = v_old.plan and v_status = v_old.status and v_name = v_old.name then
    return;
  end if;

  update public.dealers set plan = v_plan, status = v_status, name = v_name where id = p_dealer_id;

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (p_dealer_id, null, 'status_change', 'dealers', p_dealer_id::text,
    jsonb_build_object(
      'plan_old', v_old.plan, 'plan_new', v_plan,
      'status_old', v_old.status::text, 'status_new', v_status::text,
      'name_old', v_old.name, 'name_new', v_name));
end;
$$;

-- ----------------------------- demos --------------------------------
create or replace function public.admin_update_demo(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_superadmin() then raise exception 'superadmin required'; end if;
  if p_status not in ('new', 'contacted', 'converted', 'rejected') then raise exception 'invalid status'; end if;
  update public.demo_requests set status = p_status where id = p_id;
  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (null, null, 'status_change', 'demo_requests', p_id::text, jsonb_build_object('status', p_status));
end;
$$;

create or replace function public.admin_delete_demo(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_superadmin() then raise exception 'superadmin required'; end if;
  delete from public.demo_requests where id = p_id;
  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (null, null, 'delete', 'demo_requests', p_id::text, jsonb_build_object('deleted', true));
end;
$$;

grant execute on function public.admin_list_users() to authenticated;
grant execute on function public.admin_set_user_active(uuid, boolean) to authenticated;
grant execute on function public.admin_toggle_superadmin(uuid, boolean) to authenticated;
grant execute on function public.admin_reset_password(uuid, text) to authenticated;
grant execute on function public.admin_update_dealer(uuid, text, text, text) to authenticated;
grant execute on function public.admin_update_demo(uuid, text) to authenticated;
grant execute on function public.admin_delete_demo(uuid) to authenticated;
