-- Pagar una factura de proveedor desde una cuenta bancaria o una caja.
--
-- Antes:
--   * Al pagar con cheque, transferencia o tarjeta no se elegía la cuenta bancaria ni se creaba
--     movimiento: solo el efectivo sacaba dinero de una caja. No había número de cheque ni de
--     transferencia.
--   * Un pago sin factura 606 no se podía anular y anular un pago en efectivo no devolvía el dinero.
--   * En dólares, el asiento del pago sin factura 606 usaba tasa 1.
--
-- Ahora:
--   1. `payments` guarda de dónde sale el dinero (`bank_account_id`, `cash_box_id`), la referencia
--      (número de cheque o de transferencia), la tasa y el movimiento enlazado (`transaction_id`).
--   2. `record_supplier_payable_payment` acepta `p_bank_account_id` y `p_reference`, valida la
--      cuenta (del dealer, activa, misma moneda) y crea el movimiento del banco o de la caja,
--      enlazado al pago. El movimiento es automático (categoría «Pagos»): no genera asiento
--      propio; el asiento único lo genera el pago y acredita la cuenta contable del banco o de
--      la caja elegida (con la regla genérica del dealer si no tiene una).
--   3. El motor acepta, para un rol con cuenta indicada en el documento, que no exista regla del
--      dealer: los pagos en efectivo ya no fallan por falta de la regla `cash`.
--   4. `void_supplier_payable_payment` anula pagos con o sin factura 606, anula el movimiento
--      (el dinero vuelve a la caja o al banco) y reversa el asiento.
--   5. Un pago en dólares sin factura 606 exige y usa su tasa.
--
-- Los pagos anteriores a esta migración no tienen movimiento enlazado: al anularlos se reversa el
-- asiento y se reabre la cuenta por pagar, pero el movimiento de caja que ya existía no se toca.
-- La base no obliga a elegir banco (un pago con transferencia sin cuenta sigue permitido para no
-- romper llamadas anteriores); la pantalla sí lo exige.

-- ---------------------------------------------------------------------------
-- 1. Datos nuevos del pago
-- ---------------------------------------------------------------------------
alter table public.payments
  add column if not exists cash_box_id uuid references public.cash_boxes (id) on delete set null,
  add column if not exists transaction_id uuid references public.transactions (id) on delete set null,
  add column if not exists reference text,
  add column if not exists exchange_rate numeric(14, 6);

alter table public.payments
  add constraint payments_exchange_rate_check check (exchange_rate is null or exchange_rate > 0),
  add constraint payments_reference_check check (reference is null or char_length(btrim(reference)) between 1 and 80);

create unique index if not exists payments_transaction_idx
  on public.payments (transaction_id)
  where transaction_id is not null;

