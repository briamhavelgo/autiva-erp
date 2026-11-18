-- #21-#23: Trazabilidad (factura/vehículo/cliente), separación de tasas (fees_payable),
-- ventas en consignación al facturar y conciliación operativa evento-asiento.

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.customers'::regclass
      and contype = 'u'
      and pg_get_constraintdef(oid) like '%(dealer_id, id)%'
  ) then
    alter table public.customers
      add constraint customers_dealer_id_id_unique unique (dealer_id, id);
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. Trazabilidad en outbox y diario
-- ---------------------------------------------------------------------------

alter table public.accounting_event_outbox
  add column if not exists sale_order_id uuid,
  add column if not exists invoice_id uuid,
  add column if not exists vehicle_id uuid,
  add column if not exists customer_id uuid;

alter table public.journal_entries
  add column if not exists sale_order_id uuid,
  add column if not exists invoice_id uuid,
  add column if not exists vehicle_id uuid,
  add column if not exists customer_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'journal_entries_sale_order_fkey'
  ) then
    alter table public.journal_entries
      add constraint journal_entries_sale_order_fkey
      foreign key (dealer_id, sale_order_id)
      references public.sale_orders (dealer_id, id) on delete set null (sale_order_id);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'journal_entries_invoice_fkey'
  ) then
    alter table public.journal_entries
      add constraint journal_entries_invoice_fkey
      foreign key (invoice_id, dealer_id)
      references public.invoices (id, dealer_id) on delete set null (invoice_id);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'journal_entries_vehicle_fkey'
  ) then
    alter table public.journal_entries
      add constraint journal_entries_vehicle_fkey
      foreign key (dealer_id, vehicle_id)
      references public.vehicles (dealer_id, id) on delete set null (vehicle_id);
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'journal_entries_customer_fkey'
  ) then
    alter table public.journal_entries
      add constraint journal_entries_customer_fkey
      foreign key (dealer_id, customer_id)
      references public.customers (dealer_id, id) on delete set null (customer_id);
  end if;
end $$;

create index if not exists journal_entries_dealer_vehicle_idx
  on public.journal_entries (dealer_id, vehicle_id)
  where vehicle_id is not null;

create index if not exists journal_entries_dealer_invoice_idx
  on public.journal_entries (dealer_id, invoice_id)
  where invoice_id is not null;

create index if not exists journal_entries_dealer_customer_idx
  on public.journal_entries (dealer_id, customer_id)
  where customer_id is not null;

create index if not exists journal_entries_dealer_order_idx
  on public.journal_entries (dealer_id, sale_order_id)
  where sale_order_id is not null;

-- Backfill de referencias en asientos y outbox existentes
update public.journal_entries je
set
  invoice_id = i.id,
  sale_order_id = coalesce(je.sale_order_id, i.order_id),
  vehicle_id = coalesce(je.vehicle_id, o.vehicle_id),
  customer_id = coalesce(je.customer_id, i.customer_id, o.customer_id)
from public.invoices i
left join public.sale_orders o
  on o.id = i.order_id and o.dealer_id = i.dealer_id
where je.dealer_id = i.dealer_id
  and je.source_type in ('invoice_revenue', 'invoice_cost')
  and je.source_id = i.id
  and (je.invoice_id is null or je.vehicle_id is null or je.customer_id is null or je.sale_order_id is null);

update public.journal_entries je
set
  sale_order_id = coalesce(je.sale_order_id, p.sale_order_id, r.sale_order_id),
  invoice_id = coalesce(je.invoice_id, inv.id),
  vehicle_id = coalesce(je.vehicle_id, o.vehicle_id),
  customer_id = coalesce(je.customer_id, r.customer_id, o.customer_id)
from public.payments p
left join public.receivables r
  on r.id = p.receivable_id and r.dealer_id = p.dealer_id
left join public.sale_orders o
  on o.id = coalesce(p.sale_order_id, r.sale_order_id) and o.dealer_id = p.dealer_id
left join lateral (
  select i.id
  from public.invoices i
  where i.dealer_id = p.dealer_id
    and i.order_id = o.id
  order by i.created_at desc
  limit 1
) inv on true
where je.dealer_id = p.dealer_id
  and je.source_type = 'payment_collection'
  and je.source_id = p.id
  and (je.sale_order_id is null or je.invoice_id is null or je.vehicle_id is null or je.customer_id is null);

