alter table public.supplier_tax_documents enable row level security;
alter table public.supplier_tax_document_payments enable row level security;

revoke all on public.supplier_tax_documents, public.supplier_tax_document_payments from anon, authenticated;
grant select on public.supplier_tax_documents, public.supplier_tax_document_payments to authenticated;
grant all on public.supplier_tax_documents, public.supplier_tax_document_payments to service_role;

create policy supplier_tax_documents_select on public.supplier_tax_documents
  for select to authenticated
  using ((dealer_id = (select public.current_dealer_id()) and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))) or (select public.is_superadmin()));

create policy supplier_tax_document_payments_select on public.supplier_tax_document_payments
  for select to authenticated
  using ((dealer_id = (select public.current_dealer_id()) and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))) or (select public.is_superadmin()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('tax-documents', 'tax-documents', false, 10485760,
  array['application/pdf', 'application/xml', 'text/xml', 'image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy "Tenant read tax documents"
on storage.objects for select to authenticated
using (
  bucket_id = 'tax-documents'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))
);

create policy "Tenant upload tax documents"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'tax-documents'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))
);