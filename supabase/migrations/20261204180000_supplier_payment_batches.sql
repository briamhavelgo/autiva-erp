-- Pagar varias facturas de un proveedor con un solo pago (lote).
--
-- Un lote agrupa los pagos de varias cuentas por pagar de UN proveedor y UNA moneda, hechos el mismo día,
-- con el mismo método y desde la misma cuenta bancaria o caja. Cada factura conserva su propio pago
-- (saldo, retenciones ITBIS/ISR, evento 606 y asiento), pero el dinero sale con UN solo movimiento por
-- el total del lote. Registrar y anular el lote es atómico: o se hace todo o no se hace nada.

-- ---------------------------------------------------------------------------
-- 1. Tabla del lote y enlace desde cada pago
-- ---------------------------------------------------------------------------
create table public.supplier_payment_batches (
  id uuid primary key,
  dealer_id uuid not null references public.dealers on delete cascade,
  supplier_id uuid not null,
  currency public.currency not null,
  method text not null check (method in ('cash', 'transfer', 'check', 'card', 'credit', 'barter', 'credit_note', 'mixed')),
  payment_date date not null,
  total_amount numeric(14, 2) not null check (total_amount > 0),
  bank_account_id uuid references public.bank_accounts on delete set null,
  cash_box_id uuid references public.cash_boxes on delete set null,
  reference text,
  note text,
  transaction_id uuid references public.transactions on delete set null,
  record_status text not null default 'active' check (record_status in ('active', 'voided')),
  void_reason text,
  voided_at timestamptz,
  voided_by uuid references public.profiles on delete set null,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  unique (id, dealer_id),
  foreign key (supplier_id, dealer_id) references public.suppliers (id, dealer_id) on delete restrict,
  check (bank_account_id is null or cash_box_id is null),
  check ((record_status = 'active' and void_reason is null and voided_at is null and voided_by is null)
    or (record_status = 'voided' and nullif(btrim(void_reason), '') is not null and voided_at is not null))
);

create index supplier_payment_batches_dealer_date_idx
  on public.supplier_payment_batches (dealer_id, payment_date desc);
create index supplier_payment_batches_supplier_idx
  on public.supplier_payment_batches (supplier_id, payment_date desc);
create unique index supplier_payment_batches_transaction_idx
  on public.supplier_payment_batches (transaction_id) where transaction_id is not null;

comment on table public.supplier_payment_batches is 'Pago único a un proveedor que salda varias cuentas por pagar; un solo movimiento bancario o de caja por el total.';

alter table public.payments add column payment_batch_id uuid;
alter table public.payments
  add constraint payments_payment_batch_fkey
  foreign key (payment_batch_id, dealer_id) references public.supplier_payment_batches (id, dealer_id);
create index payments_payment_batch_idx on public.payments (payment_batch_id) where payment_batch_id is not null;

alter table public.supplier_payment_batches enable row level security;
revoke all on public.supplier_payment_batches from anon, authenticated;
grant select on public.supplier_payment_batches to authenticated;
grant all on public.supplier_payment_batches to service_role;

create policy supplier_payment_batches_select on public.supplier_payment_batches
  for select to authenticated
  using ((dealer_id = (select public.current_dealer_id()) and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))) or (select public.is_superadmin()));

-- ---------------------------------------------------------------------------
-- 2. Pago individual: dentro de un lote no crea su propio movimiento y guarda el lote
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