update public.accounting_event_outbox ob
set
  invoice_id = i.id,
  sale_order_id = coalesce(ob.sale_order_id, i.order_id),
  vehicle_id = coalesce(ob.vehicle_id, o.vehicle_id),
  customer_id = coalesce(ob.customer_id, i.customer_id, o.customer_id)
from public.invoices i
left join public.sale_orders o
  on o.id = i.order_id and o.dealer_id = i.dealer_id
where ob.dealer_id = i.dealer_id
  and ob.source_type in ('invoice_revenue', 'invoice_cost')
  and ob.source_id = i.id
  and (ob.invoice_id is null or ob.vehicle_id is null or ob.customer_id is null or ob.sale_order_id is null);

-- ---------------------------------------------------------------------------
-- 2. Rol fees_payable y reglas de consignación
-- ---------------------------------------------------------------------------

alter table public.accounting_posting_rules
  drop constraint if exists accounting_posting_rules_role_check;

alter table public.accounting_posting_rules
  add constraint accounting_posting_rules_role_check check (
    role in (
      'inventory',
      'accounts_payable',
      'cash',
      'bank',
      'accounts_receivable',
      'sales_revenue',
      'tax_payable',
      'tax_receivable',
      'fees_payable',
      'cost_of_sales',
      'consignment_payable',
      'commission_income',
      'commission_expense',
      'commission_payable',
      'withholding_payable',
      'interest_income'
    )
  );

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
    else null
  end
$function$;

-- ---------------------------------------------------------------------------
-- 3. Motor de posting con propagación de trazabilidad y fees_payable opcional
-- ---------------------------------------------------------------------------

drop function if exists public.post_accounting_event(
  uuid, uuid, text, text, uuid, date, text, jsonb, public.currency, numeric, jsonb
);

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
    select role, account_id, side
    from public.accounting_posting_rules
    where dealer_id = p_dealer_id and event_type = p_event_type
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

drop function if exists public.enqueue_accounting_event(
  uuid, text, text, uuid, date, text, jsonb, public.currency, numeric, jsonb
);

