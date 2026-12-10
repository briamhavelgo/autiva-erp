create or replace function public.import_bank_statement_atomic(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_bank_account_id uuid,
  p_file_name text,
  p_file_sha256 text,
  p_timezone text,
  p_lines jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_bank public.bank_accounts%rowtype;
  v_import_id uuid;
  v_line jsonb;
  v_posted_on date;
  v_debit bigint;
  v_credit bigint;
  v_fresh_lines jsonb;
  v_count integer;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servidor puede importar extractos bancarios.' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  if p_lines is null or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'El extracto debe contener al menos una línea.' using errcode = '22023';
  end if;

  select * into v_bank
  from public.bank_accounts b
  where b.id = p_bank_account_id and b.dealer_id = p_dealer_id
  for update;
  if not found or not v_bank.is_active then
    raise exception 'La cuenta bancaria no existe o está inactiva.' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.bank_statement_imports i
    where i.dealer_id = p_dealer_id
      and i.bank_account_id = p_bank_account_id
      and i.file_sha256 = p_file_sha256
      and i.status <> 'reversed'
  ) then
    raise exception 'Este extracto ya fue importado previamente para la cuenta seleccionada (SHA-256 duplicado).'
      using errcode = '23505';
  end if;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    v_debit := coalesce((v_line->>'debit_cents')::bigint, 0);
    v_credit := coalesce((v_line->>'credit_cents')::bigint, 0);
    if v_debit < 0 or v_credit < 0
      or (v_debit > 0 and v_credit > 0)
      or (v_debit = 0 and v_credit = 0) then
      raise exception 'Cada línea debe tener un monto positivo en débito o en crédito.' using errcode = '22023';
    end if;
  end loop;

  with incoming as (
    select
      line.value as line,
      line.ordinality,
      (line.value->>'posted_on')::date as posted_on,
      btrim(line.value->>'description') as description_key,
      nullif(btrim(coalesce(line.value->>'reference', '')), '') as reference_key,
      coalesce((line.value->>'debit_cents')::bigint, 0) as debit_cents,
      coalesce((line.value->>'credit_cents')::bigint, 0) as credit_cents,
      v_bank.currency as currency
    from jsonb_array_elements(p_lines) with ordinality as line(value, ordinality)
  ),
  ranked as (
    select incoming.*,
      row_number() over (
        partition by posted_on, description_key, reference_key, debit_cents, credit_cents, currency
        order by ordinality
      ) as occurrence
    from incoming
  ),
  existing as (
    select
      l.posted_on,
      btrim(l.description) as description_key,
      nullif(btrim(coalesce(l.reference, '')), '') as reference_key,
      l.debit_cents,
      l.credit_cents,
      l.currency,
      count(*) as occurrences
    from public.bank_statement_lines l
    where l.dealer_id = p_dealer_id
      and l.bank_account_id = p_bank_account_id
      and l.status <> 'reversed'
    group by l.posted_on, description_key, reference_key, l.debit_cents, l.credit_cents, l.currency
  ),
  matched as (
    select ranked.*, coalesce(existing.occurrences, 0) as existing_occurrences
    from ranked
    left join existing
      on existing.posted_on = ranked.posted_on
     and existing.description_key = ranked.description_key
     and existing.reference_key is not distinct from ranked.reference_key
     and existing.debit_cents = ranked.debit_cents
     and existing.credit_cents = ranked.credit_cents
     and existing.currency = ranked.currency
  )
  select coalesce(
    jsonb_agg(line order by ordinality) filter (where occurrence > existing_occurrences),
    '[]'::jsonb
  )
  into v_fresh_lines
  from matched;

  v_count := jsonb_array_length(v_fresh_lines);
  if v_count = 0 then
    raise exception 'El extracto no contiene líneas nuevas para importar.'
      using errcode = 'P0003';
  end if;

  for v_line in select value from jsonb_array_elements(v_fresh_lines) loop
    v_posted_on := (v_line->>'posted_on')::date;
    perform public.assert_bank_reconciliation_open(p_dealer_id, p_bank_account_id, v_posted_on);
  end loop;

  insert into public.bank_statement_imports (
    dealer_id, bank_account_id, file_name, file_sha256, currency, timezone, total_lines, imported_by
  ) values (
    p_dealer_id, p_bank_account_id, btrim(p_file_name), p_file_sha256, v_bank.currency,
    coalesce(nullif(btrim(p_timezone), ''), 'America/Santo_Domingo'), v_count, p_actor_id
  ) returning id into v_import_id;

  insert into public.bank_statement_lines (
    dealer_id, import_id, bank_account_id, line_no, posted_on, description, reference,
    debit_cents, credit_cents, balance_cents, currency, line_fingerprint
  )
  select
    p_dealer_id,
    v_import_id,
    p_bank_account_id,
    (l->>'line_no')::integer,
    (l->>'posted_on')::date,
    btrim(l->>'description'),
    nullif(btrim(coalesce(l->>'reference', '')), ''),
    coalesce((l->>'debit_cents')::bigint, 0),
    coalesce((l->>'credit_cents')::bigint, 0),
    nullif(l->>'balance_cents', '')::bigint,
    v_bank.currency,
    l->>'line_fingerprint'
  from jsonb_array_elements(v_fresh_lines) l;

  return v_import_id;
end;
$function$;

revoke all on function public.import_bank_statement_atomic(uuid, uuid, uuid, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.import_bank_statement_atomic(uuid, uuid, uuid, text, text, text, jsonb) to service_role;
