-- Encolado transaccional de eventos contables. El evento queda pendiente o
-- fallido si faltan reglas/período; nunca bloquea la operación de negocio.

create or replace function public.enqueue_invoice_accounting_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event uuid;
  v_cost numeric;
begin
  v_event := public.enqueue_accounting_event(
    new.dealer_id, 'sale_credit', 'invoice_revenue', new.id, new.issue_date,
    'Factura ' || new.invoice_no,
    jsonb_build_object(
      'accounts_receivable', new.total,
      'sales_revenue', greatest(new.total - new.itbis, 0),
      'tax_payable', new.itbis
    ),
    new.currency, 1,
    jsonb_build_object('invoice_no', new.invoice_no, 'ncf', new.ncf)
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

create trigger invoices_accounting_event
after insert on public.invoices
for each row execute function public.enqueue_invoice_accounting_events();

create or replace function public.enqueue_sale_profitability_cost_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event uuid;
begin
  if new.sale_kind = 'own' and new.cost_amount is not null and new.cost_amount > 0 then
    v_event := public.enqueue_accounting_event(
      new.dealer_id, 'cost_of_sale', 'invoice_cost', new.invoice_id, new.recognized_at,
      'Costo histórico por VIN',
      jsonb_build_object('cost_of_sales', new.cost_amount, 'inventory', new.cost_amount),
      new.sale_currency, new.exchange_rate,
      jsonb_build_object('sale_order_id', new.sale_order_id, 'vehicle_id', new.vehicle_id)
    );
    perform public.process_accounting_event(v_event);
  end if;
  return new;
end;
$function$;

create trigger sale_profitability_accounting_event
after insert on public.sale_profitability
for each row execute function public.enqueue_sale_profitability_cost_event();

create or replace function public.enqueue_payment_accounting_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event uuid;
  v_settlement text;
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

create trigger payments_accounting_event
after insert on public.payments
for each row execute function public.enqueue_payment_accounting_event();

create or replace function public.enqueue_supplier_document_accounting_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event uuid;
  v_base numeric;
  v_tax numeric;
begin
  if new.record_status <> 'active' or new.purchase_order_id is not null then
    return new;
  end if;
  v_base := coalesce(new.amount_goods, 0) + coalesce(new.amount_services, 0);
  v_tax := greatest(coalesce(new.itbis_facturado, 0) - coalesce(new.itbis_to_cost, 0), 0);
  if v_base + v_tax <= 0 then
    return new;
  end if;
  v_event := public.enqueue_accounting_event(
    new.dealer_id, 'purchase_credit', 'supplier_tax_document', new.id, new.issue_date,
    'Compra ' || new.ncf,
    jsonb_build_object('inventory', v_base, 'tax_receivable', v_tax, 'accounts_payable', v_base + v_tax),
    new.currency, new.exchange_rate,
    jsonb_build_object('ncf', new.ncf, 'supplier_id', new.supplier_id)
  );
  perform public.process_accounting_event(v_event);
  return new;
end;
$function$;

create trigger supplier_tax_documents_accounting_event
after insert on public.supplier_tax_documents
for each row execute function public.enqueue_supplier_document_accounting_event();

create or replace function public.enqueue_supplier_payment_accounting_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event uuid;
  v_withholding numeric;
begin
  if new.record_status <> 'active' then
    return new;
  end if;
  v_withholding := coalesce(new.itbis_retained, 0) + coalesce(new.isr_retained, 0);
  v_event := public.enqueue_accounting_event(
    new.dealer_id, 'supplier_payment_withholding', 'supplier_tax_payment', new.id, new.paid_at,
    'Pago y retenciones de compra',
    jsonb_build_object(
      'accounts_payable', new.amount_paid + v_withholding,
      'bank', new.amount_paid,
      'withholding_payable', v_withholding
    ),
    coalesce((select currency from public.supplier_tax_documents where id = new.document_id and dealer_id = new.dealer_id), 'DOP'),
    new.exchange_rate,
    jsonb_build_object('document_id', new.document_id)
  );
  perform public.process_accounting_event(v_event);
  return new;
end;
$function$;

create trigger supplier_tax_payments_accounting_event
after insert on public.supplier_tax_document_payments
for each row execute function public.enqueue_supplier_payment_accounting_event();

create or replace function public.enqueue_commission_accounting_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event uuid;
begin
  if new.amount <= 0 then
    return new;
  end if;
  if new.status = 'paid' then
    v_event := public.enqueue_accounting_event(
      new.dealer_id, 'commission_paid', 'commission_paid', new.id, coalesce(new.paid_at::date, current_date),
      'Pago de comisión',
      jsonb_build_object('commission_payable', new.amount, 'cash', new.amount),
      new.currency, 1,
      jsonb_build_object('sale_order_id', new.sale_order_id)
    );
    perform public.process_accounting_event(v_event);
  else
    v_event := public.enqueue_accounting_event(
      new.dealer_id, 'commission_accrued', 'commission_accrued', new.id, current_date,
      'Comisión devengada',
      jsonb_build_object('commission_expense', new.amount, 'commission_payable', new.amount),
      new.currency, 1,
      jsonb_build_object('sale_order_id', new.sale_order_id)
    );
    perform public.process_accounting_event(v_event);
  end if;
  return new;
end;
$function$;

create trigger commissions_accounting_event
after insert or update of status on public.commissions
for each row execute function public.enqueue_commission_accounting_event();

create or replace function public.enqueue_transfer_accounting_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event uuid;
begin
  if new.type <> 'transfer' or new.amount <= 0 then
    return new;
  end if;
  v_event := public.enqueue_accounting_event(
    new.dealer_id, 'transfer', 'transaction_transfer', new.id, new.date,
    coalesce(new.note, 'Transferencia interna'),
    jsonb_build_object('bank', new.amount, 'cash', new.amount),
    new.currency, 1,
    jsonb_build_object('cash_box_id', new.cash_box_id, 'bank_account_id', new.bank_account_id)
  );
  perform public.process_accounting_event(v_event);
  return new;
end;
$function$;

create trigger transactions_transfer_accounting_event
after insert on public.transactions
for each row execute function public.enqueue_transfer_accounting_event();

revoke all on function public.enqueue_invoice_accounting_events() from public, anon, authenticated;
revoke all on function public.enqueue_sale_profitability_cost_event() from public, anon, authenticated;
revoke all on function public.enqueue_payment_accounting_event() from public, anon, authenticated;
revoke all on function public.enqueue_supplier_document_accounting_event() from public, anon, authenticated;
revoke all on function public.enqueue_supplier_payment_accounting_event() from public, anon, authenticated;
revoke all on function public.enqueue_commission_accounting_event() from public, anon, authenticated;
revoke all on function public.enqueue_transfer_accounting_event() from public, anon, authenticated;
