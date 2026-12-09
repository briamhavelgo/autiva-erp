-- Los asientos de caja chica (formalizar un vale y pagar una reposición) se
-- creaban en borrador y nunca se contabilizaban: el aviso decía «contabilizado»,
-- pero el saldo de la cuenta de la caja y los estados financieros no se movían.
-- Ahora el asiento se contabiliza en la misma transacción, como hacen los demás
-- flujos (movimientos de Finanzas, cobros). Si no se puede contabilizar (cuenta
-- inactiva o con hijos, período cerrado), toda la operación se revierte con el
-- mensaje de post_journal_entry en vez de dejar un borrador oculto.
--
-- No se modifican borradores previos: verificar origen, cuenta y moneda
-- individualmente antes de decidir su tratamiento contable.

create or replace function public.post_petty_cash_journal_entry(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_entry_date date,
  p_source_type text,
  p_source_id uuid,
  p_description text,
  p_currency public.currency,
  p_debit_account_id uuid,
  p_credit_account_id uuid,
  p_amount numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_period_id uuid;
  v_entry_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may post petty cash entries' using errcode = '42501';
  end if;

  -- Los importes base se guardan en DOP. Esta ruta no recibe una tasa de cambio.
  if p_currency is distinct from 'DOP'::public.currency then
    raise exception 'La contabilización directa de caja chica solo admite DOP; no hay tasa de cambio configurada' using errcode = '23514';
  end if;

  select p.id into v_period_id
  from public.accounting_periods p
  where p.dealer_id = p_dealer_id
    and p.status = 'open'
    and p_entry_date between p.starts_on and p.ends_on
  order by p.starts_on desc
  limit 1;

  if v_period_id is null then
    raise exception 'No hay un período contable abierto para la fecha del movimiento' using errcode = '23514';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, source_type, source_id, created_by
  ) values (
    p_dealer_id, p_entry_date, p_description, p_source_type, p_source_id, p_actor_id
  )
  returning id into v_entry_id;

  insert into public.journal_lines (
    dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, exchange_rate, memo
  ) values
    (p_dealer_id, v_entry_id, p_debit_account_id, p_amount, 0, p_currency, p_amount, 0, 1, p_description),
    (p_dealer_id, v_entry_id, p_credit_account_id, 0, p_amount, p_currency, 0, p_amount, 1, p_description);

  perform public.post_journal_entry(v_entry_id);

  return v_entry_id;
end;
$function$;

revoke all on function public.post_petty_cash_journal_entry(uuid, uuid, date, text, uuid, text, public.currency, uuid, uuid, numeric) from public, anon, authenticated, service_role;
grant execute on function public.post_petty_cash_journal_entry(uuid, uuid, date, text, uuid, text, public.currency, uuid, uuid, numeric) to service_role;
