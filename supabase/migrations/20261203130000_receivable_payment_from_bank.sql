-- Cuentas por cobrar: el cobro entra a una cuenta bancaria o a una caja, y se puede anular.
--
-- Antes un cobro por transferencia, tarjeta o cheque no elegía cuenta bancaria ni creaba movimiento: solo el
-- efectivo entraba a una caja. El asiento debitaba «Banco» aunque ningún banco de tesorería recibiera el
-- dinero, así que la línea del extracto no tenía con qué emparejarse. Y un cobro no se podía anular.
--
-- Ahora:
--   1. `payments` guarda la cuenta (`bank_account_id`), la caja (`cash_box_id`), la referencia y la cuota a la
--      que se aplicó (`amortization_id`), además del movimiento enlazado (`transaction_id`, de #163).
--   2. `record_receivable_payment` acepta `p_bank_account_id` y `p_reference`, valida la cuenta o la caja,
--      crea el movimiento de ingreso enlazado y guarda la cuota aplicada.
--   3. El asiento del cobro debita la cuenta contable del banco o de la caja elegidos (cuenta por documento).
--   4. `void_receivable_payment` anula el cobro: devuelve el saldo a la cuota y a la cuenta por cobrar, anula
--      el movimiento (el dinero sale del banco o de la caja) y reversa el asiento (disparador de `payments`).
--
-- Los cobros anteriores no registran su cuota ni tienen movimiento enlazado: no se pueden anular desde la
-- aplicación y su asiento sigue usando la cuenta de siempre.

-- ---------------------------------------------------------------------------
-- 1. Datos nuevos del cobro
-- ---------------------------------------------------------------------------
alter table public.payments
  add column if not exists amortization_id uuid references public.amortizations (id) on delete set null;

-- ---------------------------------------------------------------------------
-- 2. Disparador del asiento: cuenta contable del banco o de la caja del cobro
--    (copia de la versión de #163; solo cambia la rama de cobros de cuentas por cobrar)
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
      jsonb_build_object('receivable_id', new.receivable_id, 'method', new.method)
        || public.payment_account_overrides(new.dealer_id, v_settlement, new.bank_account_id, new.cash_box_id),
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
      new.currency, coalesce(new.exchange_rate, 1),
      jsonb_build_object('payable_id', new.payable_id, 'method', new.method)
        || public.payment_account_overrides(new.dealer_id, v_settlement, new.bank_account_id, new.cash_box_id)
    );
    perform public.process_accounting_event(v_event);
  end if;
  return new;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 3. RPC de cobro: elige dónde entra el dinero y crea el movimiento enlazado
-- ---------------------------------------------------------------------------
drop function if exists public.record_receivable_payment(uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text, uuid);

create or replace function public.record_receivable_payment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payment_id uuid,
  p_receivable_id uuid,
  p_amortization_id uuid,
  p_amount numeric,
  p_itbis_retained numeric,
  p_method text,
  p_payment_date date,
  p_note text,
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
  v_receivable public.receivables%rowtype;
  v_amortization public.amortizations%rowtype;
  v_existing_payment public.payments%rowtype;
  v_cash_box public.cash_boxes%rowtype;
  v_bank public.bank_accounts%rowtype;
  v_transaction_id uuid;
  v_applied numeric(14, 2);
  v_pending integer;
  v_settled boolean;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server receipt flow may record customer payments' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_payment_id is null or p_receivable_id is null
    or p_amount is null or p_amount <= 0
    or p_itbis_retained is null or p_itbis_retained < 0
    or p_payment_date is null
    or p_method is null or p_method not in ('cash', 'transfer', 'card', 'check', 'other')
  then
    raise exception 'Invalid customer receipt details' using errcode = '22023';
  end if;
  if p_cash_box_id is not null and p_method <> 'cash' then
    raise exception 'Only cash receipts can be assigned to a cash box' using errcode = '23514';
  end if;
  if p_cash_box_id is not null and p_bank_account_id is not null then
    raise exception 'A receipt goes either to a cash box or to a bank account, not both' using errcode = '22023';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_existing_payment
  from public.payments p
  where p.id = p_payment_id;
  if found then
    if v_existing_payment.dealer_id is distinct from p_dealer_id
      or v_existing_payment.receivable_id is distinct from p_receivable_id
      or v_existing_payment.amount is distinct from p_amount
      or v_existing_payment.itbis_retained is distinct from p_itbis_retained
      or v_existing_payment.date is distinct from p_payment_date
      or v_existing_payment.method is distinct from p_method
      or v_existing_payment.note is distinct from p_note
      or v_existing_payment.bank_account_id is distinct from p_bank_account_id
      or v_existing_payment.record_status <> 'active'
    then
      raise exception 'Payment idempotency key is already associated with different or voided data' using errcode = '23505';
    end if;
    return p_payment_id;
  end if;

  select * into v_receivable
  from public.receivables r
  where r.id = p_receivable_id and r.dealer_id = p_dealer_id
  for update;
  if not found or v_receivable.status <> 'active' then
    raise exception 'Receivable is not active for this dealer' using errcode = 'P0002';
  end if;

  if p_amortization_id is not null then
    select * into v_amortization
    from public.amortizations a
    where a.id = p_amortization_id and a.receivable_id = p_receivable_id and a.dealer_id = p_dealer_id
    for update;
  else
    select * into v_amortization
    from public.amortizations a
    where a.receivable_id = p_receivable_id and a.dealer_id = p_dealer_id and a.status <> 'paid'
    order by a.due_date, a.created_at
    limit 1
    for update;
  end if;
  if not found or v_amortization.status = 'paid' then
    raise exception 'There is no pending installment for this receivable' using errcode = 'P0002';
  end if;

  v_applied := p_amount + p_itbis_retained;
  if v_amortization.paid_amount + v_applied > v_amortization.amount + 0.005 then
    raise exception 'Receipt exceeds the pending installment balance' using errcode = '23514';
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
    if v_bank.currency <> v_receivable.currency then
      raise exception 'The bank account currency does not match the receivable' using errcode = '23514';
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
    if v_cash_box.currency <> v_receivable.currency then
      raise exception 'The cash box currency does not match the receivable' using errcode = '23514';
    end if;
  end if;

  insert into public.payments (
    id, dealer_id, receivable_id, amortization_id, amount, itbis_retained, currency, method, date, note,
    bank_account_id, cash_box_id, reference, created_by
  ) values (
    p_payment_id, p_dealer_id, p_receivable_id, v_amortization.id, p_amount, p_itbis_retained, v_receivable.currency,
    p_method, p_payment_date, p_note,
    p_bank_account_id, p_cash_box_id, nullif(btrim(coalesce(p_reference, '')), ''), p_actor_id
  );

  -- El dinero entra a la cuenta bancaria o a la caja: movimiento de ingreso enlazado al cobro. Es un movimiento
  -- automático (categoría «Cobros»): no genera asiento propio, el asiento lo genera el cobro.
  if p_cash_box_id is not null or p_bank_account_id is not null then
    insert into public.transactions (
      dealer_id, cash_box_id, bank_account_id, type, amount, currency, counterparty, category, note, date,
      reference, created_by
    ) values (
      p_dealer_id, p_cash_box_id, p_bank_account_id, 'income', p_amount, v_receivable.currency,
      'Cobro CxC', 'Cobros', p_note, p_payment_date,
      nullif(btrim(coalesce(p_reference, '')), ''), p_actor_id
    ) returning id into v_transaction_id;
    update public.payments set transaction_id = v_transaction_id where id = p_payment_id;
  end if;

  v_settled := v_amortization.paid_amount + v_applied >= v_amortization.amount - 0.005;
  update public.amortizations
  set paid_amount = v_amortization.paid_amount + v_applied,
      itbis_retained = v_amortization.itbis_retained + p_itbis_retained,
      status = case when v_settled then 'paid' else 'pending' end,
      paid_at = case when v_settled then now() else null end
  where id = v_amortization.id and dealer_id = p_dealer_id;

  select count(*) into v_pending
  from public.amortizations a
  where a.receivable_id = p_receivable_id and a.dealer_id = p_dealer_id and a.status <> 'paid';

  if v_pending = 0 then
    update public.receivables
    set status = 'paid', next_due_date = null
    where id = p_receivable_id and dealer_id = p_dealer_id;
  else
    update public.receivables
    set next_due_date = (
      select min(a.due_date)
      from public.amortizations a
      where a.receivable_id = p_receivable_id and a.dealer_id = p_dealer_id and a.status <> 'paid'
    )
    where id = p_receivable_id and dealer_id = p_dealer_id;
  end if;

  return p_payment_id;
end;
$$;

revoke all on function public.record_receivable_payment(uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.record_receivable_payment(uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text, uuid, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Anular un cobro
--    Devuelve el saldo a la cuota y a la cuenta por cobrar, anula el movimiento (el dinero sale del banco o
--    de la caja) y reversa el asiento (disparador de anulación de `payments`).
-- ---------------------------------------------------------------------------
create or replace function public.void_receivable_payment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payment_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_receivable public.receivables%rowtype;
  v_amortization public.amortizations%rowtype;
  v_applied numeric(14, 2);
  v_new_paid numeric(14, 2);
  v_settled boolean;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server receipt flow may void customer payments' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_payment_id is null then
    raise exception 'Invalid customer receipt details' using errcode = '22023';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'A void reason of at least five characters is required' using errcode = '22023';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_payment from public.payments p
  where p.id = p_payment_id and p.dealer_id = p_dealer_id
  for update;
  if not found or v_payment.record_status <> 'active' or v_payment.receivable_id is null then
    raise exception 'Payment is not active for this dealer' using errcode = 'P0002';
  end if;
  if v_payment.amortization_id is null then
    raise exception 'This receipt does not record its installment and cannot be voided from the app' using errcode = '23514';
  end if;

  -- Registrar y anular cobros se serializan sobre la cuenta por cobrar antes de recalcular sus saldos.
  select * into v_receivable from public.receivables r
  where r.id = v_payment.receivable_id and r.dealer_id = p_dealer_id
  for update;
  if not found or v_receivable.status = 'cancelled' then
    raise exception 'Receivable is not available for this dealer' using errcode = 'P0002';
  end if;

  select * into v_amortization from public.amortizations a
  where a.id = v_payment.amortization_id and a.receivable_id = v_payment.receivable_id and a.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'The installment of this receipt is not available' using errcode = 'P0002';
  end if;
  if v_amortization.status = 'adjusted' then
    raise exception 'The installment was adjusted and its receipts cannot be voided' using errcode = '23514';
  end if;

  update public.payments
  set record_status = 'voided', void_reason = btrim(p_reason), voided_at = now(), voided_by = p_actor_id
  where id = p_payment_id and dealer_id = p_dealer_id;

  -- El dinero sale de la caja o del banco: se anula el movimiento enlazado (el saldo se revierte por trigger).
  if v_payment.transaction_id is not null then
    perform public.void_transaction_internal(p_dealer_id, p_actor_id, v_payment.transaction_id, p_reason, true);
  end if;

  v_applied := v_payment.amount + coalesce(v_payment.itbis_retained, 0);
  v_new_paid := greatest(v_amortization.paid_amount - v_applied, 0);
  v_settled := v_new_paid >= v_amortization.amount - 0.005;
  update public.amortizations
  set paid_amount = v_new_paid,
      itbis_retained = greatest(v_amortization.itbis_retained - coalesce(v_payment.itbis_retained, 0), 0),
      status = case when v_settled then 'paid' else 'pending' end,
      paid_at = case when v_settled then v_amortization.paid_at else null end
  where id = v_amortization.id and dealer_id = p_dealer_id;

  update public.receivables
  set status = case when status = 'paid' then 'active' else status end,
      next_due_date = (
        select min(a.due_date)
        from public.amortizations a
        where a.receivable_id = v_payment.receivable_id and a.dealer_id = p_dealer_id and a.status <> 'paid'
      )
  where id = v_payment.receivable_id and dealer_id = p_dealer_id;
end;
$$;

revoke all on function public.void_receivable_payment(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_receivable_payment(uuid, uuid, uuid, text) to service_role;
