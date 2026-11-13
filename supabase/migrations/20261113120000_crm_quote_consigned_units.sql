-- El CRM puede cotizar y traspasar al ERP una unidad consignada.
--
-- El precio de una unidad consignada es el pactado con el propietario
-- (consignments.list_price, en agreed_currency), no vehicles.list_price. Una unidad
-- consignada sin ese precio no se ofrece en el CRM. Una unidad con consignación
-- vigente ('in') es la única consignada que se puede cotizar.

create or replace function public.crm_vehicle_sale_price(p_dealer_id uuid, p_vehicle_id uuid)
returns table (sale_price numeric, sale_currency public.currency, is_consigned boolean)
language sql
stable
security definer
set search_path = ''
as $function$
  select v.list_price, v.list_currency, false
  from public.vehicles v
  where v.id = p_vehicle_id
    and v.dealer_id = p_dealer_id
    and v.status::text = 'available'
    and (auth.role() = 'service_role' or (select public.is_superadmin()) or p_dealer_id = (select public.current_dealer_id()))
  union all
  select c.list_price, c.agreed_currency, true
  from public.vehicles v
  join public.consignments c on c.vehicle_id = v.id and c.dealer_id = v.dealer_id
  where v.id = p_vehicle_id
    and v.dealer_id = p_dealer_id
    and v.status::text = 'consigned'
    and c.status::text = 'in'
    and c.list_price > 0
    and (auth.role() = 'service_role' or (select public.is_superadmin()) or p_dealer_id = (select public.current_dealer_id()))
  limit 1;
$function$;

revoke all on function public.crm_vehicle_sale_price(uuid, uuid) from public, anon;
grant execute on function public.crm_vehicle_sale_price(uuid, uuid) to authenticated, service_role;

create or replace view public.crm_available_vehicles
with (security_invoker = true)
as
select
  v.id,
  v.dealer_id,
  v.stock_no,
  v.vin,
  v.make,
  v.model,
  v.year,
  v.color,
  v.mileage,
  v.engine,
  v.transmission,
  p.sale_price::numeric(14,2) as list_price,
  p.sale_currency as list_currency,
  v.location,
  v.description,
  v.photos,
  p.is_consigned
from public.vehicles v
cross join lateral public.crm_vehicle_sale_price(v.dealer_id, v.id) p
where v.status::text in ('available', 'consigned')
  and (
    (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
    or (select public.is_superadmin())
  )
  and (select public.has_crm_access());

revoke all on public.crm_available_vehicles from public, anon, authenticated;
grant select on public.crm_available_vehicles to authenticated;

drop policy if exists lead_vehicle_quotes_insert_crm on public.lead_vehicle_quotes;
create policy lead_vehicle_quotes_insert_crm
  on public.lead_vehicle_quotes for insert to authenticated
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
    and created_by = (select auth.uid())
    and status = 'draft'
    and exists (
      select 1 from public.leads l
      where l.id = lead_vehicle_quotes.lead_id
        and l.dealer_id = lead_vehicle_quotes.dealer_id
        and l.archived_at is null
    )
    and exists (
      select 1 from public.vehicles v
      where v.id = lead_vehicle_quotes.vehicle_id
        and v.dealer_id = lead_vehicle_quotes.dealer_id
        and v.status::text in ('available', 'consigned')
    )
  );

create or replace function public.enforce_lead_vehicle_quote()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v record;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' or new.created_by is distinct from auth.uid() then
      raise exception 'New quotes must be created as drafts by the current user'
        using errcode = '42501';
    end if;

    -- El precio y la moneda salen de la fuente vigente: el vehículo, o la consignación si es consignado.
    select
      veh.id, veh.dealer_id, veh.status, p.sale_price as list_price, p.sale_currency as list_currency,
      veh.stock_no, veh.vin, veh.make, veh.model, veh.year, veh.color, veh.mileage, veh.engine,
      veh.transmission, veh.location, veh.description, veh.photos
    into v
    from public.vehicles veh
    cross join lateral public.crm_vehicle_sale_price(veh.dealer_id, veh.id) p
    where veh.id = new.vehicle_id
      and veh.dealer_id = new.dealer_id;
    if not found or v.list_price is null or v.list_price <= 0 then
      raise exception 'Quotes require an available vehicle with a positive list price'
        using errcode = '23514';
    end if;

    if not exists (
      select 1 from public.leads l
      where l.id = new.lead_id
        and l.dealer_id = new.dealer_id
        and l.archived_at is null
    ) then
      raise exception 'Quotes require an active lead in the same dealer'
        using errcode = '23514';
    end if;

    if new.price is distinct from v.list_price or new.currency is distinct from v.list_currency
      or new.vehicle_snapshot is distinct from pg_catalog.jsonb_build_object(
        'stock_no', v.stock_no,
        'vin', v.vin,
        'make', v.make,
        'model', v.model,
        'year', v.year,
        'color', v.color,
        'mileage', v.mileage,
        'engine', v.engine,
        'transmission', v.transmission,
        'location', v.location,
        'description', v.description,
        'photos', pg_catalog.to_jsonb(v.photos)
      ) then
      raise exception 'Quote vehicle and price snapshot must match current commercial inventory'
        using errcode = '23514';
    end if;

    if new.valid_until < (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date then
      raise exception 'Quote validity date cannot be in the past'
        using errcode = '23514';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id
    or new.dealer_id is distinct from old.dealer_id
    or new.lead_id is distinct from old.lead_id
    or new.vehicle_id is distinct from old.vehicle_id
    or new.vehicle_snapshot is distinct from old.vehicle_snapshot
    or new.price is distinct from old.price
    or new.currency is distinct from old.currency
    or new.conditions is distinct from old.conditions
    or new.valid_until is distinct from old.valid_until
    or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at then
    raise exception 'Quote snapshot fields are immutable'
      using errcode = '42501';
  end if;

  if new.status is not distinct from old.status
    or not (
      (old.status = 'draft' and new.status = 'sent')
      or (old.status = 'sent' and new.status in ('accepted', 'rejected'))
    ) then
    raise exception 'Invalid quote status transition'
      using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.leads l
    where l.id = old.lead_id
      and l.dealer_id = old.dealer_id
      and l.archived_at is null
  ) then
    raise exception 'Quotes for archived or missing leads cannot change status'
      using errcode = '23514';
  end if;

  if new.status = 'sent'
    and old.valid_until < (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date then
    raise exception 'Expired quotes cannot be sent'
      using errcode = '23514';
  end if;

  if new.status = 'accepted' then
    if old.valid_until < (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date then
      raise exception 'Expired quotes cannot be accepted'
        using errcode = '23514';
    end if;
    if not exists (
      select 1
      from public.vehicles candidate
      cross join lateral public.crm_vehicle_sale_price(candidate.dealer_id, candidate.id) p
      where candidate.id = old.vehicle_id
        and candidate.dealer_id = old.dealer_id
    ) then
      raise exception 'Quotes for unavailable vehicles cannot be accepted'
        using errcode = '23514';
    end if;
  end if;

  new.updated_at := pg_catalog.clock_timestamp();
  return new;
end;
$$;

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
