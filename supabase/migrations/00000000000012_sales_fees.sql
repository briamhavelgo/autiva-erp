-- 12_sales_fees.sql
-- Facturación por líneas + tasas regulatorias DGII (Primera Placa, Marbete, CO2),
-- datos de entrada del cálculo automático (CIF/CO2 por vehículo) y tasa de cambio.
-- Una sola migración para todo el feature de facturación/tasas.

alter table public.vehicles
  add column cif_usd numeric(14,2),
  add column co2_g_km integer;

alter table public.sale_orders
  add column placa_amount numeric(14,2) not null default 0,
  add column marbete_amount numeric(14,2) not null default 0,
  add column co2_amount numeric(14,2) not null default 0,
  add column financing_institution text,
  add column exchange_rate numeric(10,4),
  add column sale_type text not null default 'financed' check (sale_type in ('cash','financed')),
  add column ncf_type public.ncf_type;

-- Facturación atómica con líneas múltiples: calcula totales sumando las líneas.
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
  v_line jsonb;
  v_subtotal numeric := 0;
  v_itbis numeric := 0;
  v_total numeric := 0;
  v_receivable_id uuid;
  v_amort jsonb;
  v_ncf_type text;
BEGIN
  -- 1. Validar y bloquear la orden
  SELECT * INTO v_order FROM public.sale_orders WHERE id = p_order_id AND dealer_id = p_dealer_id FOR UPDATE;
  IF NOT FOUND OR v_order.status NOT IN ('draft', 'confirmed') THEN
    RAISE EXCEPTION 'Orden inválida o ya facturada.';
  END IF;

  v_ncf_type := COALESCE(p_payload->>'ncf_type', 'B01');
  IF v_ncf_type NOT IN ('B01', 'B02') THEN
    RAISE EXCEPTION 'Tipo NCF no soportado: %', v_ncf_type;
  END IF;

  -- 2. Sumar líneas (fuente única de verdad)
  FOR v_line IN SELECT * FROM jsonb_array_elements(COALESCE(p_payload->'lines', '[]'::jsonb))
  LOOP
    v_subtotal := v_subtotal + COALESCE((v_line->>'amount')::numeric, 0);
    v_itbis := v_itbis + COALESCE((v_line->>'itbis')::numeric, 0);
  END LOOP;
  v_total := v_subtotal + v_itbis;

  -- 3. Consumir NCF (bloquea internamente la secuencia)
  SELECT * INTO v_ncf FROM public.next_ncf(p_dealer_id, v_ncf_type::public.ncf_type);

  -- 4. Crear Factura
  v_invoice_no := 'INV-' || substring(v_order.order_no from 4);

  INSERT INTO public.invoices (
    dealer_id, invoice_no, order_id, ncf_type, ncf, customer_id, customer_name, customer_id_hash, subtotal, itbis, total, currency
  ) VALUES (
    p_dealer_id, v_invoice_no, p_order_id, v_ncf_type::public.ncf_type, v_ncf, v_order.customer_id,
    p_payload->>'customer_name',
    p_payload->>'customer_id_hash',
    v_subtotal, v_itbis, v_total, v_order.sale_currency
  ) RETURNING id INTO v_invoice_id;

  -- 5. Crear líneas de factura
  FOR v_line IN SELECT * FROM jsonb_array_elements(p_payload->'lines')
  LOOP
    INSERT INTO public.invoice_lines (dealer_id, invoice_id, description, qty, unit_price, amount, itbis)
    VALUES (
      p_dealer_id, v_invoice_id,
      v_line->>'description',
      COALESCE((v_line->>'qty')::numeric, 1),
      COALESCE((v_line->>'unit_price')::numeric, 0),
      COALESCE((v_line->>'amount')::numeric, 0),
      COALESCE((v_line->>'itbis')::numeric, 0)
    );
  END LOOP;

  -- 6. Actualizar Orden y Vehículo
  UPDATE public.sale_orders SET status = 'invoiced', contract_id = NULL WHERE id = p_order_id;
  IF v_order.vehicle_id IS NOT NULL THEN
    UPDATE public.vehicles SET status = 'sold' WHERE id = v_order.vehicle_id;
  END IF;

  -- 7. Financiamiento (si aplica)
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
      (p_payload->'financing'->>'start_date')::date,
      (p_payload->'financing'->>'next_due_date')::date
    ) RETURNING id INTO v_receivable_id;

    -- Amortizaciones
    FOR v_amort IN SELECT * FROM jsonb_array_elements(p_payload->'amortizations')
    LOOP
      INSERT INTO public.amortizations (dealer_id, receivable_id, due_date, amount, currency, status)
      VALUES (
        p_dealer_id, v_receivable_id,
        (v_amort->>'due_date')::date,
        (v_amort->>'amount')::numeric,
        v_order.sale_currency,
        'pending'
      );
    END LOOP;
  END IF;

  -- 8. Comisión (si aplica)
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
