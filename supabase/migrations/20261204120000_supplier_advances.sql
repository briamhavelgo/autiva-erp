-- Anticipos a proveedores.
--
-- Un anticipo es dinero que se le entrega a un proveedor antes de tener la factura. Sale de una cuenta
-- bancaria o de una caja, queda como saldo a favor del proveedor y luego se aplica a una o varias
-- cuentas por pagar de ese mismo proveedor y moneda.
--
-- Estados (se calculan, no se guardan): Nuevo (sin aplicar), Parcialmente aplicado, Aplicado y Anulado.
--
-- Contabilidad, con dos eventos y un rol nuevos que el dealer configura en sus reglas:
--   * `supplier_advance` (al entregar):         débito «Anticipos a proveedores» (rol `supplier_advance`),
--                                               crédito banco o caja (la cuenta del banco o de la caja elegida).
--   * `supplier_advance_application` (al aplicar): débito cuentas por pagar, crédito «Anticipos a proveedores».
--
-- Una aplicación es una fila de `payments` con método `advance` y `advance_id`: así reutiliza el saldo, el
-- estado de la cuenta por pagar, los reportes y la anulación de pagos que ya existen. No mueve dinero ni
-- registra retenciones ni forma de pago del 606.
--
-- Limitaciones de esta primera versión:
--   * Un anticipo se aplica solo a cuentas por pagar del mismo proveedor y la misma moneda.
--   * En dólares la aplicación usa la tasa del anticipo; no reconoce diferencia cambiaria.

-- ---------------------------------------------------------------------------
-- 1. Evento y rol nuevos en las reglas contables
-- ---------------------------------------------------------------------------
alter table public.accounting_posting_rules
  drop constraint accounting_posting_rules_event_type_check;

alter table public.accounting_posting_rules
  add constraint accounting_posting_rules_event_type_check check (
    event_type in (
      'sale_credit', 'sale_cash', 'cost_of_sale', 'purchase_credit',
      'supplier_payment_withholding', 'customer_collection', 'consignment_sale',
      'commission_accrued', 'commission_paid', 'interest_income', 'transfer',
      'credit_note', 'source_reversal',
      'supplier_advance', 'supplier_advance_application'
    )
  );

alter table public.accounting_posting_rules
  drop constraint accounting_posting_rules_role_check;