create or replace function public.enqueue_accounting_event(
  p_dealer_id uuid,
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
  v_id uuid;
begin
  insert into public.accounting_event_outbox (
    dealer_id, event_type, source_type, source_id, entry_date, description,
    amounts, currency, exchange_rate, metadata,
    sale_order_id, invoice_id, vehicle_id, customer_id
  ) values (
    p_dealer_id, p_event_type, p_source_type, p_source_id, p_entry_date,
    btrim(p_description), coalesce(p_amounts, '{}'::jsonb), p_currency,
    p_exchange_rate, coalesce(p_metadata, '{}'::jsonb),
    p_sale_order_id, p_invoice_id, p_vehicle_id, p_customer_id
  )
  on conflict (dealer_id, event_type, source_type, source_id)
  do update set
    entry_date = excluded.entry_date,
    description = excluded.description,
    amounts = excluded.amounts,
    currency = excluded.currency,
    exchange_rate = excluded.exchange_rate,
    metadata = excluded.metadata,
    sale_order_id = coalesce(excluded.sale_order_id, public.accounting_event_outbox.sale_order_id),
    invoice_id = coalesce(excluded.invoice_id, public.accounting_event_outbox.invoice_id),
    vehicle_id = coalesce(excluded.vehicle_id, public.accounting_event_outbox.vehicle_id),
    customer_id = coalesce(excluded.customer_id, public.accounting_event_outbox.customer_id),
    updated_at = now()
  returning id into v_id;
  return v_id;
end;
$function$;

create or replace function public.process_accounting_event(p_outbox_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event public.accounting_event_outbox%rowtype;
  v_entry uuid;
begin
  select * into v_event
  from public.accounting_event_outbox
  where id = p_outbox_id
  for update;
  if not found then
    raise exception 'Evento contable no encontrado.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_event.dealer_id::text || ':posting', 0));
  if v_event.status = 'processed' and v_event.processed_entry_id is not null then
    return v_event.processed_entry_id;
  end if;

  begin
    v_entry := public.post_accounting_event(
      v_event.dealer_id, null, v_event.event_type, v_event.source_type,
      v_event.source_id, v_event.entry_date, v_event.description,
      v_event.amounts, v_event.currency, v_event.exchange_rate, v_event.metadata,
      v_event.sale_order_id, v_event.invoice_id, v_event.vehicle_id, v_event.customer_id
    );
    update public.accounting_event_outbox
    set status = 'processed', attempts = attempts + 1, last_error = null,
        processed_entry_id = v_entry, updated_at = now()
    where id = p_outbox_id;
    return v_entry;
  exception when others then
    update public.accounting_event_outbox
    set status = 'failed', attempts = attempts + 1, last_error = sqlerrm,
        updated_at = now()
    where id = p_outbox_id;
    return null;
  end;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 4. Triggers de factura, costo y cobro con separación de tasas y consignación
-- ---------------------------------------------------------------------------

create or replace function public.enqueue_invoice_accounting_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event uuid;
  v_sale_type text;
  v_exchange_rate numeric;
  v_vehicle_id uuid;
  v_customer_id uuid;
  v_settlement text := 'cash';
  v_payment_method text;
  v_event_type text;
  v_amounts jsonb;
  v_fees numeric := 0;
  v_revenue numeric := 0;
  v_acq_type text;
  v_comm_rate numeric := 0;
  v_owner_amount numeric := 0;
  v_commission_amount numeric := 0;
  v_prof record;
begin
  select coalesce(o.sale_type::text, 'financed'), o.exchange_rate, o.vehicle_id, o.customer_id
  into v_sale_type, v_exchange_rate, v_vehicle_id, v_customer_id
  from public.sale_orders o
  where o.id = new.order_id and o.dealer_id = new.dealer_id;

  v_customer_id := coalesce(new.customer_id, v_customer_id);

  if v_vehicle_id is not null then
    select v.source::text into v_acq_type
    from public.vehicles v
    where v.id = v_vehicle_id and v.dealer_id = new.dealer_id;
  end if;

  if new.order_id is not null then
    select coalesce(sum(f.amount), 0) into v_fees
    from public.sale_order_fees f
    where f.dealer_id = new.dealer_id
      and f.sale_order_id = new.order_id
      and f.mode = 'additional';
  end if;

  if v_sale_type = 'cash' then
    select p.method into v_payment_method
    from public.payments p
    where p.dealer_id = new.dealer_id and p.sale_order_id = new.order_id and p.record_status = 'active'
    order by p.created_at desc limit 1;
    v_settlement := case when v_payment_method in ('transfer', 'card', 'check') then 'bank' else 'cash' end;
  end if;

  select sale_kind, cost_amount, owner_amount, commission_amount
  into v_prof
  from public.sale_profitability
  where dealer_id = new.dealer_id and invoice_id = new.id;

  if v_prof.sale_kind = 'consignment' or (v_prof.sale_kind is null and v_acq_type = 'consignment') then
    v_event_type := 'consignment_sale';
    v_revenue := greatest(new.total - coalesce(new.itbis, 0) - v_fees, 0);
    if v_prof.owner_amount is not null and v_prof.commission_amount is not null then
      v_owner_amount := v_prof.owner_amount;
      v_commission_amount := v_prof.commission_amount;
    else
      select coalesce(c.commission_rate, 0) into v_comm_rate
      from public.consignments c
      where c.dealer_id = new.dealer_id and c.vehicle_id = v_vehicle_id
      limit 1;
      v_commission_amount := round(v_revenue * coalesce(v_comm_rate, 0) / 100, 2);
      v_owner_amount := greatest(v_revenue - v_commission_amount, 0);
    end if;
    v_amounts := jsonb_build_object(
      case when v_sale_type = 'cash' then v_settlement else 'accounts_receivable' end, new.total,
      'consignment_payable', v_owner_amount,
      'commission_income', v_commission_amount,
      'tax_payable', coalesce(new.itbis, 0)
    );
  else
    v_revenue := greatest(new.total - coalesce(new.itbis, 0) - v_fees, 0);
    if v_sale_type = 'cash' then
      v_event_type := 'sale_cash';
      v_amounts := jsonb_build_object(
        v_settlement, new.total,
        'sales_revenue', v_revenue,
        'tax_payable', coalesce(new.itbis, 0)
      );
    else
      v_event_type := 'sale_credit';
      v_amounts := jsonb_build_object(
        'accounts_receivable', new.total,
        'sales_revenue', v_revenue,
        'tax_payable', coalesce(new.itbis, 0)
      );
    end if;
  end if;

  if v_fees > 0 then
    v_amounts := v_amounts || jsonb_build_object('fees_payable', v_fees);
  end if;

  v_event := public.enqueue_accounting_event(
    new.dealer_id, v_event_type, 'invoice_revenue', new.id, new.issue_date,
    'Factura ' || new.invoice_no, v_amounts, new.currency,
    case when new.currency = 'DOP' then 1 else v_exchange_rate end,
    jsonb_build_object('invoice_no', new.invoice_no, 'ncf', new.ncf, 'sale_type', v_sale_type, 'fees', v_fees),
    new.order_id, new.id, v_vehicle_id, v_customer_id
  );
  perform public.process_accounting_event(v_event);

  if v_prof.sale_kind = 'own' and v_prof.cost_amount is not null and v_prof.cost_amount > 0 then
    v_event := public.enqueue_accounting_event(
      new.dealer_id, 'cost_of_sale', 'invoice_cost', new.id, new.issue_date,
      'Costo de venta ' || new.invoice_no,
      jsonb_build_object('cost_of_sales', v_prof.cost_amount, 'inventory', v_prof.cost_amount),
      new.currency, case when new.currency = 'DOP' then 1 else v_exchange_rate end,
      jsonb_build_object('invoice_no', new.invoice_no),
      new.order_id, new.id, v_vehicle_id, v_customer_id
    );
    perform public.process_accounting_event(v_event);
  end if;
  return new;
end;
$function$;

create or replace function public.enqueue_sale_profitability_cost_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event uuid;
  v_customer_id uuid;
begin
  if new.sale_kind = 'own' and new.cost_amount is not null and new.cost_amount > 0 then
    select coalesce(i.customer_id, o.customer_id)
    into v_customer_id
    from public.sale_orders o
    left join public.invoices i on i.id = new.invoice_id and i.dealer_id = new.dealer_id
    where o.id = new.sale_order_id and o.dealer_id = new.dealer_id;

    v_event := public.enqueue_accounting_event(
      new.dealer_id, 'cost_of_sale', 'invoice_cost', new.invoice_id, new.recognized_at,
      'Costo histórico por VIN',
      jsonb_build_object('cost_of_sales', new.cost_amount, 'inventory', new.cost_amount),
      new.sale_currency, new.exchange_rate,
      jsonb_build_object('sale_order_id', new.sale_order_id, 'vehicle_id', new.vehicle_id),
      new.sale_order_id, new.invoice_id, new.vehicle_id, v_customer_id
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
  v_settlement := case when new.method in ('transfer', 'card', 'check') then 'bank' else 'cash' end;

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

-- ---------------------------------------------------------------------------
-- 5. Conciliación operativa evento original vs. asientos
-- ---------------------------------------------------------------------------

create or replace function public.get_accounting_event_reconciliation(
  p_from date default null,
  p_to date default null
)
returns table (
  event_scope text,
  source_type text,
  source_id uuid,
  document_no text,
  event_date date,
  currency public.currency,
  expected_amount numeric,
  posted_amount numeric,
  outbox_status text,
  last_error text,
  journal_entry_id uuid,
  entry_no bigint,
  vehicle_id uuid,
  customer_id uuid,
  invoice_id uuid,
  reconciliation_status text
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_dealer uuid := public.current_dealer_id();
begin
  if auth.role() <> 'service_role' then
    if v_dealer is null or not public.has_role(array['owner', 'admin', 'manager', 'finance']) then
      raise exception 'No tienes permisos para consultar la conciliación contable.' using errcode = '42501';
    end if;
  end if;

  return query
  with ops as (
    select
      'Factura'::text as event_scope,
      'invoice_revenue'::text as source_type,
      i.id as source_id,
      i.invoice_no as document_no,
      i.issue_date as event_date,
      i.currency,
      i.total as expected_amount,
      o.vehicle_id,
      coalesce(i.customer_id, o.customer_id) as customer_id,
      i.id as invoice_id
    from public.invoices i
    left join public.sale_orders o
      on o.id = i.order_id and o.dealer_id = i.dealer_id
    where i.dealer_id = v_dealer
      and i.status <> 'annulled'
      and (p_from is null or i.issue_date >= p_from)
      and (p_to is null or i.issue_date <= p_to)

    union all

    select
      'Costo de venta'::text as event_scope,
      'invoice_cost'::text as source_type,
      sp.invoice_id as source_id,
      coalesce(i.invoice_no, sp.invoice_id::text) as document_no,
      sp.recognized_at as event_date,
      sp.sale_currency as currency,
      sp.cost_amount as expected_amount,
      sp.vehicle_id,
      coalesce(i.customer_id, o.customer_id) as customer_id,
      sp.invoice_id
    from public.sale_profitability sp
    left join public.invoices i
      on i.id = sp.invoice_id and i.dealer_id = sp.dealer_id
    left join public.sale_orders o
      on o.id = sp.sale_order_id and o.dealer_id = sp.dealer_id
    where sp.dealer_id = v_dealer
      and sp.sale_kind = 'own'
      and coalesce(sp.cost_amount, 0) > 0
      and (p_from is null or sp.recognized_at >= p_from)
      and (p_to is null or sp.recognized_at <= p_to)

    union all

    select
      'Cobro'::text as event_scope,
      'payment_collection'::text as source_type,
      p.id as source_id,
      coalesce(nullif(btrim(p.note), ''), p.method || ' · ' || left(p.id::text, 8)) as document_no,
      p.date as event_date,
      p.currency,
      (p.amount + coalesce(p.itbis_retained, 0)) as expected_amount,
      o.vehicle_id,
      coalesce(r.customer_id, o.customer_id) as customer_id,
      inv.id as invoice_id
    from public.payments p
    left join public.receivables r
      on r.id = p.receivable_id and r.dealer_id = p.dealer_id
    left join public.sale_orders o
      on o.id = coalesce(p.sale_order_id, r.sale_order_id) and o.dealer_id = p.dealer_id
    left join lateral (
      select i.id
      from public.invoices i
      where i.dealer_id = p.dealer_id and i.order_id = o.id
      order by i.created_at desc
      limit 1
    ) inv on true
    where p.dealer_id = v_dealer
      and p.record_status = 'active'
      and p.payable_id is null
      and (
        p.receivable_id is not null
        or (p.sale_order_id is not null and coalesce(o.sale_type::text, 'financed') = 'financed')
      )
      and (p_from is null or p.date >= p_from)
      and (p_to is null or p.date <= p_to)
  ),
  matched as (
    select
      ops.*,
      ob.status as outbox_status,
      ob.last_error,
      je.id as journal_entry_id,
      je.entry_no,
      coalesce(sum(jl.debit), 0) as posted_amount
    from ops
    left join public.accounting_event_outbox ob
      on ob.dealer_id = v_dealer
     and ob.source_type = ops.source_type
     and ob.source_id = ops.source_id
    left join public.journal_entries je
      on je.dealer_id = v_dealer
     and je.source_type = ops.source_type
     and je.source_id = ops.source_id
     and je.reversal_of is null
     and je.status = 'posted'
    left join public.journal_lines jl
      on jl.dealer_id = je.dealer_id
     and jl.entry_id = je.id
    group by
      ops.event_scope, ops.source_type, ops.source_id, ops.document_no,
      ops.event_date, ops.currency, ops.expected_amount, ops.vehicle_id,
      ops.customer_id, ops.invoice_id, ob.status, ob.last_error, je.id, je.entry_no
  )
  select
    m.event_scope,
    m.source_type,
    m.source_id,
    m.document_no,
    m.event_date,
    m.currency,
    m.expected_amount,
    m.posted_amount,
    m.outbox_status,
    m.last_error,
    m.journal_entry_id,
    m.entry_no,
    m.vehicle_id,
    m.customer_id,
    m.invoice_id,
    case
      when m.journal_entry_id is not null and round(m.posted_amount, 2) = round(m.expected_amount, 2) then 'reconciled'
      when m.journal_entry_id is not null then 'amount_mismatch'
      when m.outbox_status = 'failed' then 'failed'
      when m.outbox_status = 'pending' then 'pending'
      else 'missing'
    end as reconciliation_status
  from matched m
  order by m.event_date desc, m.event_scope, m.document_no;
end;
$function$;

revoke all on function public.accounting_posting_side(text, text) from public, anon, authenticated;
revoke all on function public.post_accounting_event(uuid, uuid, text, text, uuid, date, text, jsonb, public.currency, numeric, jsonb, uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.post_accounting_event(uuid, uuid, text, text, uuid, date, text, jsonb, public.currency, numeric, jsonb, uuid, uuid, uuid, uuid) to service_role;
revoke all on function public.enqueue_accounting_event(uuid, text, text, uuid, date, text, jsonb, public.currency, numeric, jsonb, uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.enqueue_accounting_event(uuid, text, text, uuid, date, text, jsonb, public.currency, numeric, jsonb, uuid, uuid, uuid, uuid) to service_role;
revoke all on function public.get_accounting_event_reconciliation(date, date) from public, anon;
grant execute on function public.get_accounting_event_reconciliation(date, date) to authenticated, service_role;

-- Permitir lectura de vehículos al rol finance para trazabilidad contable por unidad
drop policy if exists tenant_select on public.vehicles;
create policy tenant_select on public.vehicles
  for select to authenticated
  using (
    (dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin', 'manager', 'finance', 'viewer', 'sales', 'service', 'mechanic']))
    or public.is_superadmin()
  );
