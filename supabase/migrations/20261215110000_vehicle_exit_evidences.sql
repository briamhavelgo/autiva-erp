-- Conduces de salida · evidencias fotográficas de la salida y del regreso.
--
-- Un conduce puede guardar varias fotos a la salida y varias al regreso. Viven en una tabla hija
-- (`vehicle_exit_evidences`), aparte del conduce firmado (`vehicle_exits.signed_file_*`), que sigue
-- siendo un único archivo reemplazable. Los archivos se guardan en un bucket privado, en la carpeta
-- <dealer_id>/<conduce_id>/. Las evidencias son de solo agregar: no se editan ni se borran desde la app.
-- No se toca `vehicle_exits`, `vehicles.status` ni `vehicles.location`.

-- ----------------------------- tabla -----------------------------------
create table public.vehicle_exit_evidences (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  exit_id uuid not null references public.vehicle_exits (id) on delete cascade,
  phase text not null check (phase in ('out', 'return')),
  file_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 255),
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  note text check (note is null or char_length(btrim(note)) between 1 and 300),
  uploaded_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index vehicle_exit_evidences_exit_idx on public.vehicle_exit_evidences (dealer_id, exit_id, phase);

-- ----------------------------- permisos y RLS --------------------------
alter table public.vehicle_exit_evidences enable row level security;
revoke all on table public.vehicle_exit_evidences from public, anon, authenticated, service_role;
grant select on table public.vehicle_exit_evidences to authenticated;
grant insert (dealer_id, exit_id, phase, file_path, file_name, content_type, size_bytes, note)
  on public.vehicle_exit_evidences to authenticated;
grant all on table public.vehicle_exit_evidences to service_role;

-- Lectura: los mismos roles que leen los conduces. Alta: los que escriben conduces.
create policy vehicle_exit_evidences_select
  on public.vehicle_exit_evidences for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'sales', 'service', 'mechanic']))
  );
create policy vehicle_exit_evidences_insert
  on public.vehicle_exit_evidences for insert to authenticated
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
    and uploaded_by = (select auth.uid())
  );

-- ----------------------------- reglas de alta --------------------------
-- El conduce debe ser del mismo dealer y no estar anulado; las fotos de regreso solo cuando el
-- vehículo ya regresó; la ruta debe estar bajo <dealer_id>/<conduce_id>/; máximo 10 por fase.
-- Se bloquea la fila del conduce para que dos altas simultáneas no superen el máximo.
create function public.enforce_vehicle_exit_evidence()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_exit_dealer uuid;
  v_returned_at timestamptz;
  v_voided_at timestamptz;
begin
  select e.dealer_id, e.returned_at, e.voided_at
    into v_exit_dealer, v_returned_at, v_voided_at
  from public.vehicle_exits e
  where e.id = new.exit_id
  for update;
  if not found or v_exit_dealer <> new.dealer_id then
    raise exception 'El conduce no existe para este concesionario' using errcode = '23503';
  end if;
  if v_voided_at is not null then
    raise exception 'El conduce está anulado y no admite fotos' using errcode = '23514';
  end if;
  if new.phase = 'return' and v_returned_at is null then
    raise exception 'Las fotos de regreso se agregan cuando el vehículo ya regresó' using errcode = '23514';
  end if;
  if new.file_path not like new.dealer_id::text || '/' || new.exit_id::text || '/%' then
    raise exception 'La ruta del archivo no corresponde al conduce' using errcode = '23514';
  end if;
  if (
    select count(*) from public.vehicle_exit_evidences ev
    where ev.exit_id = new.exit_id and ev.phase = new.phase
  ) >= 10 then
    raise exception 'Un conduce admite máximo 10 fotos por salida o regreso' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_vehicle_exit_evidence() from public, anon, authenticated, service_role;

create trigger vehicle_exit_evidences_enforce
  before insert on public.vehicle_exit_evidences
  for each row execute function public.enforce_vehicle_exit_evidence();

-- ----------------------------- almacenamiento --------------------------
-- Bucket privado, solo imágenes, hasta 10 MB. Carpeta <dealer_id>/<conduce_id>/archivo.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'vehicle-exit-evidences', 'vehicle-exit-evidences', false, 10485760,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Tenant read vehicle-exit-evidences"
on storage.objects for select to authenticated
using (
  bucket_id = 'vehicle-exit-evidences'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'sales', 'service', 'mechanic']))
);

create policy "Tenant insert vehicle-exit-evidences"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'vehicle-exit-evidences'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
);
