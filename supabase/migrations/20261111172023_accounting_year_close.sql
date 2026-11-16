-- Cierre anual sintético: traspasa el resultado a una cuenta de patrimonio y
-- cierra los períodos del año. No activa política contable productiva.

create or replace function public.close_accounting_year(
  p_dealer_id uuid,
  p_year integer,
  p_result_account_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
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
  if p_year < 2000 or p_year > 9999 then
    raise exception 'Año contable inválido.' using errcode = '22023';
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
    raise exception 'No hay períodos abiertos para el cierre anual.' using errcode = '23514';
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
    raise exception 'El año no tiene resultados para cerrar.' using errcode = '23514';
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
    raise exception 'El cierre anual no está balanceado.' using errcode = '23514';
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

revoke all on function public.close_accounting_year(uuid, integer, uuid, text) from public, anon, authenticated;
grant execute on function public.close_accounting_year(uuid, integer, uuid, text) to service_role;
