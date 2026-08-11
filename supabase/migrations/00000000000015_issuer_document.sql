-- 15_issuer_document.sql
-- El emisor puede identificarse con RNC o cédula.

alter table public.dealers
  add column issuer_document_type text not null default 'rnc'
    check (issuer_document_type in ('rnc', 'cedula')),
  add column issuer_document text;

update public.dealers
set issuer_document = rnc
where issuer_document is null and rnc is not null;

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
  v_issuer jsonb;
  v_line jsonb;
  v_subtotal numeric := 0;
  v_itbis numeric := 0;
  v_total numeric := 0;
  v_receivable_id uuid;
  v_amort jsonb;
  v_ncf_type text;
begin
  if auth.uid() is null
     or (not public.is_superadmin() and p_dealer_id <> public.current_dealer_id()) then
    raise exception 'forbidden';
  end if;

  select * into v_order
  from public.sale_orders
  where id = p_order_id and dealer_id = p_dealer_id
  for update;

  if not found or v_order.status not in ('draft', 'confirmed') then
    raise exception 'Orden inválida o ya facturada.';
  end if;

  select name, legal_name, rnc, issuer_document_type, issuer_document, address, phone, email
    into v_dealer
  from public.dealers
  where id = p_dealer_id;

  if not found
     or nullif(btrim(v_dealer.name), '') is null
     or nullif(btrim(v_dealer.legal_name), '') is null
     or nullif(btrim(v_dealer.issuer_document), '') is null
     or v_dealer.issuer_document_type not in ('rnc', 'cedula')
     or (v_dealer.issuer_document_type = 'rnc' and length(regexp_replace(v_dealer.issuer_document, '\\D', '', 'g')) <> 9)
     or (v_dealer.issuer_document_type = 'cedula' and length(regexp_replace(v_dealer.issuer_document, '\\D', '', 'g')) <> 11)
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
    'rnc', case when v_dealer.issuer_document_type = 'rnc' then v_dealer.issuer_document else null end,
    'address', v_dealer.address,
    'phone', v_dealer.phone,
    'email', v_dealer.email
  );

  v_ncf_type := coalesce(p_payload->>'ncf_type', 'B01');
  if v_ncf_type not in ('B01', 'B02') then
    raise exception 'Tipo NCF no soportado: %', v_ncf_type;
  end if;

  for v_line in select * from jsonb_array_elements(coalesce(p_payload->'lines', '[]'::jsonb))
  loop
    v_subtotal := v_subtotal + coalesce((v_line->>'amount')::numeric, 0);
    v_itbis := v_itbis + coalesce((v_line->>'itbis')::numeric, 0);
  end loop;
  v_total := v_subtotal + v_itbis;

  select * into v_ncf from public.next_ncf(p_dealer_id, v_ncf_type::public.ncf_type);
  v_invoice_no := 'INV-' || substring(v_order.order_no from 4);

  insert into public.invoices (
    dealer_id, invoice_no, order_id, ncf_type, ncf, customer_id, customer_name,
    customer_id_hash, subtotal, itbis, total, currency, issuer_snapshot
  ) values (
    p_dealer_id, v_invoice_no, p_order_id, v_ncf_type::public.ncf_type, v_ncf,
    v_order.customer_id, coalesce(p_payload->>'customer_name', 'Consumidor Final'),
    p_payload->>'customer_id_hash', v_subtotal, v_itbis, v_total,
    v_order.sale_currency, v_issuer
  ) returning id into v_invoice_id;

  for v_line in select * from jsonb_array_elements(p_payload->'lines')
  loop
    insert into public.invoice_lines (dealer_id, invoice_id, description, qty, unit_price, amount, itbis)
    values (
      p_dealer_id, v_invoice_id, v_line->>'description',
      coalesce((v_line->>'qty')::numeric, 1),
      coalesce((v_line->>'unit_price')::numeric, 0),
      coalesce((v_line->>'amount')::numeric, 0),
      coalesce((v_line->>'itbis')::numeric, 0)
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
      values (
        p_dealer_id, v_receivable_id, (v_amort->>'due_date')::date,
        (v_amort->>'amount')::numeric, v_order.sale_currency, 'pending'
      );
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
