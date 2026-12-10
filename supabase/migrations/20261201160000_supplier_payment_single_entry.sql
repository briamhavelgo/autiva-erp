-- Un pago a proveedor con factura 606 deja un solo asiento.
--
-- Antes, `record_supplier_payable_payment` insertaba una fila en `payments` y otra en
-- `supplier_tax_document_payments`, y cada tabla encolaba su propio evento contable
-- (origen `payment_supplier` y origen `supplier_tax_payment`). Como los orígenes son
-- distintos, nada los deduplicaba: cuentas por pagar y caja o banco se movían dos veces
-- por un solo pago, y el pago en efectivo acreditaba banco en el segundo asiento.
--
-- Corrección:
--   1. El pago con factura 606 lo contabiliza solo el evento fiscal (el único que conoce
--      las retenciones). La RPC avisa con una variable de transacción y el disparador de
--      `payments` no encola ese pago. Un pago sin factura 606 sigue igual.
--   2. El evento fiscal toma caja o banco de la forma de pago del pago vinculado, con la
--      misma regla que `payments` (`accounting_settlement_role`).
--
-- No corrige los asientos duplicados que ya existan: la consulta de solo lectura
-- `docs/consultas/pagos-proveedor-doble-asiento.sql` los lista y el contador decide.
--
-- Fuera de esta migración: `issue_b17_from_foreign_payment` crea el evento fiscal sobre un
-- pago que ya tenía asiento (sin retenciones) y sigue duplicando. Corregirlo exige un
-- asiento solo de retenciones, que el motor hoy no admite (pide caja o banco), o reversar
-- y rehacer el asiento del pago: lo decide el contador.

-- ---------------------------------------------------------------------------
-- 1. Regla única de caja o banco según la forma de pago
-- ---------------------------------------------------------------------------
create or replace function public.accounting_settlement_role(p_method text)
returns text
language sql
immutable
set search_path = ''
as $function$
  select case when p_method in ('transfer', 'card', 'check') then 'bank' else 'cash' end;
$function$;

revoke all on function public.accounting_settlement_role(text) from public, anon, authenticated;
grant execute on function public.accounting_settlement_role(text) to service_role;

-- ---------------------------------------------------------------------------
-- 2. Disparador de payments: usa la regla única y omite el pago con factura 606
-- ---------------------------------------------------------------------------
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
  v_exchange_rate numeric;
  v_receivable numeric;
  v_order_id uuid;
  v_invoice_id uuid;
  v_vehicle_id uuid;
  v_customer_id uuid;
