alter table private.vehicle_cost_component_remediation_capabilities
  add column if not exists document_id uuid;

alter table private.vehicle_cost_component_remediation_capabilities
  drop constraint vehicle_cost_component_remediation_capabilities_operation_check,
  add constraint vehicle_cost_component_remediation_capabilities_operation_check
    check (operation in (
      'remediate_failed_supplier_document',
      'resolve_supplier_document_link'
    ));

create or replace function public.guard_validated_cost_component()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_capability boolean;
begin
  if tg_op = 'DELETE' then
    if old.validation_status = 'validated' then
      raise exception 'Un componente de costo validado es inmutable; agrega un ajuste.'
        using errcode = '23514';
    end if;

    if old.supplier_tax_document_id is not null and exists (
      select 1
      from public.supplier_tax_documents d
      where d.dealer_id = old.dealer_id
        and d.id = old.supplier_tax_document_id
        and d.record_status = 'active'
    ) then
      raise exception 'Un componente con factura o evidencia contable debe resolverse mediante el flujo auditado.'
        using errcode = '23514';
    end if;

    if old.validation_status = 'pending'
       and old.supplier_tax_document_id is null
       and old.accounting_status = 'pending'
       and old.journal_entry_id is null
       and not exists (
         select 1
         from private.vehicle_cost_supplier_document_allocations a
         where a.dealer_id = old.dealer_id
           and a.component_id = old.id
       )
       and not exists (
         select 1
         from public.journal_entries e
         where e.dealer_id = old.dealer_id
           and e.source_id = old.id
           and e.source_type in ('vehicle_cost_component', 'vehicle_cost_cogs_adjustment')
       )
       and not exists (
         select 1
         from public.accounting_event_outbox o
         where o.dealer_id = old.dealer_id
           and o.source_id = old.id
           and o.source_type in ('vehicle_cost_component', 'vehicle_cost_cogs_adjustment')
       ) then
      return old;
    end if;

    raise exception 'Un componente con factura o evidencia contable debe resolverse mediante el flujo auditado.'
      using errcode = '23514';
  end if;

  if old.validation_status = 'validated' then
    delete from private.vehicle_cost_component_remediation_capabilities c
    where c.backend_pid = pg_catalog.pg_backend_pid()
      and c.transaction_id = pg_catalog.txid_current()
      and c.dealer_id = old.dealer_id
      and c.component_id = old.id
      and c.operation = 'remediate_failed_supplier_document'
      and c.document_id is null
      and old.validation_status = 'validated'
      and old.accounting_status = 'failed'
      and old.journal_entry_id is null
      and new.dealer_id = old.dealer_id
      and new.id = old.id
      and new.validation_status = 'pending'
      and new.accounting_status = 'pending'
      and new.journal_entry_id is null
      and new.supplier_tax_document_id is null
      and (
        pg_catalog.to_jsonb(new) - array[
          'supplier_tax_document_id', 'validation_status', 'accounting_status', 'journal_entry_id'
        ]::text[]
      ) = (
        pg_catalog.to_jsonb(old) - array[
          'supplier_tax_document_id', 'validation_status', 'accounting_status', 'journal_entry_id'
        ]::text[]
      )
    returning true into v_capability;
    if coalesce(v_capability, false) then
      return new;
    end if;

    delete from private.vehicle_cost_component_remediation_capabilities c
    where c.backend_pid = pg_catalog.pg_backend_pid()
      and c.transaction_id = pg_catalog.txid_current()
      and c.dealer_id = old.dealer_id
      and c.component_id = old.id
      and c.operation = 'resolve_supplier_document_link'
      and c.document_id = old.supplier_tax_document_id
      and old.supplier_tax_document_id is not null
      and new.dealer_id = old.dealer_id
      and new.id = old.id
      and new.supplier_tax_document_id is null
      and new.validation_status = 'pending'
      and new.accounting_status = 'pending'
      and (
        pg_catalog.to_jsonb(new) - array[
          'supplier_tax_document_id', 'validation_status', 'accounting_status'
        ]::text[]
      ) = (
        pg_catalog.to_jsonb(old) - array[
          'supplier_tax_document_id', 'validation_status', 'accounting_status'
        ]::text[]
      )
    returning true into v_capability;

    if not coalesce(v_capability, false) then
      raise exception 'Un componente de costo validado es inmutable; agrega un ajuste.'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$function$;
revoke all on function public.guard_validated_cost_component()
  from public, anon, authenticated, service_role;

