-- Card #43: Contabilización y reversa de pagos al propietario de consignación
-- y pago/reversa de comisiones con caja/banco real, tasa USD y trazabilidad.

-- ---------------------------------------------------------------------------
-- 1. Nuevo evento contable: consignment_settlement_payment
-- ---------------------------------------------------------------------------
alter table public.accounting_posting_rules
  drop constraint accounting_posting_rules_event_type_check;

alter table public.accounting_posting_rules
  add constraint accounting_posting_rules_event_type_check check (
    event_type in (
      'sale_credit', 'sale_cash', 'cost_of_sale', 'purchase_credit',
      'supplier_payment_withholding', 'customer_collection', 'consignment_sale',
      'consignment_settlement_payment',
      'commission_accrued', 'commission_paid', 'interest_income', 'transfer',
      'credit_note', 'source_reversal',
      'supplier_advance', 'supplier_advance_application',
      'supplier_credit_note'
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
    when p_event = 'consignment_settlement_payment' and p_role = 'consignment_payable' then 'debit'
    when p_event = 'consignment_settlement_payment' and p_role in ('cash', 'bank') then 'credit'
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
    when p_event = 'supplier_credit_note' and p_role = 'accounts_payable' then 'debit'
    when p_event = 'supplier_credit_note' and p_role in ('inventory', 'tax_receivable') then 'credit'
    else null
  end
$function$;

revoke all on function public.accounting_posting_side(text, text) from public, anon, authenticated;
grant execute on function public.accounting_posting_side(text, text) to service_role;

-- Backfill consignment_settlement_payment rules for dealers that already configured accounting
insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
select distinct r.dealer_id, 'consignment_settlement_payment', r.role, r.account_id
from public.accounting_posting_rules r
where r.role in ('consignment_payable', 'cash', 'bank')
  and not exists (
    select 1 from public.accounting_posting_rules x
    where x.dealer_id = r.dealer_id
      and x.event_type = 'consignment_settlement_payment'
      and x.role = r.role
  )
on conflict (dealer_id, event_type, role) do nothing;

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
      'consignment_settlement_payment',
      'commission_accrued',
      'commission_paid',
      'interest_income',
      'transfer',
      'credit_note',
      'supplier_advance',
      'supplier_advance_application',
      'supplier_credit_note'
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

-- Update post_accounting_event to require settlement for consignment_settlement_payment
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
    select ov.role, ov.account_id, public.accounting_posting_side(p_event_type, ov.role)
    from ov
    where public.accounting_posting_side(p_event_type, ov.role) is not null
      and not exists (
        select 1 from public.accounting_posting_rules r
        where r.dealer_id = p_dealer_id and r.event_type = p_event_type and r.role = ov.role
      )
    order by role
  loop
    if v_rule.role in ('cash', 'bank') and (p_metadata ? 'settlement_channel') then
      continue when p_metadata->>'settlement_channel' <> v_rule.role;
    end if;

    v_optional := v_rule.role in (
      'tax_payable', 'tax_receivable', 'fees_payable',
      'withholding_payable', 'cash', 'bank'
    ) or (p_event_type = 'consignment_sale' and v_rule.role = 'accounts_receivable');

    if v_rule.role in ('cash', 'bank') then
      v_amount := coalesce(
        nullif(btrim(p_amounts->>v_rule.role), '')::numeric,
        nullif(btrim(p_amounts->>'settlement'), '')::numeric
      );
    else
      v_amount := nullif(btrim(p_amounts->>v_rule.role), '')::numeric;
    end if;

    if v_amount is null or v_amount = 0 then
      if v_optional then
        continue;
      end if;
      raise exception 'Falta el importe del rol % para el evento %.', v_rule.role, p_event_type using errcode = '23514';
    end if;
    if v_amount < 0 then
      raise exception 'El importe de % no puede ser negativo.', v_rule.role using errcode = '23514';
    end if;

    if v_rule.role in ('cash', 'bank') then v_has_settlement := true; end if;

    insert into public.journal_lines (
      dealer_id, entry_id, account_id, debit, credit,
      currency, base_debit, base_credit, exchange_rate, memo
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

  if p_event_type in ('sale_cash', 'customer_collection', 'supplier_payment_withholding', 'commission_paid', 'consignment_settlement_payment')
    and not v_has_settlement
  then
    raise exception 'Falta la cuenta de caja o banco para el evento %.', p_event_type using errcode = '23514';
  end if;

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
-- 2. Columnas nuevas en consignment_settlement_payments y commissions
-- ---------------------------------------------------------------------------
alter table public.consignment_settlement_payments
  add column if not exists exchange_rate numeric(12,6) not null default 1
  check (exchange_rate > 0);

alter table public.commissions
  add column if not exists paid_by uuid references auth.users(id),
  add column if not exists payment_method text check (payment_method in ('cash', 'transfer', 'check')),
  add column if not exists cash_box_id uuid references public.cash_boxes(id),
  add column if not exists bank_account_id uuid references public.bank_accounts(id),
  add column if not exists payment_date date,
  add column if not exists payment_reference text,
  add column if not exists payment_note text,
  add column if not exists exchange_rate numeric(12,6) not null default 1 check (exchange_rate > 0),
  add column if not exists transaction_id uuid references public.transactions(id),
  add column if not exists payment_source_id uuid,
  add column if not exists void_reason text,
  add column if not exists voided_at timestamptz,
  add column if not exists voided_by uuid references auth.users(id);

-- Clasificar movimientos automáticos de comisiones
create or replace function public.classify_finance_transaction_origin()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.origin_type = 'legacy' and (
    new.sale_order_id is not null
    or new.category in ('Cobros', 'Pagos', 'Ventas', 'Consignaciones', 'Comisiones')
  ) then
    new.origin_type := 'automatic';
  end if;
  return new;
end;
$function$;

revoke all on function public.classify_finance_transaction_origin() from public, anon, authenticated, service_role;

-- Update process_accounting_event with source-active guards for consignment_settlement_payment & commission_paid
create or replace function public.process_accounting_event(p_outbox_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event public.accounting_event_outbox%rowtype;
  v_entry uuid;
  v_source_active boolean;
begin
  select * into v_event
  from public.accounting_event_outbox
  where id = p_outbox_id;
  if not found then
    raise exception 'Evento contable no encontrado.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_event.dealer_id::text || ':posting', 0));

  v_source_active := null;
  if v_event.source_type in ('invoice_revenue', 'invoice_cost') then
    select i.status <> 'cancelled' into v_source_active
    from public.invoices i
    where i.id = v_event.source_id and i.dealer_id = v_event.dealer_id
    for share;
    if not found then v_source_active := false; end if;
  elsif v_event.source_type = 'payment_collection' then
    select p.record_status = 'active' into v_source_active
    from public.payments p
    where p.id = v_event.source_id and p.dealer_id = v_event.dealer_id
    for share;
    if not found then v_source_active := false; end if;
  elsif v_event.source_type = 'payment_supplier'
    and v_event.event_type = 'supplier_payment_withholding' then
    select p.record_status = 'active' and p.method <> 'advance' and p.payable_id is not null
      into v_source_active
    from public.payments p
    where p.id = v_event.source_id and p.dealer_id = v_event.dealer_id
    for share;
    if not found then v_source_active := false; end if;
  elsif v_event.source_type = 'supplier_tax_document' then
    select d.record_status = 'active' into v_source_active
    from public.supplier_tax_documents d
    where d.id = v_event.source_id and d.dealer_id = v_event.dealer_id
    for share;
    if not found then v_source_active := false; end if;
  elsif v_event.source_type = 'consignment_settlement_payment' then
    select p.status = 'active' into v_source_active
    from public.consignment_settlement_payments p
    where p.id = v_event.source_id and p.dealer_id = v_event.dealer_id
    for share;
    if not found then v_source_active := false; end if;
  elsif v_event.source_type = 'commission_paid' then
    select exists (
      select 1 from public.commissions c
      where c.dealer_id = v_event.dealer_id
        and c.status = 'paid'
        and (c.payment_source_id = v_event.source_id or (c.payment_source_id is null and c.id = v_event.source_id))
    ) into v_source_active;
  end if;

  select * into v_event
  from public.accounting_event_outbox
  where id = p_outbox_id
  for update;
  if not found then
    raise exception 'Evento contable no encontrado.' using errcode = '22023';
  end if;

  if v_event.status = 'processed' and v_event.processed_entry_id is not null then
    return v_event.processed_entry_id;
  end if;

  begin
    if v_event.event_type <> 'source_reversal' and v_source_active is false then
      raise exception 'No se contabiliza un origen anulado o inexistente.' using errcode = '23514';
    end if;

    if v_event.event_type = 'source_reversal' then
      v_entry := public.reverse_accounting_source(
        v_event.dealer_id, v_event.source_type, v_event.source_id, v_event.entry_date,
        coalesce(v_event.description, 'Anulación: ' || coalesce(v_event.source_type, ''))
      );
    else
      v_entry := public.post_accounting_event(
        v_event.dealer_id, null, v_event.event_type, v_event.source_type,
        v_event.source_id, v_event.entry_date, v_event.description, v_event.amounts,
        v_event.currency, v_event.exchange_rate, v_event.metadata,
        v_event.sale_order_id, v_event.invoice_id, v_event.vehicle_id, v_event.customer_id
      );
    end if;
    update public.accounting_event_outbox
    set status = 'processed', attempts = attempts + 1, last_error = null,
        processed_entry_id = v_entry, updated_at = now()
    where id = p_outbox_id;
    return v_entry;
  exception when others then
    update public.accounting_event_outbox
    set status = 'failed', attempts = attempts + 1, last_error = sqlerrm, updated_at = now()
    where id = p_outbox_id;
    return null;
  end;
end;
$function$;

revoke all on function public.process_accounting_event(uuid) from public, anon, authenticated;
grant execute on function public.process_accounting_event(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Pago y anulación al propietario de consignación con asiento contable
-- ---------------------------------------------------------------------------
drop function if exists public.pay_consignment_settlement(uuid, uuid, uuid, uuid, numeric, date, text, uuid, uuid, text);

create function public.pay_consignment_settlement(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payment_id uuid,
  p_settlement_id uuid,
  p_amount numeric,
  p_payment_date date,
  p_method text,
  p_cash_box_id uuid,
  p_bank_account_id uuid,
  p_note text,
  p_exchange_rate numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_settlement public.consignment_settlements%rowtype;
  v_consignment public.consignments%rowtype;
  v_vehicle public.vehicles%rowtype;
  v_box public.cash_boxes%rowtype;
  v_bank public.bank_accounts%rowtype;
  v_existing public.consignment_settlement_payments%rowtype;
  v_paid numeric(14,2);
  v_amount numeric(14,2);
  v_rate numeric(12,6);
  v_txn_id uuid;
  v_channel text;
  v_overrides jsonb;
  v_event uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_today date := (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el flujo del servidor puede registrar pagos al propietario' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_payment_id is null or p_settlement_id is null
    or p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2)
    or p_payment_date is null or p_method is null or p_method not in ('cash', 'transfer', 'check')
    or (v_note is not null and char_length(v_note) > 500)
  then
    raise exception 'Datos de pago inválidos' using errcode = '22023';
  end if;
  if p_payment_date > v_today then
    raise exception 'La fecha del pago no puede ser futura' using errcode = '23514';
  end if;
  if p_method = 'cash' and (p_cash_box_id is null or p_bank_account_id is not null) then
    raise exception 'Selecciona la caja de la que sale el efectivo' using errcode = '22023';
  end if;
  if p_method <> 'cash' and (p_bank_account_id is null or p_cash_box_id is not null) then
    raise exception 'Selecciona la cuenta bancaria de la que sale el pago' using errcode = '22023';
  end if;

  v_amount := round(p_amount, 2);
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));

  select * into v_existing from public.consignment_settlement_payments p where p.id = p_payment_id;
  if found then
    if v_existing.dealer_id is distinct from p_dealer_id
      or v_existing.settlement_id is distinct from p_settlement_id
      or v_existing.amount is distinct from v_amount
      or v_existing.payment_date is distinct from p_payment_date
      or v_existing.method is distinct from p_method
      or v_existing.status <> 'active'
    then
      raise exception 'La clave del pago ya está asociada a otros datos o a un pago anulado' using errcode = '23505';
    end if;
    return v_existing.id;
  end if;

  select * into v_settlement
  from public.consignment_settlements s
  where s.id = p_settlement_id and s.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'La liquidación no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_settlement.status <> 'open' then
    raise exception 'La liquidación no está abierta para pagos' using errcode = '23514';
  end if;

  if v_settlement.currency = 'DOP' then
    v_rate := 1;
  else
    if p_exchange_rate is null or p_exchange_rate <= 0 then
      raise exception 'La tasa DOP por USD es obligatoria para pagos en USD' using errcode = '22023';
    end if;
    v_rate := round(p_exchange_rate, 6);
  end if;

  select coalesce(sum(p.amount), 0)::numeric(14,2) into v_paid
  from public.consignment_settlement_payments p
  where p.settlement_id = p_settlement_id and p.status = 'active';
  if v_paid + v_amount > v_settlement.owner_amount then
    raise exception 'El pago excede el saldo pendiente con el propietario' using errcode = '23514';
  end if;

  if p_method = 'cash' then
    select * into v_box from public.cash_boxes c where c.id = p_cash_box_id and c.dealer_id = p_dealer_id for update;
    if not found then raise exception 'La caja no pertenece a este concesionario' using errcode = 'P0002'; end if;
    if not v_box.is_active or v_box.open_at is null or v_box.closed_at is not null then
      raise exception 'La caja seleccionada no está abierta' using errcode = '23514';
    end if;
    if v_box.currency <> v_settlement.currency then
      raise exception 'La moneda de la caja no coincide con la liquidación' using errcode = '23514';
    end if;
    if coalesce(v_box.balance, 0) < v_amount then
      raise exception 'La caja no tiene saldo suficiente para este pago' using errcode = '23514';
    end if;
    v_channel := 'cash';
  else
    select * into v_bank from public.bank_accounts b where b.id = p_bank_account_id and b.dealer_id = p_dealer_id for update;
    if not found then raise exception 'La cuenta bancaria no pertenece a este concesionario' using errcode = 'P0002'; end if;
    if not v_bank.is_active then raise exception 'La cuenta bancaria no está activa' using errcode = '23514'; end if;
    if v_bank.currency <> v_settlement.currency then
      raise exception 'La moneda de la cuenta no coincide con la liquidación' using errcode = '23514';
    end if;
    v_channel := 'bank';
  end if;

  select * into v_consignment from public.consignments c where c.id = v_settlement.consignment_id;
  select * into v_vehicle from public.vehicles v where v.id = v_settlement.vehicle_id;

  insert into public.transactions (
    dealer_id, cash_box_id, bank_account_id, type, amount, currency, exchange_rate,
    counterparty, category, note, date, created_by
  ) values (
    p_dealer_id, p_cash_box_id, p_bank_account_id, 'expense', v_amount, v_settlement.currency, v_rate,
    v_consignment.owner_name, 'Consignaciones',
    coalesce(nullif(btrim(p_note), ''), 'Pago al propietario · ' || coalesce(nullif(v_vehicle.stock_no, ''), v_vehicle.vin)),
    p_payment_date, p_actor_id
  ) returning id into v_txn_id;

  insert into public.consignment_settlement_payments (
    id, dealer_id, settlement_id, amount, currency, exchange_rate, payment_date,
    method, cash_box_id, bank_account_id, transaction_id, note, created_by
  ) values (
    p_payment_id, p_dealer_id, p_settlement_id, v_amount, v_settlement.currency, v_rate, p_payment_date,
    p_method, p_cash_box_id, p_bank_account_id, v_txn_id, nullif(btrim(p_note), ''), p_actor_id
  );

  if v_paid + v_amount >= v_settlement.owner_amount then
    update public.consignment_settlements set status = 'paid' where id = p_settlement_id;
  end if;

  v_overrides := public.payment_account_overrides(
    p_dealer_id, v_channel,
    case when v_channel = 'bank' then p_bank_account_id else null end,
    case when v_channel = 'cash' then p_cash_box_id else null end
  );

  insert into public.accounting_event_outbox (
    dealer_id, event_type, source_type, source_id, entry_date, description,
    amounts, currency, exchange_rate, metadata, sale_order_id, vehicle_id
  ) values (
    p_dealer_id, 'consignment_settlement_payment', 'consignment_settlement_payment', p_payment_id,
    p_payment_date,
    'Pago al propietario consignación (' || coalesce(v_consignment.owner_name, '') || ')',
    jsonb_build_object('consignment_payable', v_amount, v_channel, v_amount),
    v_settlement.currency, v_rate,
    jsonb_build_object(
      'settlement_channel', v_channel,
      'settlement_id', p_settlement_id,
      'transaction_id', v_txn_id
    ) || coalesce(v_overrides, '{}'::jsonb),
    v_settlement.sale_order_id, v_settlement.vehicle_id
  )
  on conflict (dealer_id, event_type, source_type, source_id) do nothing
  returning id into v_event;

  if v_event is not null then
    perform public.process_accounting_event(v_event);
  end if;

  return p_payment_id;
end;
$function$;

revoke all on function public.pay_consignment_settlement(uuid, uuid, uuid, uuid, numeric, date, text, uuid, uuid, text, numeric) from public, anon, authenticated;
grant execute on function public.pay_consignment_settlement(uuid, uuid, uuid, uuid, numeric, date, text, uuid, uuid, text, numeric) to service_role;

create or replace function public.void_consignment_settlement_payment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payment_id uuid,
  p_reason text,
  p_reversal_cash_box_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payment public.consignment_settlement_payments%rowtype;
  v_transaction public.transactions%rowtype;
  v_original_cash_box public.cash_boxes%rowtype;
  v_reversal_cash_box public.cash_boxes%rowtype;
  v_reversal_transaction_id uuid;
  v_reverse_event uuid;
  v_reclass_entry uuid;
  v_base_amount numeric(14,2);
  v_today date := (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el flujo del servidor puede anular pagos al propietario' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 then
    raise exception 'Indica un motivo de anulación de al menos cinco caracteres' using errcode = '22023';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));

  select * into v_payment
  from public.consignment_settlement_payments p
  where p.id = p_payment_id and p.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'El pago no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_payment.status <> 'active' then
    raise exception 'El pago ya está anulado' using errcode = '23514';
  end if;

  perform 1
  from public.consignment_settlements s
  where s.id = v_payment.settlement_id and s.dealer_id = p_dealer_id
  for update;

  select * into v_transaction
  from public.transactions t
  where t.id = v_payment.transaction_id and t.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'El movimiento del pago no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_transaction.record_status <> 'active' then
    raise exception 'El movimiento del pago ya está anulado' using errcode = '23514';
  end if;
  if v_transaction.type <> 'expense' or v_transaction.amount <> v_payment.amount then
    raise exception 'El movimiento no coincide con el pago al propietario' using errcode = '23514';
  end if;

  if v_payment.method = 'cash' then
    if v_transaction.cash_box_id is distinct from v_payment.cash_box_id then
      raise exception 'El movimiento no coincide con la caja del pago' using errcode = '23514';
    end if;

    select * into v_original_cash_box
    from public.cash_boxes c
    where c.id = v_payment.cash_box_id and c.dealer_id = p_dealer_id
    for update;
    if not found then
      raise exception 'La caja original no existe para este concesionario' using errcode = 'P0002';
    end if;

    if v_original_cash_box.open_at is null or v_original_cash_box.closed_at is not null then
      if p_reversal_cash_box_id is null then
        raise exception 'Selecciona una caja abierta de la misma moneda para registrar la reversa' using errcode = '23514';
      end if;

      select * into v_reversal_cash_box
      from public.cash_boxes c
      where c.id = p_reversal_cash_box_id and c.dealer_id = p_dealer_id
      for update;
      if not found then
        raise exception 'La caja de reversa no pertenece a este concesionario' using errcode = 'P0002';
      end if;
      if not v_reversal_cash_box.is_active
        or v_reversal_cash_box.open_at is null
        or v_reversal_cash_box.closed_at is not null
      then
        raise exception 'La caja de reversa no está abierta' using errcode = '23514';
      end if;
      if v_reversal_cash_box.currency <> v_payment.currency then
        raise exception 'La caja de reversa debe usar la misma moneda del pago' using errcode = '23514';
      end if;

      insert into public.transactions (
        dealer_id, cash_box_id, type, amount, currency, exchange_rate,
        counterparty, category, note, date, created_by
      ) values (
        p_dealer_id, p_reversal_cash_box_id, 'income', v_payment.amount, v_payment.currency, v_payment.exchange_rate,
        v_transaction.counterparty, 'Consignaciones',
        'Reversa del pago al propietario ' || p_payment_id::text || ': ' || btrim(p_reason),
        v_today, p_actor_id
      ) returning id into v_reversal_transaction_id;
    else
      if p_reversal_cash_box_id is not null then
        raise exception 'La caja original sigue abierta; no se necesita otra caja para la reversa' using errcode = '22023';
      end if;
      perform public.void_transaction_internal(p_dealer_id, p_actor_id, v_payment.transaction_id, p_reason, true);
    end if;
  else
    if p_reversal_cash_box_id is not null then
      raise exception 'Solo los pagos en efectivo admiten una caja de reversa' using errcode = '22023';
    end if;
    perform public.void_transaction_internal(p_dealer_id, p_actor_id, v_payment.transaction_id, p_reason, true);
  end if;

  update public.consignment_settlement_payments
  set status = 'void',
      reversal_transaction_id = v_reversal_transaction_id,
      voided_at = now(),
      voided_by = p_actor_id,
      void_reason = btrim(p_reason)
  where id = p_payment_id and dealer_id = p_dealer_id;

  update public.consignment_settlements
  set status = 'open'
  where id = v_payment.settlement_id and dealer_id = p_dealer_id and status = 'paid';

  if exists (
    select 1 from public.journal_entries j
    where j.dealer_id = p_dealer_id
      and j.source_type = 'consignment_settlement_payment'
      and j.source_id = p_payment_id
      and j.status = 'posted'
      and j.reversal_of is null
  ) then
    insert into public.accounting_event_outbox (
      dealer_id, event_type, source_type, source_id, entry_date, description, amounts, currency, exchange_rate, metadata
    ) values (
      p_dealer_id, 'source_reversal', 'consignment_settlement_payment', p_payment_id,
      v_today, 'Anulación: pago al propietario consignación', '{}'::jsonb, 'DOP', 1, '{}'::jsonb
    )
    on conflict (dealer_id, event_type, source_type, source_id) do nothing
    returning id into v_reverse_event;

    if v_reverse_event is not null then
      perform public.process_accounting_event(v_reverse_event);
    end if;

    -- Si la caja original estaba cerrada y la caja de reversa usa otra cuenta contable, reclasificar entre cajas.
    if v_reversal_transaction_id is not null
      and v_original_cash_box.accounting_account_id is not null
      and v_reversal_cash_box.accounting_account_id is not null
      and v_original_cash_box.accounting_account_id is distinct from v_reversal_cash_box.accounting_account_id
      and exists (
        select 1 from public.accounting_periods ap
        where ap.dealer_id = p_dealer_id and ap.status = 'open'
          and ap.starts_on <= v_today and ap.ends_on >= v_today
      )
    then
      v_base_amount := round(v_payment.amount * v_payment.exchange_rate, 2);
      insert into public.journal_entries (
        dealer_id, entry_date, description, source_type, source_id, status, created_by
      ) values (
        p_dealer_id, v_today, 'Reclasificación caja reversa pago consignación',
        'transaction_transfer', v_reversal_transaction_id, 'draft', p_actor_id
      ) returning id into v_reclass_entry;

      insert into public.journal_lines (
        dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, exchange_rate, memo
      ) values
      (
        p_dealer_id, v_reclass_entry, v_reversal_cash_box.accounting_account_id,
        v_payment.amount, 0, v_payment.currency, v_base_amount, 0,
        case when v_payment.currency = 'USD' then v_payment.exchange_rate else null end,
        'Ingreso en caja de reversa'
      ),
      (
        p_dealer_id, v_reclass_entry, v_original_cash_box.accounting_account_id,
        0, v_payment.amount, v_payment.currency, 0, v_base_amount,
        case when v_payment.currency = 'USD' then v_payment.exchange_rate else null end,
        'Descargo caja original cerrada'
      );

      update public.journal_entries
      set status = 'posted', posted_at = now(), posted_by = p_actor_id
      where id = v_reclass_entry;
    end if;
  end if;
end;
$function$;

revoke all on function public.void_consignment_settlement_payment(uuid, uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.void_consignment_settlement_payment(uuid, uuid, uuid, text, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Comisiones: devengo en INSERT con tasa real, pago y anulación atómicos
-- ---------------------------------------------------------------------------
create or replace function public.enqueue_commission_accounting_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event uuid;
  v_order record;
  v_rate numeric(12,6);
begin
  if coalesce(new.amount, 0) <= 0 then
    return new;
  end if;

  select o.exchange_rate, o.vehicle_id, o.customer_id
  into v_order
  from public.sale_orders o
  where o.id = new.sale_order_id and o.dealer_id = new.dealer_id;

  v_rate := case
    when new.currency = 'DOP' then 1
    else coalesce(nullif(v_order.exchange_rate, 0), 1)
  end;

  insert into public.accounting_event_outbox (
    dealer_id, event_type, source_type, source_id, entry_date, description,
    amounts, currency, exchange_rate, metadata, sale_order_id, vehicle_id, customer_id
  ) values (
    new.dealer_id, 'commission_accrued', 'commission_accrued', new.id,
    coalesce(new.created_at::date, current_date), 'Comisión devengada',
    jsonb_build_object('commission_expense', new.amount, 'commission_payable', new.amount),
    new.currency, v_rate,
    jsonb_build_object(
      'sale_order_id', new.sale_order_id,
      'vehicle_id', v_order.vehicle_id,
      'customer_id', v_order.customer_id
    ),
    new.sale_order_id, v_order.vehicle_id, v_order.customer_id
  )
  on conflict (dealer_id, event_type, source_type, source_id) do nothing
  returning id into v_event;

  if v_event is not null then
    perform public.process_accounting_event(v_event);
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_commissions_accounting_event on public.commissions;
create trigger trg_commissions_accounting_event
after insert on public.commissions
for each row execute function public.enqueue_commission_accounting_event();

-- Bloquear anulación de la última factura si existen comisiones pagadas
create or replace function public.guard_invoice_cancel_with_paid_commission()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' and new.order_id is not null then
    if not exists (
      select 1 from public.invoices i
      where i.dealer_id = new.dealer_id
        and i.order_id = new.order_id
        and i.id <> new.id
        and i.status <> 'cancelled'
    ) and exists (
      select 1 from public.commissions c
      where c.dealer_id = new.dealer_id
        and c.sale_order_id = new.order_id
        and c.status = 'paid'
    ) then
      raise exception 'No se puede anular la última factura mientras existan comisiones pagadas; anule primero el pago de la comisión.' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_guard_invoice_cancel_with_paid_commission on public.invoices;
revoke all on function public.guard_invoice_cancel_with_paid_commission() from public, anon, authenticated, service_role;
create trigger trg_guard_invoice_cancel_with_paid_commission
before update of status on public.invoices
for each row execute function public.guard_invoice_cancel_with_paid_commission();

create or replace function public.pay_commission(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_commission_id uuid,
  p_payment_date date,
  p_method text,
  p_cash_box_id uuid default null,
  p_bank_account_id uuid default null,
  p_exchange_rate numeric default null,
  p_reference text default null,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_comm public.commissions%rowtype;
  v_order public.sale_orders%rowtype;
  v_salesperson_name text;
  v_box public.cash_boxes%rowtype;
  v_bank public.bank_accounts%rowtype;
  v_rate numeric(12,6);
  v_txn_id uuid;
  v_source_id uuid;
  v_channel text;
  v_overrides jsonb;
  v_event uuid;
  v_today date := (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el flujo del servidor puede pagar comisiones' using errcode = '42501';
  end if;
  if p_commission_id is null then
    raise exception 'Comisión requerida' using errcode = '22023';
  end if;
  if p_payment_date is null or p_payment_date > v_today then
    raise exception 'La fecha de pago no puede ser futura' using errcode = '22023';
  end if;
  if p_method not in ('cash', 'transfer', 'check') then
    raise exception 'Medio de pago inválido' using errcode = '22023';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));

  select * into v_comm
  from public.commissions c
  where c.id = p_commission_id and c.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'La comisión no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_comm.status <> 'pending' then
    raise exception 'La comisión ya está pagada' using errcode = '23514';
  end if;
  if coalesce(v_comm.amount, 0) <= 0 then
    raise exception 'El monto de la comisión debe ser mayor que cero' using errcode = '23514';
  end if;

  if v_comm.currency = 'DOP' then
    v_rate := 1;
  else
    if p_exchange_rate is null or p_exchange_rate <= 0 then
      raise exception 'La tasa DOP por USD es obligatoria para comisiones en USD' using errcode = '22023';
    end if;
    v_rate := round(p_exchange_rate, 6);
  end if;

  if p_method = 'cash' then
    if p_cash_box_id is null or p_bank_account_id is not null then
      raise exception 'Selecciona una caja para pagos en efectivo' using errcode = '22023';
    end if;
    select * into v_box from public.cash_boxes c where c.id = p_cash_box_id and c.dealer_id = p_dealer_id for update;
    if not found then raise exception 'La caja no pertenece a este concesionario' using errcode = 'P0002'; end if;
    if not v_box.is_active or v_box.open_at is null or v_box.closed_at is not null then
      raise exception 'La caja debe estar abierta' using errcode = '23514';
    end if;
    if v_box.currency <> v_comm.currency then
      raise exception 'La caja debe usar la misma moneda de la comisión (%).', v_comm.currency using errcode = '23514';
    end if;
    if coalesce(v_box.balance, 0) < v_comm.amount then
      raise exception 'La caja no tiene saldo suficiente para pagar la comisión' using errcode = '23514';
    end if;
    v_channel := 'cash';
  else
    if p_bank_account_id is null or p_cash_box_id is not null then
      raise exception 'Selecciona una cuenta bancaria para transferencias o cheques' using errcode = '22023';
    end if;
    select * into v_bank from public.bank_accounts b where b.id = p_bank_account_id and b.dealer_id = p_dealer_id for update;
    if not found then raise exception 'La cuenta bancaria no pertenece a este concesionario' using errcode = 'P0002'; end if;
    if not v_bank.is_active then raise exception 'La cuenta bancaria está inactiva' using errcode = '23514'; end if;
    if v_bank.currency <> v_comm.currency then
      raise exception 'La cuenta bancaria debe usar la misma moneda de la comisión (%).', v_comm.currency using errcode = '23514';
    end if;
    v_channel := 'bank';
  end if;

  select * into v_order from public.sale_orders o where o.id = v_comm.sale_order_id and o.dealer_id = p_dealer_id;
  select p.full_name into v_salesperson_name from public.profiles p where p.id = v_comm.salesperson_id;

  insert into public.transactions (
    dealer_id, cash_box_id, bank_account_id, sale_order_id, type, amount, currency, exchange_rate,
    counterparty, category, note, date, created_by
  ) values (
    p_dealer_id, p_cash_box_id, p_bank_account_id, v_comm.sale_order_id, 'expense',
    v_comm.amount, v_comm.currency, v_rate,
    coalesce(nullif(btrim(v_salesperson_name), ''), 'Vendedor'),
    'Comisiones',
    coalesce(nullif(btrim(p_note), ''), 'Pago de comisión' || case when v_order.order_no is not null then ' · ' || v_order.order_no else '' end),
    p_payment_date, p_actor_id
  ) returning id into v_txn_id;

  -- Si es el primer pago usa p_commission_id; si hubo una anulación previa usa v_txn_id para evitar colisión en outbox/journal_entries
  if exists (
    select 1 from public.accounting_event_outbox o
    where o.dealer_id = p_dealer_id and o.event_type = 'commission_paid'
      and o.source_type = 'commission_paid' and o.source_id = p_commission_id
  ) or exists (
    select 1 from public.journal_entries j
    where j.dealer_id = p_dealer_id and j.source_type = 'commission_paid'
      and j.source_id = p_commission_id and j.reversal_of is null
  ) then
    v_source_id := v_txn_id;
  else
    v_source_id := p_commission_id;
  end if;

  update public.commissions
  set status = 'paid',
      paid_at = now(),
      paid_by = p_actor_id,
      payment_method = p_method,
      cash_box_id = p_cash_box_id,
      bank_account_id = p_bank_account_id,
      payment_date = p_payment_date,
      payment_reference = nullif(btrim(p_reference), ''),
      payment_note = nullif(btrim(p_note), ''),
      exchange_rate = v_rate,
      transaction_id = v_txn_id,
      payment_source_id = v_source_id,
      void_reason = null,
      voided_at = null,
      voided_by = null
  where id = p_commission_id and dealer_id = p_dealer_id;

  v_overrides := public.payment_account_overrides(
    p_dealer_id, v_channel,
    case when v_channel = 'bank' then p_bank_account_id else null end,
    case when v_channel = 'cash' then p_cash_box_id else null end
  );

  insert into public.accounting_event_outbox (
    dealer_id, event_type, source_type, source_id, entry_date, description,
    amounts, currency, exchange_rate, metadata, sale_order_id, vehicle_id, customer_id
  ) values (
    p_dealer_id, 'commission_paid', 'commission_paid', v_source_id,
    p_payment_date,
    'Comisión pagada' || case when v_salesperson_name is not null then ' (' || v_salesperson_name || ')' else '' end,
    jsonb_build_object('commission_payable', v_comm.amount, v_channel, v_comm.amount),
    v_comm.currency, v_rate,
    jsonb_build_object(
      'settlement_channel', v_channel,
      'commission_id', p_commission_id,
      'sale_order_id', v_comm.sale_order_id,
      'transaction_id', v_txn_id
    ) || coalesce(v_overrides, '{}'::jsonb),
    v_comm.sale_order_id, v_order.vehicle_id, v_order.customer_id
  )
  on conflict (dealer_id, event_type, source_type, source_id) do nothing
  returning id into v_event;

  if v_event is not null then
    perform public.process_accounting_event(v_event);
  end if;

  return v_txn_id;
end;
$function$;

revoke all on function public.pay_commission(uuid, uuid, uuid, date, text, uuid, uuid, numeric, text, text) from public, anon, authenticated;
grant execute on function public.pay_commission(uuid, uuid, uuid, date, text, uuid, uuid, numeric, text, text) to service_role;

create or replace function public.void_commission_payment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_commission_id uuid,
  p_reason text,
  p_reversal_cash_box_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_comm public.commissions%rowtype;
  v_transaction public.transactions%rowtype;
  v_original_cash_box public.cash_boxes%rowtype;
  v_reversal_cash_box public.cash_boxes%rowtype;
  v_reversal_transaction_id uuid;
  v_source_id uuid;
  v_reverse_event uuid;
  v_reclass_entry uuid;
  v_base_amount numeric(14,2);
  v_today date := (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el flujo del servidor puede anular pagos de comisiones' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 then
    raise exception 'Indica un motivo de anulación de al menos cinco caracteres' using errcode = '22023';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));

  select * into v_comm
  from public.commissions c
  where c.id = p_commission_id and c.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'La comisión no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_comm.status <> 'paid' then
    raise exception 'Solo se pueden anular comisiones pagadas' using errcode = '23514';
  end if;

  if v_comm.transaction_id is not null then
    select * into v_transaction
    from public.transactions t
    where t.id = v_comm.transaction_id and t.dealer_id = p_dealer_id
    for update;
    if not found then
      raise exception 'El movimiento de pago de la comisión no existe' using errcode = 'P0002';
    end if;
    if v_transaction.record_status <> 'active' then
      raise exception 'El movimiento de pago ya está anulado' using errcode = '23514';
    end if;

    if v_comm.payment_method = 'cash' then
      select * into v_original_cash_box
      from public.cash_boxes c
      where c.id = v_comm.cash_box_id and c.dealer_id = p_dealer_id
      for update;
      if not found then
        raise exception 'La caja original no existe para este concesionario' using errcode = 'P0002';
      end if;

      if v_original_cash_box.open_at is null or v_original_cash_box.closed_at is not null then
        if p_reversal_cash_box_id is null then
          raise exception 'Selecciona una caja abierta de la misma moneda para registrar la reversa' using errcode = '23514';
        end if;
        select * into v_reversal_cash_box
        from public.cash_boxes c
        where c.id = p_reversal_cash_box_id and c.dealer_id = p_dealer_id
        for update;
        if not found then
          raise exception 'La caja de reversa no pertenece a este concesionario' using errcode = 'P0002';
        end if;
        if not v_reversal_cash_box.is_active
          or v_reversal_cash_box.open_at is null
          or v_reversal_cash_box.closed_at is not null
        then
          raise exception 'La caja de reversa no está abierta' using errcode = '23514';
        end if;
        if v_reversal_cash_box.currency <> v_comm.currency then
          raise exception 'La caja de reversa debe usar la misma moneda de la comisión' using errcode = '23514';
        end if;

        insert into public.transactions (
          dealer_id, cash_box_id, sale_order_id, type, amount, currency, exchange_rate,
          counterparty, category, note, date, created_by
        ) values (
          p_dealer_id, p_reversal_cash_box_id, v_comm.sale_order_id, 'income',
          v_comm.amount, v_comm.currency, v_comm.exchange_rate,
          v_transaction.counterparty, 'Comisiones',
          'Reversa pago de comisión ' || p_commission_id::text || ': ' || btrim(p_reason),
          v_today, p_actor_id
        ) returning id into v_reversal_transaction_id;
      else
        if p_reversal_cash_box_id is not null then
          raise exception 'La caja original sigue abierta; no se necesita otra caja para la reversa' using errcode = '22023';
        end if;
        perform public.void_transaction_internal(p_dealer_id, p_actor_id, v_comm.transaction_id, p_reason, true);
      end if;
    else
      if p_reversal_cash_box_id is not null then
        raise exception 'Solo los pagos en efectivo admiten una caja de reversa' using errcode = '22023';
      end if;
      perform public.void_transaction_internal(p_dealer_id, p_actor_id, v_comm.transaction_id, p_reason, true);
    end if;
  end if;

  v_source_id := coalesce(v_comm.payment_source_id, p_commission_id);

  update public.commissions
  set status = 'pending',
      paid_at = null,
      paid_by = null,
      payment_method = null,
      cash_box_id = null,
      bank_account_id = null,
      payment_date = null,
      payment_reference = null,
      payment_note = null,
      exchange_rate = 1,
      transaction_id = null,
      payment_source_id = null,
      void_reason = btrim(p_reason),
      voided_at = now(),
      voided_by = p_actor_id
  where id = p_commission_id and dealer_id = p_dealer_id;

  if exists (
    select 1 from public.journal_entries j
    where j.dealer_id = p_dealer_id
      and j.source_type = 'commission_paid'
      and j.source_id = v_source_id
      and j.status = 'posted'
      and j.reversal_of is null
  ) then
    insert into public.accounting_event_outbox (
      dealer_id, event_type, source_type, source_id, entry_date, description, amounts, currency, exchange_rate, metadata
    ) values (
      p_dealer_id, 'source_reversal', 'commission_paid', v_source_id,
      v_today, 'Anulación: pago de comisión', '{}'::jsonb, 'DOP', 1, '{}'::jsonb
    )
    on conflict (dealer_id, event_type, source_type, source_id) do nothing
    returning id into v_reverse_event;

    if v_reverse_event is not null then
      perform public.process_accounting_event(v_reverse_event);
    end if;

    if v_reversal_transaction_id is not null
      and v_original_cash_box.accounting_account_id is not null
      and v_reversal_cash_box.accounting_account_id is not null
      and v_original_cash_box.accounting_account_id is distinct from v_reversal_cash_box.accounting_account_id
      and exists (
        select 1 from public.accounting_periods ap
        where ap.dealer_id = p_dealer_id and ap.status = 'open'
          and ap.starts_on <= v_today and ap.ends_on >= v_today
      )
    then
      v_base_amount := round(v_comm.amount * v_comm.exchange_rate, 2);
      insert into public.journal_entries (
        dealer_id, entry_date, description, source_type, source_id, status, created_by
      ) values (
        p_dealer_id, v_today, 'Reclasificación caja reversa pago comisión',
        'transaction_transfer', v_reversal_transaction_id, 'draft', p_actor_id
      ) returning id into v_reclass_entry;

      insert into public.journal_lines (
        dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, exchange_rate, memo
      ) values
      (
        p_dealer_id, v_reclass_entry, v_reversal_cash_box.accounting_account_id,
        v_comm.amount, 0, v_comm.currency, v_base_amount, 0,
        case when v_comm.currency = 'USD' then v_comm.exchange_rate else null end,
        'Ingreso en caja de reversa'
      ),
      (
        p_dealer_id, v_reclass_entry, v_original_cash_box.accounting_account_id,
        0, v_comm.amount, v_comm.currency, 0, v_base_amount,
        case when v_comm.currency = 'USD' then v_comm.exchange_rate else null end,
        'Descargo caja original cerrada'
      );

      update public.journal_entries
      set status = 'posted', posted_at = now(), posted_by = p_actor_id
      where id = v_reclass_entry;
    end if;
  end if;
end;
$function$;

revoke all on function public.void_commission_payment(uuid, uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.void_commission_payment(uuid, uuid, uuid, text, uuid) to service_role;