alter table public.accounting_posting_rules
  add constraint accounting_posting_rules_role_check check (
    role in (
      'inventory', 'accounts_payable', 'cash', 'bank', 'accounts_receivable', 'sales_revenue',
      'tax_payable', 'tax_receivable', 'fees_payable', 'cost_of_sales', 'consignment_payable',
      'commission_income', 'commission_expense', 'commission_payable', 'withholding_payable',
      'interest_income', 'supplier_advance'
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Anticipos
-- ---------------------------------------------------------------------------
create table public.supplier_advances (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  supplier_id uuid not null,
  advance_date date not null,
  amount numeric(14, 2) not null check (amount > 0),
  currency public.currency not null,
  exchange_rate numeric(14, 6) check (exchange_rate is null or exchange_rate > 0),
  method text not null check (method in ('cash', 'transfer', 'check', 'card')),
  cash_box_id uuid references public.cash_boxes (id) on delete restrict,
  bank_account_id uuid references public.bank_accounts (id) on delete restrict,
  reference text check (reference is null or char_length(btrim(reference)) between 1 and 80),
  note text,
  transaction_id uuid references public.transactions (id) on delete set null,
  record_status text not null default 'active' check (record_status in ('active', 'voided')),
  void_reason text,
  voided_at timestamptz,
  voided_by uuid references public.profiles (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (id, dealer_id),
  constraint supplier_advances_supplier_fkey
    foreign key (supplier_id, dealer_id) references public.suppliers (id, dealer_id) on delete restrict,
  constraint supplier_advances_source_check check (
    (method = 'cash' and cash_box_id is not null and bank_account_id is null)
    or (method <> 'cash' and bank_account_id is not null and cash_box_id is null)
  ),
  constraint supplier_advances_usd_rate_check check (currency = 'DOP' or exchange_rate is not null),
  constraint supplier_advances_void_check check (
    (record_status = 'voided' and void_reason is not null and voided_at is not null)
    or (record_status = 'active' and void_reason is null and voided_at is null)
  )
);

create index supplier_advances_supplier_idx on public.supplier_advances (dealer_id, supplier_id, advance_date desc);
create unique index supplier_advances_transaction_idx on public.supplier_advances (transaction_id) where transaction_id is not null;

alter table public.supplier_advances enable row level security;

create policy supplier_advances_select on public.supplier_advances
  for select to authenticated
  using (
    (dealer_id = (select public.current_dealer_id()) and (select public.has_role(array['owner', 'admin', 'manager', 'finance', 'viewer'])))
    or (select public.is_superadmin())
  );

revoke all on public.supplier_advances from anon, authenticated;
grant select on public.supplier_advances to authenticated;

alter table public.payments
  add column advance_id uuid references public.supplier_advances (id) on delete restrict,
  add constraint payments_advance_check check (
    (method = 'advance' and advance_id is not null and payable_id is not null)
    or (method <> 'advance' and advance_id is null)
  );

create index payments_advance_idx on public.payments (advance_id) where advance_id is not null;

-- ---------------------------------------------------------------------------
-- 3. Lado contable de los eventos nuevos
-- ---------------------------------------------------------------------------

create or replace function public.accounting_posting_side(p_event text, p_role text)
returns text
language sql
immutable
set search_path = ''
as $function$
  select case
    when p_event = 'sale_credit' and p_role = 'accounts_receivable' then 'debit'
    when p_event = 'sale_credit' and p_role in ('sales_revenue', 'tax_payable', 'fees_payable') then 'credit'
    when p_event = 'sale_cash' and p_role in ('cash', 'bank') then 'debit'
    when p_event = 'sale_cash' and p_role in ('sales_revenue', 'tax_payable', 'fees_payable') then 'credit'
    when p_event = 'cost_of_sale' and p_role = 'cost_of_sales' then 'debit'
    when p_event = 'cost_of_sale' and p_role = 'inventory' then 'credit'
    when p_event = 'purchase_credit' and p_role = 'inventory' then 'debit'
    when p_event = 'purchase_credit' and p_role = 'tax_receivable' then 'debit'
    when p_event = 'purchase_credit' and p_role = 'accounts_payable' then 'credit'
    when p_event = 'supplier_payment_withholding' and p_role = 'accounts_payable' then 'debit'
    when p_event = 'supplier_payment_withholding' and p_role in ('cash', 'bank', 'withholding_payable') then 'credit'
    when p_event = 'customer_collection' and p_role in ('cash', 'bank', 'tax_receivable') then 'debit'
    when p_event = 'customer_collection' and p_role = 'accounts_receivable' then 'credit'
    when p_event = 'consignment_sale' and p_role in ('accounts_receivable', 'cash', 'bank') then 'debit'
    when p_event = 'consignment_sale' and p_role in ('consignment_payable', 'commission_income', 'tax_payable', 'fees_payable') then 'credit'
    when p_event = 'commission_accrued' and p_role = 'commission_expense' then 'debit'
    when p_event = 'commission_accrued' and p_role = 'commission_payable' then 'credit'
    when p_event = 'commission_paid' and p_role = 'commission_payable' then 'debit'
    when p_event = 'commission_paid' and p_role in ('cash', 'bank') then 'credit'
    when p_event = 'interest_income' and p_role = 'accounts_receivable' then 'debit'
    when p_event = 'interest_income' and p_role = 'interest_income' then 'credit'
    when p_event = 'transfer' and p_role = 'bank' then 'debit'
    when p_event = 'transfer' and p_role = 'cash' then 'credit'
    when p_event = 'credit_note' and p_role in ('sales_revenue', 'tax_payable', 'fees_payable') then 'debit'
    when p_event = 'credit_note' and p_role = 'accounts_receivable' then 'credit'
    when p_event = 'supplier_advance' and p_role = 'supplier_advance' then 'debit'
    when p_event = 'supplier_advance' and p_role in ('cash', 'bank') then 'credit'
    when p_event = 'supplier_advance_application' and p_role = 'accounts_payable' then 'debit'
    when p_event = 'supplier_advance_application' and p_role = 'supplier_advance' then 'credit'
    else null
  end
$function$;

-- Disparador de payments: copia de `enqueue_payment_accounting_event` de 20261203130000; solo agrega el pago con método «advance».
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

  if new.payable_id is not null and new.method = 'advance' then
    -- Se aplica un anticipo ya entregado al proveedor: no sale dinero, se cancela el anticipo contra la cuenta por pagar.
    v_event := public.enqueue_accounting_event(
      new.dealer_id, 'supplier_advance_application', 'payment_supplier', new.id, new.date,
      'Aplicación de anticipo a proveedor',
      jsonb_build_object('accounts_payable', new.amount, 'supplier_advance', new.amount),
      new.currency, coalesce(new.exchange_rate, 1),
      jsonb_build_object('payable_id', new.payable_id, 'advance_id', new.advance_id)
    );
    perform public.process_accounting_event(v_event);
  elsif new.payable_id is not null then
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

-- Guardar reglas: copia de `save_accounting_posting_rules` de 20261202182113 con los eventos y el rol nuevos.
create or replace function public.save_accounting_posting_rules(
  p_dealer_id uuid,
  p_rows jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_dealer uuid;
  v_count integer;
  v_row jsonb;
  v_event text;
  v_role text;
  v_account_id uuid;
begin
  if auth.role() = 'service_role' then
    v_dealer := p_dealer_id;
  else
    if not public.has_role(array['owner', 'admin', 'manager', 'finance']) then
      raise exception 'No tienes permisos para guardar reglas de contabilización.' using errcode = '42501';
    end if;
    v_dealer := public.current_dealer_id();
    if p_dealer_id is distinct from v_dealer then
      raise exception 'Las reglas no pertenecen a tu concesionario.' using errcode = '42501';
    end if;
  end if;

  if v_dealer is null or not exists (
    select 1 from public.dealers where id = v_dealer
  ) then
    raise exception 'Concesionario no encontrado.' using errcode = '22023';
  end if;

  if p_rows is null or jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'Las reglas deben ser un arreglo.' using errcode = '22023';
  end if;

  v_count := jsonb_array_length(p_rows);
  if v_count = 0 then
    raise exception 'El arreglo de reglas no contiene filas.' using errcode = '22023';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(v_row) is distinct from 'object'
      or jsonb_typeof(v_row->'event_type') is distinct from 'string'
      or jsonb_typeof(v_row->'role') is distinct from 'string'
      or jsonb_typeof(v_row->'account_id') is distinct from 'string'
    then
      raise exception 'Cada regla requiere event_type, role y account_id.' using errcode = '22023';
    end if;

    v_event := btrim(v_row->>'event_type');
    if v_event not in (
      'sale_credit',
      'sale_cash',
      'cost_of_sale',
      'purchase_credit',
      'supplier_payment_withholding',
      'customer_collection',
      'consignment_sale',
      'commission_accrued',
      'commission_paid',
      'interest_income',
      'transfer',
      'credit_note',
      'supplier_advance',
      'supplier_advance_application'
    ) then
      raise exception 'Evento contable inválido: %.', v_event using errcode = '22023';
    end if;

    v_role := btrim(v_row->>'role');
    if v_role not in (
      'inventory',
      'accounts_payable',
      'cash',
      'bank',
      'accounts_receivable',
      'sales_revenue',
      'tax_payable',
      'tax_receivable',
      'cost_of_sales',
      'consignment_payable',
      'commission_income',
      'commission_expense',
      'commission_payable',
      'withholding_payable',
      'interest_income',
      'fees_payable',
      'supplier_advance'
    ) then
      raise exception 'Rol contable inválido: %.', v_role using errcode = '22023';
    end if;

    begin
      v_account_id := btrim(v_row->>'account_id')::uuid;
    exception when invalid_text_representation then
      raise exception 'Cuenta contable inválida: %.', v_row->>'account_id' using errcode = '22023';
    end;
  end loop;

  if exists (
    select 1
    from jsonb_array_elements(p_rows) r
    group by btrim(r->>'event_type'), btrim(r->>'role')
    having count(*) > 1
  ) then
    raise exception 'El arreglo contiene combinaciones evento/rol duplicadas.' using errcode = '23505';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_rows) r
    left join public.accounting_accounts a
      on a.id = btrim(r->>'account_id')::uuid
     and a.dealer_id = v_dealer
    where a.id is null
  ) then
    raise exception 'Una regla referencia una cuenta inexistente en el concesionario.' using errcode = '23503';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_rows) r
    join public.accounting_accounts a
      on a.id = btrim(r->>'account_id')::uuid
     and a.dealer_id = v_dealer
    where not a.is_active or not a.is_postable
  ) then
    raise exception 'Una regla usa una cuenta inactiva o no imputable.' using errcode = '23514';
  end if;

  insert into public.accounting_posting_rules (
    dealer_id, event_type, role, account_id, created_by
  )
  select
    v_dealer,
    btrim(r->>'event_type'),
    btrim(r->>'role'),
    btrim(r->>'account_id')::uuid,
    v_actor
  from jsonb_array_elements(p_rows) r
  on conflict (dealer_id, event_type, role)
  do update set account_id = excluded.account_id;

  return v_count;
