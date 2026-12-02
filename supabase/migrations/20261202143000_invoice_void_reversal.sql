alter table public.accounting_posting_rules
  drop constraint accounting_posting_rules_event_type_check;

alter table public.accounting_posting_rules
  add constraint accounting_posting_rules_event_type_check check (
    event_type in (
      'sale_credit', 'sale_cash', 'cost_of_sale', 'purchase_credit',
      'supplier_payment_withholding', 'customer_collection', 'consignment_sale',
      'commission_accrued', 'commission_paid', 'interest_income', 'transfer',
      'credit_note', 'source_reversal'
    )
  );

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
  select * into v_event from public.accounting_event_outbox where id = p_outbox_id for update;
  if not found then raise exception 'Evento contable no encontrado.' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_event.dealer_id::text || ':posting', 0));
  if v_event.status = 'processed' and v_event.processed_entry_id is not null then
    return v_event.processed_entry_id;
  end if;
  begin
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

create or replace function public.cancel_invoice_transaction(
  p_dealer_id uuid, p_invoice_id uuid, p_actor uuid,
  p_cancellation_type smallint, p_notes text
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice record;
  v_cobros integer;
  v_vehicle_id uuid;
  v_event record;
  v_reverse_event uuid;
begin
  if p_cancellation_type is null or p_cancellation_type not between 1 and 10 then
    raise exception 'Tipo de anulación inválido' using errcode = 'check_violation';
  end if;
  select id, ncf, order_id, status into v_invoice
  from public.invoices where id = p_invoice_id and dealer_id = p_dealer_id for update;
  if not found then raise exception 'Factura no encontrada' using errcode = 'no_data_found'; end if;
  if v_invoice.status = 'cancelled' then raise exception 'La factura ya está anulada' using errcode = 'check_violation'; end if;
  if left(v_invoice.ncf, 1) = 'E' and not exists (
    select 1 from public.ecf_annulments a
    join public.ecf_transmissions t on t.id = a.transmission_id and t.dealer_id = a.dealer_id
    where a.invoice_id = v_invoice.id and a.dealer_id = p_dealer_id
      and a.encf = v_invoice.ncf and a.status = 'accepted' and t.status = 'annulled'
      and a.response is not null and a.response_received_at is not null and a.response_sha256 is not null
  ) then
    raise exception 'El e-CF requiere una respuesta ANECF confirmada antes de cancelar la factura.' using errcode = 'check_violation';
  end if;
  select count(*) into v_cobros from public.amortizations a
  join public.receivables r on r.id = a.receivable_id
  where r.dealer_id = p_dealer_id and r.sale_order_id = v_invoice.order_id
    and (a.paid_amount > 0 or a.status = 'paid');
  if coalesce(v_cobros, 0) > 0 or exists (
    select 1 from public.payments p join public.receivables r on r.id = p.receivable_id and r.dealer_id = p.dealer_id
    where p.dealer_id = p_dealer_id and r.sale_order_id = v_invoice.order_id and p.record_status = 'active'
  ) then raise exception 'La venta tiene cobros registrados; emite una nota de crédito en vez de anular' using errcode = 'check_violation'; end if;

  update public.invoices set status = 'cancelled', cancelled_at = now(), cancelled_by = p_actor,
    cancellation_type = p_cancellation_type, cancellation_notes = nullif(btrim(coalesce(p_notes, '')), '')
  where id = p_invoice_id;
  if v_invoice.order_id is not null then
    select vehicle_id into v_vehicle_id from public.sale_orders where id = v_invoice.order_id and dealer_id = p_dealer_id;
    if not exists (
      select 1 from public.invoices i
      where i.dealer_id = p_dealer_id and i.order_id = v_invoice.order_id and i.status <> 'cancelled'
    ) then
      update public.receivables set status = 'cancelled'
        where dealer_id = p_dealer_id and sale_order_id = v_invoice.order_id and status <> 'cancelled';
      update public.sale_orders set status = 'cancelled'
        where id = v_invoice.order_id and dealer_id = p_dealer_id and status <> 'cancelled';
      if v_vehicle_id is not null then
        update public.vehicles set status = 'available' where id = v_vehicle_id and dealer_id = p_dealer_id and status = 'sold';
      end if;
    end if;
  end if;

  insert into public.accounting_event_outbox (dealer_id, event_type, source_type, source_id, entry_date, description, amounts, currency, exchange_rate, metadata)
  values (p_dealer_id, 'source_reversal', 'invoice_revenue', p_invoice_id, now()::date, 'Anulación: invoice_revenue', '{}', 'DOP', 1, '{}')
  on conflict (dealer_id, event_type, source_type, source_id) do nothing
  returning id into v_reverse_event;
  if v_reverse_event is not null then perform public.process_accounting_event(v_reverse_event); end if;
  if exists (select 1 from public.journal_entries where dealer_id = p_dealer_id and source_type = 'invoice_cost' and source_id = p_invoice_id and status = 'posted' and reversal_of is null) then
    insert into public.accounting_event_outbox (dealer_id, event_type, source_type, source_id, entry_date, description, amounts, currency, exchange_rate, metadata)
    values (p_dealer_id, 'source_reversal', 'invoice_cost', p_invoice_id, now()::date, 'Anulación: invoice_cost', '{}', 'DOP', 1, '{}')
    on conflict (dealer_id, event_type, source_type, source_id) do nothing
    returning id into v_reverse_event;
    if v_reverse_event is not null then perform public.process_accounting_event(v_reverse_event); end if;
  end if;
  if v_invoice.order_id is not null then
    for v_event in
      select a.id, case when a.ecf_type = 'E34' then 'credit_note' else 'debit_note' end as source_type
      from public.ecf_adjustments a
      where a.dealer_id = p_dealer_id and a.original_invoice_id = p_invoice_id
        and a.status in ('accepted', 'accepted_conditional')
        and exists (select 1 from public.journal_entries j where j.dealer_id = p_dealer_id
          and j.source_id = a.id and j.source_type in ('credit_note','debit_note') and j.status = 'posted' and j.reversal_of is null)
    loop
      insert into public.accounting_event_outbox (dealer_id,event_type,source_type,source_id,entry_date,description,amounts,currency,exchange_rate,metadata)
      values (p_dealer_id,'source_reversal',v_event.source_type,v_event.id,now()::date,'Anulación: nota fiscal','{}','DOP',1,'{}')
      on conflict (dealer_id,event_type,source_type,source_id) do nothing
      returning id into v_reverse_event;
      if v_reverse_event is not null then perform public.process_accounting_event(v_reverse_event); end if;
    end loop;
    if not exists (select 1 from public.invoices i where i.dealer_id = p_dealer_id and i.order_id = v_invoice.order_id and i.status <> 'cancelled') then
      insert into public.accounting_event_outbox (dealer_id,event_type,source_type,source_id,entry_date,description,amounts,currency,exchange_rate,metadata)
      select p_dealer_id,'source_reversal','commission_accrued',o.source_id,now()::date,'Anulación: comisión devengada','{}','DOP',1,'{}'
      from public.accounting_event_outbox o
      where o.dealer_id = p_dealer_id and o.event_type = 'commission_accrued'
        and o.metadata->>'sale_order_id' = v_invoice.order_id::text
        and exists (select 1 from public.journal_entries j where j.dealer_id = p_dealer_id
          and j.source_type = 'commission_accrued' and j.source_id = o.source_id and j.status = 'posted' and j.reversal_of is null)
      on conflict (dealer_id,event_type,source_type,source_id) do nothing;
      -- Cada comisión comparte la misma clave de evento, pero conserva su propio origen.
      for v_event in
        select o.source_id from public.accounting_event_outbox o
        where o.dealer_id = p_dealer_id and o.event_type = 'source_reversal'
          and o.source_type = 'commission_accrued' and o.status = 'pending'
          and exists (select 1 from public.accounting_event_outbox c
            where c.dealer_id = p_dealer_id and c.event_type = 'commission_accrued'
              and c.source_id = o.source_id and c.metadata->>'sale_order_id' = v_invoice.order_id::text)
      loop
        select id into v_reverse_event from public.accounting_event_outbox
        where dealer_id = p_dealer_id and event_type = 'source_reversal'
          and source_type = 'commission_accrued' and source_id = v_event.source_id;
        if v_reverse_event is not null then perform public.process_accounting_event(v_reverse_event); end if;
      end loop;
    end if;
  end if;
  return v_invoice.ncf;
end;
$$;

revoke all on function public.cancel_invoice_transaction(uuid,uuid,uuid,smallint,text) from public, anon, authenticated;
grant execute on function public.cancel_invoice_transaction(uuid,uuid,uuid,smallint,text) to service_role;

drop function if exists public.void_supplier_tax_document(uuid, text);

create or replace function public.void_supplier_tax_document(
  p_id uuid, p_dealer_id uuid, p_actor_id uuid, p_reason text
)
returns void language plpgsql security definer set search_path = '' as $function$
declare
  v_doc public.supplier_tax_documents%rowtype;
  v_event uuid;
begin
  if length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Indica una razón de anulación de al menos 5 caracteres.' using errcode = '22023';
  end if;
  select * into v_doc from public.supplier_tax_documents
  where id = p_id and dealer_id = p_dealer_id for update;
  if not found or v_doc.record_status <> 'active' then
    raise exception 'Factura fiscal no encontrada o ya anulada.' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.supplier_tax_document_payments p
    where p.document_id = p_id and p.dealer_id = p_dealer_id and p.record_status = 'active') then
    raise exception 'No se puede anular el documento porque tiene pagos activos.' using errcode = '23514';
  end if;
  update public.supplier_tax_documents
  set record_status = 'voided', void_reason = btrim(p_reason), voided_at = now(), voided_by = p_actor_id
  where id = p_id and dealer_id = p_dealer_id and record_status = 'active';
  v_event := public.enqueue_accounting_event(
    v_doc.dealer_id, 'source_reversal', 'supplier_tax_document', p_id, now()::date,
    'Anulación: supplier_tax_document', '{}', v_doc.currency, v_doc.exchange_rate, '{}'
  );
  perform public.process_accounting_event(v_event);
end;
$function$;
revoke all on function public.void_supplier_tax_document(uuid,uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.void_supplier_tax_document(uuid,uuid,uuid,text) to service_role;
