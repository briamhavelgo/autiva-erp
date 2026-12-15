-- D3 · Tasa de cambio: tasa, fecha y fuente guardadas en la orden y en la factura.
--
-- Qué hace:
--   1. sale_orders: agrega exchange_rate_date (fecha a la que corresponde la tasa) y exchange_rate_source
--      (banco_central = propuesta traída del BCRD y confirmada por el usuario; vehiculo = heredada de la tasa
--      del vehículo/importación; manual = escrita por el usuario). La tasa sigue en sale_orders.exchange_rate.
--   2. invoices: agrega exchange_rate, exchange_rate_date y exchange_rate_source. La factura copia los tres
--      valores de la orden DENTRO de emit_invoice_transaction, en el mismo INSERT; nunca se actualiza aparte.
--      Un trigger impide cambiar esas tres columnas después de emitida, incluso al rol de servicio.
--   3. create_sale_order_with_initial_payment_unlocked guarda fecha y fuente al crear la orden (la función
--      pública create_sale_order_with_initial_payment y las variantes con cargos/prospecto la envuelven y
--      pasan p_order tal cual, por eso solo cambia esta).
--   4. emit_invoice_transaction valida fecha y fuente antes de emitir y las copia a la factura.
--
-- Decisión de la pregunta 25 (pendiente del contador): la tasa es la que confirma el usuario, con su fuente y
-- su fecha, y se fija al facturar.
--
-- Solo aplica a ventas en USD. En ventas en DOP la orden puede conservar una tasa distinta de 1 (CIF del
-- vehículo importado); esa tasa no convierte la factura, así que la factura queda con las tres columnas nulas
-- y la orden no guarda fecha ni fuente. Separar la tasa de venta de la del costo CIF queda para después.
--
-- Filas históricas: las columnas nuevas son nulas y NO se rellenan (no se inventa fecha ni fuente).
--   * Facturas antiguas: quedan con exchange_rate, fecha y fuente nulas; la interfaz muestra la tasa de la
--     orden como referencia y avisa de que no consta fecha ni fuente.
--   * Órdenes abiertas (borrador/confirmada) en USD sin fecha/fuente: la emisión se RECHAZA con un mensaje
--     claro hasta que el usuario registre la fecha y la fuente en el detalle de la orden. Se elige rechazar
--     y no completar con la fecha de emisión y la fuente "manual" porque eso afirmaría un dato que nadie
--     confirmó.

alter table public.sale_orders
  add column if not exists exchange_rate_date date,
  add column if not exists exchange_rate_source text;

alter table public.sale_orders
  add constraint sale_orders_exchange_rate_source_check
    check (exchange_rate_source is null or exchange_rate_source in ('banco_central', 'vehiculo', 'manual')),
  add constraint sale_orders_exchange_rate_meta_pair_check
    check ((exchange_rate_date is null) = (exchange_rate_source is null)),
  add constraint sale_orders_exchange_rate_meta_rate_check
    check (exchange_rate_source is null or coalesce(exchange_rate, 0) > 0);

comment on column public.sale_orders.exchange_rate_date is
  'Fecha a la que corresponde la tasa de cambio de la orden (la efectiva del Banco Central o la indicada por el usuario). Nula en órdenes anteriores o en ventas en DOP.';
comment on column public.sale_orders.exchange_rate_source is
  'Origen de la tasa: banco_central (propuesta del BCRD confirmada), vehiculo (heredada de la tasa del vehículo) o manual. Nula en órdenes anteriores o en ventas en DOP.';

alter table public.invoices
  add column if not exists exchange_rate numeric(18, 6),
  add column if not exists exchange_rate_date date,
  add column if not exists exchange_rate_source text;

alter table public.invoices
  add constraint invoices_exchange_rate_snapshot_check
    check (
      (exchange_rate is null and exchange_rate_date is null and exchange_rate_source is null)
      or (
        coalesce(exchange_rate, 0) > 0
        and exchange_rate_date is not null
        and exchange_rate_source is not null
        and exchange_rate_source in ('banco_central', 'vehiculo', 'manual')
      )
    );

comment on column public.invoices.exchange_rate is
  'Tasa USD->DOP de la orden congelada al emitir la factura. Nula en facturas en DOP y en facturas anteriores a esta columna.';
comment on column public.invoices.exchange_rate_date is
  'Fecha a la que corresponde la tasa congelada en la factura.';
comment on column public.invoices.exchange_rate_source is
  'Origen de la tasa congelada: banco_central, vehiculo o manual.';

