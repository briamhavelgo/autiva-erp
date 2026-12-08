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
    reversal_of, created_by
  ) values (
    v_original.dealer_id, p_date, 'Reverso: ' || v_original.description,
    nullif(btrim(p_reason), ''),
    v_original.source_type, v_original.source_id, p_entry_id, auth.uid()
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
