-- Card #36: Contabilización de compra de vehículos (606 con OC), costos por VIN,
-- permutas, corrección de doble conversión FX en COGS USD y conciliación VIN vs GL.

-- ---------------------------------------------------------------------------
-- 1. Nuevos eventos contables y lados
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
      'supplier_credit_note',
      'vehicle_cost_capitalized', 'vehicle_cost_expensed', 'trade_in_received'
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
    when p_event = 'vehicle_cost_capitalized' and p_role = 'inventory' then 'debit'
    when p_event = 'vehicle_cost_capitalized' and p_role in ('accounts_payable', 'cash', 'bank') then 'credit'
    when p_event = 'vehicle_cost_expensed' and p_role = 'cost_of_sales' then 'debit'
    when p_event = 'vehicle_cost_expensed' and p_role in ('accounts_payable', 'cash', 'bank') then 'credit'
    when p_event = 'trade_in_received' and p_role = 'inventory' then 'debit'
    when p_event = 'trade_in_received' and p_role = 'accounts_receivable' then 'credit'
    else null
  end
$function$;

revoke all on function public.accounting_posting_side(text, text) from public, anon, authenticated;
grant execute on function public.accounting_posting_side(text, text) to service_role;

-- Backfill reglas nuevas para concesionarios que ya tienen reglas configuradas
insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
select distinct r.dealer_id, 'vehicle_cost_capitalized', r.role, r.account_id
from public.accounting_posting_rules r
where r.role in ('inventory', 'accounts_payable', 'cash', 'bank')
  and not exists (
    select 1 from public.accounting_posting_rules x
    where x.dealer_id = r.dealer_id and x.event_type = 'vehicle_cost_capitalized' and x.role = r.role
  )
on conflict (dealer_id, event_type, role) do nothing;

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
select distinct r.dealer_id, 'vehicle_cost_expensed', r.role, r.account_id
from public.accounting_posting_rules r
where r.role in ('cost_of_sales', 'accounts_payable', 'cash', 'bank')
  and not exists (
    select 1 from public.accounting_posting_rules x
    where x.dealer_id = r.dealer_id and x.event_type = 'vehicle_cost_expensed' and x.role = r.role
  )
on conflict (dealer_id, event_type, role) do nothing;

insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
select distinct r.dealer_id, 'trade_in_received', r.role, r.account_id
from public.accounting_posting_rules r
where r.role in ('inventory', 'accounts_receivable')
  and not exists (
    select 1 from public.accounting_posting_rules x
    where x.dealer_id = r.dealer_id and x.event_type = 'trade_in_received' and x.role = r.role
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

  if v_dealer is null or not exists (select 1 from public.dealers where id = v_dealer) then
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
      'sale_credit', 'sale_cash', 'cost_of_sale', 'purchase_credit',
      'supplier_payment_withholding', 'customer_collection', 'consignment_sale',
      'consignment_settlement_payment', 'commission_accrued', 'commission_paid',
      'interest_income', 'transfer', 'credit_note', 'supplier_advance',
      'supplier_advance_application', 'supplier_credit_note',
      'vehicle_cost_capitalized', 'vehicle_cost_expensed', 'trade_in_received'
    ) then
      raise exception 'Evento contable inválido: %.', v_event using errcode = '22023';
    end if;

    v_role := btrim(v_row->>'role');
    if v_role not in (
      'inventory', 'accounts_payable', 'cash', 'bank', 'accounts_receivable',
      'sales_revenue', 'tax_payable', 'tax_receivable', 'cost_of_sales',
      'consignment_payable', 'commission_income', 'commission_expense',
      'commission_payable', 'withholding_payable', 'interest_income',
      'fees_payable', 'supplier_advance'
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
    select 1 from jsonb_array_elements(p_rows) r
    group by btrim(r->>'event_type'), btrim(r->>'role')
    having count(*) > 1
  ) then
    raise exception 'El arreglo contiene combinaciones evento/rol duplicadas.' using errcode = '23505';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_rows) r
    left join public.accounting_accounts a on a.id = btrim(r->>'account_id')::uuid and a.dealer_id = v_dealer
    where a.id is null
  ) then
    raise exception 'Una regla referencia una cuenta inexistente en el concesionario.' using errcode = '23503';
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_rows) r
    join public.accounting_accounts a on a.id = btrim(r->>'account_id')::uuid and a.dealer_id = v_dealer
    where not a.is_active or not a.is_postable
  ) then
    raise exception 'Una regla usa una cuenta inactiva o no imputable.' using errcode = '23514';
  end if;

  insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id, created_by)
  select v_dealer, btrim(r->>'event_type'), btrim(r->>'role'), btrim(r->>'account_id')::uuid, v_actor
  from jsonb_array_elements(p_rows) r
  on conflict (dealer_id, event_type, role) do update set account_id = excluded.account_id;

  return v_count;
