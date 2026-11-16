-- Contado: la factura debita caja/banco y no se duplica con el pago inicial.
-- Financiado: la factura debita CxC y el pago inicial acredita CxC.

create or replace function public.enqueue_invoice_accounting_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event uuid;
  v_cost numeric;
  v_sale_type text;
  v_settlement text := 'cash';
  v_payment_method text;
  v_event_type text;
  v_amounts jsonb;
begin
  select coalesce(o.sale_type::text, 'financed') into v_sale_type
  from public.sale_orders o
  where o.id = new.order_id and o.dealer_id = new.dealer_id;

  if v_sale_type = 'cash' then
    select p.method into v_payment_method
    from public.payments p
    where p.dealer_id = new.dealer_id and p.sale_order_id = new.order_id and p.record_status = 'active'
    order by p.created_at desc limit 1;
    v_settlement := case when v_payment_method in ('transfer', 'card', 'check') then 'bank' else 'cash' end;
    v_event_type := 'sale_cash';
    v_amounts := jsonb_build_object(
      v_settlement, new.total,
      'sales_revenue', greatest(new.total - new.itbis, 0),
      'tax_payable', new.itbis
    );
  else
    v_event_type := 'sale_credit';
    v_amounts := jsonb_build_object(
      'accounts_receivable', new.total,
      'sales_revenue', greatest(new.total - new.itbis, 0),
      'tax_payable', new.itbis
    );
  end if;

  v_event := public.enqueue_accounting_event(
    new.dealer_id, v_event_type, 'invoice_revenue', new.id, new.issue_date,
    'Factura ' || new.invoice_no, v_amounts, new.currency, 1,
    jsonb_build_object('invoice_no', new.invoice_no, 'ncf', new.ncf, 'sale_type', v_sale_type)
  );
  perform public.process_accounting_event(v_event);

  select cost_amount into v_cost
  from public.sale_profitability
  where dealer_id = new.dealer_id and invoice_id = new.id and sale_kind = 'own';

  if v_cost is not null and v_cost > 0 then
    v_event := public.enqueue_accounting_event(
      new.dealer_id, 'cost_of_sale', 'invoice_cost', new.id, new.issue_date,
      'Costo de venta ' || new.invoice_no,
      jsonb_build_object('cost_of_sales', v_cost, 'inventory', v_cost),
      new.currency, 1,
      jsonb_build_object('invoice_no', new.invoice_no)
    );
    perform public.process_accounting_event(v_event);
  end if;
  return new;
end;
$function$;

create or replace function public.enqueue_payment_accounting_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event uuid;
  v_settlement text;
  v_sale_type text;
begin
  if new.record_status <> 'active' then
    return new;
  end if;
  v_settlement := case when new.method in ('transfer', 'card', 'check') then 'bank' else 'cash' end;

  if new.receivable_id is not null then
    v_event := public.enqueue_accounting_event(
      new.dealer_id, 'customer_collection', 'payment_collection', new.id, new.date,
      'Cobro de cuenta por cobrar',
      jsonb_build_object(v_settlement, new.amount, 'accounts_receivable', new.amount),
      new.currency, 1,
      jsonb_build_object('receivable_id', new.receivable_id, 'method', new.method)
    );
    perform public.process_accounting_event(v_event);
  elsif new.sale_order_id is not null and new.payable_id is null then
    select coalesce(o.sale_type::text, 'financed') into v_sale_type
    from public.sale_orders o
    where o.id = new.sale_order_id and o.dealer_id = new.dealer_id;
    if v_sale_type = 'financed' then
      v_event := public.enqueue_accounting_event(
        new.dealer_id, 'customer_collection', 'payment_collection', new.id, new.date,
        'Cobro de cuota inicial',
        jsonb_build_object(v_settlement, new.amount, 'accounts_receivable', new.amount),
        new.currency, 1,
        jsonb_build_object('sale_order_id', new.sale_order_id, 'method', new.method)
      );
      perform public.process_accounting_event(v_event);
    end if;
  end if;

  if new.payable_id is not null then
    v_event := public.enqueue_accounting_event(
      new.dealer_id, 'supplier_payment_withholding', 'payment_supplier', new.id, new.date,
      'Pago a proveedor',
      jsonb_build_object('accounts_payable', new.amount + new.itbis_retained, v_settlement, new.amount, 'withholding_payable', new.itbis_retained),
      new.currency, 1,
      jsonb_build_object('payable_id', new.payable_id, 'method', new.method)
    );
    perform public.process_accounting_event(v_event);
  end if;
  return new;
end;
$function$;
