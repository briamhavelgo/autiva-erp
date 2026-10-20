create extension if not exists pgtap with schema extensions;

begin;
select plan(7);

select is(
  (select public from storage.buckets where id = 'documents'),
  false,
  'dealer documents are private'
);
select is(
  (select public from storage.buckets where id = 'brand-assets'),
  true,
  'brand assets are public'
);
select ok(
  (select allowed_mime_types from storage.buckets where id = 'documents') is not null,
  'documents have a MIME allowlist'
);
select is(
  (select file_size_limit from storage.buckets where id = 'documents'),
  10485760::bigint,
  'documents keep the 10 MB limit'
);
select ok(
  exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Tenant read documents'),
  'private documents have a tenant read policy'
);
select ok(
  not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Public read documents'),
  'the old public documents policy is gone'
);
select ok(
  exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Public read brand-assets'),
  'brand assets have a public read policy'
);

select * from finish();
rollback;
