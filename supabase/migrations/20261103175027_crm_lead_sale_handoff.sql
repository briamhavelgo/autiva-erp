create or replace function public.create_sale_order_with_initial_payment_from_lead(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_order jsonb,
  p_payment_id uuid,
  p_payment_method text,
  p_cash_box_id uuid,
  p_bank_account_id uuid,
  p_lead_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server sales flow may create sale orders from leads' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_lead_id is null or not exists (
    select 1
    from public.leads l
    where l.id = p_lead_id
      and l.dealer_id = p_dealer_id
      and l.archived_at is null
  ) then
    raise exception 'El prospecto no existe para este concesionario' using errcode = '42501';
  end if;

  v_order_id := public.create_sale_order_with_initial_payment(
    p_dealer_id,
    p_actor_id,
    p_order,
    p_payment_id,
    p_payment_method,
    p_cash_box_id,
    p_bank_account_id
  );

  update public.sale_orders
  set lead_id = p_lead_id
  where id = v_order_id
    and dealer_id = p_dealer_id
    and lead_id is null;
  if not found then
    raise exception 'No se pudo vincular la orden al prospecto' using errcode = '23514';
  end if;

  return v_order_id;
end;
$function$;

revoke all on function public.create_sale_order_with_initial_payment_from_lead(uuid, uuid, jsonb, uuid, text, uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.create_sale_order_with_initial_payment_from_lead(uuid, uuid, jsonb, uuid, text, uuid, uuid, uuid)
  to service_role;