-- La tasa, su fecha y su fuente no cambian después de emitida la factura (ni para el rol de servicio:
-- protect_issued_invoice solo cubre a los usuarios del tenant).
create or replace function public.protect_invoice_exchange_rate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.exchange_rate is distinct from old.exchange_rate
     or new.exchange_rate_date is distinct from old.exchange_rate_date
     or new.exchange_rate_source is distinct from old.exchange_rate_source then
    raise exception 'La tasa de cambio, su fecha y su fuente no se pueden modificar en una factura emitida.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.protect_invoice_exchange_rate() from public, anon, authenticated;

drop trigger if exists invoices_exchange_rate_immutable on public.invoices;
create trigger invoices_exchange_rate_immutable
  before update of exchange_rate, exchange_rate_date, exchange_rate_source on public.invoices
  for each row execute function public.protect_invoice_exchange_rate();

-- Creación de la orden: parte de la definición vigente de 20261117120000_sale_financing_legs.sql (la
-- 20261204215427 solo la renombró a _unlocked y le puso un envoltorio con candado). Único cambio: guarda
-- exchange_rate_date y exchange_rate_source de p_order cuando la venta es en USD.
create or replace function public.create_sale_order_with_initial_payment_unlocked(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_order jsonb,
  p_payment_id uuid,
  p_payment_method text,
  p_cash_box_id uuid,
  p_bank_account_id uuid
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
  v_customer_name text;
  v_vehicle public.vehicles%rowtype;
  v_cash_box public.cash_boxes%rowtype;
  v_bank_account public.bank_accounts%rowtype;
  v_currency public.currency;
  v_sale_type text;
  v_total numeric(14, 2);
  v_down_payment numeric(14, 2);
  v_trade_in_amount numeric(14, 2);
  v_financed_amount numeric(14, 2);
  v_dealer_financed_amount numeric(14, 2);
  v_payment_date date;
  v_order_no text;
  v_initial_payment_note text;
  v_trade_in jsonb;
  v_trade_in_result jsonb;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server sales flow may create sale orders' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or jsonb_typeof(p_order) <> 'object' then
    raise exception 'Invalid sale order details' using errcode = '22023';
  end if;
  if not exists (
    select 1
    from public.profiles p
    where p.id = p_actor_id
      and p.dealer_id = p_dealer_id
      and p.is_active
      and p.role::text in ('owner', 'admin', 'manager', 'sales')
  ) then
    raise exception 'El usuario no puede crear ventas para este concesionario' using errcode = '42501';
  end if;

  v_customer_id := nullif(p_order->>'customer_id', '')::uuid;
  v_vehicle_id := nullif(p_order->>'vehicle_id', '')::uuid;
  v_currency := nullif(p_order->>'sale_currency', '')::public.currency;
  v_sale_type := nullif(p_order->>'sale_type', '');
  v_total := round(nullif(p_order->>'total', '')::numeric, 2);
  v_down_payment := round(coalesce(nullif(p_order->>'down_payment', '')::numeric, 0), 2);
  v_trade_in_amount := round(coalesce(nullif(p_order->>'trade_in_amount', '')::numeric, 0), 2);
  v_financed_amount := round(coalesce(nullif(p_order->>'financed_amount', '')::numeric, 0), 2);
  v_dealer_financed_amount := round(coalesce(nullif(p_order->>'dealer_financed_amount', '')::numeric, 0), 2);
  v_payment_date := coalesce(nullif(p_order->>'sale_date', '')::date, current_date);
  v_order_no := nullif(p_order->>'order_no', '');
  v_trade_in := p_order->'trade_in';

  if v_customer_id is null or v_vehicle_id is null or v_currency is null
    or v_sale_type not in ('cash', 'financed') or v_order_no is null
    or v_total is null or v_total <= 0 or v_down_payment < 0
    or v_trade_in_amount < 0 or v_financed_amount < 0 or v_dealer_financed_amount < 0
    or v_trade_in_amount > v_total
    or (v_sale_type = 'cash' and v_financed_amount <> 0)
    or (v_sale_type = 'financed' and v_dealer_financed_amount > v_financed_amount)
    or abs(v_down_payment + v_trade_in_amount + v_financed_amount - v_total) > 0.005
  then
    raise exception 'La orden tiene un desglose de pago inválido' using errcode = '22023';
  end if;

  if v_trade_in_amount > 0 and (v_trade_in is null or jsonb_typeof(v_trade_in) <> 'object') then
    raise exception 'Falta el detalle de la unidad recibida en permuta' using errcode = '22023';
  end if;
  if v_trade_in_amount = 0 and v_trade_in is not null and v_trade_in <> 'null'::jsonb then
    raise exception 'La permuta debe tener un monto aplicado mayor que cero' using errcode = '22023';
  end if;

  select c.full_name into v_customer_name
  from public.customers c
  where c.id = v_customer_id and c.dealer_id = p_dealer_id
  for share;
  if not found then
    raise exception 'El cliente no existe para este concesionario' using errcode = 'P0002';
  end if;

  select * into v_vehicle
  from public.vehicles v
  where v.id = v_vehicle_id and v.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'El vehículo no está disponible para venta' using errcode = '23514';
  end if;
  if v_vehicle.status::text = 'consigned' then
    perform 1
    from public.consignments c
    where c.dealer_id = p_dealer_id
      and c.vehicle_id = v_vehicle_id
      and c.status::text = 'in'
    for update;
    if not found then
      raise exception 'El vehículo consignado no tiene una consignación vigente' using errcode = '23514';
    end if;
  elsif v_vehicle.status::text not in ('available', 'in_stock', 'reserved') then
    raise exception 'El vehículo no está disponible para venta' using errcode = '23514';
  end if;
  if exists (
    select 1
    from public.sale_orders o
    where o.dealer_id = p_dealer_id
      and o.vehicle_id = v_vehicle_id
      and o.status::text in ('draft', 'confirmed')
  ) then
    raise exception 'El vehículo ya tiene una orden de venta abierta' using errcode = '23514';
  end if;

  if v_down_payment > 0 then
    if p_payment_id is null or p_payment_method not in ('cash', 'transfer', 'card', 'check') then
      raise exception 'Selecciona la forma de cobro de la cuota inicial' using errcode = '22023';
    end if;
    if p_payment_method = 'cash' then
      if p_cash_box_id is null or p_bank_account_id is not null then
        raise exception 'Selecciona una caja para recibir el efectivo' using errcode = '22023';
      end if;
      select * into v_cash_box
      from public.cash_boxes c
      where c.id = p_cash_box_id and c.dealer_id = p_dealer_id
      for update;
      if not found or not v_cash_box.is_active or v_cash_box.open_at is null or v_cash_box.closed_at is not null then
        raise exception 'La caja seleccionada no está abierta para este concesionario' using errcode = '23514';
      end if;
      if v_cash_box.currency <> v_currency then
        raise exception 'La moneda de la caja no coincide con la venta' using errcode = '23514';
      end if;
    else
      if p_bank_account_id is null or p_cash_box_id is not null then
        raise exception 'Selecciona una cuenta bancaria para recibir el pago' using errcode = '22023';
      end if;
      select * into v_bank_account
      from public.bank_accounts b
      where b.id = p_bank_account_id and b.dealer_id = p_dealer_id
      for update;
      if not found or not v_bank_account.is_active then
        raise exception 'La cuenta bancaria no está activa para este concesionario' using errcode = '23514';
      end if;
      if v_bank_account.currency <> v_currency then
        raise exception 'La moneda de la cuenta no coincide con la venta' using errcode = '23514';
      end if;
    end if;
  elsif p_payment_id is not null or p_payment_method is not null or p_cash_box_id is not null or p_bank_account_id is not null then
    raise exception 'No se debe registrar un cobro cuando la cuota inicial es cero' using errcode = '22023';
  end if;

  insert into public.sale_orders (
    dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency,
    subtotal, itbis, total, down_payment, trade_in_amount, financed_amount, dealer_financed_amount,
    dealer_term_months, dealer_interest_rate, term_months, interest_rate,
    placa_amount, marbete_amount, co2_amount, exchange_rate, financing_institution,
    financing_institution_id, origin_bank_id, salesperson_id, sale_date, sale_type,
    due_date, payment_method, bank_origin_destination, notes, ncf_type,
    exchange_rate_date, exchange_rate_source
  ) values (
    p_dealer_id, v_order_no, v_customer_id, v_vehicle_id, 'draft'::public.order_status,
    nullif(p_order->>'sale_price', '')::numeric, v_currency,
    coalesce(nullif(p_order->>'subtotal', '')::numeric, 0),
    coalesce(nullif(p_order->>'itbis', '')::numeric, 0), v_total, v_down_payment, v_trade_in_amount,
    v_financed_amount,
    v_dealer_financed_amount,
    coalesce(nullif(p_order->>'dealer_term_months', '')::integer, 0),
    coalesce(nullif(p_order->>'dealer_interest_rate', '')::numeric, 0),
    coalesce(nullif(p_order->>'term_months', '')::integer, 0),
    coalesce(nullif(p_order->>'interest_rate', '')::numeric, 0),
    coalesce(nullif(p_order->>'placa_amount', '')::numeric, 0),
    coalesce(nullif(p_order->>'marbete_amount', '')::numeric, 0),
    coalesce(nullif(p_order->>'co2_amount', '')::numeric, 0),
    nullif(p_order->>'exchange_rate', '')::numeric,
    nullif(p_order->>'financing_institution', ''),
    nullif(p_order->>'financing_institution_id', '')::uuid,
    nullif(p_order->>'origin_bank_id', '')::uuid,
    nullif(p_order->>'salesperson_id', '')::uuid, v_payment_date, v_sale_type,
    nullif(p_order->>'due_date', '')::date,
    nullif(p_order->>'payment_method', ''),
    nullif(p_order->>'bank_origin_destination', ''),
    nullif(p_order->>'notes', ''),
    nullif(p_order->>'ncf_type', '')::public.ncf_type,
    -- La fecha y la fuente de la tasa solo se guardan en ventas en USD.
    case when v_currency = 'USD' then nullif(p_order->>'exchange_rate_date', '')::date end,
    case when v_currency = 'USD' then nullif(p_order->>'exchange_rate_source', '') end
  ) returning id into v_order_id;

  if p_order ? 'financing_legs' then
    perform public.internal_set_sale_order_financing_legs(p_dealer_id, v_order_id, p_order->'financing_legs');
  end if;

  update public.vehicles
  set status = 'reserved'
  where id = v_vehicle_id and dealer_id = p_dealer_id;

  if v_down_payment > 0 then
    v_initial_payment_note := 'Cuota inicial de la orden ' || v_order_no;
    insert into public.payments (
      id, dealer_id, sale_order_id, amount, currency, method, date, note,
      bank_account_id, created_by
    ) values (
      p_payment_id, p_dealer_id, v_order_id, v_down_payment, v_currency,
      p_payment_method, v_payment_date, v_initial_payment_note,
      p_bank_account_id, p_actor_id
    );

    insert into public.transactions (
      dealer_id, sale_order_id, cash_box_id, bank_account_id, type, amount,
      currency, counterparty, category, note, date, created_by
    ) values (
      p_dealer_id, v_order_id, p_cash_box_id, p_bank_account_id, 'income',
      v_down_payment, v_currency, v_customer_name, 'Ventas', v_initial_payment_note,
      v_payment_date, p_actor_id
    );
  end if;

  if v_trade_in_amount > 0 then
    v_trade_in_result := public.internal_record_sale_trade_in(p_dealer_id, p_actor_id, v_order_id, v_trade_in);
    if abs((v_trade_in_result->>'applied_amount')::numeric - v_trade_in_amount) > 0.01 then
      raise exception 'El valor aplicado de la permuta no coincide con el monto de la orden' using errcode = '22023';
    end if;
  end if;

  return v_order_id;
end;
$function$;

-- CREATE OR REPLACE conserva los privilegios; se repiten por claridad: la función interna no se llama
-- desde fuera, solo desde el envoltorio create_sale_order_with_initial_payment.
revoke all on function public.create_sale_order_with_initial_payment_unlocked(uuid, uuid, jsonb, uuid, text, uuid, uuid)
  from public, anon, authenticated, service_role;

-- Emisión: parte de la definición vigente de 20261121151000_harden_security_definer_search_path.sql
-- (search_path vacío, tramos de financiamiento, permuta, consignación). Cambios: valida fecha y fuente de
-- la tasa en ventas en USD y copia tasa, fecha y fuente a la factura en el mismo INSERT.
create or replace function public.emit_invoice_transaction(
  p_order_id uuid,
  p_dealer_id uuid,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ncf text;
  v_invoice_id uuid;
  v_invoice_no text;
  v_order record;
  v_dealer record;
  v_customer record;
  v_trade_in public.sale_trade_ins%rowtype;
  v_has_trade_in boolean := false;
  v_salesperson text;
  v_issuer jsonb;
  v_customer_snapshot jsonb;
  v_line jsonb;
  v_subtotal numeric := 0;
  v_itbis numeric := 0;
  v_total numeric := 0;
  v_qty numeric;
  v_unit_price numeric;
  v_amount numeric;
  v_line_itbis numeric;
  v_itbis_rate numeric;
  v_is_exempt boolean;
  v_receivable_id uuid;
  v_dealer_receivable_id uuid;
  v_amort jsonb;
  v_dealer_amort jsonb;
  v_has_legs boolean;
  v_leg record;
  v_leg_payload jsonb;
  v_leg_receivable_id uuid;
  v_leg_amort jsonb;
  v_ncf_type text;
  v_ecf_enabled boolean := false;
  v_ecf_type text;
  v_doc_type text;
  v_doc_enc text;
  v_doc_hash text;
  v_due_date date;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden';
  end if;

  select * into v_order
  from public.sale_orders
  where id = p_order_id and dealer_id = p_dealer_id
  for update;

  if not found or v_order.status not in ('draft', 'confirmed') then
    raise exception 'Orden inválida o ya facturada.';
  end if;

  if coalesce(v_order.trade_in_amount, 0) < 0 then
    raise exception 'El monto de permuta de la orden es inválido.';
  end if;

  if (
    coalesce(v_order.trade_in_amount, 0) > 0
    or coalesce(v_order.down_payment, 0) > 0
    or coalesce(v_order.financed_amount, 0) > 0
  ) and abs(
    coalesce(v_order.down_payment, 0)
    + coalesce(v_order.trade_in_amount, 0)
    + coalesce(v_order.financed_amount, 0)
    - coalesce(v_order.total, 0)
  ) > 0.01 then
    raise exception 'El reparto de inicial, permuta y financiamiento no coincide con el total de la orden.';
  end if;

  select * into v_trade_in
  from public.sale_trade_ins
  where dealer_id = p_dealer_id
    and sale_order_id = p_order_id
    and status = 'active'
  for update;
  v_has_trade_in := found;

  if coalesce(v_order.trade_in_amount, 0) > 0 then
    if not v_has_trade_in or abs(v_trade_in.applied_amount - v_order.trade_in_amount) > 0.01 then
      raise exception 'La permuta aplicada no coincide con el vínculo activo de la orden.';
    end if;
    if v_trade_in.vehicle_id = v_order.vehicle_id then
      raise exception 'El vehículo recibido en permuta no puede ser el mismo vehículo vendido.';
    end if;
  elsif v_has_trade_in then
    raise exception 'Existe una permuta activa sin monto aplicado en la orden.';
  end if;

  if coalesce(v_order.dealer_financed_amount, 0) < 0
     or coalesce(v_order.dealer_financed_amount, 0) > coalesce(v_order.financed_amount, 0) then
    raise exception 'El financiamiento directo no puede superar el monto financiado.';
  end if;

  if v_order.sale_currency = 'USD' and coalesce(v_order.exchange_rate, 0) <= 0 then
    raise exception 'ERROR_TASA_CAMBIO_FALTANTE';
  end if;

  -- Una venta en USD solo se factura con la tasa, su fecha y su fuente registradas en la orden.
  -- Las órdenes abiertas anteriores a esta regla no tienen fecha ni fuente: se rechazan con un mensaje
  -- claro (no se inventan datos) y se completan desde el detalle de la orden.
  if v_order.sale_currency = 'USD'
     and (v_order.exchange_rate_date is null or v_order.exchange_rate_source is null) then
    raise exception 'La tasa de cambio de la orden no tiene fecha ni fuente registradas. Regístralas en el detalle de la orden antes de emitir la factura.';
  end if;

  select name, legal_name, issuer_document_type, issuer_document, address, phone, email,
         ecf_enabled, ecf_cert_enc, ecf_cert_pass_enc
    into v_dealer
  from public.dealers
  where id = p_dealer_id;

  if not found
     or nullif(btrim(v_dealer.name), '') is null
     or nullif(btrim(v_dealer.legal_name), '') is null
     or nullif(btrim(v_dealer.issuer_document), '') is null
     or v_dealer.issuer_document_type not in ('rnc', 'cedula')
     or nullif(btrim(v_dealer.address), '') is null
     or nullif(btrim(v_dealer.phone), '') is null
     or nullif(btrim(v_dealer.email), '') is null then
    raise exception 'Completa los datos fiscales del emisor antes de emitir facturas.';
  end if;

  v_ecf_enabled := coalesce(v_dealer.ecf_enabled, false);

  if v_ecf_enabled
     and (v_dealer.ecf_cert_enc is null or v_dealer.ecf_cert_pass_enc is null) then
    raise exception 'ERROR_CERTIFICADO_ECF_FALTANTE';
  end if;

  v_issuer := jsonb_build_object(
    'name', v_dealer.name,
    'legal_name', v_dealer.legal_name,
    'document_type', v_dealer.issuer_document_type,
    'document', v_dealer.issuer_document,
    'address', v_dealer.address,
    'phone', v_dealer.phone,
    'email', v_dealer.email
  );

  select * into v_customer
  from public.customers
  where id = v_order.customer_id and dealer_id = p_dealer_id;

  if not found then
    raise exception 'Cliente no encontrado.';
  end if;

  v_ncf_type := coalesce(p_payload->>'ncf_type', 'B01');
  if v_ncf_type not in ('B01', 'B02') then
    raise exception 'Tipo NCF no soportado: %', v_ncf_type;
  end if;

  if v_customer.is_company and v_customer.rnc_enc is not null then
    v_doc_type := 'rnc';
    v_doc_enc := v_customer.rnc_enc;
    v_doc_hash := v_customer.rnc_hash;
  elsif v_customer.cedula_enc is not null then
    v_doc_type := 'cedula';
    v_doc_enc := v_customer.cedula_enc;
    v_doc_hash := v_customer.cedula_hash;
  elsif v_customer.rnc_enc is not null then
    v_doc_type := 'rnc';
    v_doc_enc := v_customer.rnc_enc;
    v_doc_hash := v_customer.rnc_hash;
  end if;

  if v_ncf_type = 'B01' and (v_doc_type is distinct from 'rnc') then
    raise exception 'Una Factura de Crédito Fiscal requiere el RNC del cliente.';
  end if;

  if v_order.sale_type = 'financed' and v_order.due_date is null then
    raise exception 'La fecha límite de pago es obligatoria para ventas a crédito.';
  end if;

  if v_order.sale_type = 'financed'
     and v_doc_type is null then
    raise exception 'El cliente debe tener una cédula o RNC válido para esta factura.';
  end if;

  if (coalesce(v_order.placa_amount, 0) + coalesce(v_order.marbete_amount, 0) + coalesce(v_order.co2_amount, 0)) > 0
     and v_doc_type is null then
    raise exception 'El cliente debe tener una cédula o RNC válido cuando existen tasas regulatorias.';
  end if;

  v_customer_snapshot := jsonb_build_object(
    'full_name', v_customer.full_name,
    'document_type', v_doc_type,
    'document_enc', v_doc_enc,
    'document_hash', v_doc_hash,
    'address', v_customer.address,
    'phone', v_customer.phone
  );

  select full_name into v_salesperson
  from public.profiles
  where id = v_order.salesperson_id;

  if jsonb_array_length(coalesce(p_payload->'lines', '[]'::jsonb)) = 0 then
    raise exception 'La factura debe tener al menos una línea.';
  end if;

  for v_line in select * from jsonb_array_elements(p_payload->'lines')
  loop
    v_qty := coalesce((v_line->>'qty')::numeric, 0);
    v_unit_price := coalesce((v_line->>'unit_price')::numeric, 0);
    v_amount := coalesce((v_line->>'amount')::numeric, 0);
    v_line_itbis := coalesce((v_line->>'itbis')::numeric, 0);
    v_itbis_rate := coalesce((v_line->>'itbis_rate')::numeric, 0);
    v_is_exempt := coalesce((v_line->>'is_exempt')::boolean, false);

    if v_qty <= 0 or v_unit_price < 0 or v_amount < 0 or v_line_itbis < 0 then
      raise exception 'Línea de factura inválida.';
    end if;
    if abs(v_amount - (v_qty * v_unit_price)) > 0.01 then
      raise exception 'El importe de una línea no coincide con cantidad por precio.';
    end if;
    if v_is_exempt and (v_line_itbis <> 0 or v_itbis_rate <> 0) then
      raise exception 'Una línea exenta no puede tener ITBIS.';
    end if;
    if not v_is_exempt and v_line_itbis > 0 and v_itbis_rate <= 0 then
      raise exception 'La tasa ITBIS es requerida para líneas gravadas.';
    end if;

    v_subtotal := v_subtotal + v_amount;
    v_itbis := v_itbis + v_line_itbis;
  end loop;
  v_total := v_subtotal + v_itbis;

  if v_ecf_enabled then
    v_ecf_type := case when v_ncf_type = 'B01' then 'E31' else 'E32' end;
    v_ncf := public.next_encf(p_dealer_id, v_ecf_type);
  else
    select * into v_ncf from public.next_ncf(p_dealer_id, v_ncf_type::public.ncf_type);
  end if;

  v_invoice_no := 'INV-' || substring(v_order.order_no from 4);
  v_due_date := coalesce(v_order.due_date, v_order.sale_date, current_date);

  insert into public.invoices (
    dealer_id, branch_id, invoice_no, order_id, ncf_type, ncf, customer_id,
    customer_name, customer_id_hash, subtotal, itbis, total, currency,
    due_date, issuer_snapshot, customer_snapshot, salesperson_name,
    payment_condition, payment_method, bank_origin_destination, notes,
    exchange_rate, exchange_rate_date, exchange_rate_source
  ) values (
    p_dealer_id, v_order.branch_id, v_invoice_no, p_order_id, v_ncf_type::public.ncf_type,
    v_ncf, v_order.customer_id, v_customer.full_name,
    case when v_doc_type = 'rnc' then v_doc_hash else null end,
    v_subtotal, v_itbis, v_total, v_order.sale_currency, v_due_date,
    v_issuer, v_customer_snapshot, v_salesperson,
    case when v_order.sale_type = 'financed' then 'credit' else 'cash' end,
    coalesce(
      v_order.payment_method,
      case
        when v_order.sale_type = 'financed' then 'financiamiento'
        when coalesce(v_order.down_payment, 0) = 0 and coalesce(v_order.trade_in_amount, 0) > 0 then 'permuta'
        else 'efectivo'
      end
    ),
    v_order.bank_origin_destination,
    v_order.notes,
    -- La factura congela la tasa de la orden en el mismo INSERT (solo ventas en USD).
    case when v_order.sale_currency = 'USD' then v_order.exchange_rate end,
    case when v_order.sale_currency = 'USD' then v_order.exchange_rate_date end,
    case when v_order.sale_currency = 'USD' then v_order.exchange_rate_source end
  ) returning id into v_invoice_id;

  for v_line in select * from jsonb_array_elements(p_payload->'lines')
  loop
    insert into public.invoice_lines (
      dealer_id, invoice_id, description, qty, unit_price, amount, itbis, itbis_rate, is_exempt
    ) values (
      p_dealer_id, v_invoice_id, v_line->>'description',
      coalesce((v_line->>'qty')::numeric, 1),
      coalesce((v_line->>'unit_price')::numeric, 0),
      coalesce((v_line->>'amount')::numeric, 0),
      coalesce((v_line->>'itbis')::numeric, 0),
      coalesce((v_line->>'itbis_rate')::numeric, 0),
      coalesce((v_line->>'is_exempt')::boolean, false)
    );
  end loop;

  if v_ecf_enabled then
    insert into public.ecf_transmissions (dealer_id, invoice_id, encf, status)
    values (p_dealer_id, v_invoice_id, v_ncf, 'pending');
  end if;

  update public.sale_orders set status = 'invoiced', contract_id = null where id = p_order_id;
  if v_order.vehicle_id is not null then
    update public.vehicles set status = 'sold' where id = v_order.vehicle_id;
    update public.consignments
    set status = 'sold'
    where dealer_id = p_dealer_id
      and vehicle_id = v_order.vehicle_id
      and status = 'in';
  end if;

  if v_has_trade_in then
    update public.vehicles
    set status = 'available'::public.vehicle_status
    where id = v_trade_in.vehicle_id
      and dealer_id = p_dealer_id
      and status = 'in_stock'::public.vehicle_status;
  end if;

  select exists (
    select 1 from public.sale_order_financing_legs l
    where l.dealer_id = p_dealer_id and l.sale_order_id = p_order_id
  ) into v_has_legs;

  if v_has_legs then
    for v_leg in
      select l.* from public.sale_order_financing_legs l
      where l.dealer_id = p_dealer_id and l.sale_order_id = p_order_id
      order by l.position
    loop
      if v_leg.term_months <= 0 then
        continue;
      end if;

      select e.value into v_leg_payload
      from jsonb_array_elements(coalesce(p_payload->'financing_legs', '[]'::jsonb)) as e(value)
      where e.value->>'leg_id' = v_leg.id::text;
      if v_leg_payload is null then
        raise exception 'Falta el calendario del tramo de financiamiento %', v_leg.position;
      end if;
      if abs((v_leg_payload->>'principal')::numeric - (v_leg.principal + public.sale_leg_financed_charges(v_leg.id))) > 0.01 then
        raise exception 'El monto del tramo de financiamiento % no coincide con la orden.', v_leg.position;
      end if;

      insert into public.receivables (
        dealer_id, sale_order_id, customer_id, description, principal, interest, total,
        currency, term_months, start_date, next_due_date, financing_leg_id
      ) values (
        p_dealer_id, p_order_id, v_order.customer_id,
        v_leg_payload->>'description',
        (v_leg_payload->>'principal')::numeric,
        (v_leg_payload->>'interest')::numeric,
        (v_leg_payload->>'total')::numeric,
        v_order.sale_currency, (v_leg_payload->>'months')::integer,
        (v_leg_payload->>'start_date')::date,
        (v_leg_payload->>'next_due_date')::date,
        v_leg.id
      ) returning id into v_leg_receivable_id;

      for v_leg_amort in select * from jsonb_array_elements(coalesce(v_leg_payload->'amortizations', '[]'::jsonb))
      loop
        insert into public.amortizations (dealer_id, receivable_id, due_date, amount, currency, status)
        values (p_dealer_id, v_leg_receivable_id, (v_leg_amort->>'due_date')::date, (v_leg_amort->>'amount')::numeric, v_order.sale_currency, 'pending');
      end loop;
    end loop;
  end if;

  if not v_has_legs and (p_payload->>'has_financing')::boolean then
    insert into public.receivables (
      dealer_id, sale_order_id, customer_id, description, principal, interest, total,
      currency, term_months, start_date, next_due_date
    ) values (
      p_dealer_id, p_order_id, v_order.customer_id,
      p_payload->'financing'->>'description',
      (p_payload->'financing'->>'principal')::numeric,
      (p_payload->'financing'->>'interest')::numeric,
      (p_payload->'financing'->>'total')::numeric,
      v_order.sale_currency, (p_payload->'financing'->>'months')::integer,
      (p_payload->'financing'->>'start_date')::date,
      (p_payload->'financing'->>'next_due_date')::date
    ) returning id into v_receivable_id;

    for v_amort in select * from jsonb_array_elements(p_payload->'amortizations')
    loop
      insert into public.amortizations (dealer_id, receivable_id, due_date, amount, currency, status)
      values (p_dealer_id, v_receivable_id, (v_amort->>'due_date')::date, (v_amort->>'amount')::numeric, v_order.sale_currency, 'pending');
    end loop;
  end if;

  if not v_has_legs and coalesce((p_payload->>'has_dealer_financing')::boolean, false) then
    if coalesce(v_order.dealer_financed_amount, 0) <= 0 then
      raise exception 'El financiamiento directo no tiene monto.';
    end if;
    if coalesce(v_order.dealer_term_months, 0) <= 0 then
      raise exception 'El financiamiento directo requiere un plazo.';
    end if;
    if abs((p_payload->'dealer_financing'->>'principal')::numeric - v_order.dealer_financed_amount) > 0.01 then
      raise exception 'El monto del financiamiento directo no coincide con la orden.';
    end if;

    insert into public.receivables (
      dealer_id, sale_order_id, customer_id, description, principal, interest, total,
      currency, term_months, start_date, next_due_date
    ) values (
      p_dealer_id, p_order_id, v_order.customer_id,
      p_payload->'dealer_financing'->>'description',
      (p_payload->'dealer_financing'->>'principal')::numeric,
      (p_payload->'dealer_financing'->>'interest')::numeric,
      (p_payload->'dealer_financing'->>'total')::numeric,
      v_order.sale_currency, (p_payload->'dealer_financing'->>'months')::integer,
      (p_payload->'dealer_financing'->>'start_date')::date,
      (p_payload->'dealer_financing'->>'next_due_date')::date
    ) returning id into v_dealer_receivable_id;

    for v_dealer_amort in select * from jsonb_array_elements(p_payload->'dealer_amortizations')
    loop
      insert into public.amortizations (dealer_id, receivable_id, due_date, amount, currency, status)
      values (p_dealer_id, v_dealer_receivable_id, (v_dealer_amort->>'due_date')::date, (v_dealer_amort->>'amount')::numeric, v_order.sale_currency, 'pending');
    end loop;
  end if;

  if (p_payload->>'has_commission')::boolean then
    insert into public.commissions (dealer_id, sale_order_id, salesperson_id, rate, amount, currency, status)
    select p_dealer_id, p_order_id, v_order.salesperson_id,
      (p_payload->'commission'->>'rate')::numeric,
      (p_payload->'commission'->>'amount')::numeric,
      v_order.sale_currency, 'pending'
    where not exists (select 1 from public.commissions where sale_order_id = p_order_id);
  end if;

  return jsonb_build_object('invoice_id', v_invoice_id, 'ncf', v_ncf, 'ecf', v_ecf_enabled);
end;
$$;

revoke execute on function public.emit_invoice_transaction(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.emit_invoice_transaction(uuid, uuid, jsonb) to service_role;
