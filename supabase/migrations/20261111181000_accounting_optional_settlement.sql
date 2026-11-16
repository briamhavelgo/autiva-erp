-- Un evento de contado/cobro puede tener reglas de caja y banco a la vez:
-- solo se usa la cuenta cuyo importe viene informado. Exige al menos una.

create or replace function public.post_accounting_event(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_event_type text,
  p_source_type text,
  p_source_id uuid,
  p_entry_date date,
  p_description text,
  p_amounts jsonb,
  p_currency public.currency,
  p_exchange_rate numeric default null,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_entry_id uuid;
  v_existing uuid;
  v_rule_count integer;
  v_rule record;
  v_amount numeric;
  v_rate numeric := coalesce(p_exchange_rate, 1);
  v_lines integer := 0;
  v_debit numeric := 0;
  v_credit numeric := 0;
  v_base_debit numeric := 0;
  v_base_credit numeric := 0;
  v_optional boolean;
  v_has_settlement boolean := false;
begin
  if p_dealer_id is null or p_source_id is null or p_source_type is null or btrim(p_source_type) = '' then
    raise exception 'Evento contable incompleto.' using errcode = '22023';
  end if;
  if p_entry_date is null or p_currency is null or p_currency not in ('DOP', 'USD') then
    raise exception 'Fecha o moneda contable inválida.' using errcode = '22023';
  end if;
  if p_currency = 'USD' and (p_exchange_rate is null or p_exchange_rate <= 0) then
    raise exception 'La tasa de cambio USD debe ser mayor que cero.' using errcode = '22023';
  end if;
  if p_amounts is null or jsonb_typeof(p_amounts) is distinct from 'object' then
    raise exception 'Los importes contables deben ser un objeto.' using errcode = '22023';
  end if;

  select id into v_existing
  from public.journal_entries
  where dealer_id = p_dealer_id
    and source_type = p_source_type
    and source_id = p_source_id
    and reversal_of is null;
  if v_existing is not null then
    return v_existing;
  end if;

  select count(*) into v_rule_count
  from public.accounting_posting_rules
  where dealer_id = p_dealer_id and event_type = p_event_type;
  if v_rule_count = 0 then
    raise exception 'No hay reglas contables para el evento %.', p_event_type using errcode = '23514';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, source_type, source_id, created_by
  ) values (
    p_dealer_id, p_entry_date, btrim(p_description), p_source_type, p_source_id, p_actor_id
  ) returning id into v_entry_id;

  for v_rule in
    select role, account_id, side
    from public.accounting_posting_rules
    where dealer_id = p_dealer_id and event_type = p_event_type
    order by role
  loop
    v_amount := nullif(btrim(p_amounts->>v_rule.role), '')::numeric;
    v_optional := v_rule.role in ('tax_payable', 'tax_receivable', 'withholding_payable', 'cash', 'bank');
    if v_amount is null or v_amount = 0 then
      if v_optional then
        continue;
      end if;
      raise exception 'Falta el importe del rol % para el evento %.', v_rule.role, p_event_type using errcode = '23514';
    end if;
    if v_amount < 0 then
      raise exception 'El importe de % no puede ser negativo.', v_rule.role using errcode = '23514';
    end if;

    insert into public.journal_lines (
      dealer_id, entry_id, account_id, debit, credit, currency,
      base_debit, base_credit, exchange_rate, memo
    ) values (
      p_dealer_id, v_entry_id, v_rule.account_id,
      case when v_rule.side = 'debit' then v_amount else 0 end,
      case when v_rule.side = 'credit' then v_amount else 0 end,
      p_currency,
      case when v_rule.side = 'debit' then round(v_amount * v_rate, 2) else 0 end,
      case when v_rule.side = 'credit' then round(v_amount * v_rate, 2) else 0 end,
      case when p_currency = 'USD' then p_exchange_rate else null end,
      p_description
    );
    if v_rule.role in ('cash', 'bank') then
      v_has_settlement := true;
    end if;
    v_lines := v_lines + 1;
    if v_rule.side = 'debit' then
      v_debit := v_debit + v_amount;
      v_base_debit := v_base_debit + round(v_amount * v_rate, 2);
    else
      v_credit := v_credit + v_amount;
      v_base_credit := v_base_credit + round(v_amount * v_rate, 2);
    end if;
  end loop;

  if p_event_type in ('sale_cash', 'customer_collection', 'commission_paid', 'supplier_payment_withholding')
     and not v_has_settlement then
    raise exception 'El evento % requiere una cuenta de caja o banco.', p_event_type using errcode = '23514';
  end if;

  if v_lines < 2 or round(v_debit, 2) <> round(v_credit, 2) or round(v_base_debit, 2) <> round(v_base_credit, 2) then
    raise exception 'El evento % no produce un asiento balanceado.', p_event_type using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.journal_lines l
    join public.accounting_accounts a
      on a.id = l.account_id and a.dealer_id = l.dealer_id
    where l.entry_id = v_entry_id and l.dealer_id = p_dealer_id
      and (not a.is_active or not a.is_postable)
  ) then
    raise exception 'El evento usa una cuenta inactiva o no imputable.' using errcode = '23514';
  end if;

  if not exists (
    select 1 from public.accounting_periods p
    where p.dealer_id = p_dealer_id and p.status = 'open'
      and p.starts_on <= p_entry_date and p.ends_on >= p_entry_date
  ) then
    raise exception 'No hay un período abierto para la fecha del evento.' using errcode = '23514';
  end if;

  update public.journal_entries
  set status = 'posted', posted_at = now(), posted_by = p_actor_id
  where id = v_entry_id;
  return v_entry_id;
end;
$function$;
