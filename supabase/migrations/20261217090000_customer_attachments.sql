-- Adjuntos por cliente (tarjeta «Conozca su Cliente», paso 3).
-- Los documentos de identidad y las autorizaciones se adjuntan una vez al cliente y sirven para todas sus
-- ventas. Viven en un bucket privado, en la carpeta <dealer_id>/<customer_id>/. Quedan fuera de este paso la
-- ficha KYC, el representante y el beneficiario final (dependen del formato fuente) y cualquier regla para
-- aceptar o detener una venta.

create table public.customer_attachments (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  customer_id uuid not null,
  kind text not null check (kind in ('identity', 'authorization', 'other')),
  file_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 255),
  content_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  description text check (description is null or char_length(btrim(description)) between 1 and 300),
  uploaded_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  -- Un cliente con documentos no se elimina en silencio: primero se retiran los documentos.
  constraint customer_attachments_customer_fkey
    foreign key (dealer_id, customer_id) references public.customers (dealer_id, id) on delete restrict
);
create index customer_attachments_customer_idx on public.customer_attachments (dealer_id, customer_id, created_at desc);

alter table public.customer_attachments enable row level security;
revoke all on table public.customer_attachments from public, anon, authenticated, service_role;
grant select, delete on table public.customer_attachments to authenticated;
grant insert (dealer_id, customer_id, kind, file_path, file_name, content_type, size_bytes, description)
  on public.customer_attachments to authenticated;
grant all on table public.customer_attachments to service_role;

-- Los documentos de identidad son datos personales: se leen y se adjuntan solo con los roles que editan
-- clientes (el rol de solo lectura y el de servicio no los ven). Retirar un documento queda para quien
-- administra el concesionario.
create policy customer_attachments_select
  on public.customer_attachments for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales', 'finance']))
  );
create policy customer_attachments_insert
  on public.customer_attachments for insert to authenticated
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales', 'finance']))
    and uploaded_by = (select auth.uid())
  );
create policy customer_attachments_delete
  on public.customer_attachments for delete to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager']))
  );

create function public.enforce_customer_attachment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.customers c where c.id = new.customer_id and c.dealer_id = new.dealer_id
  ) then
    raise exception 'El cliente no existe para este concesionario' using errcode = '23503';
  end if;
  if new.file_path not like new.dealer_id::text || '/' || new.customer_id::text || '/%' then
    raise exception 'La ruta del archivo no corresponde al cliente' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_customer_attachment() from public, anon, authenticated, service_role;

create trigger customer_attachments_enforce
  before insert on public.customer_attachments
  for each row execute function public.enforce_customer_attachment();

-- Bucket privado; carpeta <dealer_id>/<customer_id>/archivo. Retirar el archivo lo hace el servidor con la
-- clave de servicio, después de borrar la fila.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'customer-documents', 'customer-documents', false, 10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Tenant read customer-documents"
on storage.objects for select to authenticated
using (
  bucket_id = 'customer-documents'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (select public.has_role(array['owner', 'admin', 'manager', 'sales', 'finance']))
);
create policy "Tenant insert customer-documents"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'customer-documents'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (select public.has_role(array['owner', 'admin', 'manager', 'sales', 'finance']))
);