revoke all on function public.record_supplier_payable_payment(uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint, numeric, numeric, smallint, numeric, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.record_supplier_payable_payment(uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint, numeric, numeric, smallint, numeric, uuid, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Anular un pago individual: si es de un lote, solo se anula con todo el lote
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

  -- Un pago de un lote solo se anula con todo el lote (un único movimiento bancario por el total).
  if v_payment.payment_batch_id is not null
    and coalesce(current_setting('autiva.voiding_supplier_batch', true), '') <> v_payment.payment_batch_id::text
  then
    raise exception 'This payment belongs to a payment batch; void the whole batch' using errcode = '23514';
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

-- ---------------------------------------------------------------------------
-- 4. Registrar un lote: varias facturas de un proveedor, un solo movimiento
-- ---------------------------------------------------------------------------
create or replace function public.record_supplier_batch_payment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_batch_id uuid,
  p_payment_date date,
  p_method text,
  p_note text,
  p_lines jsonb,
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
  v_line jsonb;
  v_count integer;
  v_amount numeric;
  v_total numeric(14, 2) := 0;
  v_ids uuid[] := '{}';
  v_payable_ids uuid[] := '{}';
  v_locked integer;
  v_not_open integer;
  v_suppliers integer;
  v_currencies integer;
  v_supplier_id uuid;
  v_currency public.currency;
  v_batch public.supplier_payment_batches%rowtype;
  v_bank public.bank_accounts%rowtype;
  v_cash_box public.cash_boxes%rowtype;
  v_supplier_name text;
  v_rate numeric;
  v_rate_min numeric;
  v_rate_max numeric;
  v_transaction_id uuid;
  v_reference text := nullif(btrim(coalesce(p_reference, '')), '');
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server payment flow may record supplier payments' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_batch_id is null or p_payment_date is null or p_method is null
    or p_method not in ('cash', 'transfer', 'check', 'card', 'credit', 'barter', 'credit_note', 'mixed')
    or p_lines is null or jsonb_typeof(p_lines) <> 'array'
  then
    raise exception 'Invalid supplier payment batch details' using errcode = '22023';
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

  v_count := jsonb_array_length(p_lines);
  if v_count < 1 or v_count > 30 then
    raise exception 'A payment batch must have between 1 and 30 invoices' using errcode = '22023';
  end if;
  for v_line in select value from jsonb_array_elements(p_lines) loop
    if jsonb_typeof(v_line) <> 'object'
      or nullif(v_line->>'payment_id', '') is null
      or nullif(v_line->>'payable_id', '') is null
      or nullif(v_line->>'amount', '') is null
    then
      raise exception 'Invalid supplier payment batch line' using errcode = '22023';
    end if;
    v_amount := (v_line->>'amount')::numeric;
    if v_amount <= 0 or v_amount <> round(v_amount, 2) then
      raise exception 'Invalid supplier payment batch line amount' using errcode = '22023';
    end if;
    v_total := v_total + v_amount;
    v_ids := v_ids || (v_line->>'payment_id')::uuid;
    v_payable_ids := v_payable_ids || (v_line->>'payable_id')::uuid;
  end loop;
  if (select count(distinct x) from unnest(v_ids) x) <> v_count
    or (select count(distinct x) from unnest(v_payable_ids) x) <> v_count
  then
    raise exception 'A payment batch cannot repeat a payment or a payable' using errcode = '22023';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  -- Serializar por clave evita que dos primeras solicitudes compitan por el INSERT del mismo lote.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_batch_id::text, 0));
  -- Reintento con la misma clave: devuelve el lote ya registrado si los datos coinciden.
  select * into v_batch
  from public.supplier_payment_batches b
  where b.id = p_batch_id
  for update;
  if found then
    if v_batch.dealer_id is distinct from p_dealer_id
      or v_batch.record_status <> 'active'
      or v_batch.payment_date is distinct from p_payment_date
      or v_batch.method is distinct from p_method
      or v_batch.total_amount is distinct from v_total
      or v_batch.bank_account_id is distinct from p_bank_account_id
      or v_batch.cash_box_id is distinct from p_cash_box_id
      or v_batch.note is distinct from p_note
      or v_batch.reference is distinct from v_reference
      or (select count(*) from public.payments p
          where p.payment_batch_id = p_batch_id and p.record_status = 'active') <> v_count
      or exists (
        select 1 from jsonb_array_elements(p_lines) l
        where not exists (
          select 1 from public.payments p
          join public.payables py on py.id = p.payable_id and py.dealer_id = p.dealer_id
          where p.payment_batch_id = p_batch_id and p.record_status = 'active'
            and p.dealer_id = p_dealer_id
            and p.id = (l->>'payment_id')::uuid
            and p.payable_id = (l->>'payable_id')::uuid
            and p.amount = (l->>'amount')::numeric
            and p.currency = v_batch.currency
            and p.method = p_method
            and p.date = p_payment_date
            and p.note is not distinct from p_note
            and p.bank_account_id is not distinct from p_bank_account_id
            and p.cash_box_id is not distinct from p_cash_box_id
            and p.reference is not distinct from v_reference
            and p.exchange_rate is not distinct from
              case when p.currency = 'USD' then nullif(l->>'exchange_rate', '')::numeric else null end
            and py.supplier_id is not distinct from v_batch.supplier_id
            and py.currency = v_batch.currency
            and (select count(*) from public.supplier_tax_document_payments e where e.payment_id = p.id)
              = case when nullif(l->>'document_id', '') is null then 0 else 1 end
            and (
              nullif(l->>'document_id', '') is null
              or exists (
                select 1 from public.supplier_tax_document_payments e
                where e.payment_id = p.id
                  and e.dealer_id = p_dealer_id
                  and e.document_id = (l->>'document_id')::uuid
                  and e.paid_at = p_payment_date
                  and e.amount_paid = (l->>'amount')::numeric
                  and e.payment_form = nullif(l->>'payment_form', '')::smallint
                  and e.exchange_rate = nullif(l->>'exchange_rate', '')::numeric
                  and e.itbis_retained = coalesce(nullif(l->>'itbis_retained', '')::numeric, 0)
                  and e.isr_retention_type is not distinct from nullif(l->>'isr_retention_type', '')::smallint
                  and e.isr_retained = coalesce(nullif(l->>'isr_retained', '')::numeric, 0)
                  and e.record_status = 'active'
              )
            )
        )
      )
    then
      raise exception 'Batch idempotency key is already associated with different or voided data' using errcode = '23505';
    end if;
    return p_batch_id;
  end if;
  if exists (select 1 from public.payments p where p.id = any(v_ids)) then
    raise exception 'A payment of this batch already exists' using errcode = '23505';
  end if;

  -- Todas las cuentas por pagar del lote se bloquean juntas y en el mismo orden.
  with locked as (
    select p.id, p.supplier_id, p.currency, p.status
    from public.payables p
    where p.dealer_id = p_dealer_id and p.id = any(v_payable_ids)
    order by p.id
    for update
  )
  select count(*), count(*) filter (where status <> 'open'),
    count(distinct supplier_id) + (case when bool_or(supplier_id is null) then 1 else 0 end),
    count(distinct currency),
    (array_agg(supplier_id))[1], (array_agg(currency))[1]
  into v_locked, v_not_open, v_suppliers, v_currencies, v_supplier_id, v_currency
  from locked;
  if v_locked <> v_count or v_not_open > 0 then
    raise exception 'Payable is not open for this dealer' using errcode = 'P0002';
  end if;
  if v_supplier_id is null or v_suppliers <> 1 then
    raise exception 'All payables of a batch must belong to the same supplier' using errcode = '23514';
  end if;
  if v_currencies <> 1 then
    raise exception 'All payables of a batch must share the same currency' using errcode = '23514';
  end if;
  select s.name into v_supplier_name from public.suppliers s
  where s.id = v_supplier_id and s.dealer_id = p_dealer_id;

  if p_bank_account_id is not null then
    select * into v_bank from public.bank_accounts b
    where b.id = p_bank_account_id and b.dealer_id = p_dealer_id
    for update;
    if not found then
      raise exception 'The bank account does not belong to this dealer' using errcode = 'P0002';
    end if;
    if not v_bank.is_active then
      raise exception 'The bank account is not active' using errcode = '23514';
    end if;
    if v_bank.currency <> v_currency then
      raise exception 'The bank account currency does not match the payable' using errcode = '23514';
    end if;
  end if;
  if p_cash_box_id is not null then
    select * into v_cash_box from public.cash_boxes c
    where c.id = p_cash_box_id and c.dealer_id = p_dealer_id
    for update;
    if not found then
      raise exception 'The cash box does not belong to this dealer' using errcode = 'P0002';
    end if;
    if not v_cash_box.is_active or v_cash_box.open_at is null or v_cash_box.closed_at is not null then
      raise exception 'The cash box is not open' using errcode = '23514';
    end if;
    if v_cash_box.currency <> v_currency then
      raise exception 'The cash box currency does not match the payable' using errcode = '23514';
    end if;
    -- Una caja no se sobregira: se valida el total del lote antes de registrar nada.
    if v_cash_box.balance < v_total then
      raise exception 'The cash box does not have enough balance for this payment' using errcode = '23514';
    end if;
  end if;

  insert into public.supplier_payment_batches (
    id, dealer_id, supplier_id, currency, method, payment_date, total_amount,
    bank_account_id, cash_box_id, reference, note, created_by
  ) values (
    p_batch_id, p_dealer_id, v_supplier_id, v_currency, p_method, p_payment_date, v_total,
    p_bank_account_id, p_cash_box_id, v_reference, p_note, p_actor_id
  );

  -- Cada factura se paga con el mismo pago de siempre (retenciones, 606, asiento). Dentro del lote, los
  -- pagos no crean movimiento propio: lo crea esta función al final, por el total.
  perform set_config('autiva.supplier_payment_batch', p_batch_id::text, true);
  for v_line in select value from jsonb_array_elements(p_lines) loop
    perform public.record_supplier_payable_payment(
      p_dealer_id, p_actor_id,
      (v_line->>'payment_id')::uuid, (v_line->>'payable_id')::uuid,
      (v_line->>'amount')::numeric, p_payment_date, p_method, p_note,
      nullif(v_line->>'document_id', '')::uuid,
      nullif(v_line->>'payment_form', '')::smallint,
      nullif(v_line->>'exchange_rate', '')::numeric,
      coalesce(nullif(v_line->>'itbis_retained', '')::numeric, 0),
      nullif(v_line->>'isr_retention_type', '')::smallint,
      coalesce(nullif(v_line->>'isr_retained', '')::numeric, 0),
      p_cash_box_id, p_bank_account_id, v_reference
    );
    v_rate := nullif(v_line->>'exchange_rate', '')::numeric;
    if v_rate is not null then
      v_rate_min := least(coalesce(v_rate_min, v_rate), v_rate);
      v_rate_max := greatest(coalesce(v_rate_max, v_rate), v_rate);
    end if;
  end loop;
  perform set_config('autiva.supplier_payment_batch', '', true);

  -- Un solo movimiento por el total. Es automático (categoría «Pagos»): el asiento lo genera cada pago.
  if p_cash_box_id is not null or p_bank_account_id is not null then
    insert into public.transactions (
      dealer_id, cash_box_id, bank_account_id, type, amount, currency, counterparty, category, note, date,
      reference, exchange_rate, created_by
    ) values (
      p_dealer_id, p_cash_box_id, p_bank_account_id, 'expense', v_total, v_currency,
      coalesce(v_supplier_name, 'Proveedor'), 'Pagos', p_note, p_payment_date, v_reference,
      case when v_currency = 'USD' and v_rate_min is not null and v_rate_min = v_rate_max then v_rate_min else null end,
      p_actor_id
    ) returning id into v_transaction_id;
    update public.supplier_payment_batches set transaction_id = v_transaction_id where id = p_batch_id;
  end if;
  return p_batch_id;
