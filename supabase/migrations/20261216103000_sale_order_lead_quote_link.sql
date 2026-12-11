-- Cotización del CRM, paso 3: la venta guarda la cotización de la que salió.
--
-- sale_orders.lead_quote_id enlaza la orden con su cotización (mismo concesionario, por llave
-- compuesta) y una cotización origina como máximo una orden. Solo el flujo del servidor puede fijar
-- el enlace: la RPC de traspaso CRM -> ERP. Las ventas anteriores a esta migración quedan sin
-- enlace; no se infiere cuál cotización las originó.

alter table public.lead_vehicle_quotes
  add constraint lead_vehicle_quotes_dealer_id_id_key unique (dealer_id, id);

alter table public.sale_orders add column lead_quote_id uuid;
alter table public.sale_orders
  add constraint sale_orders_lead_quote_fkey
    foreign key (dealer_id, lead_quote_id)
    references public.lead_vehicle_quotes (dealer_id, id) on delete restrict;
create unique index sale_orders_lead_quote_key
  on public.sale_orders (lead_quote_id)
  where lead_quote_id is not null;

create function public.guard_sale_order_lead_quote()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' then
    if new.lead_quote_id is null then
      return new;
    end if;
  elsif new.lead_quote_id is not distinct from old.lead_quote_id then
    return new;
  elsif old.lead_quote_id is not null then
    raise exception 'El enlace de la venta con su cotización no se puede cambiar'
      using errcode = '42501';
  end if;

  if auth.role() is distinct from 'service_role' then
    raise exception 'Solo el flujo del servidor puede enlazar una venta con su cotización'
      using errcode = '42501';
  end if;
  if new.lead_id is null or not exists (
    select 1 from public.lead_vehicle_quotes q
    where q.id = new.lead_quote_id
      and q.dealer_id = new.dealer_id
      and q.lead_id = new.lead_id
  ) then
    raise exception 'La cotización no pertenece al prospecto de la venta'
      using errcode = '23514';
  end if;
  return new;
end;
$function$;

revoke all on function public.guard_sale_order_lead_quote()
  from public, anon, authenticated, service_role;

create trigger sale_orders_guard_lead_quote
  before insert or update of lead_quote_id on public.sale_orders
  for each row execute function public.guard_sale_order_lead_quote();

-- Misma RPC vigente (20261113120000_crm_quote_consigned_units.sql); solo cambia el UPDATE final.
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
    select p.sale_price, p.sale_currency into v_live_list_price, v_live_list_currency
    from public.crm_vehicle_sale_price(p_dealer_id, v_vehicle_id) p;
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
  -- Con el vehículo bloqueado se toma el precio vigente (propio o de la consignación).
  v_live_list_price := null;
  v_live_list_currency := null;
  select p.sale_price, p.sale_currency into v_live_list_price, v_live_list_currency
  from public.crm_vehicle_sale_price(p_dealer_id, v_vehicle_id) p;
  if not found or v_vehicle.id is null then
    raise exception 'El vehículo de la cotización ya no está disponible' using errcode = '23514';
  end if;
  if v_quote.valid_until < (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date then
    raise exception 'La cotización ha vencido' using errcode = '23514';
  end if;
  if v_quote.vehicle_id is distinct from v_vehicle.id
    or v_quote.price is distinct from v_live_list_price
    or v_quote.currency is distinct from v_live_list_currency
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

  -- La venta guarda de qué cotización salió (el vehículo y el precio ya se validaron arriba).
  update public.sale_orders
  set lead_id = p_lead_id,
      lead_quote_id = v_quote.id
  where id = v_order_id
    and dealer_id = p_dealer_id
    and lead_id is null
    and lead_quote_id is null;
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
