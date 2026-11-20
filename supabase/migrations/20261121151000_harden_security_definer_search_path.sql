-- Re-crea las definiciones vigentes con resoluci?n segura de nombres.

create or replace function public.current_dealer_id()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_dealer_id uuid;
begin
  select p.dealer_id
    into v_dealer_id
  from public.profiles p
  join public.dealers d on d.id = p.dealer_id
  where p.id = auth.uid()
    and p.is_active
    and d.status <> 'suspended';
  return v_dealer_id;
end;
$$;

create or replace function public.is_superadmin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'superadmin')::boolean, false);
$$;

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
    payment_condition, payment_method, bank_origin_destination, notes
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
    v_order.notes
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
