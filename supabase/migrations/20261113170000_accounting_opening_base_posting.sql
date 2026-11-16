create or replace function public.post_journal_entry(p_entry_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_entry public.journal_entries%rowtype;
  v_debit numeric := 0;
  v_credit numeric := 0;
  v_base_debit numeric := 0;
  v_base_credit numeric := 0;
  v_line_count integer := 0;
begin
  select * into v_entry
  from public.journal_entries
  where id = p_entry_id
  for update;
  if not found then
    raise exception 'Asiento no encontrado.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_entry.dealer_id::text || ':posting', 0));

  if auth.role() <> 'service_role' then
    if not public.has_role(array['owner', 'admin', 'manager', 'finance'])
      or v_entry.dealer_id is distinct from public.current_dealer_id()
    then
      raise exception 'No tienes permisos para contabilizar este asiento.' using errcode = '42501';
    end if;
  end if;

  if v_entry.status <> 'draft' then
    raise exception 'Solo un asiento en borrador se puede contabilizar.' using errcode = '23514';
  end if;

  select
    count(*),
    coalesce(sum(debit), 0),
    coalesce(sum(credit), 0),
    coalesce(sum(base_debit), 0),
    coalesce(sum(base_credit), 0)
  into v_line_count, v_debit, v_credit, v_base_debit, v_base_credit
  from public.journal_lines
  where entry_id = p_entry_id and dealer_id = v_entry.dealer_id;

  if v_line_count < 2
    or (v_entry.source_type <> 'opening_import' and v_debit <> v_credit)
    or v_debit <= 0
    or v_base_debit <> v_base_credit
    or v_base_debit <= 0
  then
    raise exception 'El asiento debe estar balanceado y tener importes positivos.' using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.journal_lines l
    join public.accounting_accounts a
      on a.id = l.account_id and a.dealer_id = l.dealer_id
    where l.entry_id = p_entry_id
      and l.dealer_id = v_entry.dealer_id
      and (
        not a.is_active
        or not a.is_postable
        or exists (
          select 1 from public.accounting_accounts child
          where child.parent_id = a.id and child.dealer_id = a.dealer_id
        )
      )
  ) then
    raise exception 'El asiento usa una cuenta inactiva, no imputable o con hijos.' using errcode = '23514';
  end if;

  if not exists (
    select 1
    from public.accounting_periods p
    where p.dealer_id = v_entry.dealer_id
      and p.status = 'open'
      and p.starts_on <= v_entry.entry_date
      and p.ends_on >= v_entry.entry_date
  ) then
    raise exception 'No hay un período abierto para la fecha del asiento.' using errcode = '23514';
  end if;

  update public.journal_entries
  set status = 'posted', posted_at = now(), posted_by = auth.uid()
  where id = p_entry_id;

  return p_entry_id;
end;
$function$;
