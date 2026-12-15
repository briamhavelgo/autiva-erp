-- Invocada solo después de que la RPC toma el lock :posting y los locks de documento, componentes y evento.
alter table public.vehicle_cost_components
  add constraint vehicle_cost_components_dealer_id_id_unique unique (dealer_id, id);

create table private.vehicle_cost_supplier_document_allocations (
  dealer_id uuid not null,
  component_id uuid not null,
  document_id uuid not null,
  amount numeric(14, 2) not null,
  currency public.currency not null,
  base_amount numeric(14, 2) not null,
  foreign key (dealer_id, component_id)
    references public.vehicle_cost_components (dealer_id, id) on delete cascade,
  foreign key (document_id, dealer_id)
    references public.supplier_tax_documents (id, dealer_id) on delete cascade,
  check (amount >= 0 and base_amount >= 0),
  primary key (dealer_id, component_id, document_id, amount, currency, base_amount)
);
revoke all on table private.vehicle_cost_supplier_document_allocations
  from public, anon, authenticated, service_role;
comment on table private.vehicle_cost_supplier_document_allocations is
  'Prueba privada de validación RPC por concesionario, componente, documento y valores exactos contra evidencia histórica 606. Conservar registros anteriores al desvincular o cambiar de documento; un documento distinto nunca acredita la asignación activa.';

