-- Reglas de las reclamaciones post-venta (respuestas del negocio, 2026-11-18, sección F).
--  F1  se mantienen las cuatro categorías: garantía, servicio, documentación y otro.
--  F2  cada reclamación tiene responsable y fecha límite: el plazo máximo de respuesta es de 24 horas.
--  F3  hay prioridad (urgente, normal, baja); el caso urgente es una falla mecánica grave.
--  F4  se adjuntan fotos o documentos.
--  F5  aprueba o rechaza una garantía el "gerente general", que el negocio define como los usuarios con acceso total
--      a la plataforma: owner y admin.

alter table public.post_sale_claims
  add column priority text not null default 'normal' check (priority in ('urgent', 'normal', 'low')),
  add column assigned_to uuid references public.profiles (id) on delete set null,
  add column due_at timestamptz,
  add column first_response_at timestamptz,
  add constraint post_sale_claims_dealer_id_id_unique unique (dealer_id, id);

create index post_sale_claims_assigned_idx on public.post_sale_claims (assigned_to) where assigned_to is not null;
create index post_sale_claims_open_due_idx on public.post_sale_claims (dealer_id, due_at) where status = 'open';

grant update (priority, assigned_to) on public.post_sale_claims to authenticated;

create function public.enforce_post_sale_claim()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- El plazo lo fija la base: 24 horas desde el registro, sin importar lo que envíe el cliente.
    new.due_at := pg_catalog.clock_timestamp() + interval '24 hours';
    new.first_response_at := null;
    -- Las tareas del sistema (semillas, importaciones) no tienen sesión y quedan fuera de la obligación.
    if new.assigned_to is null and auth.uid() is not null then
      raise exception 'Asigna un responsable a la reclamación' using errcode = '23514';
    end if;
    if new.category = 'warranty' and new.status in ('approved', 'rejected')
      and not public.has_role(array['owner', 'admin']) then
      raise exception 'Solo el dueño o el administrador aprueban o rechazan una garantía' using errcode = '42501';
    end if;
  else
    if new.due_at is distinct from old.due_at or new.first_response_at is distinct from old.first_response_at then
      -- Solo el trigger escribe estas fechas.
      new.due_at := old.due_at;
      new.first_response_at := old.first_response_at;
    end if;
    if new.assigned_to is null and old.assigned_to is not null and auth.uid() is not null then
      raise exception 'Una reclamación no puede quedar sin responsable' using errcode = '23514';
    end if;
    if new.category = 'warranty' and new.status in ('approved', 'rejected') and new.status is distinct from old.status
      and auth.uid() is not null and coalesce(auth.role(), '') <> 'service_role'
      and not public.has_role(array['owner', 'admin']) then
      raise exception 'Solo el dueño o el administrador aprueban o rechazan una garantía' using errcode = '42501';
    end if;
    -- La primera respuesta es el primer cambio de estado después de "abierta".
    if old.status = 'open' and new.status <> 'open' and new.first_response_at is null then
      new.first_response_at := pg_catalog.clock_timestamp();
    end if;
  end if;

  if new.assigned_to is not null
    and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
    and not exists (
      select 1 from public.profiles p
      where p.id = new.assigned_to and p.dealer_id = new.dealer_id and p.is_active
        and p.role in ('owner', 'admin', 'manager', 'service')
    ) then
    raise exception 'El responsable debe ser un usuario activo de servicio o gerencia de este concesionario'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_post_sale_claim() from public, anon, authenticated, service_role;

create trigger post_sale_claims_enforce
  before insert or update on public.post_sale_claims
  for each row execute function public.enforce_post_sale_claim();

-- ---------------------------------------------------------------------------------------------
-- Adjuntos (fotos y documentos)
-- ---------------------------------------------------------------------------------------------
create table public.post_sale_claim_attachments (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  claim_id uuid not null,
  file_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 255),
  content_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  description text check (description is null or char_length(btrim(description)) between 1 and 300),
  uploaded_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint post_sale_claim_attachments_claim_fkey
    foreign key (dealer_id, claim_id) references public.post_sale_claims (dealer_id, id) on delete restrict
);
create index post_sale_claim_attachments_claim_idx on public.post_sale_claim_attachments (dealer_id, claim_id);

alter table public.post_sale_claim_attachments enable row level security;
revoke all on table public.post_sale_claim_attachments from public, anon, authenticated, service_role;
grant select on table public.post_sale_claim_attachments to authenticated;
grant insert (dealer_id, claim_id, file_path, file_name, content_type, size_bytes, description)
  on public.post_sale_claim_attachments to authenticated;
grant all on table public.post_sale_claim_attachments to service_role;

create policy post_sale_claim_attachments_select
  on public.post_sale_claim_attachments for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'service', 'sales']))
  );
create policy post_sale_claim_attachments_insert
  on public.post_sale_claim_attachments for insert to authenticated
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'service']))
    and uploaded_by = (select auth.uid())
  );

create function public.enforce_post_sale_claim_attachment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.post_sale_claims c where c.id = new.claim_id and c.dealer_id = new.dealer_id
  ) then
    raise exception 'La reclamación no existe para este concesionario' using errcode = '23503';
  end if;
  if new.file_path not like new.dealer_id::text || '/' || new.claim_id::text || '/%' then
    raise exception 'La ruta del archivo no corresponde a la reclamación' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_post_sale_claim_attachment() from public, anon, authenticated, service_role;

create trigger post_sale_claim_attachments_enforce
  before insert on public.post_sale_claim_attachments
  for each row execute function public.enforce_post_sale_claim_attachment();

-- Bucket privado; carpeta <dealer_id>/<claim_id>/archivo.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'claim-attachments', 'claim-attachments', false, 10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Tenant read claim-attachments"
on storage.objects for select to authenticated
using (
  bucket_id = 'claim-attachments'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'service', 'sales']))
);
create policy "Tenant insert claim-attachments"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'claim-attachments'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (select public.has_role(array['owner', 'admin', 'manager', 'service']))
);
