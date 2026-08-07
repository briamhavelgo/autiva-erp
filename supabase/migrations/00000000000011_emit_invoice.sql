-- 11_emit_invoice.sql
-- Transactional NCF generation and invoice emission

CREATE OR REPLACE FUNCTION public.emit_invoice_transaction(
  p_order_id uuid,
  p_dealer_id uuid,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_ncf text;
  v_invoice_id uuid;
  v_invoice_no text;
  v_order record;
  v_subtotal numeric;
  v_itbis numeric;
  v_total numeric;
  v_receivable_id uuid;
  v_amort jsonb;
BEGIN
  -- 1. Validar y bloquear la orden
  SELECT * INTO v_order FROM public.sale_orders WHERE id = p_order_id AND dealer_id = p_dealer_id FOR UPDATE;
  IF NOT FOUND OR v_order.status NOT IN ('draft', 'confirmed') THEN
    RAISE EXCEPTION 'Orden inválida o ya facturada.';
  END IF;

  v_subtotal := (p_payload->>'subtotal')::numeric;
  v_itbis := (p_payload->>'itbis')::numeric;
  v_total := (p_payload->>'total')::numeric;

  -- 2. Consumir NCF (bloquea internamente la secuencia)
  SELECT * INTO v_ncf FROM public.next_ncf(p_dealer_id, 'B01');

  -- 3. Crear Factura
  v_invoice_no := 'INV-' || substring(v_order.order_no from 4);
  
  INSERT INTO public.invoices (
    dealer_id, invoice_no, order_id, ncf_type, ncf, customer_id, customer_name, customer_id_hash, subtotal, itbis, total, currency
  ) VALUES (
    p_dealer_id, v_invoice_no, p_order_id, 'B01', v_ncf, v_order.customer_id, 
    p_payload->>'customer_name', 
    p_payload->>'customer_id_hash',
    v_subtotal, v_itbis, v_total, v_order.sale_currency
  ) RETURNING id INTO v_invoice_id;

  -- 4. Crear línea de factura
  INSERT INTO public.invoice_lines (dealer_id, invoice_id, description, qty, unit_price, amount, itbis)
  VALUES (
    p_dealer_id, v_invoice_id, 
    p_payload->>'line_description', 
    1, v_subtotal, v_subtotal, v_itbis
  );

  -- 5. Actualizar Orden y Vehículo
  UPDATE public.sale_orders SET status = 'invoiced', contract_id = NULL WHERE id = p_order_id;
  IF v_order.vehicle_id IS NOT NULL THEN
    UPDATE public.vehicles SET status = 'sold' WHERE id = v_order.vehicle_id;
  END IF;

  -- 6. Financiamiento (si aplica)
  IF (p_payload->>'has_financing')::boolean THEN
    INSERT INTO public.receivables (
      dealer_id, sale_order_id, customer_id, description, principal, interest, total, 
      currency, term_months, start_date, next_due_date
    ) VALUES (
      p_dealer_id, p_order_id, v_order.customer_id,
      p_payload->'financing'->>'description',
      (p_payload->'financing'->>'principal')::numeric,
      (p_payload->'financing'->>'interest')::numeric,
      (p_payload->'financing'->>'total')::numeric,
      v_order.sale_currency,
      (p_payload->'financing'->>'months')::integer,
      p_payload->'financing'->>'start_date',
      p_payload->'financing'->>'next_due_date'
    ) RETURNING id INTO v_receivable_id;

    -- Amortizaciones
    FOR v_amort IN SELECT * FROM jsonb_array_elements(p_payload->'amortizations')
    LOOP
      INSERT INTO public.amortizations (dealer_id, receivable_id, due_date, amount, currency, status)
      VALUES (
        p_dealer_id, v_receivable_id, 
        v_amort->>'due_date',
        (v_amort->>'amount')::numeric,
        v_order.sale_currency,
        'pending'
      );
    END LOOP;
  END IF;

  -- 7. Comisión (si aplica)
  IF (p_payload->>'has_commission')::boolean THEN
    INSERT INTO public.commissions (
      dealer_id, sale_order_id, salesperson_id, rate, amount, currency, status
    )
    SELECT 
      p_dealer_id, p_order_id, v_order.salesperson_id,
      (p_payload->'commission'->>'rate')::numeric,
      (p_payload->'commission'->>'amount')::numeric,
      v_order.sale_currency,
      'pending'
    WHERE NOT EXISTS (
      SELECT 1 FROM public.commissions WHERE sale_order_id = p_order_id
    );
  END IF;

  RETURN jsonb_build_object('invoice_id', v_invoice_id, 'ncf', v_ncf);
END;
$$;
