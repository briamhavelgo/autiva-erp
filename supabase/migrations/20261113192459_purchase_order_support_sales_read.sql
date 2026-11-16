drop policy if exists purchase_order_support_documents_select
  on public.purchase_order_support_documents;

create policy purchase_order_support_documents_select
  on public.purchase_order_support_documents
  for select to authenticated
  using (
    (
      dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'sales', 'finance']))
    )
    or (select public.is_superadmin())
  );
