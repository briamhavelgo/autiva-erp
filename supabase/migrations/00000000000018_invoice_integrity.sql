-- 18_invoice_integrity.sql
-- Cierra la emisión a clientes públicos, persiste trazabilidad bancaria y
-- refuerza la tasa de cambio requerida para ventas en USD.

update public.invoices i
set bank_origin_destination = so.bank_origin_destination
from public.sale_orders so
where so.id = i.order_id
  and i.bank_origin_destination is null
  and so.bank_origin_destination is not null;

create or replace function public.next_ncf(p_dealer uuid, p_type public.ncf_type, p_branch uuid default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.ncf_sequences;
  code text;
begin
  if auth.role() <> 'service_role'
     and not public.is_superadmin()
     and p_dealer <> public.current_dealer_id() then
    raise exception 'forbidden';
  end if;

  select * into r from public.ncf_sequences
  where dealer_id = p_dealer and ncf_type = p_type and coalesce(branch_id, '00000000-0000-0000-0000-000000000000') = coalesce(p_branch, '00000000-0000-0000-0000-000000000000')
    and enabled
  for update;
  if r is null then raise exception 'no hay secuencia NCF habilitada para %', p_type; end if;
  r.current := r.current + 1;
  update public.ncf_sequences set current = r.current where id = r.id;
  code := coalesce(nullif(r.prefix, ''), p_type::text);
  return code || lpad(r.current::text, 8, '0');
end;
$$;

create or replace function public.emit_invoice_transaction(
  p_order_id uuid,
  p_dealer_id uuid,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ncf text;
  v_invoice_id uuid;
  v_invoice_no text;
  v_order record;
  v_dealer record;
  v_customer record;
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
  v_amort jsonb;
  v_ncf_type text;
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

  if v_order.sale_currency = 'USD' and coalesce(v_order.exchange_rate, 0) <= 0 then
    raise exception 'ERROR_TASA_CAMBIO_FALTANTE';
  end if;

  select name, legal_name, issuer_document_type, issuer_document, address, phone, email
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

  select * into v_ncf from public.next_ncf(p_dealer_id, v_ncf_type::public.ncf_type);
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
    coalesce(v_order.payment_method, case when v_order.sale_type = 'financed' then 'financiamiento' else 'efectivo' end),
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

  update public.sale_orders set status = 'invoiced', contract_id = null where id = p_order_id;
  if v_order.vehicle_id is not null then
    update public.vehicles set status = 'sold' where id = v_order.vehicle_id;
  end if;

  if (p_payload->>'has_financing')::boolean then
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

  if (p_payload->>'has_commission')::boolean then
    insert into public.commissions (dealer_id, sale_order_id, salesperson_id, rate, amount, currency, status)
    select p_dealer_id, p_order_id, v_order.salesperson_id,
      (p_payload->'commission'->>'rate')::numeric,
      (p_payload->'commission'->>'amount')::numeric,
      v_order.sale_currency, 'pending'
    where not exists (select 1 from public.commissions where sale_order_id = p_order_id);
  end if;

  return jsonb_build_object('invoice_id', v_invoice_id, 'ncf', v_ncf);
end;
$$;

revoke execute on function public.emit_invoice_transaction(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.emit_invoice_transaction(uuid, uuid, jsonb) to service_role;
