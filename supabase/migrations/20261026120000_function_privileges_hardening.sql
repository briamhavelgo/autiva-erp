-- Endurecimiento de privilegios de funciones.
--
-- Supabase concede EXECUTE a PUBLIC (y por tanto a anon/authenticated) por
-- defecto en las funciones nuevas. Los RPCs de la app validan permisos dentro,
-- pero anon no necesita poder invocarlos. Los triggers tampoco deben ser
-- invocables vía PostgREST.

do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
  end loop;
end $$;

do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prorettype <> 'trigger'::regtype
      and has_function_privilege('anon', p.oid, 'EXECUTE')
  loop
    if r.proname in ('accept_dealer_invitation', 'get_invitation_details') then
      execute format('revoke execute on function %s from public', r.sig);
      execute format('grant execute on function %s to anon, authenticated, service_role', r.sig);
    elsif r.proname in ('pii_hash', 'pii_normalize') then
      execute format('revoke execute on function %s from public, anon, authenticated', r.sig);
    else
      execute format('revoke execute on function %s from public, anon', r.sig);
      execute format('grant execute on function %s to authenticated, service_role', r.sig);
    end if;
  end loop;
end $$;

-- search_path fijo para evitar resolución de objetos por roles externos.
alter function public.set_updated_at() set search_path = public, pg_temp;
alter function public.pii_normalize(text) set search_path = public, pg_temp;
alter function public.pii_hash(text) set search_path = public, extensions, pg_temp;
alter function public.reset_customer_document_verification() set search_path = public, pg_temp;