-- ---------------------------------------------------------------------------
-- 2. Cuenta contable del banco o de la caja del pago
-- ---------------------------------------------------------------------------
create or replace function public.payment_account_overrides(
  p_dealer_id uuid,
  p_role text,
  p_bank_account_id uuid,
  p_cash_box_id uuid
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select coalesce((
    select jsonb_build_object('account_overrides', jsonb_build_object(p_role, x.account_id))
    from (
      select case
        when p_role = 'bank' then (
          select b.accounting_account_id from public.bank_accounts b
          where b.id = p_bank_account_id and b.dealer_id = p_dealer_id
        )
        else (
          select c.accounting_account_id from public.cash_boxes c
          where c.id = p_cash_box_id and c.dealer_id = p_dealer_id
        )
      end as account_id
    ) x
    where x.account_id is not null
  ), '{}'::jsonb);
$function$;

revoke all on function public.payment_account_overrides(uuid, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.payment_account_overrides(uuid, text, uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------

-- 3. Motor contable: un rol con cuenta indicada en el documento no necesita regla del dealer
--    Copia de `post_accounting_event` de 20261201180000; solo cambia la consulta del bucle.
-- ---------------------------------------------------------------------------
create or replace function public.post_accounting_event(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_event_type text,
  p_source_type text,
  p_source_id uuid,
  p_entry_date date,
  p_description text,
  p_amounts jsonb,
  p_currency public.currency,
  p_exchange_rate numeric default null,
  p_metadata jsonb default '{}'::jsonb,
  p_sale_order_id uuid default null,
  p_invoice_id uuid default null,
  p_vehicle_id uuid default null,
  p_customer_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_entry_id uuid;
  v_existing uuid;
  v_rule_count integer;
  v_rule record;
  v_amount numeric;
  v_rate numeric := coalesce(p_exchange_rate, 1);
  v_lines integer := 0;
  v_debit numeric := 0;
  v_credit numeric := 0;
  v_base_debit numeric := 0;
  v_base_credit numeric := 0;
  v_optional boolean;
  v_has_settlement boolean := false;
begin
  if p_dealer_id is null or p_source_id is null or p_source_type is null or btrim(p_source_type) = '' then
    raise exception 'Evento contable incompleto.' using errcode = '22023';
  end if;
  if p_entry_date is null or p_currency is null or p_currency not in ('DOP', 'USD') then
    raise exception 'Fecha o moneda contable inválida.' using errcode = '22023';
  end if;
  if p_currency = 'USD' and (p_exchange_rate is null or p_exchange_rate <= 0) then
    raise exception 'La tasa de cambio USD debe ser mayor que cero.' using errcode = '22023';
  end if;
  if p_amounts is null or jsonb_typeof(p_amounts) is distinct from 'object' then
    raise exception 'Los importes contables deben ser un objeto.' using errcode = '22023';
  end if;

  select id into v_existing
  from public.journal_entries
  where dealer_id = p_dealer_id
    and source_type = p_source_type
    and source_id = p_source_id
    and reversal_of is null;
  if v_existing is not null then
    return v_existing;
  end if;

  select count(*) into v_rule_count
  from public.accounting_posting_rules
  where dealer_id = p_dealer_id and event_type = p_event_type;
  if v_rule_count = 0 then
    raise exception 'No hay reglas contables para el evento %.', p_event_type using errcode = '23514';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, source_type, source_id, created_by,
    sale_order_id, invoice_id, vehicle_id, customer_id
  ) values (
    p_dealer_id, p_entry_date, btrim(p_description), p_source_type, p_source_id, p_actor_id,
    p_sale_order_id, p_invoice_id, p_vehicle_id, p_customer_id
  ) returning id into v_entry_id;

  for v_rule in
    with ov as (
      select e.key as role, e.value::uuid as account_id
      from jsonb_each_text(coalesce(p_metadata->'account_overrides', '{}'::jsonb)) e
    )
    select r.role, coalesce(ov.account_id, r.account_id) as account_id, r.side
    from public.accounting_posting_rules r
    left join ov on ov.role = r.role
    where r.dealer_id = p_dealer_id and r.event_type = p_event_type
    union all
    -- Un rol con cuenta indicada en el documento no necesita regla del dealer (p. ej. la caja o el banco del pago).
    select ov.role, ov.account_id, public.accounting_posting_side(p_event_type, ov.role)
    from ov
    where public.accounting_posting_side(p_event_type, ov.role) is not null
      and not exists (
        select 1 from public.accounting_posting_rules r
        where r.dealer_id = p_dealer_id and r.event_type = p_event_type and r.role = ov.role
      )
    order by role
  loop
    v_amount := nullif(btrim(p_amounts->>v_rule.role), '')::numeric;
    v_optional := v_rule.role in (
      'tax_payable', 'tax_receivable', 'fees_payable',
      'withholding_payable', 'cash', 'bank'
    ) or (p_event_type = 'consignment_sale' and v_rule.role = 'accounts_receivable');

    if v_amount is null or v_amount = 0 then
      if v_optional then
        continue;
      end if;
      raise exception 'Falta el importe del rol % para el evento %.', v_rule.role, p_event_type using errcode = '23514';
    end if;
    if v_amount < 0 then
      raise exception 'El importe de % no puede ser negativo.', v_rule.role using errcode = '23514';
    end if;

    if v_rule.role in ('cash', 'bank') then
      v_has_settlement := true;
    end if;

    insert into public.journal_lines (
      dealer_id, entry_id, account_id, debit, credit, currency,
      base_debit, base_credit, exchange_rate, memo
    ) values (
      p_dealer_id, v_entry_id, v_rule.account_id,
      case when v_rule.side = 'debit' then v_amount else 0 end,
      case when v_rule.side = 'credit' then v_amount else 0 end,
      p_currency,
      case when v_rule.side = 'debit' then round(v_amount * v_rate, 2) else 0 end,
      case when v_rule.side = 'credit' then round(v_amount * v_rate, 2) else 0 end,
      case when p_currency = 'USD' then p_exchange_rate else null end,
      p_description
    );
    v_lines := v_lines + 1;
    if v_rule.side = 'debit' then
      v_debit := v_debit + v_amount;
      v_base_debit := v_base_debit + round(v_amount * v_rate, 2);
    else
      v_credit := v_credit + v_amount;
      v_base_credit := v_base_credit + round(v_amount * v_rate, 2);
    end if;
  end loop;

  if p_event_type in ('sale_cash', 'customer_collection', 'supplier_payment_withholding', 'commission_paid')
    and not v_has_settlement
  then
    raise exception 'Falta la cuenta de caja o banco para el evento %.', p_event_type using errcode = '23514';
  end if;

  -- Si hay cargos adicionales en el payload pero el dealer no configuró regla fees_payable, fallar explícitamente
  if coalesce(nullif(btrim(p_amounts->>'fees_payable'), '')::numeric, 0) > 0
    and not exists (
      select 1 from public.accounting_posting_rules r
      where r.dealer_id = p_dealer_id and r.event_type = p_event_type and r.role = 'fees_payable'
    )
  then
    raise exception 'Falta la regla contable fees_payable para el evento %.', p_event_type using errcode = '23514';
  end if;

  if v_lines < 2 or round(v_debit, 2) <> round(v_credit, 2) or round(v_base_debit, 2) <> round(v_base_credit, 2) then
    raise exception 'El evento % no produce un asiento balanceado.', p_event_type using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.journal_lines l
    join public.accounting_accounts a
      on a.id = l.account_id and a.dealer_id = l.dealer_id
    where l.entry_id = v_entry_id and l.dealer_id = p_dealer_id
      and (not a.is_active or not a.is_postable)
  ) then
    raise exception 'El evento usa una cuenta inactiva o no imputable.' using errcode = '23514';
  end if;

  if not exists (
    select 1 from public.accounting_periods p
    where p.dealer_id = p_dealer_id and p.status = 'open'
      and p.starts_on <= p_entry_date and p.ends_on >= p_entry_date
  ) then
    raise exception 'No hay un período abierto para la fecha del evento.' using errcode = '23514';
  end if;

  update public.journal_entries
  set status = 'posted', posted_at = now(), posted_by = p_actor_id
  where id = v_entry_id;
  return v_entry_id;
end;
$function$;

revoke all on function public.post_accounting_event(uuid, uuid, text, text, uuid, date, text, jsonb, public.currency, numeric, jsonb, uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.post_accounting_event(uuid, uuid, text, text, uuid, date, text, jsonb, public.currency, numeric, jsonb, uuid, uuid, uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Disparador de payments: tasa del pago y cuenta contable del banco o de la caja
--    Copia de `enqueue_payment_accounting_event` de 20261201160000; solo cambia el pago a proveedor.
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
-- 5. Disparador del evento fiscal: cuenta contable del banco o de la caja del pago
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
  v_bank_id uuid;
  v_cash_id uuid;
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
    select p.method, p.bank_account_id, p.cash_box_id into v_method, v_bank_id, v_cash_id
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
      || public.payment_account_overrides(
        new.dealer_id, public.accounting_settlement_role(coalesce(v_method, 'transfer')), v_bank_id, v_cash_id
      )
  );
  perform public.process_accounting_event(v_event);
  return new;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 6. RPC de pago: elige de dónde sale el dinero y crea el movimiento enlazado
-- ---------------------------------------------------------------------------
drop function if exists public.record_supplier_payable_payment(uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint, numeric, numeric, smallint, numeric, uuid);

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
    bank_account_id, cash_box_id, reference, exchange_rate
  ) values (
    p_payment_id, p_dealer_id, p_payable_id, p_amount, v_payable.currency, p_method, p_payment_date, p_note, p_actor_id,
    p_bank_account_id, p_cash_box_id, nullif(btrim(coalesce(p_reference, '')), ''),
    case when v_payable.currency = 'USD' then p_exchange_rate else null end
  );

  -- El dinero sale de la cuenta bancaria o de la caja: movimiento enlazado al pago. Es un movimiento automático
  -- (categoría «Pagos»): no genera asiento propio, el asiento único lo genera el pago.
  if p_cash_box_id is not null or p_bank_account_id is not null then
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

revoke all on function public.record_supplier_payable_payment(uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint, numeric, numeric, smallint, numeric, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.record_supplier_payable_payment(uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint, numeric, numeric, smallint, numeric, uuid, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 7. Anular un pago a proveedor, con o sin factura 606
--    Devuelve el saldo a la cuenta por pagar, anula el movimiento (el dinero vuelve a la caja o al
--    banco) y reversa el asiento (los disparadores de anulación de `payments` y del evento fiscal).
-- ---------------------------------------------------------------------------
create or replace function public.void_supplier_payable_payment(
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
  v_payable public.payables%rowtype;
  v_event public.supplier_tax_document_payments%rowtype;
  v_event_found boolean;
  v_settled numeric(14, 2);
  v_actor_dealer uuid;
  v_actor_role text;
  v_actor_active boolean;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server payment flow may void supplier payments' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'A void reason of at least five characters is required' using errcode = '22023';
  end if;

  select p.dealer_id, p.role::text, p.is_active
  into v_actor_dealer, v_actor_role, v_actor_active
  from public.profiles p where p.id = p_actor_id;
  if v_actor_dealer is distinct from p_dealer_id or v_actor_active is distinct from true
    or v_actor_role not in ('owner', 'admin', 'manager', 'finance')
  then
    raise exception 'Actor cannot void a supplier payment for this dealer' using errcode = '42501';
  end if;

  select * into v_payment from public.payments p
  where p.id = p_payment_id and p.dealer_id = p_dealer_id
  for update;
  if not found or v_payment.record_status <> 'active' or v_payment.payable_id is null then
    raise exception 'Payment is not active for this dealer' using errcode = 'P0002';
  end if;

  -- Registrar y anular pagos se serializan sobre la cuenta por pagar antes de recalcular su saldo.
  select * into v_payable from public.payables p
  where p.id = v_payment.payable_id and p.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'Payable is not available for this dealer' using errcode = 'P0002';
  end if;

  -- La factura 606 es opcional: un pago sin ella también se anula.
  select * into v_event from public.supplier_tax_document_payments e
  where e.payment_id = p_payment_id and e.dealer_id = p_dealer_id
  for update;
  v_event_found := found;
  if v_event_found and v_event.record_status <> 'active' then
    raise exception 'Linked fiscal payment is not active' using errcode = 'P0002';
  end if;

  update public.payments
  set record_status = 'voided', void_reason = btrim(p_reason), voided_at = now(), voided_by = p_actor_id
  where id = p_payment_id and dealer_id = p_dealer_id;
  if v_event_found then
    update public.supplier_tax_document_payments
    set record_status = 'voided', void_reason = btrim(p_reason), voided_at = now(), voided_by = p_actor_id
    where id = v_event.id and dealer_id = p_dealer_id;
  end if;

  -- El dinero vuelve a la caja o al banco: se anula el movimiento enlazado (el saldo se revierte por trigger).
  if v_payment.transaction_id is not null then
    perform public.void_transaction_internal(p_dealer_id, p_actor_id, v_payment.transaction_id, p_reason, true);
  end if;

  select coalesce(sum(p.amount + coalesce(e.itbis_retained, 0) + coalesce(e.isr_retained, 0)), 0)
  into v_settled
  from public.payments p
  left join public.supplier_tax_document_payments e
    on e.payment_id = p.id and e.dealer_id = p.dealer_id and e.record_status = 'active'
  where p.dealer_id = p_dealer_id and p.payable_id = v_payment.payable_id and p.record_status = 'active';
  update public.payables
  set status = case when v_settled >= amount - 0.005 then 'paid'::public.payable_status else 'open'::public.payable_status end,
      paid_at = case when v_settled >= amount - 0.005 then (select max(p.date)::timestamptz from public.payments p where p.dealer_id = p_dealer_id and p.payable_id = v_payment.payable_id and p.record_status = 'active') else null end
  where id = v_payment.payable_id and dealer_id = p_dealer_id and status <> 'cancelled';
end;
$$;

revoke all on function public.void_supplier_payable_payment(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_supplier_payable_payment(uuid, uuid, uuid, text) to service_role;
