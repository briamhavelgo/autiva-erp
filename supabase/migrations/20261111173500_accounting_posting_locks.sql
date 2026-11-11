-- Serialize posting, manual posting and annual close per dealer.

CREATE OR REPLACE FUNCTION public.process_accounting_event(p_outbox_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_event public.accounting_event_outbox%rowtype;
  v_entry uuid;
begin
  select * into v_event
  from public.accounting_event_outbox
  where id = p_outbox_id
  for update;
  if not found then
    raise exception 'Evento contable no encontrado.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_event.dealer_id::text || ':posting', 0));
  if v_event.status = 'processed' and v_event.processed_entry_id is not null then
    return v_event.processed_entry_id;
  end if;

  begin
    v_entry := public.post_accounting_event(
      v_event.dealer_id, NULL, v_event.event_type, v_event.source_type,
      v_event.source_id, v_event.entry_date, v_event.description,
      v_event.amounts, v_event.currency, v_event.exchange_rate, v_event.metadata
    );
    update public.accounting_event_outbox
    set status = 'processed', attempts = attempts + 1, last_error = null,
        processed_entry_id = v_entry, updated_at = now()
    where id = p_outbox_id;
    return v_entry;
  exception when others then
    update public.accounting_event_outbox
    set status = 'failed', attempts = attempts + 1, last_error = sqlerrm,
        updated_at = now()
    where id = p_outbox_id;
    return null;
  end;
end;
$function$;

CREATE OR REPLACE FUNCTION public.post_journal_entry(p_entry_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    or v_debit <> v_credit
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
    raise exception 'No hay un per├¡odo abierto para la fecha del asiento.' using errcode = '23514';
  end if;

  update public.journal_entries
  set status = 'posted', posted_at = now(), posted_by = auth.uid()
  where id = p_entry_id;

  return p_entry_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.close_accounting_year(p_dealer_id uuid, p_year integer, p_result_account_id uuid, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_source_id uuid;
  v_existing uuid;
  v_entry_id uuid;
  v_income numeric := 0;
  v_expense numeric := 0;
  v_net numeric := 0;
  v_account record;
  v_period record;
  v_debit numeric := 0;
  v_credit numeric := 0;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));
  if p_year < 2000 or p_year > 9999 then
    raise exception 'A├▒o contable inv├ílido.' using errcode = '22023';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'El motivo del cierre anual es obligatorio.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.accounting_accounts
    where id = p_result_account_id and dealer_id = p_dealer_id
      and type = 'equity' and is_active and is_postable
  ) then
    raise exception 'La cuenta de resultado debe ser patrimonio activa e imputable.' using errcode = '23514';
  end if;

  v_source_id := ('00000000-0000-0000-0000-' || lpad(p_year::text, 12, '0'))::uuid;
  select id into v_existing from public.journal_entries
  where dealer_id = p_dealer_id and source_type = 'year_close' and source_id = v_source_id;
  if v_existing is not null then
    return v_existing;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':year:' || p_year::text, 0));

  if not exists (
    select 1 from public.accounting_periods
    where dealer_id = p_dealer_id and status = 'open'
      and starts_on <= make_date(p_year, 12, 31)
      and ends_on >= make_date(p_year, 1, 1)
  ) then
    raise exception 'No hay per├¡odos abiertos para el cierre anual.' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.journal_entries
    where dealer_id = p_dealer_id and status = 'draft'
      and entry_date between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
  ) then
    raise exception 'El cierre anual requiere resolver los asientos en borrador.' using errcode = '23514';
  end if;

  select
    coalesce(sum(case when a.type = 'income' then -x.net else 0 end), 0),
    coalesce(sum(case when a.type = 'expense' then x.net else 0 end), 0)
  into v_income, v_expense
  from (
    select l.account_id, sum(l.debit - l.credit) as net
    from public.journal_lines l
    join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
    join public.accounting_accounts a on a.id = l.account_id and a.dealer_id = l.dealer_id
    where l.dealer_id = p_dealer_id
      and e.status in ('posted', 'reversed')
      and e.entry_date between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
      and a.type in ('income', 'expense')
    group by l.account_id
  ) x
  join public.accounting_accounts a on a.id = x.account_id and a.dealer_id = p_dealer_id;

  v_net := v_income - v_expense;
  if v_income = 0 and v_expense = 0 then
    raise exception 'El a├▒o no tiene resultados para cerrar.' using errcode = '23514';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, source_type, source_id, created_by
  ) values (
    p_dealer_id, make_date(p_year, 12, 31), 'Cierre anual ' || p_year,
    'year_close', v_source_id, auth.uid()
  ) returning id into v_entry_id;

  for v_account in
    select a.id, a.type, sum(l.debit - l.credit) as net
    from public.journal_lines l
    join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
    join public.accounting_accounts a on a.id = l.account_id and a.dealer_id = l.dealer_id
    where l.dealer_id = p_dealer_id
      and e.status in ('posted', 'reversed')
      and e.entry_date between make_date(p_year, 1, 1) and make_date(p_year, 12, 31)
      and a.type in ('income', 'expense')
    group by a.id, a.type
  loop
    if v_account.type = 'income' and v_account.net < 0 then
      insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, memo)
      values (p_dealer_id, v_entry_id, v_account.id, -v_account.net, 0, 'DOP', -v_account.net, 0, 'Cierre anual');
      v_debit := v_debit + (-v_account.net);
    elsif v_account.type = 'expense' and v_account.net > 0 then
      insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, memo)
      values (p_dealer_id, v_entry_id, v_account.id, 0, v_account.net, 'DOP', 0, v_account.net, 'Cierre anual');
      v_credit := v_credit + v_account.net;
    end if;
  end loop;

  if v_net > 0 then
    insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, memo)
    values (p_dealer_id, v_entry_id, p_result_account_id, 0, v_net, 'DOP', 0, v_net, 'Resultado del ejercicio');
    v_credit := v_credit + v_net;
  elsif v_net < 0 then
    insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, memo)
    values (p_dealer_id, v_entry_id, p_result_account_id, -v_net, 0, 'DOP', -v_net, 0, 'Resultado del ejercicio');
    v_debit := v_debit + (-v_net);
  end if;

  if round(v_debit, 2) <> round(v_credit, 2) then
    raise exception 'El cierre anual no est├í balanceado.' using errcode = '23514';
  end if;

  perform public.post_journal_entry(v_entry_id);

  for v_period in
    select id from public.accounting_periods
    where dealer_id = p_dealer_id and status = 'open'
      and starts_on <= make_date(p_year, 12, 31)
      and ends_on >= make_date(p_year, 1, 1)
  loop
    perform public.close_accounting_period(v_period.id, p_reason);
  end loop;

  return v_entry_id;
end;
$function$;