create function public.resolve_vehicle_cost_supplier_document_link(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_component_id uuid,
  p_vehicle_id uuid,
  p_expected_supplier_tax_document_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_document_id uuid;
  v_document public.supplier_tax_documents%rowtype;
  v_component public.vehicle_cost_components%rowtype;
  v_reason text;
  v_expected_event_type text;
  v_updated_count integer;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Solo el servidor puede resolver vínculos de costos con facturas 606.'
      using errcode = '42501';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  v_reason := pg_catalog.regexp_replace(
    coalesce(p_reason, ''),
    '^[[:space:]]+|[[:space:]]+$',
    '',
    'g'
  );
  if v_reason = '' then
    raise exception 'El motivo para desligar el costo de la factura 606 es obligatorio.'
      using errcode = '23514';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );

  -- Read the FK only to identify the next lock; it is revalidated after all locks.
  select c.supplier_tax_document_id
  into v_document_id
  from public.vehicle_cost_components c
  where c.dealer_id = p_dealer_id
    and c.id = p_component_id
    and c.vehicle_id = p_vehicle_id;
  if v_document_id is not null then
    select d.* into v_document
    from public.supplier_tax_documents d
    where d.dealer_id = p_dealer_id and d.id = v_document_id
    for update;
  end if;

  perform c.id
  from public.vehicle_cost_components c
  where c.dealer_id = p_dealer_id
    and (c.supplier_tax_document_id = v_document_id or c.id = p_component_id)
  order by c.id
  for update;

  perform o.id
  from public.accounting_event_outbox o
  where o.dealer_id = p_dealer_id
    and (
      (o.event_type = 'purchase_credit'
       and o.source_type = 'supplier_tax_document'
       and o.source_id = v_document_id)
      or (o.source_type in ('vehicle_cost_component', 'vehicle_cost_cogs_adjustment')
          and o.source_id = p_component_id)
    )
  order by o.id
  for update;

  select c.* into v_component
  from public.vehicle_cost_components c
  where c.dealer_id = p_dealer_id
    and c.id = p_component_id
    and c.vehicle_id = p_vehicle_id
  for update;
  if not found
     or v_component.supplier_tax_document_id is distinct from v_document_id
     or p_expected_supplier_tax_document_id is null
     or v_component.supplier_tax_document_id is distinct from p_expected_supplier_tax_document_id then
    raise exception 'El vínculo del costo cambió o la confirmación no es válida; vuelve a cargar antes de resolver.'
      using errcode = '23514';
  end if;

  select d.* into v_document
  from public.supplier_tax_documents d
  where d.dealer_id = p_dealer_id and d.id = v_document_id;
  if not found or v_document.record_status <> 'active' then
    raise exception 'La factura 606 vinculada ya no está activa.'
      using errcode = '23514';
  end if;

  v_expected_event_type := case v_component.capitalization
    when 'capitalize' then 'vehicle_cost_capitalized'
    when 'expense' then 'vehicle_cost_expensed'
    else null
  end;

  if v_component.journal_entry_id is not null
     or v_component.accounting_status = 'posted'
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
         and o.source_id = p_component_id
         and o.source_type in ('vehicle_cost_component', 'vehicle_cost_cogs_adjustment')
         and (
           o.processed_entry_id is not null
           or o.status is null
           or o.status in ('pending', 'failed')
           or o.status not in ('pending', 'failed', 'superseded')
           or (o.source_type = 'vehicle_cost_component'
               and o.event_type is distinct from v_expected_event_type)
           or (o.source_type = 'vehicle_cost_cogs_adjustment'
               and o.event_type is distinct from 'cost_of_sale')
         )
     ) then
    raise exception 'El costo o su ajuste COGS tiene asiento propio o evidencia contable no concluyente; no se puede desligar.'
      using errcode = '23514';
  end if;

  if v_component.validation_status = 'validated' then
    insert into private.vehicle_cost_component_remediation_capabilities (
      backend_pid, transaction_id, dealer_id, component_id, operation, document_id
    ) values (
      pg_catalog.pg_backend_pid(), pg_catalog.txid_current(), p_dealer_id,
      p_component_id, 'resolve_supplier_document_link', v_document_id
    );
  end if;

  update public.vehicle_cost_components c
  set validation_status = 'pending',
      accounting_status = 'pending',
      supplier_tax_document_id = null
  where c.dealer_id = p_dealer_id
    and c.id = p_component_id
    and c.vehicle_id = p_vehicle_id
    and c.supplier_tax_document_id = v_document_id;
  get diagnostics v_updated_count = row_count;

  delete from private.vehicle_cost_component_remediation_capabilities c
  where c.backend_pid = pg_catalog.pg_backend_pid()
    and c.transaction_id = pg_catalog.txid_current()
    and c.dealer_id = p_dealer_id
    and c.component_id = p_component_id
    and c.operation = 'resolve_supplier_document_link';

  if v_updated_count <> 1 then
    raise exception 'El vínculo del costo cambió; no se pudo completar el desligado.'
      using errcode = '40001';
  end if;

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    p_dealer_id,
    p_actor_id,
    'update',
    'vehicle_cost_component',
    p_component_id::text,
    pg_catalog.jsonb_build_object(
      'decision', 'unlink_supplier_document',
      'reason', v_reason,
      'vehicle_id', p_vehicle_id,
      'supplier_tax_document_id', v_document_id,
      'validation_status_before', v_component.validation_status,
      'validation_status_after', 'pending',
      'accounting_status_before', v_component.accounting_status,
      'accounting_status_after', 'pending'
    )
  );

  return pg_catalog.jsonb_build_object(
    'component_id', p_component_id,
    'supplier_tax_document_id', v_document_id,
    'validation_status', 'pending',
    'accounting_status', 'pending',
    'reservation_released', true
  );
end;
$function$;

revoke all on function public.resolve_vehicle_cost_supplier_document_link(uuid, uuid, uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.resolve_vehicle_cost_supplier_document_link(uuid, uuid, uuid, uuid, uuid, text)
  to service_role;
