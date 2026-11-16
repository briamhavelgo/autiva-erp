alter table public.documents
  add column sale_order_id uuid;

alter table public.documents
  add constraint documents_same_dealer_sale_order_fkey
  foreign key (dealer_id, sale_order_id)
  references public.sale_orders (dealer_id, id)
  on delete restrict;

create index documents_sale_order_idx
  on public.documents (dealer_id, sale_order_id);

create or replace function public.guard_sale_document_deletion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  -- The dealer-existence check keeps dealer cascades working.
  if old.sale_order_id is not null
    and exists (select 1 from public.dealers d where d.id = old.dealer_id)
  then
    raise exception 'Un documento de venta no se puede eliminar; registra una nueva versión.' using errcode = '23514';
  end if;
  return old;
end;
$function$;

create trigger documents_sale_evidence_immutable
before delete on public.documents
for each row execute function public.guard_sale_document_deletion();

revoke all on function public.guard_sale_document_deletion() from public, anon, authenticated;
