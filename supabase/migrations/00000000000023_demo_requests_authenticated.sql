-- Permitir que usuarios autenticados envíen solicitudes desde la landing.
-- La acción server-side valida el payload antes de insertar.
create policy demo_requests_insert_authenticated on public.demo_requests
  for insert to authenticated with check (true);
