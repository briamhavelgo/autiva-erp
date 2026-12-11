-- Conduces de salida · Fase 4: evidencia del conduce firmado.
-- El conduce firmado (PDF o foto) se guarda en un bucket privado, en la carpeta
-- <dealer_id>/<conduce_id>/, y se enlaza al conduce con tres columnas. «Firmado» es un dato
-- aparte del estado (abierto / atrasado / devuelto / anulado): un conduce puede estar firmado
-- y seguir abierto, o devuelto sin que se haya subido la firma.

alter table public.vehicle_exits
  add column if not exists signed_file_path text,
  add column if not exists signed_file_name text,
  add column if not exists signed_at timestamptz,
  add column if not exists signed_by uuid references public.profiles (id) on delete set null;

alter table public.vehicle_exits
  add constraint vehicle_exits_signed_all_or_none
    check (
      (signed_file_path is null) = (signed_at is null)
      and (signed_file_path is null) = (signed_file_name is null)
    );

-- ----------------------------- almacenamiento ---------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'conduce-signed', 'conduce-signed', false, 10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Lectura: los mismos roles que ven el módulo de inventario. Escritura: los que lo editan.
-- Borrar el archivo reemplazado lo hace el servidor con la clave de servicio.
create policy "Tenant read conduce-signed"
on storage.objects for select to authenticated
using (
  bucket_id = 'conduce-signed'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'sales', 'service', 'mechanic']))
);

create policy "Tenant insert conduce-signed"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'conduce-signed'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
);