create or replace function public._assert_vehicle_cost_supplier_document_evidence(
  p_dealer_id uuid,
  p_document_id uuid,
  p_vehicle_id uuid,
  p_component_id uuid,
  p_component_amount numeric,
  p_component_base_amount numeric,
  p_component_currency public.currency
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_document public.supplier_tax_documents%rowtype;
  v_purchase_order public.purchase_orders%rowtype;
  v_event public.accounting_event_outbox%rowtype;
  v_inventory_account_id uuid;
  v_base_amount numeric;
  v_item_count integer;
  v_item_total numeric;
  v_inventory_line_count integer;
  v_inventory_debit numeric;
  v_inventory_credit numeric;
  v_inventory_base_dop numeric;
  v_inventory_base_credit_dop numeric;
  v_expected_component_base numeric;
  v_reserved_amount numeric;
  v_reserved_base_dop numeric;
  v_bad_allocation boolean;
  v_other_allocations numeric;
begin
  select * into v_document
  from public.supplier_tax_documents d
  where d.id = p_document_id and d.dealer_id = p_dealer_id;
  if not found or v_document.record_status <> 'active' then
    raise exception 'La factura 606 no existe o está anulada.' using errcode = '23514';
  end if;
  if v_document.document_kind = 'credit_note' then
    raise exception 'No se puede vincular una nota de crédito como costo.' using errcode = '23514';
  end if;
  if v_document.purchase_order_id is null or v_document.supplier_id is null then
    raise exception 'La factura 606 no tiene orden de compra y proveedor verificables.' using errcode = '23514';
  end if;

  select * into v_purchase_order
  from public.purchase_orders po
  where po.id = v_document.purchase_order_id and po.dealer_id = p_dealer_id;
  if not found
     or v_purchase_order.supplier_id is distinct from v_document.supplier_id
     or v_purchase_order.currency is distinct from v_document.currency then
    raise exception 'La orden de compra no concuerda con proveedor y moneda de la factura 606.' using errcode = '23514';
  end if;

  select * into v_event
  from public.accounting_event_outbox o
  where o.dealer_id = p_dealer_id
    and o.event_type = 'purchase_credit'
    and o.source_type = 'supplier_tax_document'
    and o.source_id = p_document_id;
  if not found
     or v_event.status <> 'processed'
     or v_event.processed_entry_id is null
     or v_event.currency is distinct from v_document.currency
     or v_event.vehicle_id is distinct from p_vehicle_id
     or v_event.metadata->>'purchase_order_id' is distinct from v_document.purchase_order_id::text
     or v_event.metadata->>'supplier_id' is distinct from v_document.supplier_id::text
     or v_event.metadata->>'document_kind' is distinct from v_document.document_kind
     or v_event.metadata->>'vehicle_id' is distinct from p_vehicle_id::text
     or v_event.metadata #> '{account_overrides,inventory}' is not null
     or jsonb_typeof(v_event.amounts->'inventory') is distinct from 'number' then
    raise exception 'La factura 606 no tiene evidencia histórica procesada y atribuible al VIN.' using errcode = '23514';
  end if;
  v_base_amount := (v_event.amounts->>'inventory')::numeric;
  if v_base_amount <= 0 then
    raise exception 'La base histórica de inventario de la factura 606 no es válida.' using errcode = '23514';
  end if;

  -- La factura guarda su OC; el outbox guarda esa relación y VIN, que el posting copia al asiento inmutable.
  -- Sin FK factura-partida, solo se admite base completa=OC=partidas, todas al mismo VIN; duplicados exactos fallan.
  select count(*), coalesce(sum(poi.amount), 0)
  into v_item_count, v_item_total
  from public.purchase_order_items poi
  where poi.dealer_id = p_dealer_id and poi.purchase_order_id = v_purchase_order.id;
  if v_item_count = 0
     or v_item_total <> v_purchase_order.subtotal
     or v_purchase_order.subtotal <> v_base_amount
     or exists (
       select 1
       from public.purchase_order_items poi
       where poi.dealer_id = p_dealer_id
         and poi.purchase_order_id = v_purchase_order.id
         and (poi.vehicle_id is distinct from p_vehicle_id
           or poi.currency is distinct from v_event.currency)
     ) then
    raise exception 'La orden y todas sus partidas deben atribuir la base completa al mismo VIN y moneda de la factura.' using errcode = '23514';
  end if;
  if exists (
    select 1
    from public.purchase_order_items a
    join public.purchase_order_items b
      on b.dealer_id = a.dealer_id
     and b.purchase_order_id = a.purchase_order_id
     and b.id > a.id
     and b.vehicle_id is not distinct from a.vehicle_id
     and b.currency = a.currency
     and b.amount = a.amount
     and b.itbis = a.itbis
     and nullif(pg_catalog.btrim(b.description), '') is not distinct from nullif(pg_catalog.btrim(a.description), '')
    where a.dealer_id = p_dealer_id
      and a.purchase_order_id = v_purchase_order.id
  ) then
    raise exception 'La orden contiene partidas económicas repetidas o ambiguas.' using errcode = '23514';
  end if;

  select count(*), (array_agg(r.account_id))[1]
  into v_item_count, v_inventory_account_id
  from public.accounting_posting_rules r
  where r.dealer_id = p_dealer_id
    and r.event_type = 'purchase_credit'
    and r.role = 'inventory'
    and r.side = 'debit';
  if v_item_count <> 1 then
    raise exception 'No se puede identificar la cuenta inventory del asiento 606.' using errcode = '23514';
  end if;

  if not exists (
    select 1
    from public.journal_entries e
    where e.id = v_event.processed_entry_id
      and e.dealer_id = p_dealer_id
      and e.source_type = 'supplier_tax_document'
      and e.source_id = p_document_id
      and e.vehicle_id = p_vehicle_id
      and e.status = 'posted'
      and e.reversal_of is null
      and not exists (
        select 1 from public.journal_entries reversal
        where reversal.dealer_id = e.dealer_id
          and reversal.reversal_of = e.id
          and reversal.status = 'posted'
      )
  ) then
    raise exception 'El asiento histórico de la factura 606 no está posteado o fue reversado.' using errcode = '23514';
  end if;

  select count(*) filter (where l.currency = v_event.currency),
         coalesce(sum(l.debit) filter (where l.currency = v_event.currency), 0),
         coalesce(sum(l.credit) filter (where l.currency = v_event.currency), 0),
         coalesce(sum(l.base_debit) filter (where l.currency = v_event.currency), 0),
         coalesce(sum(l.base_credit) filter (where l.currency = v_event.currency), 0)
  into v_inventory_line_count, v_inventory_debit, v_inventory_credit,
       v_inventory_base_dop, v_inventory_base_credit_dop
  from public.journal_lines l
  where l.dealer_id = p_dealer_id
    and l.entry_id = v_event.processed_entry_id
    and l.account_id = v_inventory_account_id;
  if v_inventory_line_count = 0
     or exists (
       select 1 from public.journal_lines l
       where l.dealer_id = p_dealer_id
         and l.entry_id = v_event.processed_entry_id
         and l.account_id = v_inventory_account_id
         and l.currency is distinct from v_event.currency
     )
     or v_inventory_debit <> v_base_amount
     or v_inventory_credit <> 0
     or v_inventory_base_dop <= 0
     or v_inventory_base_credit_dop <> 0 then
    raise exception 'La línea inventory del asiento no concilia con la base histórica y moneda de la factura 606.' using errcode = '23514';
  end if;

  if p_component_currency is distinct from v_event.currency or p_component_amount <= 0 then
    raise exception 'El costo debe tener importe positivo en la misma moneda de la factura 606.' using errcode = '23514';
  end if;
  select exists (
    select 1
    from public.vehicle_cost_components c
    left join private.vehicle_cost_supplier_document_allocations a
      on a.dealer_id = c.dealer_id
     and a.component_id = c.id
     and a.document_id = p_document_id
     and a.amount = c.amount
     and a.currency = c.currency
     and a.base_amount = c.base_amount
    where c.dealer_id = p_dealer_id
      and c.supplier_tax_document_id = p_document_id
      and c.id <> p_component_id
      and (
        a.component_id is null
        and c.base_amount is distinct from round(c.amount * v_inventory_base_dop / v_base_amount, 2)
      )
  ) into v_bad_allocation;
  if v_bad_allocation then
    raise exception 'Una asignación histórica no tiene prorrateo proporcional ni evidencia privada de validación.' using errcode = '23514';
  end if;
  select coalesce(sum(c.amount), 0), coalesce(sum(c.base_amount), 0)
  into v_reserved_amount, v_reserved_base_dop
  from public.vehicle_cost_components c
  where c.dealer_id = p_dealer_id
    and c.supplier_tax_document_id = p_document_id
    and c.id <> p_component_id;
  if v_reserved_amount < 0
     or v_reserved_base_dop < 0
     or v_reserved_amount > v_base_amount
     or v_reserved_base_dop > v_inventory_base_dop then
    raise exception 'Las asignaciones existentes exceden o contradicen la base histórica de la factura 606.' using errcode = '23514';
  end if;
  v_expected_component_base :=
    round((v_reserved_amount + p_component_amount) * v_inventory_base_dop / v_base_amount, 2)
    - v_reserved_base_dop;
  if v_expected_component_base < 0
     or v_expected_component_base > v_inventory_base_dop - v_reserved_base_dop then
    raise exception 'La asignación excede el saldo DOP histórico disponible de la factura 606.' using errcode = '23514';
  end if;
  if p_component_base_amount is distinct from v_expected_component_base then
    raise exception 'La base DOP del costo debe ser % según el prorrateo acumulado del asiento histórico de la factura 606.', v_expected_component_base using errcode = '23514';
  end if;
  if exists (
    select 1
    from public.vehicle_cost_components c
    where c.dealer_id = p_dealer_id
      and c.supplier_tax_document_id = p_document_id
      and c.vehicle_id is distinct from p_vehicle_id
  ) then
    raise exception 'La factura 606 ya tiene una asignación persistida a otro VIN.' using errcode = '23514';
  end if;
  if exists (
    select 1
    from public.vehicle_cost_components c
    where c.dealer_id = p_dealer_id
      and c.supplier_tax_document_id = p_document_id
      and c.currency is distinct from v_event.currency
  ) then
    raise exception 'Existe una asignación previa a la factura 606 en una moneda discrepante.' using errcode = '23514';
  end if;

  select coalesce(sum(c.amount), 0)
  into v_other_allocations
  from public.vehicle_cost_components c
  where c.dealer_id = p_dealer_id
    and c.supplier_tax_document_id = p_document_id
    and c.id <> p_component_id;
  if v_other_allocations + p_component_amount > v_base_amount then
    raise exception 'El importe acumulado de costos excede el saldo de la factura 606.' using errcode = '23514';
  end if;

  return v_base_amount;
end;
$function$;

revoke all on function public._assert_vehicle_cost_supplier_document_evidence(uuid, uuid, uuid, uuid, numeric, numeric, public.currency)
  from public, anon, authenticated, service_role;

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
  v_document public.supplier_tax_documents%rowtype;
  v_event public.accounting_event_outbox%rowtype;
  v_box public.cash_boxes%rowtype;
  v_bank public.bank_accounts%rowtype;
  v_rate numeric(12,6);
  v_event_type text;
  v_debit_role text;
  v_amounts jsonb;
  v_metadata jsonb := '{}'::jsonb;
  v_overrides jsonb := '{}'::jsonb;
  v_event_id uuid;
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

  if p_supplier_tax_document_id is not null then
    select * into v_document
    from public.supplier_tax_documents d
    where d.id = p_supplier_tax_document_id and d.dealer_id = p_dealer_id
    for update;
    if not found or v_document.record_status <> 'active' then
      raise exception 'La factura 606 vinculada no existe o está anulada.' using errcode = '23514';
    end if;

    perform c.id
    from public.vehicle_cost_components c
    where c.dealer_id = p_dealer_id
      and (c.supplier_tax_document_id = p_supplier_tax_document_id or c.id = p_component_id)
    order by c.id
    for update;
  end if;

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
  if v_comp.supplier_tax_document_id is not null
     and v_comp.supplier_tax_document_id is distinct from p_supplier_tax_document_id then
    raise exception 'El vínculo existente debe resolverse antes de cambiar o quitar la factura 606.' using errcode = '23514';
  end if;

  select * into v_vehicle
  from public.vehicles v
  where v.id = p_vehicle_id and v.dealer_id = p_dealer_id;
  if not found then
    raise exception 'Vehículo de costo no encontrado.' using errcode = 'P0002';
  end if;

  if p_supplier_tax_document_id is not null then
    perform o.id
    from public.accounting_event_outbox o
    where o.dealer_id = p_dealer_id
      and o.event_type = 'purchase_credit'
      and o.source_type = 'supplier_tax_document'
      and o.source_id = p_supplier_tax_document_id
    order by o.id
    for update;

    select * into v_event
    from public.accounting_event_outbox o
    where o.dealer_id = p_dealer_id
      and o.event_type = 'purchase_credit'
      and o.source_type = 'supplier_tax_document'
      and o.source_id = p_supplier_tax_document_id;
    if not found then
      raise exception 'No existe evento histórico de compra para la factura 606.' using errcode = '23514';
    end if;

    perform public._assert_vehicle_cost_supplier_document_evidence(
      p_dealer_id, p_supplier_tax_document_id, p_vehicle_id,
      p_component_id, v_comp.amount, v_comp.base_amount, v_comp.currency
    );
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
      select * into v_box
      from public.cash_boxes b
      where b.id = p_cash_box_id and b.dealer_id = p_dealer_id
      for update;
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
      select * into v_bank
      from public.bank_accounts b
      where b.id = p_bank_account_id and b.dealer_id = p_dealer_id
      for update;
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
    returning id into v_event_id;

    if v_event_id is not null then
      v_entry_id := public.process_accounting_event(v_event_id);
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

  if p_supplier_tax_document_id is not null then
    insert into private.vehicle_cost_supplier_document_allocations (
      dealer_id, component_id, document_id, amount, currency, base_amount
    ) values (
      p_dealer_id, v_comp.id, p_supplier_tax_document_id,
      v_comp.amount, v_comp.currency, v_comp.base_amount
    )
    on conflict do nothing;
    if not exists (
      select 1
      from private.vehicle_cost_supplier_document_allocations a
        where a.dealer_id = p_dealer_id
        and a.component_id = v_comp.id
        and a.document_id = p_supplier_tax_document_id
        and a.amount = v_comp.amount
        and a.currency = v_comp.currency
        and a.base_amount = v_comp.base_amount
    ) then
      raise exception 'La evidencia privada de asignación existente no concuerda con el componente.' using errcode = '23514';
    end if;
  end if;

  if p_supplier_tax_document_id is null
     and v_comp.capitalization = 'capitalize'
     and v_comp.base_amount > 0 then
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
      where j.dealer_id = p_dealer_id
        and j.source_type = 'invoice_cost'
        and j.source_id = v_sold_prof.invoice_id
        and j.status = 'posted'
        and j.reversal_of is null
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

revoke all on function public.validate_vehicle_cost_component(uuid, uuid, uuid, uuid, text, uuid, uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.validate_vehicle_cost_component(uuid, uuid, uuid, uuid, text, uuid, uuid, uuid, boolean)
  to service_role;
