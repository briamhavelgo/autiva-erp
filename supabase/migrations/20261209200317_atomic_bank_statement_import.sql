create or replace function public.import_bank_statement(
  p_dealer_id uuid,
  p_bank_account_id uuid,
  p_file_name text,
  p_file_content text,
  p_currency public.currency,
  p_timezone text,
  p_imported_by uuid,
  p_lines jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_account_currency public.currency;
  v_file_sha256 text;
  v_min_posted_on date;
  v_max_posted_on date;
  v_fresh_lines jsonb;
  v_fresh_count integer;
  v_skipped_count integer;
  v_import_id uuid;
  v_bad_line_no text;
  v_bad_currency text;
begin
  if p_lines is null or pg_catalog.jsonb_typeof(p_lines) <> 'array' then
    raise exception 'Las líneas del extracto deben ser un arreglo JSON'
      using errcode = '22023';
  end if;

  -- This account lock serializes duplicate checks and imports for the same dealer/account.
  select a.currency
    into v_account_currency
    from public.bank_accounts a
   where a.dealer_id = p_dealer_id
     and a.id = p_bank_account_id
   for update;

  if not found then
    return pg_catalog.jsonb_build_object('error', 'Cuenta bancaria no encontrada');
  end if;

  if p_currency is distinct from v_account_currency then
    select coalesce(line.value ->> 'lineNo', line.ordinality::text),
           line.value ->> 'currency'
      into v_bad_line_no, v_bad_currency
      from pg_catalog.jsonb_array_elements(p_lines) with ordinality as line(value, ordinality)
     order by line.ordinality
     limit 1;

    return pg_catalog.jsonb_build_object(
      'error',
      pg_catalog.format(
        'Línea %s: moneda "%s" no coincide con la cuenta (%s).',
        coalesce(v_bad_line_no, '1'),
        coalesce(v_bad_currency, p_currency::text),
        v_account_currency::text
      )
    );
  end if;

  select coalesce(line.value ->> 'lineNo', line.ordinality::text),
         line.value ->> 'currency'
    into v_bad_line_no, v_bad_currency
    from pg_catalog.jsonb_array_elements(p_lines) with ordinality as line(value, ordinality)
   where (line.value ->> 'currency') is distinct from v_account_currency::text
   order by line.ordinality
   limit 1;

  if found then
    return pg_catalog.jsonb_build_object(
      'error',
      pg_catalog.format(
        'Línea %s: moneda "%s" no coincide con la cuenta (%s).',
        v_bad_line_no,
        coalesce(v_bad_currency, 'null'),
        v_account_currency::text
      )
    );
  end if;

  v_file_sha256 := pg_catalog.encode(
    extensions.digest(pg_catalog.convert_to(p_file_content, 'UTF8'), 'sha256'),
    'hex'
  );

  if exists (
    select 1
      from public.bank_statement_imports i
     where i.dealer_id = p_dealer_id
       and i.bank_account_id = p_bank_account_id
       and i.file_sha256 = v_file_sha256
       and i.status <> 'reversed'
  ) then
    return pg_catalog.jsonb_build_object(
      'error',
      'Este extracto ya fue importado previamente para la cuenta seleccionada (SHA-256 duplicado).'
    );
  end if;

  if pg_catalog.jsonb_array_length(p_lines) = 0 then
    return pg_catalog.jsonb_build_object(
      'error',
      'Todas las líneas de este extracto ya estaban importadas para la cuenta seleccionada.'
    );
  end if;

  select min((line.value ->> 'postedOn')::date),
         max((line.value ->> 'postedOn')::date)
    into v_min_posted_on, v_max_posted_on
    from pg_catalog.jsonb_array_elements(p_lines) as line(value);

  with incoming as (
    select
      line.value as line,
      line.ordinality,
      (line.value ->> 'postedOn')::date as posted_on,
      pg_catalog.regexp_replace(line.value ->> 'description', '^[[:space:]]+|[[:space:]]+$', '', 'g') as description_key,
      pg_catalog.regexp_replace(coalesce(line.value ->> 'reference', ''), '^[[:space:]]+|[[:space:]]+$', '', 'g') as reference_key,
      (line.value ->> 'debitCents')::bigint as debit_cents,
      (line.value ->> 'creditCents')::bigint as credit_cents,
      (line.value ->> 'currency')::public.currency as currency
    from pg_catalog.jsonb_array_elements(p_lines) with ordinality as line(value, ordinality)
  ),
  ranked as (
    select incoming.*,
      pg_catalog.row_number() over (
        partition by posted_on, description_key, reference_key, debit_cents, credit_cents, currency
        order by ordinality
      ) as occurrence
    from incoming
  ),
  existing as (
    select
      l.posted_on,
      pg_catalog.regexp_replace(l.description, '^[[:space:]]+|[[:space:]]+$', '', 'g') as description_key,
      pg_catalog.regexp_replace(coalesce(l.reference, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g') as reference_key,
      l.debit_cents,
      l.credit_cents,
      l.currency,
      pg_catalog.count(*) as occurrences
    from public.bank_statement_lines l
    where l.dealer_id = p_dealer_id
      and l.bank_account_id = p_bank_account_id
      and l.status <> 'reversed'
      and l.posted_on between v_min_posted_on and v_max_posted_on
    group by l.posted_on, description_key, reference_key, l.debit_cents, l.credit_cents, l.currency
  ),
  matched as (
    select ranked.*, coalesce(existing.occurrences, 0) as existing_occurrences
    from ranked
    left join existing
      on existing.posted_on = ranked.posted_on
     and existing.description_key = ranked.description_key
     and existing.reference_key = ranked.reference_key
     and existing.debit_cents = ranked.debit_cents
     and existing.credit_cents = ranked.credit_cents
     and existing.currency = ranked.currency
  )
  select
    coalesce(
      pg_catalog.jsonb_agg(line order by ordinality)
        filter (where occurrence > existing_occurrences),
      '[]'::jsonb
    ),
    count(*) filter (where occurrence > existing_occurrences)::integer,
    count(*) filter (where occurrence <= existing_occurrences)::integer
    into v_fresh_lines, v_fresh_count, v_skipped_count
    from matched;

  if v_fresh_count = 0 then
    return pg_catalog.jsonb_build_object(
      'error',
      'Todas las líneas de este extracto ya estaban importadas para la cuenta seleccionada.'
    );
  end if;

  insert into public.bank_statement_imports (
    dealer_id,
    bank_account_id,
    file_name,
    file_sha256,
    currency,
    timezone,
    total_lines,
    imported_by
  )
  values (
    p_dealer_id,
    p_bank_account_id,
    p_file_name,
    v_file_sha256,
    v_account_currency,
    p_timezone,
    v_fresh_count,
    p_imported_by
  )
  returning id into v_import_id;

  insert into public.bank_statement_lines (
    dealer_id,
    import_id,
    bank_account_id,
    line_no,
    posted_on,
    description,
    reference,
    debit_cents,
    credit_cents,
    balance_cents,
    currency,
    line_fingerprint
  )
  select
    p_dealer_id,
    v_import_id,
    p_bank_account_id,
    (line.value ->> 'lineNo')::integer,
    (line.value ->> 'postedOn')::date,
    line.value ->> 'description',
    line.value ->> 'reference',
    (line.value ->> 'debitCents')::bigint,
    (line.value ->> 'creditCents')::bigint,
    (line.value ->> 'balanceCents')::bigint,
    (line.value ->> 'currency')::public.currency,
    line.value ->> 'lineFingerprint'
  from pg_catalog.jsonb_array_elements(v_fresh_lines) as line(value);

  return pg_catalog.jsonb_build_object(
    'success',
    case
      when v_skipped_count > 0 then pg_catalog.format(
        'Extracto importado (%s líneas nuevas; %s ya estaban importadas)',
        v_fresh_count,
        v_skipped_count
      )
      else pg_catalog.format('Extracto importado (%s líneas)', v_fresh_count)
    end,
    'importId', v_import_id,
    'fileSha256', v_file_sha256,
    'totalLines', v_fresh_count,
    'skippedExistingLines', v_skipped_count
  );
end;
$$;

revoke all on function public.import_bank_statement(
  uuid, uuid, text, text, public.currency, text, uuid, jsonb
) from public, anon, authenticated;
grant execute on function public.import_bank_statement(
  uuid, uuid, text, text, public.currency, text, uuid, jsonb
) to service_role;
