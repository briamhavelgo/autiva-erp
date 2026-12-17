-- Private storage bucket and table for finance transaction attachments
-- Covers standard movements, checks, transfers, bank charges, and bank credits

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'finance-attachments',
  'finance-attachments',
  false,
  10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.transaction_attachments (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers(id) on delete cascade,
  transaction_id uuid not null,
  file_path text not null unique,
  file_name text not null check (btrim(file_name) = file_name and length(file_name) between 1 and 255),
  content_type text not null check (content_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  description text check (description is null or (btrim(description) = description and length(description) between 1 and 300)),
  uploaded_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint transaction_attachments_tx_fkey
    foreign key (dealer_id, transaction_id)
    references public.transactions (dealer_id, id)
    on delete restrict
);

create index if not exists transaction_attachments_tx_idx
  on public.transaction_attachments (dealer_id, transaction_id, created_at desc);

alter table public.transaction_attachments enable row level security;

drop policy if exists transaction_attachments_select on public.transaction_attachments;
create policy transaction_attachments_select on public.transaction_attachments
  for select to authenticated
  using (
    (
      dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'finance']))
    )
    or (select public.is_superadmin())
  );

drop policy if exists transaction_attachments_insert on public.transaction_attachments;
create policy transaction_attachments_insert on public.transaction_attachments
  for insert to authenticated
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))
  );

drop policy if exists transaction_attachments_delete on public.transaction_attachments;
create policy transaction_attachments_delete on public.transaction_attachments
  for delete to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))
  );

revoke all on public.transaction_attachments from public, anon, authenticated;
grant select, delete on public.transaction_attachments to authenticated;
grant insert (dealer_id, transaction_id, file_path, file_name, content_type, size_bytes, description)
  on public.transaction_attachments to authenticated;
grant all on public.transaction_attachments to service_role;

create or replace function public.enforce_transaction_attachment()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if not exists (
    select 1
      from public.transactions t
     where t.id = new.transaction_id
       and t.dealer_id = new.dealer_id
  ) then
    raise exception 'El movimiento o documento no pertenece a este dealer.';
  end if;

  if new.file_path not like (new.dealer_id::text || '/' || new.transaction_id::text || '/%') then
    raise exception 'Ruta de archivo inválida para el adjunto.';
  end if;

  return new;
end;
$$;

drop trigger if exists transaction_attachments_enforce on public.transaction_attachments;
create trigger transaction_attachments_enforce
  before insert on public.transaction_attachments
  for each row
  execute function public.enforce_transaction_attachment();

-- Storage RLS policies for finance-attachments
drop policy if exists finance_attachments_storage_select on storage.objects;
create policy finance_attachments_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'finance-attachments'
    and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
    and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'finance']))
  );

drop policy if exists finance_attachments_storage_insert on storage.objects;
create policy finance_attachments_storage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'finance-attachments'
    and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
    and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))
  );