end;
$function$;

revoke all on function public.save_accounting_posting_rules(uuid, jsonb) from public, anon;
grant execute on function public.save_accounting_posting_rules(uuid, jsonb) to authenticated, service_role;

-- Actualizar post_accounting_event para permitir roles de contrapartida opcionales en vehicle_cost_*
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
  where dealer_id = p_dealer_id and source_type = p_source_type and source_id = p_source_id and reversal_of is null;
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
    ) or (p_event_type = 'consignment_sale' and v_rule.role = 'accounts_receivable')
      or (p_event_type in ('vehicle_cost_capitalized', 'vehicle_cost_expensed') and v_rule.role = 'accounts_payable');

    if v_rule.role in ('cash', 'bank') then
      v_amount := coalesce(
        nullif(btrim(p_amounts->>v_rule.role), '')::numeric,
        nullif(btrim(p_amounts->>'settlement'), '')::numeric
      );
    else
      v_amount := nullif(btrim(p_amounts->>v_rule.role), '')::numeric;
    end if;

    if v_amount is null or v_amount = 0 then
      if v_optional then continue; end if;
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
    select 1 from public.journal_lines l
    join public.accounting_accounts a on a.id = l.account_id and a.dealer_id = l.dealer_id
    where l.entry_id = v_entry_id and l.dealer_id = p_dealer_id and (not a.is_active or not a.is_postable)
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

  update public.journal_entries set status = 'posted', posted_at = now(), posted_by = p_actor_id where id = v_entry_id;
  return v_entry_id;
end;
$function$;

