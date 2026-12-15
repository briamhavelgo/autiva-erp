create or replace function public.void_supplier_tax_document(
  p_id uuid,
  p_dealer_id uuid,
  p_actor_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_doc public.supplier_tax_documents%rowtype;
  v_event uuid;
  v_locked_payable_id uuid;
  v_current_payable_id uuid;
  v_blocking_vin text;
  v_blocking_concept text;
  v_blocking_component_id uuid;
begin
  if pg_catalog.length(pg_catalog.btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Indica una razón de anulación de al menos 5 caracteres.' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );

  -- Keep the established payable-before-document lock order.
  select p.id into v_locked_payable_id
  from public.payables p
  where p.supplier_tax_document_id = p_id and p.dealer_id = p_dealer_id for update;
  select * into v_doc from public.supplier_tax_documents
  where id = p_id and dealer_id = p_dealer_id for update;
  if not found or v_doc.record_status <> 'active' then
    raise exception 'Factura fiscal no encontrada o ya anulada.' using errcode = 'P0002';
  end if;

  perform c.id
  from public.vehicle_cost_components c
  where c.dealer_id = p_dealer_id
    and c.supplier_tax_document_id = p_id
  order by c.id
  for update;

  perform o.id
  from public.accounting_event_outbox o
  where o.dealer_id = p_dealer_id
    and (
      (o.source_type = 'supplier_tax_document' and o.source_id = p_id)
      or exists (
        select 1
        from public.vehicle_cost_components c
        where c.dealer_id = p_dealer_id
          and c.supplier_tax_document_id = p_id
          and c.id = o.source_id
          and o.source_type in ('vehicle_cost_component', 'vehicle_cost_cogs_adjustment')
      )
    )
  order by o.id
  for update;

  select v.vin, c.concept, c.id
  into v_blocking_vin, v_blocking_concept, v_blocking_component_id
  from public.vehicle_cost_components c
  join public.vehicles v
    on v.dealer_id = c.dealer_id and v.id = c.vehicle_id
  where c.dealer_id = p_dealer_id
    and c.supplier_tax_document_id = p_id
  order by c.id
  limit 1;
  if found then
    raise exception
      'No se puede anular la factura 606: VIN % tiene vinculado el costo % (componente %). Resuelve el vínculo antes de continuar.',
      v_blocking_vin, v_blocking_concept, v_blocking_component_id
      using errcode = '23514';
  end if;

  select p.id into v_current_payable_id
  from public.payables p
  where p.supplier_tax_document_id = p_id and p.dealer_id = p_dealer_id;
  if v_locked_payable_id is distinct from v_current_payable_id then
    raise exception 'Supplier payable changed while voiding; retry the transaction'
      using errcode = '40001';
  end if;

  if exists (
    select 1 from public.supplier_tax_document_payments p
    where p.document_id = p_id and p.dealer_id = p_dealer_id and p.record_status = 'active'
  ) then
    raise exception 'No se puede anular el documento porque tiene pagos activos.' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.payments p
    where p.dealer_id = p_dealer_id and p.record_status = 'active' and p.credit_note_id = p_id
  ) then
    raise exception 'No se puede anular la nota de crédito porque tiene aplicaciones activas.' using errcode = '23514';
  end if;
  if exists (
    select 1
    from public.payments p
    join public.payables b on b.id = p.payable_id and b.dealer_id = p.dealer_id
    where p.dealer_id = p_dealer_id
      and p.record_status = 'active'
      and b.supplier_tax_document_id = p_id
  ) then
    raise exception 'No se puede anular el documento porque tiene pagos o aplicaciones activos.' using errcode = '23514';
  end if;

  update public.supplier_tax_documents
  set record_status = 'voided',
      void_reason = pg_catalog.btrim(p_reason),
      voided_at = now(),
      voided_by = p_actor_id
  where id = p_id and dealer_id = p_dealer_id and record_status = 'active';

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    p_dealer_id,
    p_actor_id,
    'status_change',
    'supplier_tax_document',
    p_id::text,
    pg_catalog.jsonb_build_object('record_status', 'voided', 'reason', pg_catalog.btrim(p_reason))
  );

  v_event := public.enqueue_accounting_event(
    v_doc.dealer_id, 'source_reversal', 'supplier_tax_document', p_id, now()::date,
    'Anulación: supplier_tax_document', '{}', v_doc.currency, v_doc.exchange_rate, '{}'
  );
  perform public.process_accounting_event(v_event);
end;
$function$;

revoke all on function public.void_supplier_tax_document(uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.void_supplier_tax_document(uuid, uuid, uuid, text)
  to service_role;

alter function public.apply_supplier_credit_note(
  uuid, uuid, uuid, uuid, uuid, numeric, date, text
) rename to apply_supplier_credit_note_unlocked;
revoke all on function public.apply_supplier_credit_note_unlocked(
  uuid, uuid, uuid, uuid, uuid, numeric, date, text
) from public, anon, authenticated, service_role;

create function public.apply_supplier_credit_note(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payment_id uuid,
  p_note_id uuid,
  p_payable_id uuid,
  p_amount numeric,
  p_applied_on date,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Only the server finance flow may apply supplier credit notes'
      using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );
  return public.apply_supplier_credit_note_unlocked(
    p_dealer_id,
    p_actor_id,
    p_payment_id,
    p_note_id,
    p_payable_id,
    p_amount,
    p_applied_on,
    p_note
  );
end;
$function$;

revoke all on function public.apply_supplier_credit_note(
  uuid, uuid, uuid, uuid, uuid, numeric, date, text
) from public, anon, authenticated;
grant execute on function public.apply_supplier_credit_note(
  uuid, uuid, uuid, uuid, uuid, numeric, date, text
) to service_role;
