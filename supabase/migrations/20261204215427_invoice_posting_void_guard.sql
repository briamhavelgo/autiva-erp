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
  -- Keep the order dealer lock -> source row -> outbox row on all paths.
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

-- Wrap the existing void RPCs instead of copying their business logic. Each
-- wrapper takes the dealer lock before the implementation can lock source rows.
alter function public.cancel_invoice_transaction(uuid, uuid, uuid, smallint, text)
  rename to cancel_invoice_transaction_unlocked;
revoke all on function public.cancel_invoice_transaction_unlocked(uuid, uuid, uuid, smallint, text)
  from public, anon, authenticated, service_role;

create function public.cancel_invoice_transaction(
  p_dealer_id uuid, p_invoice_id uuid, p_actor uuid,
  p_cancellation_type smallint, p_notes text
) returns text
language plpgsql security definer set search_path = ''
as $function$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));
  return public.cancel_invoice_transaction_unlocked(
    p_dealer_id, p_invoice_id, p_actor, p_cancellation_type, p_notes
  );
end;
$function$;
revoke all on function public.cancel_invoice_transaction(uuid, uuid, uuid, smallint, text) from public, anon, authenticated;
grant execute on function public.cancel_invoice_transaction(uuid, uuid, uuid, smallint, text) to service_role;

alter function public.cancel_sale_order_with_initial_payment(uuid, uuid, uuid)
  rename to cancel_sale_order_with_initial_payment_unlocked;
revoke all on function public.cancel_sale_order_with_initial_payment_unlocked(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;

create function public.cancel_sale_order_with_initial_payment(
  p_dealer_id uuid, p_actor_id uuid, p_order_id uuid
) returns void
language plpgsql security definer set search_path = ''
as $function$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));
  perform public.cancel_sale_order_with_initial_payment_unlocked(p_dealer_id, p_actor_id, p_order_id);
end;
$function$;
revoke all on function public.cancel_sale_order_with_initial_payment(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.cancel_sale_order_with_initial_payment(uuid, uuid, uuid)
  to service_role;

alter function public.void_supplier_tax_document(uuid, uuid, uuid, text)
  rename to void_supplier_tax_document_unlocked;
revoke all on function public.void_supplier_tax_document_unlocked(uuid, uuid, uuid, text)
  from public, anon, authenticated, service_role;

create function public.void_supplier_tax_document(
  p_id uuid, p_dealer_id uuid, p_actor_id uuid, p_reason text
) returns void
language plpgsql security definer set search_path = ''
as $function$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));
  perform public.void_supplier_tax_document_unlocked(p_id, p_dealer_id, p_actor_id, p_reason);
end;
$function$;
revoke all on function public.void_supplier_tax_document(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_supplier_tax_document(uuid, uuid, uuid, text) to service_role;

alter function public.void_supplier_payable_payment(uuid, uuid, uuid, text)
  rename to void_supplier_payable_payment_unlocked;
revoke all on function public.void_supplier_payable_payment_unlocked(uuid, uuid, uuid, text)
  from public, anon, authenticated, service_role;

create function public.void_supplier_payable_payment(
  p_dealer_id uuid, p_actor_id uuid, p_payment_id uuid, p_reason text
) returns void
language plpgsql security definer set search_path = ''
as $function$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));
  perform public.void_supplier_payable_payment_unlocked(p_dealer_id, p_actor_id, p_payment_id, p_reason);
end;
$function$;
revoke all on function public.void_supplier_payable_payment(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_supplier_payable_payment(uuid, uuid, uuid, text) to service_role;

alter function public.void_receivable_payment(uuid, uuid, uuid, text)
  rename to void_receivable_payment_unlocked;
revoke all on function public.void_receivable_payment_unlocked(uuid, uuid, uuid, text)
  from public, anon, authenticated, service_role;

create function public.void_receivable_payment(
  p_dealer_id uuid, p_actor_id uuid, p_payment_id uuid, p_reason text
) returns void
language plpgsql security definer set search_path = ''
as $function$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));
  perform public.void_receivable_payment_unlocked(p_dealer_id, p_actor_id, p_payment_id, p_reason);
