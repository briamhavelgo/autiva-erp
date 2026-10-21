-- Publica `notifications` para Supabase Realtime (Postgres Changes).
-- Con RLS activo, Realtime entrega cada fila solo a los usuarios que un
-- SELECT normal les devolvería; la policy owner-only ya existe.
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;
