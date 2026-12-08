-- Validate accounting configuration while the transfer source rows and rules are locked.
create or replace function public.transfer_funds(
  p_dealer_id uuid, p_actor_id uuid, p_from_bank_id uuid, p_from_cash_id uuid,
  p_to_bank_id uuid, p_to_cash_id uuid, p_amount numeric, p_date date, p_note text,
  p_exchange_rate numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may transfer funds' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );

  -- Match transfer_funds_unlocked's bank-then-cash ID order before checking configuration.
  perform 1
  from public.bank_accounts b
  where b.dealer_id = p_dealer_id
    and b.id in (p_from_bank_id, p_to_bank_id)
  order by b.id
  for update;

  perform 1
  from public.cash_boxes c
  where c.dealer_id = p_dealer_id
    and c.id in (p_from_cash_id, p_to_cash_id)
  order by c.id
  for update;

  perform 1
  from public.accounting_posting_rules r
  where r.dealer_id = p_dealer_id
    and r.event_type = 'transfer'
    and r.role in ('bank', 'cash')
  order by r.role
  for share;

  if exists (
    select 1
    from (values
      (p_from_bank_id, 'bank'::text),
      (p_from_cash_id, 'cash'::text),
      (p_to_bank_id, 'bank'::text),
      (p_to_cash_id, 'cash'::text)
    ) as endpoint(id, role)
    where endpoint.id is not null
      and (
        (endpoint.role = 'bank' and exists (
          select 1 from public.bank_accounts b
          where b.id = endpoint.id and b.dealer_id = p_dealer_id
            and b.accounting_account_id is null
        ))
        or (endpoint.role = 'cash' and exists (
          select 1 from public.cash_boxes c
          where c.id = endpoint.id and c.dealer_id = p_dealer_id
            and c.accounting_account_id is null
        ))
      )
      and not exists (
        select 1 from public.accounting_posting_rules r
        where r.dealer_id = p_dealer_id
          and r.event_type = 'transfer'
          and r.role = endpoint.role
          and r.account_id is not null
      )
  ) then
    raise exception 'Transfer endpoints require an accounting account or transfer posting rule'
      using errcode = '23514';
  end if;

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
