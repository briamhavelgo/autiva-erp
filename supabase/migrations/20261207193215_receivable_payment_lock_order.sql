-- CxC mutations must join the posting lock before taking receipt/payment/account rows.
alter function public.record_receivable_receipt(uuid, uuid, uuid, uuid, uuid, date, text, numeric, jsonb)
  rename to record_receivable_receipt_unlocked;
revoke all on function public.record_receivable_receipt_unlocked(uuid, uuid, uuid, uuid, uuid, date, text, numeric, jsonb)
  from public, anon, authenticated, service_role;

create function public.record_receivable_receipt(
  p_dealer_id uuid, p_actor_id uuid, p_receipt_id uuid, p_receivable_id uuid,
  p_amortization_id uuid, p_payment_date date, p_note text, p_itbis_retained numeric, p_lines jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $function$
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server receipt flow may record customer payments' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null then
    raise exception 'Invalid customer receipt details' using errcode = '22023';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );
  return public.record_receivable_receipt_unlocked(
    p_dealer_id, p_actor_id, p_receipt_id, p_receivable_id, p_amortization_id,
    p_payment_date, p_note, p_itbis_retained, p_lines
  );
end;
$function$;
revoke all on function public.record_receivable_receipt(uuid, uuid, uuid, uuid, uuid, date, text, numeric, jsonb)
  from public, anon, authenticated;
grant execute on function public.record_receivable_receipt(uuid, uuid, uuid, uuid, uuid, date, text, numeric, jsonb)
  to service_role;

alter function public.void_receivable_receipt(uuid, uuid, uuid, text)
  rename to void_receivable_receipt_unlocked;
revoke all on function public.void_receivable_receipt_unlocked(uuid, uuid, uuid, text)
  from public, anon, authenticated, service_role;

create function public.void_receivable_receipt(
  p_dealer_id uuid, p_actor_id uuid, p_receipt_id uuid, p_reason text
) returns void
language plpgsql security definer set search_path = ''
as $function$
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server receipt flow may void customer payments' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_receipt_id is null then
    raise exception 'Invalid customer receipt details' using errcode = '22023';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'A void reason of at least five characters is required' using errcode = '22023';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );
  perform public.void_receivable_receipt_unlocked(p_dealer_id, p_actor_id, p_receipt_id, p_reason);
end;
$function$;
revoke all on function public.void_receivable_receipt(uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.void_receivable_receipt(uuid, uuid, uuid, text)
  to service_role;

create or replace function public.void_receivable_payment(
  p_dealer_id uuid, p_actor_id uuid, p_payment_id uuid, p_reason text
) returns void
language plpgsql security definer set search_path = ''
as $function$
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server receipt flow may void customer payments' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_payment_id is null then
    raise exception 'Invalid customer receipt details' using errcode = '22023';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'A void reason of at least five characters is required' using errcode = '22023';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );
  perform public.void_receivable_payment_unlocked(p_dealer_id, p_actor_id, p_payment_id, p_reason);
end;
$function$;

-- Transfers touch bank/cash rows before posting or reversing their journal
-- entry. Join the dealer posting lock first to share the receipt lock order.
alter function public.transfer_funds(uuid, uuid, uuid, uuid, uuid, uuid, numeric, date, text, numeric)
  rename to transfer_funds_unlocked;
revoke all on function public.transfer_funds_unlocked(
  uuid, uuid, uuid, uuid, uuid, uuid, numeric, date, text, numeric
) from public, anon, authenticated, service_role;
create function public.transfer_funds(
  p_dealer_id uuid, p_actor_id uuid, p_from_bank_id uuid, p_from_cash_id uuid,
  p_to_bank_id uuid, p_to_cash_id uuid, p_amount numeric, p_date date, p_note text,
  p_exchange_rate numeric
) returns void
language plpgsql security definer set search_path = ''
as $function$
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may transfer funds' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );
  perform public.transfer_funds_unlocked(
    p_dealer_id, p_actor_id, p_from_bank_id, p_from_cash_id,
    p_to_bank_id, p_to_cash_id, p_amount, p_date, p_note, p_exchange_rate
  );
end;
$function$;
revoke all on function public.transfer_funds(
  uuid, uuid, uuid, uuid, uuid, uuid, numeric, date, text, numeric
) from public, anon, authenticated;
grant execute on function public.transfer_funds(
  uuid, uuid, uuid, uuid, uuid, uuid, numeric, date, text, numeric
) to service_role;

alter function public.void_transfer(uuid, uuid, uuid, text)
  rename to void_transfer_unlocked;
revoke all on function public.void_transfer_unlocked(uuid, uuid, uuid, text)
  from public, anon, authenticated, service_role;
create function public.void_transfer(
  p_dealer_id uuid, p_actor_id uuid, p_group_id uuid, p_reason text
) returns void
language plpgsql security definer set search_path = ''
as $function$
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may void transfers' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );
  perform public.void_transfer_unlocked(p_dealer_id, p_actor_id, p_group_id, p_reason);
end;
$function$;
revoke all on function public.void_transfer(uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.void_transfer(uuid, uuid, uuid, text)
  to service_role;