begin
  if new.record_status <> 'active' then
    return new;
  end if;
  v_settlement := public.accounting_settlement_role(new.method);

  if new.receivable_id is not null then
    select o.id, o.sale_type::text, o.exchange_rate, o.vehicle_id, coalesce(r.customer_id, o.customer_id)
    into v_order_id, v_sale_type, v_exchange_rate, v_vehicle_id, v_customer_id
    from public.receivables r
    join public.sale_orders o on o.id = r.sale_order_id and o.dealer_id = r.dealer_id
    where r.id = new.receivable_id and r.dealer_id = new.dealer_id;

    select i.id into v_invoice_id
    from public.invoices i
    where i.dealer_id = new.dealer_id and i.order_id = v_order_id
    order by i.created_at desc limit 1;

    v_receivable := new.amount + coalesce(new.itbis_retained, 0);
    v_event := public.enqueue_accounting_event(
      new.dealer_id, 'customer_collection', 'payment_collection', new.id, new.date,
      'Cobro de cuenta por cobrar',
      jsonb_build_object(
        v_settlement, new.amount,
        'tax_receivable', new.itbis_retained,
        'accounts_receivable', v_receivable
      ),
      new.currency,
      case when new.currency = 'DOP' then 1 else v_exchange_rate end,
      jsonb_build_object('receivable_id', new.receivable_id, 'method', new.method),
      v_order_id, v_invoice_id, v_vehicle_id, v_customer_id
    );
    perform public.process_accounting_event(v_event);
  elsif new.sale_order_id is not null and new.payable_id is null then
    select coalesce(o.sale_type::text, 'financed'), o.exchange_rate, o.vehicle_id, o.customer_id
    into v_sale_type, v_exchange_rate, v_vehicle_id, v_customer_id
    from public.sale_orders o
    where o.id = new.sale_order_id and o.dealer_id = new.dealer_id;

    if v_sale_type = 'financed' then
      select i.id into v_invoice_id
      from public.invoices i
      where i.dealer_id = new.dealer_id and i.order_id = new.sale_order_id
      order by i.created_at desc limit 1;

      v_event := public.enqueue_accounting_event(
        new.dealer_id, 'customer_collection', 'payment_collection', new.id, new.date,
        'Cobro de cuota inicial',
        jsonb_build_object(v_settlement, new.amount, 'accounts_receivable', new.amount),
        new.currency,
        case when new.currency = 'DOP' then 1 else v_exchange_rate end,
        jsonb_build_object('sale_order_id', new.sale_order_id, 'method', new.method),
        new.sale_order_id, v_invoice_id, v_vehicle_id, v_customer_id
      );
      perform public.process_accounting_event(v_event);
    end if;
  end if;

  if new.payable_id is not null then
    v_event := public.enqueue_accounting_event(
      new.dealer_id, 'supplier_payment_withholding', 'payment_supplier', new.id, new.date,
      'Pago a proveedor',
      jsonb_build_object(
        'accounts_payable', new.amount + coalesce(new.itbis_retained, 0),
        v_settlement, new.amount,
        'withholding_payable', coalesce(new.itbis_retained, 0)
      ),
      new.currency, 1,
      jsonb_build_object('payable_id', new.payable_id, 'method', new.method)
    );
    perform public.process_accounting_event(v_event);
  end if;
  return new;
end;
$function$;

drop trigger if exists payments_accounting_event on public.payments;
create trigger payments_accounting_event
after insert on public.payments
for each row
when (coalesce(current_setting('autiva.supplier_payment_single_entry', true), '') <> new.id::text)
execute function public.enqueue_payment_accounting_event();

-- ---------------------------------------------------------------------------
-- 3. Disparador del evento fiscal: caja o banco según la forma de pago
-- ---------------------------------------------------------------------------
create or replace function public.enqueue_supplier_payment_accounting_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event uuid;
  v_withholding numeric;
  v_method text;
  v_currency public.currency;
begin
  if new.record_status <> 'active' then
    return new;
  end if;
  v_withholding := coalesce(new.itbis_retained, 0) + coalesce(new.isr_retained, 0);
  v_currency := coalesce(
    (select d.currency from public.supplier_tax_documents d where d.id = new.document_id and d.dealer_id = new.dealer_id),
    'DOP'::public.currency
  );

  if new.payment_id is not null then
    select p.method into v_method
    from public.payments p
    where p.id = new.payment_id and p.dealer_id = new.dealer_id;
  end if;

  v_event := public.enqueue_accounting_event(
    new.dealer_id, 'supplier_payment_withholding', 'supplier_tax_payment', new.id, new.paid_at,
    'Pago y retenciones de compra',
    jsonb_build_object(
      'accounts_payable', new.amount_paid + v_withholding,
      -- Sin pago vinculado se conserva el banco de siempre.
      public.accounting_settlement_role(coalesce(v_method, 'transfer')), new.amount_paid,
      'withholding_payable', v_withholding
    ),
    v_currency,
    new.exchange_rate,
    jsonb_build_object('document_id', new.document_id)
  );
  perform public.process_accounting_event(v_event);
  return new;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 4. RPC de pago: avisa que el asiento lo genera el evento fiscal
