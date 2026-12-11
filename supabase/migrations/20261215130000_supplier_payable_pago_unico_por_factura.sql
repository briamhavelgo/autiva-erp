-- CxP: una factura no se puede pagar dos veces.
--
-- Contabilidad pidió un solo flujo: la factura 606 queda en cuentas por pagar y se paga desde su propia
-- cuenta por pagar (efectivo, cheque o transferencia), con un solo movimiento. Antes, al pagar cualquier
-- cuenta por pagar la pantalla ofrecía todas las facturas 606 del proveedor y el RPC solo validaba
-- proveedor y moneda: una cuenta por pagar manual pagada contra una factura dejaba abierta la cuenta por
-- pagar propia de esa factura, y la misma factura podía recibir pagos por encima de su total.
--
-- Esta migración redefine el cuerpo del pago individual con dos reglas nuevas cuando el pago lleva factura 606:
--   1. Si la factura tiene su propia cuenta por pagar (`payables.supplier_tax_document_id`), solo se paga
--      desde esa cuenta; y una cuenta por pagar enlazada a una factura no se paga contra otra factura.
--   2. Tope por documento: lo pagado de la factura (pagos activos más retenciones) no puede superar su
--      total (bienes + servicios + ITBIS facturado + ISC + otros impuestos + propina).
--
-- El cuerpo vive en `record_supplier_payable_payment_unlocked`: el RPC público es el envoltorio de
-- 20261204215427 (toma el candado de contabilización del dealer y delega), así que el candado, la firma y los
-- permisos no cambian. El resto del cuerpo es idéntico al de 20261204180000 (última redefinición completa).
-- El pago en lote llama al mismo RPC por cada línea, así que hereda las dos reglas.
-- Decisión del contador pendiente (pregunta 12): por defecto no se permite pagar una factura desde otra CxP.