end;
$function$;
revoke all on function public.void_receivable_payment(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_receivable_payment(uuid, uuid, uuid, text) to service_role;

-- Producers that lock a payable/receivable before their payment trigger posts
-- must join the dealer lock first, otherwise a void can hold the advisory lock
-- while waiting for the same account row.
alter function public.record_supplier_payable_payment(
  uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint,
  numeric, numeric, smallint, numeric, uuid, uuid, text
) rename to record_supplier_payable_payment_unlocked;
revoke all on function public.record_supplier_payable_payment_unlocked(
  uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint,
  numeric, numeric, smallint, numeric, uuid, uuid, text
) from public, anon, authenticated, service_role;
create function public.record_supplier_payable_payment(
  p_dealer_id uuid, p_actor_id uuid, p_payment_id uuid, p_payable_id uuid,
  p_amount numeric, p_payment_date date, p_method text, p_note text,
  p_document_id uuid, p_payment_form smallint, p_exchange_rate numeric,
  p_itbis_retained numeric, p_isr_retention_type smallint, p_isr_retained numeric,
  p_cash_box_id uuid default null, p_bank_account_id uuid default null, p_reference text default null
) returns uuid language plpgsql security definer set search_path = ''
as $function$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));
  return public.record_supplier_payable_payment_unlocked(
    p_dealer_id, p_actor_id, p_payment_id, p_payable_id, p_amount, p_payment_date,
    p_method, p_note, p_document_id, p_payment_form, p_exchange_rate,
    p_itbis_retained, p_isr_retention_type, p_isr_retained,
    p_cash_box_id, p_bank_account_id, p_reference
  );
end;
$function$;
revoke all on function public.record_supplier_payable_payment(
  uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint,
  numeric, numeric, smallint, numeric, uuid, uuid, text
) from public, anon, authenticated;
grant execute on function public.record_supplier_payable_payment(
  uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint,
  numeric, numeric, smallint, numeric, uuid, uuid, text
) to service_role;

alter function public.record_supplier_batch_payment(
  uuid, uuid, uuid, date, text, text, jsonb, uuid, uuid, text
) rename to record_supplier_batch_payment_unlocked;
revoke all on function public.record_supplier_batch_payment_unlocked(
  uuid, uuid, uuid, date, text, text, jsonb, uuid, uuid, text
) from public, anon, authenticated, service_role;
create function public.record_supplier_batch_payment(
  p_dealer_id uuid, p_actor_id uuid, p_batch_id uuid, p_payment_date date,
  p_method text, p_note text, p_lines jsonb, p_cash_box_id uuid default null,
  p_bank_account_id uuid default null, p_reference text default null
) returns uuid language plpgsql security definer set search_path = ''
as $function$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));
  return public.record_supplier_batch_payment_unlocked(
    p_dealer_id, p_actor_id, p_batch_id, p_payment_date, p_method, p_note,
    p_lines, p_cash_box_id, p_bank_account_id, p_reference
  );
end;
$function$;
revoke all on function public.record_supplier_batch_payment(
  uuid, uuid, uuid, date, text, text, jsonb, uuid, uuid, text
) from public, anon, authenticated;
grant execute on function public.record_supplier_batch_payment(
  uuid, uuid, uuid, date, text, text, jsonb, uuid, uuid, text
) to service_role;

alter function public.void_supplier_payment_batch(uuid, uuid, uuid, text)
  rename to void_supplier_payment_batch_unlocked;
revoke all on function public.void_supplier_payment_batch_unlocked(uuid, uuid, uuid, text)
  from public, anon, authenticated, service_role;
create function public.void_supplier_payment_batch(
  p_dealer_id uuid, p_actor_id uuid, p_batch_id uuid, p_reason text
) returns void language plpgsql security definer set search_path = ''
as $function$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));
  perform public.void_supplier_payment_batch_unlocked(p_dealer_id, p_actor_id, p_batch_id, p_reason);
end;
$function$;
revoke all on function public.void_supplier_payment_batch(uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.void_supplier_payment_batch(uuid, uuid, uuid, text)
  to service_role;

alter function public.record_receivable_payment(
  uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text, uuid, uuid, text
) rename to record_receivable_payment_unlocked;
revoke all on function public.record_receivable_payment_unlocked(
  uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text, uuid, uuid, text
) from public, anon, authenticated, service_role;
create function public.record_receivable_payment(
  p_dealer_id uuid, p_actor_id uuid, p_payment_id uuid, p_receivable_id uuid,
  p_amortization_id uuid, p_amount numeric, p_itbis_retained numeric, p_method text,
  p_payment_date date, p_note text, p_cash_box_id uuid default null,
  p_bank_account_id uuid default null, p_reference text default null
) returns uuid language plpgsql security definer set search_path = ''
as $function$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));
  return public.record_receivable_payment_unlocked(
    p_dealer_id, p_actor_id, p_payment_id, p_receivable_id, p_amortization_id,
    p_amount, p_itbis_retained, p_method, p_payment_date, p_note,
    p_cash_box_id, p_bank_account_id, p_reference
  );
end;
$function$;
revoke all on function public.record_receivable_payment(
  uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text, uuid, uuid, text
) from public, anon, authenticated;
grant execute on function public.record_receivable_payment(
  uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text, uuid, uuid, text
) to service_role;

