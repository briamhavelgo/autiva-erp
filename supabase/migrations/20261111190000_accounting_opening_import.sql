-- Importación controlada de apertura: borrador técnico, idempotente y sin
-- activación productiva. Exige service_role y una sola apertura por dealer.

create or replace function public.import_accounting_opening(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_cut_date date,
  p_lines jsonb,
  p_idempotency_key text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_entry_id uuid;
  v_existing uuid;
  v_source_id uuid;
  v_line record;
  v_debit numeric := 0;
  v_credit numeric := 0;
  v_base_debit numeric := 0;
  v_base_credit numeric := 0;
  v_rate numeric;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servidor puede importar la apertura contable.' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_cut_date is null then
    raise exception 'Dealer y fecha de corte son obligatorios.' using errcode = '22023';
  end if;
  if p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 8 and 200 then
    raise exception 'La clave de idempotencia debe tener entre 8 y 200 caracteres.' using errcode = '22023';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'La apertura debe incluir al menos una línea.' using errcode = '22023';
  end if;

  v_source_id := (
    substr(md5(p_idempotency_key), 1, 8) || '-' ||
    substr(md5(p_idempotency_key), 9, 4) || '-' ||
    substr(md5(p_idempotency_key), 13, 4) || '-' ||
    substr(md5(p_idempotency_key), 17, 4) || '-' ||
    substr(md5(p_idempotency_key), 21, 12)
  )::uuid;

  select id into v_existing
  from public.journal_entries
  where dealer_id = p_dealer_id and source_type = 'opening_import' and source_id = v_source_id;
  if v_existing is not null then
    return v_existing;
  end if;

  if exists (
    select 1 from public.journal_entries
    where dealer_id = p_dealer_id and source_type in ('opening', 'opening_import')
  ) then
    raise exception 'Ya existe una apertura contable para este dealer.' using errcode = '23505';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, source_type, source_id, created_by
  ) values (
    p_dealer_id, p_cut_date, 'Apertura importada ' || p_cut_date,
    'opening_import', v_source_id, p_actor_id
  ) returning id into v_entry_id;

  for v_line in
    select *
    from jsonb_to_recordset(p_lines) as x(
      account_id uuid, debit numeric, credit numeric, currency text, exchange_rate numeric
    )
  loop
    if v_line.account_id is null or v_line.debit is null or v_line.credit is null then
      raise exception 'Cada línea requiere cuenta, débito y crédito.' using errcode = '22023';
    end if;
    if v_line.debit < 0 or v_line.credit < 0 or (v_line.debit = 0 and v_line.credit = 0) then
      raise exception 'Cada línea debe tener un único lado positivo.' using errcode = '23514';
    end if;
    if not exists (
      select 1 from public.accounting_accounts
      where id = v_line.account_id and dealer_id = p_dealer_id
        and is_active and is_postable
    ) then
      raise exception 'La cuenta % no existe, está inactiva o no es imputable.', v_line.account_id using errcode = '23514';
    end if;
    if v_line.currency not in ('DOP', 'USD') then
      raise exception 'Moneda inválida en la apertura.' using errcode = '22023';
    end if;
    v_rate := case when v_line.currency = 'USD' then coalesce(v_line.exchange_rate, 0) else 1 end;
    if v_rate <= 0 then
      raise exception 'La apertura USD requiere una tasa positiva.' using errcode = '22023';
    end if;

    insert into public.journal_lines (
      dealer_id, entry_id, account_id, debit, credit, currency,
      base_debit, base_credit, exchange_rate, memo
    ) values (
      p_dealer_id, v_entry_id, v_line.account_id, v_line.debit, v_line.credit,
      v_line.currency::public.currency,
      round(v_line.debit * v_rate, 2), round(v_line.credit * v_rate, 2),
      case when v_line.currency = 'USD' then v_line.exchange_rate else null end,
      'Apertura importada'
    );
    v_debit := v_debit + v_line.debit;
    v_credit := v_credit + v_line.credit;
    v_base_debit := v_base_debit + round(v_line.debit * v_rate, 2);
    v_base_credit := v_base_credit + round(v_line.credit * v_rate, 2);
  end loop;

  if round(v_debit, 2) <> round(v_credit, 2) or round(v_base_debit, 2) <> round(v_base_credit, 2) then
    raise exception 'La apertura no está balanceada.' using errcode = '23514';
  end if;

  perform public.post_journal_entry(v_entry_id);
  return v_entry_id;
end;
$function$;

revoke all on function public.import_accounting_opening(uuid, uuid, date, jsonb, text) from public, anon, authenticated;
grant execute on function public.import_accounting_opening(uuid, uuid, date, jsonb, text) to service_role;