end;
$function$;

revoke all on function public.save_accounting_posting_rules(uuid, jsonb) from public, anon;
grant execute on function public.save_accounting_posting_rules(uuid, jsonb) to authenticated, service_role;


-- ---------------------------------------------------------------------------
-- 4. Registrar un anticipo: sale de un banco o de una caja y se contabiliza
-- ---------------------------------------------------------------------------
create or replace function public.record_supplier_advance(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_advance_id uuid,
  p_supplier_id uuid,
  p_amount numeric,
  p_advance_date date,
  p_method text,
  p_note text,
  p_exchange_rate numeric,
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
  v_existing public.supplier_advances%rowtype;
  v_cash_box public.cash_boxes%rowtype;
  v_bank public.bank_accounts%rowtype;
  v_currency public.currency;
  v_supplier_name text;
  v_role text;
  v_overrides jsonb;
  v_transaction_id uuid;
  v_reference text := nullif(btrim(coalesce(p_reference, '')), '');
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may record supplier advances' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_advance_id is null or p_supplier_id is null
    or p_amount is null or p_amount <= 0 or p_advance_date is null
    or p_method is null or p_method not in ('cash', 'transfer', 'check', 'card')
  then
    raise exception 'Invalid supplier advance details' using errcode = '22023';
  end if;
  if p_method = 'cash' and (p_cash_box_id is null or p_bank_account_id is not null) then
    raise exception 'Una entrega en efectivo sale de una caja' using errcode = '23514';
  end if;
  if p_method <> 'cash' and (p_bank_account_id is null or p_cash_box_id is not null) then
    raise exception 'Una entrega por transferencia, cheque o tarjeta sale de una cuenta bancaria' using errcode = '23514';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_existing from public.supplier_advances a where a.id = p_advance_id;
  if found then
    if v_existing.dealer_id is distinct from p_dealer_id
      or v_existing.supplier_id is distinct from p_supplier_id
      or v_existing.amount is distinct from p_amount
      or v_existing.advance_date is distinct from p_advance_date
      or v_existing.method is distinct from p_method
      or v_existing.cash_box_id is distinct from p_cash_box_id
      or v_existing.bank_account_id is distinct from p_bank_account_id
      or v_existing.record_status <> 'active'
    then
      raise exception 'Advance idempotency key is already associated with different or voided data' using errcode = '23505';
    end if;
    return p_advance_id;
  end if;

  select s.name into v_supplier_name
  from public.suppliers s
  where s.id = p_supplier_id and s.dealer_id = p_dealer_id;
  if not found then
    raise exception 'The supplier does not belong to this dealer' using errcode = 'P0002';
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
    if v_cash_box.balance < p_amount then
      raise exception 'The cash box does not have enough balance for this advance' using errcode = '23514';
    end if;
    v_currency := v_cash_box.currency;
    v_role := 'cash';
  else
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
    v_currency := v_bank.currency;
    v_role := 'bank';
  end if;

  if v_currency = 'USD' and (p_exchange_rate is null or p_exchange_rate <= 0) then
    raise exception 'Indica la tasa de cambio del anticipo en dólares' using errcode = '22023';
  end if;

  v_overrides := public.payment_account_overrides(p_dealer_id, v_role, p_bank_account_id, p_cash_box_id);
  if v_overrides = '{}'::jsonb then
    raise exception 'La cuenta bancaria o la caja no tiene cuenta contable asignada' using errcode = '23514';
  end if;

  insert into public.supplier_advances (
    id, dealer_id, supplier_id, advance_date, amount, currency, exchange_rate, method,
    cash_box_id, bank_account_id, reference, note, created_by
  ) values (
    p_advance_id, p_dealer_id, p_supplier_id, p_advance_date, p_amount, v_currency,
    case when v_currency = 'USD' then p_exchange_rate else null end, p_method,
    p_cash_box_id, p_bank_account_id, v_reference, nullif(btrim(coalesce(p_note, '')), ''), p_actor_id
  );

  -- El dinero sale del banco o de la caja: movimiento automático (categoría «Pagos»), sin asiento propio;
  -- el asiento único lo genera el anticipo.
  insert into public.transactions (
    dealer_id, cash_box_id, bank_account_id, type, amount, currency, counterparty, category, note, date,
    reference, exchange_rate, created_by
  ) values (
    p_dealer_id, p_cash_box_id, p_bank_account_id, 'expense', p_amount, v_currency,
    v_supplier_name, 'Pagos', coalesce(nullif(btrim(coalesce(p_note, '')), ''), 'Anticipo a proveedor'), p_advance_date,
    v_reference, case when v_currency = 'USD' then p_exchange_rate else null end, p_actor_id
  ) returning id into v_transaction_id;
  update public.supplier_advances set transaction_id = v_transaction_id where id = p_advance_id;

  perform public.post_accounting_event(
    p_dealer_id, p_actor_id, 'supplier_advance', 'supplier_advance', p_advance_id, p_advance_date,
    'Anticipo a proveedor: ' || v_supplier_name,
    jsonb_build_object('supplier_advance', p_amount, v_role, p_amount),
    v_currency, case when v_currency = 'USD' then p_exchange_rate else 1 end,
    jsonb_build_object('advance_id', p_advance_id, 'method', p_method) || v_overrides
  );

  return p_advance_id;
end;
$$;

revoke all on function public.record_supplier_advance(uuid, uuid, uuid, uuid, numeric, date, text, text, numeric, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.record_supplier_advance(uuid, uuid, uuid, uuid, numeric, date, text, text, numeric, uuid, uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 5. Aplicar un anticipo a una cuenta por pagar del mismo proveedor y moneda
-- ---------------------------------------------------------------------------
create or replace function public.apply_supplier_advance(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payment_id uuid,
  p_advance_id uuid,
  p_payable_id uuid,
  p_amount numeric,
  p_applied_on date,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.payments%rowtype;
  v_advance public.supplier_advances%rowtype;
  v_payable public.payables%rowtype;
  v_applied numeric(14, 2);
  v_settled numeric(14, 2);
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may apply supplier advances' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_payment_id is null or p_advance_id is null
    or p_payable_id is null or p_amount is null or p_amount <= 0 or p_applied_on is null
  then
    raise exception 'Invalid advance application details' using errcode = '22023';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_existing from public.payments p where p.id = p_payment_id;
  if found then
    if v_existing.dealer_id is distinct from p_dealer_id
      or v_existing.advance_id is distinct from p_advance_id
      or v_existing.payable_id is distinct from p_payable_id
      or v_existing.amount is distinct from p_amount
      or v_existing.date is distinct from p_applied_on
      or v_existing.record_status <> 'active'
    then
      raise exception 'Application idempotency key is already associated with different or voided data' using errcode = '23505';
    end if;
    return p_payment_id;
  end if;

  select * into v_advance
  from public.supplier_advances a
  where a.id = p_advance_id and a.dealer_id = p_dealer_id
  for update;
  if not found or v_advance.record_status <> 'active' then
    raise exception 'The advance is not active for this dealer' using errcode = 'P0002';
  end if;

  select * into v_payable
  from public.payables p
  where p.id = p_payable_id and p.dealer_id = p_dealer_id
  for update;
  if not found or v_payable.status <> 'open' then
    raise exception 'Payable is not open for this dealer' using errcode = 'P0002';
  end if;
  if v_payable.supplier_id is distinct from v_advance.supplier_id then
    raise exception 'El anticipo y la cuenta por pagar son de proveedores distintos' using errcode = '23514';
  end if;
  if v_payable.currency <> v_advance.currency then
    raise exception 'El anticipo y la cuenta por pagar tienen monedas distintas' using errcode = '23514';
  end if;
  if p_applied_on < v_advance.advance_date then
    raise exception 'El anticipo no se puede aplicar antes de su fecha de entrega' using errcode = '23514';
  end if;

  select coalesce(sum(p.amount), 0) into v_applied
  from public.payments p
  where p.dealer_id = p_dealer_id and p.advance_id = p_advance_id and p.record_status = 'active';
  if v_applied + p_amount > v_advance.amount + 0.005 then
    raise exception 'La aplicación excede el saldo del anticipo' using errcode = '23514';
  end if;

  select coalesce(sum(p.amount + coalesce(e.itbis_retained, 0) + coalesce(e.isr_retained, 0)), 0)
  into v_settled
  from public.payments p
  left join public.supplier_tax_document_payments e
    on e.payment_id = p.id and e.dealer_id = p.dealer_id and e.record_status = 'active'
  where p.dealer_id = p_dealer_id and p.payable_id = p_payable_id and p.record_status = 'active';
  if v_settled + p_amount > v_payable.amount + 0.005 then
    raise exception 'La aplicación excede el saldo de la cuenta por pagar' using errcode = '23514';
  end if;

  insert into public.payments (
    id, dealer_id, payable_id, amount, currency, method, date, note, created_by, exchange_rate, advance_id
  ) values (
    p_payment_id, p_dealer_id, p_payable_id, p_amount, v_payable.currency, 'advance', p_applied_on,
    nullif(btrim(coalesce(p_note, '')), ''), p_actor_id,
    case when v_payable.currency = 'USD' then v_advance.exchange_rate end, p_advance_id
  );

  -- El disparador de payments genera el asiento; si no quedó contabilizado, no se aplica el anticipo.
  if not exists (
    select 1 from public.journal_entries j
    where j.dealer_id = p_dealer_id and j.source_type = 'payment_supplier' and j.source_id = p_payment_id
      and j.status = 'posted' and j.reversal_of is null
  ) then
    raise exception 'No se pudo contabilizar la aplicación del anticipo. Revisa las reglas contables.' using errcode = '23514';
  end if;

  update public.payables
  set status = case when v_settled + p_amount >= v_payable.amount - 0.005 then 'paid'::public.payable_status else 'open'::public.payable_status end,
      paid_at = case when v_settled + p_amount >= v_payable.amount - 0.005 then p_applied_on::timestamptz else null end
  where id = p_payable_id and dealer_id = p_dealer_id;

  return p_payment_id;
end;
$$;

revoke all on function public.apply_supplier_advance(uuid, uuid, uuid, uuid, uuid, numeric, date, text) from public, anon, authenticated;
grant execute on function public.apply_supplier_advance(uuid, uuid, uuid, uuid, uuid, numeric, date, text) to service_role;

-- ---------------------------------------------------------------------------
-- 6. Anular un anticipo sin aplicaciones: el dinero vuelve al banco o a la caja y se reversa el asiento
--    (una aplicación se anula como cualquier pago a proveedor, con `void_supplier_payable_payment`)
-- ---------------------------------------------------------------------------
create or replace function public.void_supplier_advance(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_advance_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_advance public.supplier_advances%rowtype;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may void supplier advances' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'A void reason of at least five characters is required' using errcode = '22023';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_advance
  from public.supplier_advances a
  where a.id = p_advance_id and a.dealer_id = p_dealer_id
  for update;
  if not found or v_advance.record_status <> 'active' then
    raise exception 'The advance is not active for this dealer' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from public.payments p
    where p.dealer_id = p_dealer_id and p.advance_id = p_advance_id and p.record_status = 'active'
  ) then
    raise exception 'Anula primero las aplicaciones de este anticipo' using errcode = '23514';
  end if;

  update public.supplier_advances
  set record_status = 'voided', void_reason = btrim(p_reason), voided_at = now(), voided_by = p_actor_id
  where id = p_advance_id and dealer_id = p_dealer_id;

  if v_advance.transaction_id is not null then
    perform public.void_transaction_internal(p_dealer_id, p_actor_id, v_advance.transaction_id, p_reason, true);
  end if;
  perform public.reverse_accounting_source(p_dealer_id, 'supplier_advance', p_advance_id, current_date, btrim(p_reason));
end;
$$;

revoke all on function public.void_supplier_advance(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_supplier_advance(uuid, uuid, uuid, text) to service_role;