alter function public.create_sale_order_with_initial_payment(
  uuid, uuid, jsonb, uuid, text, uuid, uuid
) rename to create_sale_order_with_initial_payment_unlocked;
revoke all on function public.create_sale_order_with_initial_payment_unlocked(
  uuid, uuid, jsonb, uuid, text, uuid, uuid
) from public, anon, authenticated, service_role;
create function public.create_sale_order_with_initial_payment(
  p_dealer_id uuid, p_actor_id uuid, p_order jsonb, p_payment_id uuid,
  p_payment_method text, p_cash_box_id uuid, p_bank_account_id uuid
) returns uuid language plpgsql security definer set search_path = ''
as $function$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));
  return public.create_sale_order_with_initial_payment_unlocked(
    p_dealer_id, p_actor_id, p_order, p_payment_id, p_payment_method,
    p_cash_box_id, p_bank_account_id
  );
end;
$function$;
revoke all on function public.create_sale_order_with_initial_payment(
  uuid, uuid, jsonb, uuid, text, uuid, uuid
) from public, anon, authenticated;
grant execute on function public.create_sale_order_with_initial_payment(
  uuid, uuid, jsonb, uuid, text, uuid, uuid
) to service_role;

alter function public.record_supplier_advance(
  uuid, uuid, uuid, uuid, numeric, date, text, text, numeric, uuid, uuid, text
) rename to record_supplier_advance_unlocked;
revoke all on function public.record_supplier_advance_unlocked(
  uuid, uuid, uuid, uuid, numeric, date, text, text, numeric, uuid, uuid, text
) from public, anon, authenticated, service_role;
create function public.record_supplier_advance(
  p_dealer_id uuid, p_actor_id uuid, p_advance_id uuid, p_supplier_id uuid,
  p_amount numeric, p_advance_date date, p_method text, p_note text,
  p_exchange_rate numeric, p_cash_box_id uuid default null,
  p_bank_account_id uuid default null, p_reference text default null
) returns uuid language plpgsql security definer set search_path = ''
as $function$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));
  return public.record_supplier_advance_unlocked(
    p_dealer_id, p_actor_id, p_advance_id, p_supplier_id, p_amount,
    p_advance_date, p_method, p_note, p_exchange_rate,
    p_cash_box_id, p_bank_account_id, p_reference
  );
end;
$function$;
revoke all on function public.record_supplier_advance(
  uuid, uuid, uuid, uuid, numeric, date, text, text, numeric, uuid, uuid, text
) from public, anon, authenticated;
grant execute on function public.record_supplier_advance(
  uuid, uuid, uuid, uuid, numeric, date, text, text, numeric, uuid, uuid, text
) to service_role;

alter function public.apply_supplier_advance(
  uuid, uuid, uuid, uuid, uuid, numeric, date, text
) rename to apply_supplier_advance_unlocked;
revoke all on function public.apply_supplier_advance_unlocked(
  uuid, uuid, uuid, uuid, uuid, numeric, date, text
) from public, anon, authenticated, service_role;
create function public.apply_supplier_advance(
  p_dealer_id uuid, p_actor_id uuid, p_payment_id uuid, p_advance_id uuid,
  p_payable_id uuid, p_amount numeric, p_applied_on date, p_note text
) returns uuid language plpgsql security definer set search_path = ''
as $function$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));
  return public.apply_supplier_advance_unlocked(
    p_dealer_id, p_actor_id, p_payment_id, p_advance_id,
    p_payable_id, p_amount, p_applied_on, p_note
  );
end;
$function$;
revoke all on function public.apply_supplier_advance(
  uuid, uuid, uuid, uuid, uuid, numeric, date, text
) from public, anon, authenticated;
grant execute on function public.apply_supplier_advance(
  uuid, uuid, uuid, uuid, uuid, numeric, date, text
) to service_role;

alter function public.void_supplier_advance(uuid, uuid, uuid, text)
  rename to void_supplier_advance_unlocked;
revoke all on function public.void_supplier_advance_unlocked(uuid, uuid, uuid, text)
  from public, anon, authenticated, service_role;
create function public.void_supplier_advance(
  p_dealer_id uuid, p_actor_id uuid, p_advance_id uuid, p_reason text
) returns void language plpgsql security definer set search_path = ''
as $function$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));
  perform public.void_supplier_advance_unlocked(p_dealer_id, p_actor_id, p_advance_id, p_reason);
end;
$function$;
revoke all on function public.void_supplier_advance(uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.void_supplier_advance(uuid, uuid, uuid, text)
  to service_role;
