-- =====================================================================
-- P1 storage privacy: separate public brand assets from private documents.
--
-- `documents` used to be public, so any URL exposed vehicle titles,
-- registration cards and other dealer files. It becomes private; logos move
-- to a dedicated public `brand-assets` bucket.
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'brand-assets',
  'brand-assets',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/jpg']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

update storage.buckets
set public = false,
    file_size_limit = 10485760,
    allowed_mime_types = array[
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/plain',
      'text/csv'
    ]
where id = 'documents';

drop policy if exists "Public read documents" on storage.objects;
drop policy if exists "Tenant insert documents" on storage.objects;
drop policy if exists "Tenant update documents" on storage.objects;
drop policy if exists "Tenant delete documents" on storage.objects;

create policy "Tenant read documents"
on storage.objects for select to authenticated
using (
  bucket_id = 'documents'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
);

create policy "Tenant insert documents"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'documents'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (
    (select public.has_role(array['owner', 'admin', 'manager']))
    or (select public.is_superadmin())
  )
);

create policy "Tenant update documents"
on storage.objects for update to authenticated
using (
  bucket_id = 'documents'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (
    (select public.has_role(array['owner', 'admin', 'manager']))
    or (select public.is_superadmin())
  )
)
with check (
  bucket_id = 'documents'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (
    (select public.has_role(array['owner', 'admin', 'manager']))
    or (select public.is_superadmin())
  )
);

create policy "Tenant delete documents"
on storage.objects for delete to authenticated
using (
  bucket_id = 'documents'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (
    (select public.has_role(array['owner', 'admin', 'manager']))
    or (select public.is_superadmin())
  )
);

drop policy if exists "Public read brand-assets" on storage.objects;
drop policy if exists "Tenant insert brand-assets" on storage.objects;
drop policy if exists "Tenant update brand-assets" on storage.objects;
drop policy if exists "Tenant delete brand-assets" on storage.objects;

create policy "Public read brand-assets"
on storage.objects for select
using (bucket_id = 'brand-assets');

create policy "Tenant insert brand-assets"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'brand-assets'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (
    (select public.has_role(array['owner', 'admin']))
    or (select public.is_superadmin())
  )
);

create policy "Tenant update brand-assets"
on storage.objects for update to authenticated
using (
  bucket_id = 'brand-assets'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (
    (select public.has_role(array['owner', 'admin']))
    or (select public.is_superadmin())
  )
)
with check (
  bucket_id = 'brand-assets'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (
    (select public.has_role(array['owner', 'admin']))
    or (select public.is_superadmin())
  )
);

create policy "Tenant delete brand-assets"
on storage.objects for delete to authenticated
using (
  bucket_id = 'brand-assets'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (
    (select public.has_role(array['owner', 'admin']))
    or (select public.is_superadmin())
  )
);

comment on table public.documents is
  'Dealer documents. file_path is a private storage path; read through the authenticated download route.';
