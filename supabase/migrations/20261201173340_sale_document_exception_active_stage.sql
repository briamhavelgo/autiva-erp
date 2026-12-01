create or replace function public.enforce_sale_document_exception_active_stage()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_status text;
  v_active_stage text;
begin
  select so.status into v_status
  from public.sale_orders so
  where so.id = new.sale_order_id and so.dealer_id = new.dealer_id
  for update;

  if not found then
    raise exception 'La orden no existe para este dealer.' using errcode = '42501';
  end if;

  v_active_stage := case v_status
    when 'draft' then 'before_confirm'
    when 'confirmed' then 'before_invoice'
    when 'invoiced' then 'before_delivery'
    when 'delivered' then 'post_delivery'
    else null
  end;
  if v_active_stage is distinct from new.stage then
    raise exception 'La excepción solo puede autorizarse para la etapa documental activa de la venta.' using errcode = '23514';
  end if;

  return new;
end;
$function$;

revoke all on function public.enforce_sale_document_exception_active_stage()
  from public, anon, authenticated, service_role;

create trigger sale_document_exception_active_stage
before insert or update of dealer_id, sale_order_id, stage
on public.sale_document_exceptions
for each row execute function public.enforce_sale_document_exception_active_stage();
