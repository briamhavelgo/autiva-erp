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
  v_customer_id uuid;
  v_vehicle_id uuid;
  v_quote_id uuid;
  v_live_list_price numeric;
  v_live_list_currency public.currency;
  v_quote public.lead_vehicle_quotes%rowtype;
  v_vehicle public.vehicles%rowtype;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server sales flow may create sale orders from leads' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_lead_id is null or jsonb_typeof(p_order) is distinct from 'object' then
    raise exception 'Invalid CRM-to-ERP handoff details' using errcode = '22023';
  end if;

  v_customer_id := nullif(p_order->>'customer_id', '')::uuid;
  v_vehicle_id := nullif(p_order->>'vehicle_id', '')::uuid;
  v_quote_id := nullif(p_order->>'lead_quote_id', '')::uuid;
  if v_customer_id is null or v_vehicle_id is null then
    raise exception 'El prospecto, el cliente y el vehículo son requeridos' using errcode = '22023';
  end if;

  perform 1 from public.customers c
  where c.id = v_customer_id and c.dealer_id = p_dealer_id
  for share;
  if not found then
    raise exception 'El cliente no existe para este concesionario' using errcode = 'P0002';
  end if;

  perform 1 from public.leads l
  where l.id = p_lead_id and l.dealer_id = p_dealer_id and l.archived_at is null
  for share;
  if not found then
    raise exception 'El prospecto no existe para este concesionario' using errcode = '42501';
  end if;

  if v_quote_id is null then
    -- Preserve older ERP payloads without weakening live quote validation.
    select v.list_price, v.list_currency into v_live_list_price, v_live_list_currency
    from public.vehicles v
    where v.id = v_vehicle_id and v.dealer_id = p_dealer_id and v.status::text = 'available';
    if not found then
      raise exception 'El vehículo de la cotización ya no está disponible' using errcode = '23514';
    end if;

    select * into v_quote
    from public.lead_vehicle_quotes q
    where q.dealer_id = p_dealer_id
      and q.lead_id = p_lead_id
      and q.vehicle_id = v_vehicle_id
      and q.status = 'accepted'
      and q.valid_until >= (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date
      and q.price = v_live_list_price
      and q.currency = v_live_list_currency
      and q.currency = nullif(p_order->>'sale_currency', '')::public.currency
    order by q.created_at desc
    limit 1
    for update;
  else
    select * into v_quote
    from public.lead_vehicle_quotes q
    where q.id = v_quote_id and q.dealer_id = p_dealer_id and q.lead_id = p_lead_id
    for update;
  end if;
  if not found or v_quote.status <> 'accepted' then
    raise exception 'La cotización no está aceptada o vinculada al prospecto' using errcode = '23514';
  end if;

  select * into v_vehicle
  from public.vehicles v
  where v.id = v_vehicle_id and v.dealer_id = p_dealer_id
  for update;
  if not found or v_vehicle.status::text <> 'available' then
    raise exception 'El vehículo de la cotización ya no está disponible' using errcode = '23514';
  end if;
  if v_quote.valid_until < (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date then
    raise exception 'La cotización ha vencido' using errcode = '23514';
  end if;
  if v_quote.vehicle_id is distinct from v_vehicle.id
    or v_quote.price is distinct from v_vehicle.list_price
    or v_quote.currency is distinct from v_vehicle.list_currency
    or nullif(p_order->>'sale_currency', '')::public.currency is distinct from v_quote.currency then
    raise exception 'El precio o la moneda vigente cambió desde la cotización' using errcode = '23514';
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

create or replace function public.create_sale_order_with_initial_payment_from_lead_with_quote(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_order jsonb,
  p_payment_id uuid,
  p_payment_method text,
  p_cash_box_id uuid,
  p_bank_account_id uuid,
  p_lead_id uuid,
  p_quote_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server sales flow may create sale orders from leads' using errcode = '42501';
  end if;
  if p_quote_id is null or jsonb_typeof(p_order) is distinct from 'object' then
    raise exception 'La cotización es requerida para este traspaso' using errcode = '22023';
  end if;

  return public.create_sale_order_with_initial_payment_from_lead(
    p_dealer_id,
    p_actor_id,
    p_order || pg_catalog.jsonb_build_object('lead_quote_id', p_quote_id),
    p_payment_id,
    p_payment_method,
    p_cash_box_id,
    p_bank_account_id,
    p_lead_id
  );
end;
$function$;

revoke all on function public.create_sale_order_with_initial_payment_from_lead_with_quote(uuid, uuid, jsonb, uuid, text, uuid, uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.create_sale_order_with_initial_payment_from_lead_with_quote(uuid, uuid, jsonb, uuid, text, uuid, uuid, uuid, uuid)
  to service_role;
