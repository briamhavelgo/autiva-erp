-- Cotización del CRM, paso 1: cargos estimados y forma de pago.
--
-- Contabilidad pidió que la cotización muestre los cargos (placa, marbete, traspaso, etc.) y la
-- forma de pago. Los cargos son ESTIMADOS: el PDF lo dice y no son exactos hasta que se confirme
-- la venta en el ERP. La cotización sigue sin emitir factura ni registrar dinero.
--
-- `charges` es un arreglo JSON de {concept, amount, currency}. Se valida con un CHECK y, como
-- el resto de la cotización, queda inmutable después de crearla.

create or replace function public.lead_quote_charges_valid(p_charges jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $function$
declare
  v_item jsonb;
  v_amount numeric;
begin
  if p_charges is null or pg_catalog.jsonb_typeof(p_charges) is distinct from 'array' then
    return false;
  end if;
  if pg_catalog.jsonb_array_length(p_charges) > 12 then
    return false;
  end if;

  for v_item in select e.value from pg_catalog.jsonb_array_elements(p_charges) as e loop
    if pg_catalog.jsonb_typeof(v_item) is distinct from 'object' then
      return false;
    end if;
    if exists (
      select 1 from pg_catalog.jsonb_object_keys(v_item) as k(key)
      where k.key not in ('concept', 'amount', 'currency')
    ) then
      return false;
    end if;
    if pg_catalog.jsonb_typeof(v_item -> 'concept') is distinct from 'string'
      or pg_catalog.char_length(pg_catalog.btrim(v_item ->> 'concept')) not between 1 and 80 then
      return false;
    end if;
    if pg_catalog.jsonb_typeof(v_item -> 'amount') is distinct from 'number' then
      return false;
    end if;
    v_amount := (v_item ->> 'amount')::numeric;
    if v_amount < 0 or v_amount > 999999999999.99 or v_amount <> pg_catalog.round(v_amount, 2) then
      return false;
    end if;
    if pg_catalog.jsonb_typeof(v_item -> 'currency') is distinct from 'string'
      or (v_item ->> 'currency') not in ('DOP', 'USD') then
      return false;
    end if;
  end loop;

  return true;
end;
$function$;

revoke all on function public.lead_quote_charges_valid(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.lead_quote_charges_valid(jsonb) to authenticated, service_role;

alter table public.lead_vehicle_quotes
  add column charges jsonb not null default '[]'::jsonb,
  add column payment_form text,
  add column payment_details text,
  add constraint lead_vehicle_quotes_charges_valid
    check (public.lead_quote_charges_valid(charges)),
  add constraint lead_vehicle_quotes_payment_form_check
    check (payment_form is null or payment_form in ('cash', 'financing')),
  add constraint lead_vehicle_quotes_payment_details_check
    check (payment_details is null or char_length(payment_details) <= 500);

grant insert (charges, payment_form, payment_details)
  on public.lead_vehicle_quotes to authenticated;

-- Todo lo que no sea el estado queda inmutable: así una columna nueva no se puede editar por
-- olvido. Solo cambia la lista de columnas comparadas; el resto de la función es el vigente
-- (20261113120000_crm_quote_consigned_units.sql).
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

  if (pg_catalog.to_jsonb(new) - 'status' - 'updated_at')
    is distinct from (pg_catalog.to_jsonb(old) - 'status' - 'updated_at') then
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
