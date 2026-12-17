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
stable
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
  v_exact_historical_marker_count integer;
  v_is_current_link boolean;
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
  select count(*)
  into v_exact_historical_marker_count
  from private.vehicle_cost_supplier_document_allocations a
  where a.dealer_id = p_dealer_id
    and a.component_id = p_component_id
    and a.document_id = p_document_id
    and a.amount = p_component_amount
    and a.currency = p_component_currency
    and a.base_amount = p_component_base_amount;
  select c.supplier_tax_document_id = p_document_id
  into v_is_current_link
  from public.vehicle_cost_components c
  where c.dealer_id = p_dealer_id and c.id = p_component_id;
  if v_is_current_link is true
     and v_exact_historical_marker_count <> 1 then
    raise exception 'El vínculo actual no tiene un marcador histórico único y exacto.' using errcode = '23514';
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
  if v_is_current_link is true then
    v_expected_component_base := p_component_base_amount;
  else
    v_expected_component_base :=
      round((v_reserved_amount + p_component_amount) * v_inventory_base_dop / v_base_amount, 2)
      - v_reserved_base_dop;
  end if;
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

create function private.vehicle_cost_supplier_document_link_guard(
  p_dealer_id uuid,
  p_component_id uuid,
  p_document_id uuid
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_component public.vehicle_cost_components%rowtype;
  v_expected_cost_event text;
begin
  select * into v_component
  from public.vehicle_cost_components c
  where c.dealer_id = p_dealer_id
    and c.id = p_component_id;
  if not found then
    return 'Componente de costo no encontrado.';
  end if;
  if v_component.supplier_tax_document_id is not null
     and v_component.supplier_tax_document_id is distinct from p_document_id then
    return 'El vínculo existente debe resolverse antes de cambiar o quitar la factura 606.';
  end if;
  if v_component.validation_status is distinct from 'pending'
     and not coalesce(
       v_component.validation_status = 'validated'
       and v_component.accounting_status = 'failed',
       false
     ) then
    return 'El costo ya fue validado.';
  end if;

  v_expected_cost_event := case
    when v_component.capitalization = 'capitalize' then 'vehicle_cost_capitalized'
    when v_component.capitalization = 'expense' then 'vehicle_cost_expensed'
    else null
  end;
  if v_component.journal_entry_id is not null
     or v_component.accounting_status is null
     or v_component.accounting_status not in ('pending', 'failed')
     or exists (
       select 1
       from public.journal_entries e
       where e.dealer_id = p_dealer_id
         and e.source_id = p_component_id
         and e.source_type in ('vehicle_cost_component', 'vehicle_cost_cogs_adjustment')
     )
     or exists (
       select 1
       from public.accounting_event_outbox o
       where o.dealer_id = p_dealer_id
         and o.source_type = 'vehicle_cost_component'
         and o.source_id = p_component_id
         and (o.event_type is distinct from v_expected_cost_event
           or o.status not in ('pending', 'failed', 'superseded')
           or o.processed_entry_id is not null)
     )
     or exists (
       select 1
       from public.accounting_event_outbox o
       where o.dealer_id = p_dealer_id
         and o.source_type = 'vehicle_cost_cogs_adjustment'
         and o.source_id = p_component_id
         and (o.event_type <> 'cost_of_sale'
           or o.status not in ('pending', 'failed', 'superseded')
           or o.processed_entry_id is not null)
     ) then
    return 'El costo o ajuste COGS tiene asiento o estado propio no elegible para vincularse.';
  end if;

  if v_component.accounting_status = 'failed'
     and v_expected_cost_event is not null
     and not exists (
       select 1
       from public.accounting_event_outbox o
       where o.dealer_id = p_dealer_id
         and o.event_type = v_expected_cost_event
         and o.source_type = 'vehicle_cost_component'
         and o.source_id = p_component_id
         and o.status in ('pending', 'failed', 'superseded')
         and o.processed_entry_id is null
     ) then
    return 'El costo failed no conserva un outbox propio verificable.';
  end if;

  return null;
end;
$function$;
revoke all on function private.vehicle_cost_supplier_document_link_guard(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;

create function public.list_eligible_vehicle_cost_supplier_documents(
  p_dealer_id uuid,
  p_component_id uuid
)
returns table (
  dealer_id uuid,
  component_id uuid,
  document_id uuid,
  purchase_order_id uuid,
  supplier_id uuid,
  vehicle_id uuid,
  ncf text,
  supplier_name text,
  purchase_order_no text,
  vehicle_vin text,
  currency public.currency,
  historical_base numeric,
  allocated_amount numeric,
  available_amount numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_component public.vehicle_cost_components%rowtype;
  v_candidate record;
  v_document_ids uuid[];
  v_historical_base numeric;
  v_allocated_amount numeric;
  v_link_error text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Solo el servidor puede consultar facturas elegibles para costos de vehículos.'
      using errcode = '42501';
  end if;

  select * into v_component
  from public.vehicle_cost_components c
  where c.dealer_id = p_dealer_id
    and c.id = p_component_id;
  if not found then
    raise exception 'Componente de costo no encontrado.' using errcode = 'P0002';
  end if;

  select coalesce(array_agg(d.id order by d.id), '{}'::uuid[])
  into v_document_ids
  from public.supplier_tax_documents d
  join public.purchase_orders po
    on po.id = d.purchase_order_id
   and po.dealer_id = d.dealer_id
   and po.supplier_id = d.supplier_id
   and po.currency = d.currency
  where d.dealer_id = p_dealer_id
    and d.record_status = 'active'
    and d.document_kind is distinct from 'credit_note'
    and (v_component.supplier_tax_document_id is null
      or d.id = v_component.supplier_tax_document_id)
    and exists (
      select 1 from public.vehicles v
      where v.id = v_component.vehicle_id and v.dealer_id = d.dealer_id
    );

  for v_candidate in
    select d.id, d.ncf, s.name as supplier_name, po.id as purchase_order_id,
           po.po_no as purchase_order_no, d.supplier_id, d.currency, v.id as vehicle_id,
           v.vin
    from public.supplier_tax_documents d
    join public.purchase_orders po
      on po.id = d.purchase_order_id
     and po.dealer_id = d.dealer_id
     and po.supplier_id = d.supplier_id
     and po.currency = d.currency
    join public.suppliers s
      on s.id = d.supplier_id
     and s.dealer_id = d.dealer_id
    join public.vehicles v
      on v.id = v_component.vehicle_id
     and v.dealer_id = d.dealer_id
    where d.dealer_id = p_dealer_id
      and d.id = any(v_document_ids)
      and d.record_status = 'active'
      and d.document_kind is distinct from 'credit_note'
    order by d.id
  loop
    if v_component.supplier_tax_document_id is distinct from v_candidate.id then
      v_link_error := private.vehicle_cost_supplier_document_link_guard(
        p_dealer_id, p_component_id, v_candidate.id
      );
      if v_link_error is not null then
        continue;
      end if;
    end if;

    begin
      v_historical_base := public._assert_vehicle_cost_supplier_document_evidence(
        p_dealer_id,
        v_candidate.id,
        v_component.vehicle_id,
        p_component_id,
        v_component.amount,
        v_component.base_amount,
        v_component.currency
      );
    exception
      when check_violation or data_exception then
        continue;
    end;

    select coalesce(sum(c.amount), 0)
    into v_allocated_amount
    from public.vehicle_cost_components c
    where c.dealer_id = p_dealer_id
      and c.supplier_tax_document_id = v_candidate.id
      and c.id <> p_component_id;

    if v_historical_base > v_allocated_amount then
      dealer_id := p_dealer_id;
      component_id := p_component_id;
      document_id := v_candidate.id;
      purchase_order_id := v_candidate.purchase_order_id;
      supplier_id := v_candidate.supplier_id;
      vehicle_id := v_candidate.vehicle_id;
      ncf := v_candidate.ncf;
      supplier_name := v_candidate.supplier_name;
      purchase_order_no := v_candidate.purchase_order_no;
      vehicle_vin := v_candidate.vin;
      currency := v_candidate.currency;
      historical_base := v_historical_base;
      allocated_amount := v_allocated_amount;
      available_amount := v_historical_base - v_allocated_amount;
      return next;
    end if;
  end loop;
end;
$function$;

revoke all on function public.list_eligible_vehicle_cost_supplier_documents(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.list_eligible_vehicle_cost_supplier_documents(uuid, uuid)
  to service_role;

comment on function public.list_eligible_vehicle_cost_supplier_documents(uuid, uuid) is
  'Solo devuelve facturas 606 cuya evidencia histórica pasa el mismo validador de asignación. El saldo disponible excluye únicamente el componente consultado para permitir recuperar su propio vínculo; toda otra relación persistida consume saldo.';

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
  v_document public.supplier_tax_documents%rowtype;
  v_component public.vehicle_cost_components%rowtype;
  v_link_error text;
  v_result jsonb;
  v_updated_component integer;
begin
  if auth.role() <> 'service_role' then
    return public._validate_vehicle_cost_component_task1(
      p_dealer_id, p_actor_id, p_component_id, p_vehicle_id, p_payment_channel,
      p_cash_box_id, p_bank_account_id, p_supplier_tax_document_id, p_already_posted
    );
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );

  if p_supplier_tax_document_id is not null then
    select * into v_document
    from public.supplier_tax_documents d
    where d.id = p_supplier_tax_document_id and d.dealer_id = p_dealer_id
    for update;
  end if;

  perform c.id
  from public.vehicle_cost_components c
  where c.dealer_id = p_dealer_id
    and (c.id = p_component_id or (
      p_supplier_tax_document_id is not null
      and c.supplier_tax_document_id = p_supplier_tax_document_id
    ))
  order by c.id
  for update;

  select * into v_component
  from public.vehicle_cost_components c
  where c.dealer_id = p_dealer_id
    and c.id = p_component_id
    and c.vehicle_id = p_vehicle_id;

  perform o.id
  from public.accounting_event_outbox o
  where o.dealer_id = p_dealer_id
    and (
      (p_supplier_tax_document_id is not null
        and o.event_type = 'purchase_credit'
        and o.source_type = 'supplier_tax_document'
        and o.source_id = p_supplier_tax_document_id)
      or (o.source_type in ('vehicle_cost_component', 'vehicle_cost_cogs_adjustment')
        and o.source_id = p_component_id)
    )
  order by o.id
  for update;

  if p_supplier_tax_document_id is null and exists (
    select 1
    from public.accounting_event_outbox o
    where o.dealer_id = p_dealer_id
      and o.source_type in ('vehicle_cost_component', 'vehicle_cost_cogs_adjustment')
      and o.source_id = p_component_id
      and o.status = 'superseded'
  ) then
    raise exception 'El evento de costo fue superseded; vincula una factura 606 elegible para continuar.'
      using errcode = '23514';
  end if;

  if p_supplier_tax_document_id is not null then
    v_link_error := private.vehicle_cost_supplier_document_link_guard(
      p_dealer_id, p_component_id, p_supplier_tax_document_id
    );
    if v_link_error is not null then
      raise exception '%', v_link_error using errcode = '23514';
    end if;

    update public.accounting_event_outbox o
    set status = 'superseded', updated_at = now()
    where o.dealer_id = p_dealer_id
      and o.source_type in ('vehicle_cost_component', 'vehicle_cost_cogs_adjustment')
      and o.source_id = p_component_id
      and o.status in ('pending', 'failed')
      and o.processed_entry_id is null;
  elsif v_component.validation_status = 'validated'
        and v_component.accounting_status = 'failed' then
    raise exception 'Solo se puede corregir un costo failed mediante una factura 606 elegible.'
      using errcode = '23514';
  end if;

  if v_component.validation_status = 'validated' then
    if v_component.accounting_status <> 'failed'
       or p_supplier_tax_document_id is null
       or v_component.journal_entry_id is not null then
      return public._validate_vehicle_cost_component_task1(
        p_dealer_id, p_actor_id, p_component_id, p_vehicle_id, p_payment_channel,
        p_cash_box_id, p_bank_account_id, p_supplier_tax_document_id, p_already_posted
      );
    end if;

    insert into private.vehicle_cost_component_remediation_capabilities (
      backend_pid, transaction_id, dealer_id, component_id, operation
    ) values (
      pg_catalog.pg_backend_pid(), pg_catalog.txid_current(), p_dealer_id,
      p_component_id, 'remediate_failed_supplier_document'
    );
    update public.vehicle_cost_components
    set validation_status = 'pending',
        accounting_status = 'pending',
        journal_entry_id = null,
        supplier_tax_document_id = null
    where dealer_id = p_dealer_id and id = p_component_id
      and validation_status = 'validated' and accounting_status = 'failed'
      and journal_entry_id is null;
    get diagnostics v_updated_component = row_count;
    delete from private.vehicle_cost_component_remediation_capabilities c
    where c.backend_pid = pg_catalog.pg_backend_pid()
      and c.transaction_id = pg_catalog.txid_current()
      and c.dealer_id = p_dealer_id
      and c.component_id = p_component_id
      and c.operation = 'remediate_failed_supplier_document';
    if v_updated_component <> 1 then
      raise exception 'El componente failed cambió durante la remediación.'
        using errcode = '40001';
    end if;
  end if;

  v_result := public._validate_vehicle_cost_component_task1(
    p_dealer_id, p_actor_id, p_component_id, p_vehicle_id, p_payment_channel,
    p_cash_box_id, p_bank_account_id, p_supplier_tax_document_id, p_already_posted
  );
  return v_result;
end;
$function$;

revoke all on function public.validate_vehicle_cost_component(
  uuid, uuid, uuid, uuid, text, uuid, uuid, uuid, boolean
) from public, anon, authenticated;
grant execute on function public.validate_vehicle_cost_component(
  uuid, uuid, uuid, uuid, text, uuid, uuid, uuid, boolean
) to service_role;
