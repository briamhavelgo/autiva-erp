create or replace function public.post_manual_transaction(
  p_transaction_id uuid,
  p_counterparty_account_id uuid,
  p_exchange_rate numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_transaction public.transactions%rowtype;
  v_account_id uuid;
  v_entry_id uuid;
  v_rate numeric;
  v_role text;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may post manual transactions' using errcode = '42501';
  end if;
  select * into v_transaction
  from public.transactions t
  where t.id = p_transaction_id
  for update;
  if not found then
    raise exception 'El movimiento no existe' using errcode = 'P0002';
  end if;

  select e.id into v_entry_id
  from public.journal_entries e
  where e.dealer_id = v_transaction.dealer_id
    and e.source_type = 'manual_transaction'
    and e.source_id = v_transaction.id
    and e.reversal_of is null;
  if v_entry_id is not null then
    return v_entry_id;
  end if;

  if p_counterparty_account_id is not null then
    update public.transactions
    set counterparty_account_id = p_counterparty_account_id
    where id = v_transaction.id and dealer_id = v_transaction.dealer_id
    returning * into v_transaction;
  end if;
  if v_transaction.record_status <> 'active' then
    raise exception 'No se puede contabilizar un movimiento anulado' using errcode = '23514';
  end if;
  if v_transaction.origin_type not in ('legacy', 'manual', 'audit_adjustment') then
    raise exception 'Solo se contabilizan movimientos manuales o ajustes de arqueo' using errcode = '23514';
  end if;
  if v_transaction.counterparty_account_id is null then
    raise exception 'Configure una cuenta de contrapartida para contabilizar el movimiento' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.accounting_periods p
    where p.dealer_id = v_transaction.dealer_id and p.status = 'open'
      and p.starts_on <= v_transaction.date and p.ends_on >= v_transaction.date
  ) then
    raise exception 'No hay un período contable abierto para la fecha del movimiento' using errcode = '23514';
  end if;

  if v_transaction.bank_account_id is not null then
    select b.accounting_account_id into v_account_id
    from public.bank_accounts b
    where b.id = v_transaction.bank_account_id and b.dealer_id = v_transaction.dealer_id;
    v_role := 'bank';
  else
    select c.accounting_account_id into v_account_id
    from public.cash_boxes c
    where c.id = v_transaction.cash_box_id and c.dealer_id = v_transaction.dealer_id;
    v_role := 'cash';
  end if;
  if v_account_id is null then
    select r.account_id into v_account_id
    from public.accounting_posting_rules r
    where r.dealer_id = v_transaction.dealer_id
      and r.event_type = 'transfer' and r.role = v_role;
  end if;
  if v_account_id is null then
    raise exception 'Configure la cuenta contable del banco/caja o una regla contable genérica' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.accounting_accounts a
    where a.dealer_id = v_transaction.dealer_id and a.id = v_account_id
      and a.is_active and a.is_postable
  ) or not exists (
    select 1 from public.accounting_accounts a
    where a.dealer_id = v_transaction.dealer_id
      and a.id = v_transaction.counterparty_account_id and a.is_active and a.is_postable
  ) then
    raise exception 'El movimiento usa una cuenta contable inactiva o no imputable' using errcode = '23514';
  end if;
  if p_exchange_rate is not null and p_exchange_rate <= 0 then
    raise exception 'Indica una tasa USD positiva para la fecha del movimiento' using errcode = '23514';
  end if;
  if v_transaction.currency = 'USD' then
    v_rate := coalesce(p_exchange_rate, v_transaction.exchange_rate);
    if v_rate is null or v_rate <= 0 then
      raise exception 'Indica una tasa USD positiva para la fecha del movimiento antes de contabilizarlo' using errcode = '23514';
    end if;
    if v_transaction.exchange_rate is distinct from v_rate then
      update public.transactions
      set exchange_rate = v_rate
      where id = v_transaction.id and dealer_id = v_transaction.dealer_id
      returning exchange_rate into v_rate;
      if not found or v_rate is null or v_rate <= 0 then
        raise exception 'Indica una tasa USD positiva para la fecha del movimiento antes de contabilizarlo' using errcode = '23514';
      end if;
      v_transaction.exchange_rate := v_rate;
    end if;
  else
    if p_exchange_rate is not null then
      raise exception 'La tasa USD solo aplica a movimientos en dólares' using errcode = '23514';
    end if;
    v_rate := 1;
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, source_type, source_id, created_by
  ) values (
    v_transaction.dealer_id, v_transaction.date,
    coalesce(nullif(v_transaction.note, ''), 'Movimiento manual'),
    'manual_transaction', v_transaction.id, v_transaction.created_by
  ) returning id into v_entry_id;

  insert into public.journal_lines (
    dealer_id, entry_id, account_id, debit, credit, currency,
    base_debit, base_credit, exchange_rate, memo
  ) values
  (
    v_transaction.dealer_id, v_entry_id, v_account_id,
    case when v_transaction.type = 'income' then v_transaction.amount else 0 end,
    case when v_transaction.type = 'expense' then v_transaction.amount else 0 end,
    v_transaction.currency,
    case when v_transaction.type = 'income' then round(v_transaction.amount * v_rate, 2) else 0 end,
    case when v_transaction.type = 'expense' then round(v_transaction.amount * v_rate, 2) else 0 end,
    case when v_transaction.currency = 'USD' then v_rate else null end, v_transaction.note
  ),
  (
    v_transaction.dealer_id, v_entry_id, v_transaction.counterparty_account_id,
    case when v_transaction.type = 'expense' then v_transaction.amount else 0 end,
    case when v_transaction.type = 'income' then v_transaction.amount else 0 end,
    v_transaction.currency,
    case when v_transaction.type = 'expense' then round(v_transaction.amount * v_rate, 2) else 0 end,
    case when v_transaction.type = 'income' then round(v_transaction.amount * v_rate, 2) else 0 end,
    case when v_transaction.currency = 'USD' then v_rate else null end, v_transaction.note
  );
  perform public.post_journal_entry(v_entry_id);
  return v_entry_id;
end;
$function$;

create or replace function public.post_manual_transaction(
  p_transaction_id uuid,
  p_counterparty_account_id uuid
)
returns uuid
language sql
security definer
set search_path = ''
as $function$
  select public.post_manual_transaction(
    p_transaction_id, p_counterparty_account_id, null::numeric
  );
$function$;

revoke all on function public.post_manual_transaction(uuid, uuid, numeric) from public, anon, authenticated;
grant execute on function public.post_manual_transaction(uuid, uuid, numeric) to service_role;
revoke all on function public.post_manual_transaction(uuid, uuid) from public, anon, authenticated;
grant execute on function public.post_manual_transaction(uuid, uuid) to service_role;
