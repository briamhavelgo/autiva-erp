-- El cierre mensual de conciliación contaba como «conciliado» un movimiento vinculado a una línea del
-- extracto de cualquier fecha. A la fecha de corte, un movimiento que el banco registra después todavía
-- no aparece en el extracto: debe quedar «en tránsito». Ahora solo cuentan las líneas con fecha igual o
-- anterior al corte, el mismo criterio del resumen mensual de la pantalla de conciliación.
-- Los cierres ya guardados no se modifican; la regla aplica a los cierres nuevos.

create or replace function public.close_bank_reconciliation(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_bank_account_id uuid,
  p_period_month text,
  p_cutoff_date date,
  p_statement_balance_cents bigint default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_bank public.bank_accounts%rowtype;
  v_month_start date;
  v_month_end date;
  v_book_cents bigint;
  v_reconciled_cents bigint;
  v_in_transit_cents bigint;
  v_rec_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servidor puede cerrar la conciliación.' using errcode = '42501';
  end if;
  if p_period_month is null or p_period_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Mes de conciliación inválido (se espera AAAA-MM).' using errcode = '22023';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_bank
  from public.bank_accounts b
  where b.id = p_bank_account_id and b.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'Cuenta bancaria no encontrada.' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.bank_reconciliations r
    where r.dealer_id = p_dealer_id and r.bank_account_id = p_bank_account_id
      and r.period_month = p_period_month and r.status = 'closed'
  ) then
    raise exception 'El mes % ya está cerrado para esta cuenta.', p_period_month using errcode = '23514';
  end if;

  v_month_start := to_date(p_period_month || '-01', 'YYYY-MM-DD');
  v_month_end := (v_month_start + interval '1 month - 1 day')::date;

  if p_cutoff_date is null or p_cutoff_date < v_month_start or p_cutoff_date > v_month_end then
    raise exception 'La fecha de corte debe estar dentro del mes %.', p_period_month using errcode = '22023';
  end if;

  if exists (
    select 1 from public.bank_statement_lines l
    where l.dealer_id = p_dealer_id
      and l.bank_account_id = p_bank_account_id
      and l.posted_on between v_month_start and p_cutoff_date
      and l.status = 'unmatched'
  ) then
    raise exception 'Quedan líneas pendientes en el extracto hasta la fecha de corte; concílialas o descártalas antes de cerrar.'
      using errcode = '23514';
  end if;

  select coalesce(v_bank.opening_balance_cents, 0) + coalesce(sum(
    case when t.type = 'income' then round(t.amount * 100)::bigint else -round(t.amount * 100)::bigint end
  ), 0)
  into v_book_cents
  from public.transactions t
  where t.dealer_id = p_dealer_id
    and t.bank_account_id = p_bank_account_id
    and t.record_status = 'active'
    and t.date <= p_cutoff_date;

  select coalesce(sum(
    case when t.type = 'income' then round(t.amount * 100)::bigint else -round(t.amount * 100)::bigint end
  ), 0)
  into v_reconciled_cents
  from public.transactions t
  where t.dealer_id = p_dealer_id
    and t.bank_account_id = p_bank_account_id
    and t.record_status = 'active'
    and t.date <= p_cutoff_date
    and (
      exists (
        select 1 from public.bank_statement_line_matches m
        join public.bank_statement_lines l on l.id = m.statement_line_id and l.dealer_id = m.dealer_id
        where m.dealer_id = p_dealer_id and m.transaction_id = t.id and l.status = 'matched'
          and l.posted_on <= p_cutoff_date
      )
      or exists (
        select 1 from public.bank_statement_lines l
        where l.dealer_id = p_dealer_id and l.matched_transaction_id = t.id and l.status = 'matched'
          and l.posted_on <= p_cutoff_date
      )
    );

  select coalesce(sum(
    case when t.type = 'income' then round(t.amount * 100)::bigint else -round(t.amount * 100)::bigint end
  ), 0)
  into v_in_transit_cents
  from public.transactions t
  where t.dealer_id = p_dealer_id
    and t.bank_account_id = p_bank_account_id
    and t.record_status = 'active'
    and t.date <= p_cutoff_date
    and not exists (
      select 1 from public.bank_statement_line_matches m
      join public.bank_statement_lines l on l.id = m.statement_line_id and l.dealer_id = m.dealer_id
      where m.dealer_id = p_dealer_id and m.transaction_id = t.id and l.status = 'matched'
        and l.posted_on <= p_cutoff_date
    )
    and not exists (
      select 1 from public.bank_statement_lines l
      where l.dealer_id = p_dealer_id and l.matched_transaction_id = t.id and l.status = 'matched'
        and l.posted_on <= p_cutoff_date
    );

  insert into public.bank_reconciliations (
    dealer_id, bank_account_id, period_month, cutoff_date, status,
    statement_balance_cents, book_balance_cents, reconciled_cents, in_transit_cents,
    closed_by, closed_at, updated_at
  ) values (
    p_dealer_id, p_bank_account_id, p_period_month, p_cutoff_date, 'closed',
    p_statement_balance_cents, v_book_cents, v_reconciled_cents, v_in_transit_cents,
    p_actor_id, now(), now()
  )
  on conflict (dealer_id, bank_account_id, period_month) do update
    set cutoff_date = excluded.cutoff_date,
        status = 'closed',
        statement_balance_cents = excluded.statement_balance_cents,
        book_balance_cents = excluded.book_balance_cents,
        reconciled_cents = excluded.reconciled_cents,
        in_transit_cents = excluded.in_transit_cents,
        closed_by = excluded.closed_by,
        closed_at = excluded.closed_at,
        updated_at = now()
  returning id into v_rec_id;

  update public.bank_statement_imports i
  set status = 'reconciled'
  where i.dealer_id = p_dealer_id
    and i.bank_account_id = p_bank_account_id
    and i.status = 'imported'
    and exists (
      select 1 from public.bank_statement_lines l
      where l.dealer_id = p_dealer_id and l.import_id = i.id
        and l.posted_on between v_month_start and p_cutoff_date
    )
    and not exists (
      select 1 from public.bank_statement_lines l
      where l.dealer_id = p_dealer_id and l.import_id = i.id and l.status = 'unmatched'
    );

  return v_rec_id;
end;
$function$;

revoke all on function public.close_bank_reconciliation(uuid, uuid, uuid, text, date, bigint) from public, anon, authenticated;
grant execute on function public.close_bank_reconciliation(uuid, uuid, uuid, text, date, bigint) to service_role;