revoke all on function public.post_accounting_event(uuid, uuid, text, text, uuid, date, text, jsonb, public.currency, numeric, jsonb, uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.post_accounting_event(uuid, uuid, text, text, uuid, date, text, jsonb, public.currency, numeric, jsonb, uuid, uuid, uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 2. Habilitar contabilización de facturas 606 vinculadas a orden de compra
-- ---------------------------------------------------------------------------
create or replace function public.enqueue_supplier_document_accounting_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event uuid;
  v_expense numeric;
  v_tax numeric;
  v_metadata jsonb;
  v_vehicle_id uuid;
  v_credit_note boolean := new.document_kind = 'credit_note';
begin
  if new.record_status <> 'active' then
    return new;
  end if;
  if new.purchase_order_id is not null then
    select (array_agg(distinct poi.vehicle_id) filter (where poi.vehicle_id is not null))[1]
    into v_vehicle_id
    from public.purchase_order_items poi
    where poi.purchase_order_id = new.purchase_order_id
      and poi.dealer_id = new.dealer_id
    having count(distinct poi.vehicle_id) filter (where poi.vehicle_id is not null) = 1;
  end if;

  -- El gasto incluye lo que no es ITBIS adelantado: ITBIS llevado al costo, ISC, otros impuestos y propina.
  v_expense := coalesce(new.amount_goods, 0) + coalesce(new.amount_services, 0)
    + coalesce(new.itbis_to_cost, 0) + coalesce(new.isc, 0)
    + coalesce(new.other_taxes, 0) + coalesce(new.legal_tip, 0);
  v_tax := greatest(coalesce(new.itbis_facturado, 0) - coalesce(new.itbis_to_cost, 0), 0);
  if v_expense + v_tax <= 0 then
    return new;
  end if;
  v_metadata := jsonb_build_object(
    'ncf', new.ncf,
    'supplier_id', new.supplier_id,
    'document_kind', new.document_kind,
    'purchase_order_id', new.purchase_order_id,
    'vehicle_id', v_vehicle_id
  );
  if new.expense_account_id is not null then
    -- La regla `inventory` del evento se sustituye por la cuenta de gasto elegida.
    v_metadata := v_metadata || jsonb_build_object(
      'account_overrides', jsonb_build_object('inventory', new.expense_account_id)
    );
  end if;
  v_event := public.enqueue_accounting_event(
    new.dealer_id,
    case when v_credit_note then 'supplier_credit_note' else 'purchase_credit' end,
    'supplier_tax_document', new.id, new.issue_date,
    case new.document_kind
      when 'credit_note' then 'Nota de crédito ' || new.ncf
      when 'debit_note' then 'Nota de débito ' || new.ncf
      else 'Compra ' || new.ncf
    end,
    jsonb_build_object('inventory', v_expense, 'tax_receivable', v_tax, 'accounts_payable', v_expense + v_tax),
    new.currency, new.exchange_rate,
    v_metadata,
    null, null, v_vehicle_id, null
  );
  perform public.process_accounting_event(v_event);
  return new;
end;
$function$;

revoke all on function public.enqueue_supplier_document_accounting_event() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Validación atómica y contabilización de costos por VIN
-- ---------------------------------------------------------------------------
alter table public.vehicle_cost_components
  add column if not exists supplier_tax_document_id uuid references public.supplier_tax_documents(id) on delete set null,
  add column if not exists accounting_status text not null default 'pending' check (accounting_status in ('pending', 'posted', 'already_posted', 'excluded', 'failed')),
  add column if not exists payment_channel text check (payment_channel in ('accounts_payable', 'cash', 'bank')),
  add column if not exists cash_box_id uuid references public.cash_boxes(id),
  add column if not exists bank_account_id uuid references public.bank_accounts(id),
  add column if not exists journal_entry_id uuid references public.journal_entries(id);

create or replace function public.validate_vehicle_cost_component(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_component_id uuid,
  p_vehicle_id uuid,
  p_payment_channel text default 'accounts_payable',
  p_cash_box_id uuid default null,
  p_bank_account_id uuid default null,
  p_supplier_tax_document_id uuid default null,
  p_already_posted boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_comp public.vehicle_cost_components%rowtype;
  v_vehicle public.vehicles%rowtype;
  v_box public.cash_boxes%rowtype;
  v_bank public.bank_accounts%rowtype;
  v_rate numeric(12,6);
  v_event_type text;
  v_debit_role text;
  v_amounts jsonb;
  v_metadata jsonb := '{}'::jsonb;
  v_overrides jsonb := '{}'::jsonb;
  v_event uuid;
  v_entry_id uuid;
  v_txn_id uuid;
  v_acc_status text := 'posted';
  v_today date := (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date;
  v_sold_prof record;
  v_cogs_event uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servidor puede validar y contabilizar costos de vehículos.' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));

  select * into v_comp
  from public.vehicle_cost_components c
  where c.id = p_component_id and c.dealer_id = p_dealer_id and c.vehicle_id = p_vehicle_id
  for update;
  if not found then
    raise exception 'Componente de costo no encontrado.' using errcode = 'P0002';
  end if;
  if v_comp.validation_status <> 'pending' then
    raise exception 'El costo ya fue validado.' using errcode = '23514';
  end if;

  select * into v_vehicle from public.vehicles v where v.id = p_vehicle_id and v.dealer_id = p_dealer_id;

  if p_supplier_tax_document_id is not null then
    if not exists (
      select 1 from public.supplier_tax_documents d
      where d.id = p_supplier_tax_document_id and d.dealer_id = p_dealer_id and d.record_status = 'active'
    ) then
      raise exception 'La factura 606 vinculada no existe o está anulada.' using errcode = '23514';
    end if;
  end if;

  if v_comp.capitalization = 'exclude' or coalesce(v_comp.base_amount, 0) <= 0 then
    update public.vehicle_cost_components
    set validation_status = 'validated',
        validated_at = now(),
        validated_by = p_actor_id,
        accounting_status = 'excluded',
        supplier_tax_document_id = p_supplier_tax_document_id
    where id = v_comp.id;
    return jsonb_build_object('component_id', v_comp.id, 'accounting_status', 'excluded', 'journal_entry_id', null);
  end if;

  if p_already_posted or p_supplier_tax_document_id is not null then
    update public.vehicle_cost_components
    set validation_status = 'validated',
        validated_at = now(),
        validated_by = p_actor_id,
        accounting_status = 'already_posted',
        supplier_tax_document_id = p_supplier_tax_document_id
    where id = v_comp.id;
    v_acc_status := 'already_posted';
  else
    if p_payment_channel not in ('accounts_payable', 'cash', 'bank') then
      raise exception 'Canal de pago inválido para el costo.' using errcode = '22023';
    end if;

    v_rate := case when v_comp.currency = 'DOP' then 1 else coalesce(nullif(v_comp.exchange_rate, 0), 1) end;

    if p_payment_channel = 'cash' then
      select * into v_box from public.cash_boxes b where b.id = p_cash_box_id and b.dealer_id = p_dealer_id for update;
      if not found or not v_box.is_active or v_box.open_at is null or v_box.closed_at is not null then
        raise exception 'La caja seleccionada no está abierta.' using errcode = '23514';
      end if;
      if v_box.currency <> v_comp.currency then
        raise exception 'La moneda de la caja no coincide con el costo.' using errcode = '23514';
      end if;
      if coalesce(v_box.balance, 0) < v_comp.amount then
        raise exception 'La caja no tiene saldo suficiente para este costo.' using errcode = '23514';
      end if;

      insert into public.transactions (
        dealer_id, cash_box_id, type, amount, currency, exchange_rate,
        counterparty, category, note, date, origin_type, created_by
      ) values (
        p_dealer_id, p_cash_box_id, 'expense', v_comp.amount, v_comp.currency, v_rate,
        coalesce(nullif(v_vehicle.stock_no, ''), v_vehicle.vin),
        'Costos de vehículo',
        'Costo ' || v_comp.concept || coalesce(' · ' || v_comp.document_ref, ''),
        v_today, 'automatic', p_actor_id
      ) returning id into v_txn_id;

      v_overrides := public.payment_account_overrides(p_dealer_id, 'cash', null, p_cash_box_id);
      v_metadata := jsonb_build_object('settlement_channel', 'cash', 'transaction_id', v_txn_id) || coalesce(v_overrides, '{}'::jsonb);
    elsif p_payment_channel = 'bank' then
      select * into v_bank from public.bank_accounts b where b.id = p_bank_account_id and b.dealer_id = p_dealer_id for update;
      if not found or not v_bank.is_active then
        raise exception 'La cuenta bancaria no existe o está inactiva.' using errcode = '23514';
      end if;
      if v_bank.currency <> v_comp.currency then
        raise exception 'La moneda de la cuenta bancaria no coincide con el costo.' using errcode = '23514';
      end if;

      insert into public.transactions (
        dealer_id, bank_account_id, type, amount, currency, exchange_rate,
        counterparty, category, note, date, origin_type, created_by
      ) values (
        p_dealer_id, p_bank_account_id, 'expense', v_comp.amount, v_comp.currency, v_rate,
        coalesce(nullif(v_vehicle.stock_no, ''), v_vehicle.vin),
        'Costos de vehículo',
        'Costo ' || v_comp.concept || coalesce(' · ' || v_comp.document_ref, ''),
        v_today, 'automatic', p_actor_id
      ) returning id into v_txn_id;

      v_overrides := public.payment_account_overrides(p_dealer_id, 'bank', p_bank_account_id, null);
      v_metadata := jsonb_build_object('settlement_channel', 'bank', 'transaction_id', v_txn_id) || coalesce(v_overrides, '{}'::jsonb);
    else
      v_metadata := jsonb_build_object('settlement_channel', 'accounts_payable');
    end if;

    v_event_type := case when v_comp.capitalization = 'capitalize' then 'vehicle_cost_capitalized' else 'vehicle_cost_expensed' end;
    v_debit_role := case when v_comp.capitalization = 'capitalize' then 'inventory' else 'cost_of_sales' end;
    v_amounts := jsonb_build_object(v_debit_role, v_comp.amount, p_payment_channel, v_comp.amount);

    insert into public.accounting_event_outbox (
      dealer_id, event_type, source_type, source_id, entry_date, description,
      amounts, currency, exchange_rate, metadata, vehicle_id
    ) values (
      p_dealer_id, v_event_type, 'vehicle_cost_component', v_comp.id, v_today,
      'Costo vehículo (' || v_comp.concept || ') · ' || coalesce(nullif(v_vehicle.stock_no, ''), v_vehicle.vin),
      v_amounts, v_comp.currency, v_rate, v_metadata, v_comp.vehicle_id
    )
    on conflict (dealer_id, event_type, source_type, source_id) do nothing
    returning id into v_event;

    if v_event is not null then
      v_entry_id := public.process_accounting_event(v_event);
    end if;
    v_acc_status := case when v_entry_id is not null then 'posted' else 'failed' end;

    update public.vehicle_cost_components
    set validation_status = 'validated',
        validated_at = now(),
        validated_by = p_actor_id,
        accounting_status = v_acc_status,
        payment_channel = p_payment_channel,
        cash_box_id = p_cash_box_id,
        bank_account_id = p_bank_account_id,
        journal_entry_id = v_entry_id
    where id = v_comp.id;
  end if;

  -- Si el vehículo ya fue vendido y se capitalizó un costo tardío, descargar inventario a COGS en DOP
  if v_comp.capitalization = 'capitalize' and v_comp.base_amount > 0 then
    select sp.sale_order_id, sp.invoice_id, i.customer_id
    into v_sold_prof
    from public.sale_profitability sp
    join public.invoices i on i.id = sp.invoice_id and i.dealer_id = sp.dealer_id
    where sp.dealer_id = p_dealer_id
      and sp.vehicle_id = v_comp.vehicle_id
      and sp.sale_kind = 'own'
      and i.status <> 'cancelled'
    order by sp.created_at desc
    limit 1;

    if found and exists (
      select 1 from public.journal_entries j
      where j.dealer_id = p_dealer_id and j.source_type = 'invoice_cost'
        and j.source_id = v_sold_prof.invoice_id and j.status = 'posted' and j.reversal_of is null
    ) then
      insert into public.accounting_event_outbox (
        dealer_id, event_type, source_type, source_id, entry_date, description,
        amounts, currency, exchange_rate, metadata, sale_order_id, invoice_id, vehicle_id, customer_id
      ) values (
        p_dealer_id, 'cost_of_sale', 'vehicle_cost_cogs_adjustment', v_comp.id, v_today,
        'Ajuste COGS por costo validado posterior a la venta',
        jsonb_build_object('cost_of_sales', v_comp.base_amount, 'inventory', v_comp.base_amount),
        'DOP', 1,
        jsonb_build_object('component_id', v_comp.id, 'vehicle_id', v_comp.vehicle_id),
        v_sold_prof.sale_order_id, v_sold_prof.invoice_id, v_comp.vehicle_id, v_sold_prof.customer_id
      )
      on conflict (dealer_id, event_type, source_type, source_id) do nothing
      returning id into v_cogs_event;

      if v_cogs_event is not null then
        perform public.process_accounting_event(v_cogs_event);
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'component_id', v_comp.id,
    'accounting_status', v_acc_status,
    'journal_entry_id', v_entry_id
  );
end;
$function$;

revoke all on function public.validate_vehicle_cost_component(uuid, uuid, uuid, uuid, text, uuid, uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.validate_vehicle_cost_component(uuid, uuid, uuid, uuid, text, uuid, uuid, uuid, boolean) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Corregir doble conversión FX en COGS USD + contabilizar permutas al facturar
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
  v_acq_type text;
  v_payment_method text;
  v_settlement text := 'cash';
  v_amounts jsonb;
  v_event_type text;
  v_fees numeric := 0;
  v_revenue numeric := 0;
  v_owner_amount numeric := 0;
  v_commission_amount numeric := 0;
  v_comm_rate numeric := 0;
  v_prof record;
  v_ti record;
  v_ti_base numeric(14,2);
begin
  if new.status = 'cancelled' then
    return new;
  end if;

  if new.order_id is not null then
    select o.sale_type::text, o.exchange_rate, o.vehicle_id, o.customer_id, v.source::text
    into v_sale_type, v_exchange_rate, v_vehicle_id, v_customer_id, v_acq_type
    from public.sale_orders o
    left join public.vehicles v on v.id = o.vehicle_id and v.dealer_id = o.dealer_id
    where o.id = new.order_id and o.dealer_id = new.dealer_id;
  end if;

  v_customer_id := coalesce(new.customer_id, v_customer_id);
  v_sale_type := coalesce(v_sale_type, 'financed');

  if new.order_id is not null then
    select coalesce(sum(f.amount), 0)
    into v_fees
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

  -- COGS siempre se expresa en DOP (base_amount), por lo que debe contabilizarse con moneda DOP y tasa 1
  if v_prof.sale_kind = 'own' and v_prof.cost_amount is not null and v_prof.cost_amount > 0 then
    v_event := public.enqueue_accounting_event(
      new.dealer_id, 'cost_of_sale', 'invoice_cost', new.id, new.issue_date,
      'Costo de venta ' || new.invoice_no,
      jsonb_build_object('cost_of_sales', v_prof.cost_amount, 'inventory', v_prof.cost_amount),
      'DOP', 1,
      jsonb_build_object('invoice_no', new.invoice_no),
      new.order_id, new.id, v_vehicle_id, v_customer_id
    );
    perform public.process_accounting_event(v_event);
  end if;

  -- Contabilizar permutas activas vinculadas a la orden de venta y crear componente de compra validado
  if new.order_id is not null then
    for v_ti in
      select t.* from public.sale_trade_ins t
      where t.dealer_id = new.dealer_id and t.sale_order_id = new.order_id
        and t.status = 'active' and coalesce(t.applied_amount, 0) > 0
    loop
      v_ti_base := case
        when v_ti.currency = 'USD' then round(v_ti.applied_amount * coalesce(nullif(v_ti.exchange_rate, 0), v_exchange_rate, 1), 2)
        else round(v_ti.applied_amount, 2)
      end;

      v_event := public.enqueue_accounting_event(
        new.dealer_id, 'trade_in_received', 'trade_in_received', v_ti.id, new.issue_date,
        'Permuta recibida · ' || coalesce(v_ti.acquisition_doc_ref, new.invoice_no),
        jsonb_build_object('inventory', v_ti_base, 'accounts_receivable', v_ti_base),
        'DOP', 1,
        jsonb_build_object('sale_order_id', new.order_id, 'vehicle_id', v_ti.vehicle_id, 'trade_in_id', v_ti.id),
        new.order_id, new.id, v_ti.vehicle_id, v_customer_id
      );
      perform public.process_accounting_event(v_event);

      if not exists (
        select 1 from public.vehicle_cost_components vc
        where vc.dealer_id = new.dealer_id and vc.vehicle_id = v_ti.vehicle_id
          and vc.concept = 'purchase' and vc.validation_status = 'validated'
      ) then
        insert into public.vehicle_cost_components (
          dealer_id, vehicle_id, concept, amount, currency, base_amount, exchange_rate,
          capitalization, validation_status, accounting_status, policy_version,
          document_ref, notes, validated_at, validated_by, created_by
        ) values (
          new.dealer_id, v_ti.vehicle_id, 'purchase',
          round(v_ti.applied_amount, 2), v_ti.currency, v_ti_base,
          case when v_ti.currency = 'USD' then coalesce(nullif(v_ti.exchange_rate, 0), v_exchange_rate, 1) else null end,
          'capitalize', 'validated', 'already_posted', 'c36-tradein-v1',
          'PERMUTA-' || coalesce(v_ti.acquisition_doc_ref, new.invoice_no),
          'Ingreso automático por permuta en factura ' || new.invoice_no,
          now(), null, null
        );
      end if;
    end loop;
  end if;

  return new;
end;
$function$;

revoke all on function public.enqueue_invoice_accounting_events() from public, anon, authenticated, service_role;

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

    -- cost_amount ya está en DOP; pasar 'DOP' y tasa 1 evita doble multiplicación en ventas USD.
    v_event := public.enqueue_accounting_event(
      new.dealer_id, 'cost_of_sale', 'invoice_cost', new.invoice_id, new.recognized_at,
      'Costo histórico por VIN',
      jsonb_build_object('cost_of_sales', new.cost_amount, 'inventory', new.cost_amount),
      'DOP', 1,
      jsonb_build_object('sale_order_id', new.sale_order_id, 'vehicle_id', new.vehicle_id),
      new.sale_order_id, new.invoice_id, new.vehicle_id, v_customer_id
    );
    perform public.process_accounting_event(v_event);
  end if;
  return new;
end;
$function$;

revoke all on function public.enqueue_sale_profitability_cost_event() from public, anon, authenticated, service_role;

create or replace function public.reverse_journal_entry(
  p_entry_id uuid,
  p_date date,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_original public.journal_entries%rowtype;
  v_reversal_id uuid;
begin
  select * into v_original
  from public.journal_entries
  where id = p_entry_id
  for update;
  if not found then
    raise exception 'Asiento no encontrado.' using errcode = '22023';
  end if;

  if auth.role() <> 'service_role' then
    if not public.has_role(array['owner', 'admin', 'manager', 'finance'])
      or v_original.dealer_id is distinct from public.current_dealer_id()
    then
      raise exception 'No tienes permisos para reversar este asiento.' using errcode = '42501';
    end if;
  end if;

  if coalesce(auth.role(), '') <> 'service_role'
    and v_original.source_type in ('manual_transaction', 'transaction_transfer')
  then
    raise exception 'El asiento de un movimiento de Finanzas solo se reversa al anular su movimiento.'
      using errcode = '42501';
  end if;

  if v_original.status <> 'posted' then
    raise exception 'Solo un asiento contabilizado y no reversado se puede reversar.' using errcode = '23514';
  end if;
  if p_date is null or coalesce(btrim(p_reason), '') = '' then
    raise exception 'La fecha y el motivo del reverso son obligatorios.' using errcode = '22023';
  end if;
  if not exists (
    select 1
    from public.accounting_periods p
    where p.dealer_id = v_original.dealer_id
      and p.status = 'open'
      and p.starts_on <= p_date
      and p.ends_on >= p_date
  ) then
    raise exception 'No hay un período abierto para la fecha del reverso.' using errcode = '23514';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, reason, source_type, source_id,
    reversal_of, created_by, sale_order_id, invoice_id, vehicle_id, customer_id
  ) values (
    v_original.dealer_id, p_date, 'Reverso: ' || v_original.description,
    nullif(btrim(p_reason), ''),
    v_original.source_type, v_original.source_id, p_entry_id, auth.uid(),
    v_original.sale_order_id, v_original.invoice_id, v_original.vehicle_id, v_original.customer_id
  ) returning id into v_reversal_id;

  insert into public.journal_lines (
    dealer_id, entry_id, account_id, debit, credit, currency,
    base_debit, base_credit, exchange_rate, memo
  )
  select
    dealer_id, v_reversal_id, account_id, credit, debit, currency,
    base_credit, base_debit, exchange_rate, memo
  from public.journal_lines
  where entry_id = p_entry_id and dealer_id = v_original.dealer_id;

  update public.journal_entries
  set status = 'posted', posted_at = now(), posted_by = auth.uid()
  where id = v_reversal_id;

  update public.journal_entries
  set status = 'reversed'
  where id = p_entry_id;

  return v_reversal_id;
end;
$function$;

revoke all on function public.reverse_journal_entry(uuid, date, text) from public, anon;
grant execute on function public.reverse_journal_entry(uuid, date, text) to authenticated, service_role;

-- Reversar asiento de permuta cuando se anula la última factura activa de la orden
create or replace function public.reverse_trade_in_on_invoice_cancel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_ti record;
  v_rev uuid;
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' and new.order_id is not null then
    if not exists (
      select 1 from public.invoices i
      where i.dealer_id = new.dealer_id and i.order_id = new.order_id and i.status <> 'cancelled'
    ) then
      for v_ti in
        select t.id from public.sale_trade_ins t
        where t.dealer_id = new.dealer_id and t.sale_order_id = new.order_id
          and exists (
            select 1 from public.journal_entries j
            where j.dealer_id = new.dealer_id and j.source_type = 'trade_in_received'
              and j.source_id = t.id and j.status = 'posted' and j.reversal_of is null
          )
      loop
        insert into public.accounting_event_outbox (
          dealer_id, event_type, source_type, source_id, entry_date, description, amounts, currency, exchange_rate, metadata
        ) values (
          new.dealer_id, 'source_reversal', 'trade_in_received', v_ti.id,
          (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date,
          'Anulación: permuta recibida', '{}'::jsonb, 'DOP', 1, '{}'::jsonb
        )
        on conflict (dealer_id, event_type, source_type, source_id) do nothing
        returning id into v_rev;

        if v_rev is not null then
          perform public.process_accounting_event(v_rev);
        end if;
      end loop;
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_reverse_trade_in_on_invoice_cancel on public.invoices;
revoke all on function public.reverse_trade_in_on_invoice_cancel() from public, anon, authenticated, service_role;
create trigger trg_reverse_trade_in_on_invoice_cancel
  after update of status on public.invoices
  for each row execute function public.reverse_trade_in_on_invoice_cancel();

-- ---------------------------------------------------------------------------
-- 5. RPC de conciliación por VIN vs saldo contable de inventario
-- ---------------------------------------------------------------------------
create or replace function public.get_vehicle_inventory_gl_reconciliation(
  p_dealer_id uuid
)
returns table (
  vehicle_id uuid,
  stock_no text,
  vin text,
  make text,
  model text,
  vehicle_status text,
  capitalized_cost_dop numeric,
  expected_inventory_dop numeric,
  gl_inventory_net_dop numeric,
  variance_dop numeric
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_dealer uuid;
begin
  if auth.role() = 'service_role' then
    v_dealer := p_dealer_id;
  else
    if not public.has_role(array['owner', 'admin', 'manager', 'finance', 'viewer']) then
      raise exception 'No autorizado.' using errcode = '42501';
    end if;
    v_dealer := public.current_dealer_id();
    if p_dealer_id is distinct from v_dealer then
      raise exception 'Concesionario inválido.' using errcode = '42501';
    end if;
  end if;

  return query
  with inv_accounts as (
    select distinct r.account_id
    from public.accounting_posting_rules r
    where r.dealer_id = v_dealer and r.role = 'inventory'
  ),
  vin_costs as (
    select
      c.vehicle_id,
      coalesce(sum(c.base_amount), 0)::numeric(14,2) as cap_cost
    from public.vehicle_cost_components c
    where c.dealer_id = v_dealer
      and c.capitalization = 'capitalize'
      and c.validation_status = 'validated'
    group by c.vehicle_id
  ),
  vin_gl as (
    select
      e.vehicle_id,
      coalesce(sum(l.base_debit - l.base_credit), 0)::numeric(14,2) as net_gl
    from public.journal_entries e
    join public.journal_lines l on l.entry_id = e.id and l.dealer_id = e.dealer_id
    join inv_accounts ia on ia.account_id = l.account_id
    where e.dealer_id = v_dealer
      and e.vehicle_id is not null
      and e.status = 'posted'
      and e.reversal_of is null
    group by e.vehicle_id
  )
  select
    v.id as vehicle_id,
    v.stock_no,
    v.vin,
    v.make,
    v.model,
    v.status::text as vehicle_status,
    coalesce(vc.cap_cost, 0)::numeric(14,2) as capitalized_cost_dop,
    (case when v.status = 'sold' then 0 else coalesce(vc.cap_cost, 0) end)::numeric(14,2) as expected_inventory_dop,
    coalesce(vg.net_gl, 0)::numeric(14,2) as gl_inventory_net_dop,
    ((case when v.status = 'sold' then 0 else coalesce(vc.cap_cost, 0) end) - coalesce(vg.net_gl, 0))::numeric(14,2) as variance_dop
  from public.vehicles v
  left join vin_costs vc on vc.vehicle_id = v.id
  left join vin_gl vg on vg.vehicle_id = v.id
  where v.dealer_id = v_dealer
    and v.source <> 'consignment'
    and (coalesce(vc.cap_cost, 0) <> 0 or coalesce(vg.net_gl, 0) <> 0)
  order by abs((case when v.status = 'sold' then 0 else coalesce(vc.cap_cost, 0) end) - coalesce(vg.net_gl, 0)) desc, v.stock_no;
end;
$function$;

revoke all on function public.get_vehicle_inventory_gl_reconciliation(uuid) from public, anon;
grant execute on function public.get_vehicle_inventory_gl_reconciliation(uuid) to authenticated, service_role;