end;
$$;

revoke all on function public.record_supplier_batch_payment(uuid, uuid, uuid, date, text, text, jsonb, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.record_supplier_batch_payment(uuid, uuid, uuid, date, text, text, jsonb, uuid, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 5. Anular un lote completo: todos sus pagos y su movimiento, con el asiento reversado
-- ---------------------------------------------------------------------------
create or replace function public.void_supplier_payment_batch(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_batch_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch public.supplier_payment_batches%rowtype;
  v_payment_id uuid;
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

  select * into v_batch from public.supplier_payment_batches b
  where b.id = p_batch_id and b.dealer_id = p_dealer_id
  for update;
  if not found or v_batch.record_status <> 'active' then
    raise exception 'Payment batch is not active for this dealer' using errcode = 'P0002';
  end if;

  perform set_config('autiva.voiding_supplier_batch', p_batch_id::text, true);
  for v_payment_id in
    select p.id from public.payments p
    where p.payment_batch_id = p_batch_id and p.dealer_id = p_dealer_id and p.record_status = 'active'
    order by p.payable_id, p.id
  loop
    perform public.void_supplier_payable_payment(p_dealer_id, p_actor_id, v_payment_id, p_reason);
  end loop;
  perform set_config('autiva.voiding_supplier_batch', '', true);

  -- El dinero vuelve al banco o a la caja con una sola anulación.
  if v_batch.transaction_id is not null then
    perform public.void_transaction_internal(p_dealer_id, p_actor_id, v_batch.transaction_id, p_reason, true);
  end if;

  update public.supplier_payment_batches
  set record_status = 'voided', void_reason = btrim(p_reason), voided_at = now(), voided_by = p_actor_id
  where id = p_batch_id and dealer_id = p_dealer_id;
end;
$$;

revoke all on function public.void_supplier_payment_batch(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_supplier_payment_batch(uuid, uuid, uuid, text) to service_role;