create or replace function public.record_supplier_payable_payment_unlocked(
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
  p_cash_box_id uuid default null,
  p_bank_account_id uuid default null,
  p_reference text default null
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
  v_bank public.bank_accounts%rowtype;
  v_transaction_id uuid;
  v_existing_found boolean;
  v_event_found boolean;
  v_settled numeric(14, 2);
  v_retained numeric(14, 2) := 0;
  v_supplier_name text;
  v_own_payable_id uuid;
  v_doc_settled numeric(14, 2);
  v_doc_total numeric(14, 2);
  -- Dentro de un lote de pagos (record_supplier_batch_payment) el dinero sale con UN solo movimiento
  -- por el total del lote; la función de lote lo crea al final y este pago no crea el suyo.
  v_batch text := nullif(current_setting('autiva.supplier_payment_batch', true), '');
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server payment flow may record supplier payments' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_payment_id is null or p_payable_id is null
    or p_amount is null or p_amount <= 0 or p_payment_date is null or p_method is null
    or p_method not in ('cash', 'transfer', 'check', 'card', 'credit', 'barter', 'credit_note', 'mixed')
    or p_itbis_retained is null or p_itbis_retained < 0 or p_isr_retained is null or p_isr_retained < 0
    or (p_isr_retained > 0 and p_isr_retention_type is null)
  then
    raise exception 'Invalid supplier payment details' using errcode = '22023';
  end if;
  if p_cash_box_id is not null and p_method <> 'cash' then
    raise exception 'Only cash payments can be assigned to a cash box' using errcode = '23514';
  end if;
  if p_bank_account_id is not null and p_method not in ('transfer', 'check', 'card') then
    raise exception 'Only transfer, check or card payments can be assigned to a bank account' using errcode = '23514';
  end if;
  if p_bank_account_id is not null and p_cash_box_id is not null then
    raise exception 'A payment leaves either a bank account or a cash box, not both' using errcode = '23514';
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
    for update;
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
    -- Una factura solo se paga desde su propia cuenta por pagar: pagarla desde otra deja abierta la suya.
    select py.id into v_own_payable_id
    from public.payables py
    where py.dealer_id = p_dealer_id and py.supplier_tax_document_id = p_document_id;
    if v_own_payable_id is not null and v_own_payable_id <> p_payable_id then
      raise exception 'Supplier invoice must be paid from its own payable' using errcode = '23514';
    end if;
    -- Y una cuenta por pagar enlazada a una factura no se paga contra otra factura.
    if v_payable.supplier_tax_document_id is not null and v_payable.supplier_tax_document_id <> p_document_id then
      raise exception 'This payable belongs to a different supplier invoice' using errcode = '23514';
    end if;
    v_retained := p_itbis_retained + p_isr_retained;
    -- Tope por documento: lo pagado de la factura (más retenciones) no supera su total. El candado de la
    -- fila de la factura y el candado de contabilización del dealer serializan pagos concurrentes.
    select coalesce(sum(e.amount_paid + coalesce(e.itbis_retained, 0) + coalesce(e.isr_retained, 0)), 0)
    into v_doc_settled
    from public.supplier_tax_document_payments e
    where e.dealer_id = p_dealer_id and e.document_id = p_document_id and e.record_status = 'active';
    v_doc_total := coalesce(v_document.amount_goods, 0) + coalesce(v_document.amount_services, 0)
      + coalesce(v_document.itbis_facturado, 0) + coalesce(v_document.isc, 0)
      + coalesce(v_document.other_taxes, 0) + coalesce(v_document.legal_tip, 0);
    if v_doc_settled + p_amount + v_retained > v_doc_total + 0.005 then
      raise exception 'Payment exceeds the supplier invoice total' using errcode = '23514';
    end if;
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

  -- Un pago en dólares sin factura 606 también necesita su tasa: el asiento la usa.
  if v_payable.currency = 'USD' and p_document_id is null and (p_exchange_rate is null or p_exchange_rate <= 0) then
    raise exception 'Indica la tasa de cambio del pago en dólares' using errcode = '22023';
  end if;

  if p_bank_account_id is not null then
    select * into v_bank
    from public.bank_accounts b
    where b.id = p_bank_account_id and b.dealer_id = p_dealer_id
    for update;
    if not found then
      raise exception 'The bank account does not belong to this dealer' using errcode = 'P0002';
    end if;
    if not v_bank.is_active then
      raise exception 'The bank account is not active' using errcode = '23514';
    end if;
    if v_bank.currency <> v_payable.currency then
      raise exception 'The bank account currency does not match the payable' using errcode = '23514';
    end if;
    if v_payable.supplier_id is not null then
      select s.name into v_supplier_name from public.suppliers s where s.id = v_payable.supplier_id;
    end if;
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
    -- Una caja no se sobregira.
    if v_cash_box.balance < p_amount then
      raise exception 'The cash box does not have enough balance for this payment' using errcode = '23514';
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

  insert into public.payments (
    id, dealer_id, payable_id, amount, currency, method, date, note, created_by,
    bank_account_id, cash_box_id, reference, exchange_rate, payment_batch_id
  ) values (
    p_payment_id, p_dealer_id, p_payable_id, p_amount, v_payable.currency, p_method, p_payment_date, p_note, p_actor_id,
    p_bank_account_id, p_cash_box_id, nullif(btrim(coalesce(p_reference, '')), ''),
    case when v_payable.currency = 'USD' then p_exchange_rate else null end,
    v_batch::uuid
  );

  -- El dinero sale de la cuenta bancaria o de la caja: movimiento enlazado al pago. Es un movimiento automático
  -- (categoría «Pagos»): no genera asiento propio, el asiento único lo genera el pago.
  if v_batch is null and (p_cash_box_id is not null or p_bank_account_id is not null) then
    insert into public.transactions (
      dealer_id, cash_box_id, bank_account_id, type, amount, currency, counterparty, category, note, date,
      reference, exchange_rate, created_by
    ) values (
      p_dealer_id, p_cash_box_id, p_bank_account_id, 'expense', p_amount, v_payable.currency,
      coalesce(v_supplier_name, 'Proveedor'), 'Pagos', p_note, p_payment_date,
      nullif(btrim(coalesce(p_reference, '')), ''),
      case when v_payable.currency = 'USD' then p_exchange_rate else null end,
      p_actor_id
    ) returning id into v_transaction_id;
    update public.payments set transaction_id = v_transaction_id where id = p_payment_id;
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

-- `create or replace` conserva los permisos; se repiten para dejar explícito que solo el envoltorio es invocable.
revoke all on function public.record_supplier_payable_payment_unlocked(
  uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint,
  numeric, numeric, smallint, numeric, uuid, uuid, text
) from public, anon, authenticated, service_role;
revoke all on function public.record_supplier_payable_payment(
  uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint,
  numeric, numeric, smallint, numeric, uuid, uuid, text
) from public, anon, authenticated;
grant execute on function public.record_supplier_payable_payment(
  uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint,
  numeric, numeric, smallint, numeric, uuid, uuid, text
) to service_role;