-- ---------------------------------------------------------------------------
create or replace function public.record_supplier_payable_payment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payment_id uuid,
  p_payable_id uuid,
  p_amount numeric,
  p_payment_date date,
  p_method text,
  p_note text,
  p_document_id uuid,
  p_payment_form smallint,
  p_exchange_rate numeric,
  p_itbis_retained numeric,
  p_isr_retention_type smallint,
  p_isr_retained numeric,
  p_cash_box_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payable public.payables%rowtype;
  v_document public.supplier_tax_documents%rowtype;
  v_existing_payment public.payments%rowtype;
  v_existing_event public.supplier_tax_document_payments%rowtype;
  v_cash_box public.cash_boxes%rowtype;
  v_existing_found boolean;
  v_event_found boolean;
  v_settled numeric(14, 2);
  v_retained numeric(14, 2) := 0;
  v_supplier_name text;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server payment flow may record supplier payments' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_payment_id is null or p_payable_id is null
    or p_amount is null or p_amount <= 0 or p_payment_date is null or p_method is null
    or p_method not in ('cash', 'transfer', 'card', 'credit', 'barter', 'credit_note', 'mixed')
    or p_itbis_retained is null or p_itbis_retained < 0 or p_isr_retained is null or p_isr_retained < 0
    or (p_isr_retained > 0 and p_isr_retention_type is null)
  then
    raise exception 'Invalid supplier payment details' using errcode = '22023';
  end if;
  if p_cash_box_id is not null and p_method <> 'cash' then
    raise exception 'Only cash payments can be assigned to a cash box' using errcode = '23514';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_existing_payment
  from public.payments p
  where p.id = p_payment_id;
  v_existing_found := found;
  if v_existing_found then
    select * into v_existing_event
    from public.supplier_tax_document_payments e
    where e.payment_id = p_payment_id;
    v_event_found := found;
    if v_existing_payment.dealer_id is distinct from p_dealer_id
      or v_existing_payment.payable_id is distinct from p_payable_id
      or v_existing_payment.amount is distinct from p_amount
      or v_existing_payment.date is distinct from p_payment_date
      or v_existing_payment.method is distinct from p_method
      or v_existing_payment.note is distinct from p_note
      or v_existing_payment.record_status <> 'active'
      or (p_document_id is null and v_event_found)
      or (p_document_id is not null and not v_event_found)
      or (v_event_found and (
        v_existing_event.dealer_id is distinct from p_dealer_id
        or v_existing_event.document_id is distinct from p_document_id
        or v_existing_event.paid_at is distinct from p_payment_date
        or v_existing_event.amount_paid is distinct from p_amount
        or v_existing_event.payment_form is distinct from p_payment_form
        or v_existing_event.exchange_rate is distinct from p_exchange_rate
        or v_existing_event.itbis_retained is distinct from p_itbis_retained
        or v_existing_event.isr_retention_type is distinct from p_isr_retention_type
        or v_existing_event.isr_retained is distinct from p_isr_retained
        or v_existing_event.record_status <> 'active'
      ))
    then
      raise exception 'Payment idempotency key is already associated with different or voided data' using errcode = '23505';
    end if;
    return p_payment_id;
  end if;

  select * into v_payable
  from public.payables p
  where p.id = p_payable_id and p.dealer_id = p_dealer_id
  for update;
  if not found or v_payable.status <> 'open' then
    raise exception 'Payable is not open for this dealer' using errcode = 'P0002';
  end if;

  if p_document_id is not null then
    if p_payment_form is null or p_payment_form not between 1 and 7
      or p_exchange_rate is null or p_exchange_rate <= 0
    then
      raise exception 'Fiscal payment details are incomplete' using errcode = '22023';
    end if;
    select * into v_document
    from public.supplier_tax_documents d
    where d.id = p_document_id and d.dealer_id = p_dealer_id
    for share;
    if not found or v_document.record_status <> 'active' then
      raise exception 'Supplier fiscal document is not active for this dealer' using errcode = 'P0002';
    end if;
    if v_document.supplier_id is null or v_payable.supplier_id is distinct from v_document.supplier_id then
      raise exception 'Supplier invoice does not match this payable' using errcode = '23514';
    end if;
    if v_document.currency <> v_payable.currency then
      raise exception 'Supplier invoice currency does not match this payable' using errcode = '23514';
    end if;
    if p_payment_date < v_document.issue_date then
      raise exception 'Payment date cannot precede the supplier invoice' using errcode = '23514';
    end if;
    if v_payable.currency = 'DOP' and p_exchange_rate <> 1 then
      raise exception 'DOP payments must use exchange rate 1' using errcode = '23514';
    end if;
    v_retained := p_itbis_retained + p_isr_retained;
  elsif p_itbis_retained <> 0 or p_isr_retained <> 0 or p_isr_retention_type is not null then
    raise exception 'Withholdings require a linked supplier fiscal document' using errcode = '23514';
  end if;

  select coalesce(sum(p.amount + coalesce(e.itbis_retained, 0) + coalesce(e.isr_retained, 0)), 0)
  into v_settled
  from public.payments p
  left join public.supplier_tax_document_payments e
    on e.payment_id = p.id and e.dealer_id = p.dealer_id and e.record_status = 'active'
  where p.dealer_id = p_dealer_id and p.payable_id = p_payable_id and p.record_status = 'active';
  if v_settled + p_amount + v_retained > v_payable.amount + 0.005 then
    raise exception 'Payment exceeds the remaining payable balance' using errcode = '23514';
  end if;

  if p_cash_box_id is not null then
    select * into v_cash_box
    from public.cash_boxes c
    where c.id = p_cash_box_id and c.dealer_id = p_dealer_id
    for update;
    if not found then
      raise exception 'The cash box does not belong to this dealer' using errcode = 'P0002';
    end if;
    if not v_cash_box.is_active or v_cash_box.open_at is null or v_cash_box.closed_at is not null then
      raise exception 'The cash box is not open' using errcode = '23514';
    end if;
    if v_cash_box.currency <> v_payable.currency then
      raise exception 'The cash box currency does not match the payable' using errcode = '23514';
    end if;
    if v_payable.supplier_id is not null then
      select s.name into v_supplier_name from public.suppliers s where s.id = v_payable.supplier_id;
    end if;
  end if;

  if p_document_id is not null then
    -- El asiento de este pago lo genera el evento fiscal (con sus retenciones); la fila de
    -- payments no encola el suyo. La variable vale solo dentro de esta transacción.
    perform set_config('autiva.supplier_payment_single_entry', p_payment_id::text, true);
  end if;

  insert into public.payments (id, dealer_id, payable_id, amount, currency, method, date, note, created_by)
  values (p_payment_id, p_dealer_id, p_payable_id, p_amount, v_payable.currency, p_method, p_payment_date, p_note, p_actor_id);

  if p_cash_box_id is not null then
    insert into public.transactions (
      dealer_id, cash_box_id, type, amount, currency, counterparty, category, note, date, created_by
    ) values (
      p_dealer_id, p_cash_box_id, 'expense', p_amount, v_payable.currency,
      coalesce(v_supplier_name, 'Proveedor'), 'Pagos', p_note, p_payment_date, p_actor_id
    );
  end if;

  if p_document_id is not null then
    insert into public.supplier_tax_document_payments (
      dealer_id, document_id, payment_id, paid_at, amount_paid, payment_form,
      exchange_rate, itbis_retained, isr_retention_type, isr_retained, created_by
    ) values (
      p_dealer_id, p_document_id, p_payment_id, p_payment_date, p_amount, p_payment_form,
      p_exchange_rate, p_itbis_retained, p_isr_retention_type, p_isr_retained, p_actor_id
    );
  end if;

  update public.payables
  set status = case when v_settled + p_amount + v_retained >= v_payable.amount - 0.005 then 'paid'::public.payable_status else 'open'::public.payable_status end,
      paid_at = case when v_settled + p_amount + v_retained >= v_payable.amount - 0.005 then p_payment_date::timestamptz else null end
  where id = p_payable_id and dealer_id = p_dealer_id;
  return p_payment_id;
end;
$$;

revoke all on function public.record_supplier_payable_payment(uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint, numeric, numeric, smallint, numeric, uuid) from public, anon, authenticated;
grant execute on function public.record_supplier_payable_payment(uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint, numeric, numeric, smallint, numeric, uuid) to service_role;
