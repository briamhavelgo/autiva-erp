-- Card #32: Conciliación bancaria parte 2
-- Cierre y reapertura mensual, emparejamiento 1:N / N:1, deshacer por línea,
-- importación y reverso atómicos, y bloqueo de anulación sobre movimientos conciliados o meses cerrados.

-- ---------------------------------------------------------------------------
-- 1. Tabla de cierres mensuales de conciliación bancaria
-- ---------------------------------------------------------------------------
create table if not exists public.bank_reconciliations (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  bank_account_id uuid not null,
  period_month text not null check (period_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  cutoff_date date not null,
  status text not null default 'open' check (status in ('open', 'closed')),
  statement_balance_cents bigint,
  book_balance_cents bigint not null default 0,
  reconciled_cents bigint not null default 0,
  in_transit_cents bigint not null default 0,
  closed_by uuid references public.profiles (id) on delete set null,
  closed_at timestamptz,
  reopen_reason text,
  reopened_by uuid references public.profiles (id) on delete set null,
  reopened_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (dealer_id, bank_account_id, period_month),
  constraint bank_reconciliations_bank_fkey foreign key (dealer_id, bank_account_id)
    references public.bank_accounts (dealer_id, id) on delete cascade
);

create index if not exists bank_reconciliations_dealer_bank_month_idx
  on public.bank_reconciliations (dealer_id, bank_account_id, period_month desc);

alter table public.bank_reconciliations enable row level security;
revoke all on table public.bank_reconciliations from public, anon, authenticated, service_role;
grant select on table public.bank_reconciliations to authenticated, service_role;
grant insert, update, delete on table public.bank_reconciliations to service_role;

drop policy if exists bank_reconciliations_read on public.bank_reconciliations;
create policy bank_reconciliations_read
  on public.bank_reconciliations
  for select
  to authenticated
  using (
    public.is_superadmin()
    or (
      dealer_id = public.current_dealer_id()
      and public.has_role(array['owner', 'admin', 'manager', 'finance', 'viewer'])
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Tabla puente N:M para emparejamiento 1:1, 1:N y N:1 + backfill
-- ---------------------------------------------------------------------------
alter table public.bank_statement_lines
  drop constraint if exists bank_statement_lines_match_check;

alter table public.bank_statement_lines
  add constraint bank_statement_lines_match_check check (
    status <> 'matched'
    or (matched_by is not null and matched_at is not null)
  );

create table if not exists public.bank_statement_line_matches (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  statement_line_id uuid not null,
  transaction_id uuid not null,
  matched_amount_cents bigint not null check (matched_amount_cents > 0),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (dealer_id, statement_line_id, transaction_id),
  constraint bank_line_matches_line_fkey foreign key (dealer_id, statement_line_id)
    references public.bank_statement_lines (dealer_id, id) on delete cascade,
  constraint bank_line_matches_tx_fkey foreign key (dealer_id, transaction_id)
    references public.transactions (dealer_id, id) on delete restrict
);

create index if not exists bank_line_matches_line_idx
  on public.bank_statement_line_matches (dealer_id, statement_line_id);
create index if not exists bank_line_matches_tx_idx
  on public.bank_statement_line_matches (dealer_id, transaction_id);

alter table public.bank_statement_line_matches enable row level security;
revoke all on table public.bank_statement_line_matches from public, anon, authenticated, service_role;
grant select on table public.bank_statement_line_matches to authenticated, service_role;
grant insert, update, delete on table public.bank_statement_line_matches to service_role;

drop policy if exists bank_line_matches_read on public.bank_statement_line_matches;
create policy bank_line_matches_read
  on public.bank_statement_line_matches
  for select
  to authenticated
  using (
    public.is_superadmin()
    or (
      dealer_id = public.current_dealer_id()
      and public.has_role(array['owner', 'admin', 'manager', 'finance', 'viewer'])
    )
  );

insert into public.bank_statement_line_matches (
  dealer_id, statement_line_id, transaction_id, matched_amount_cents, created_by, created_at
)
select
  l.dealer_id,
  l.id,
  l.matched_transaction_id,
  greatest(l.debit_cents, l.credit_cents),
  l.matched_by,
  coalesce(l.matched_at, now())
from public.bank_statement_lines l
where l.status = 'matched'
  and l.matched_transaction_id is not null
  and greatest(l.debit_cents, l.credit_cents) > 0
on conflict (dealer_id, statement_line_id, transaction_id) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Guards: mes abierto y bloqueo de anulación de movimientos conciliados
-- ---------------------------------------------------------------------------
create or replace function public.assert_bank_reconciliation_open(
  p_dealer_id uuid,
  p_bank_account_id uuid,
  p_date date
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_month text;
begin
  if p_dealer_id is null or p_bank_account_id is null or p_date is null then
    return;
  end if;
  v_month := to_char(p_date, 'YYYY-MM');
  if exists (
    select 1 from public.bank_reconciliations r
    where r.dealer_id = p_dealer_id
      and r.bank_account_id = p_bank_account_id
      and r.period_month = v_month
      and r.status = 'closed'
  ) then
    raise exception 'La conciliación de % está cerrada; reábrela antes de modificar movimientos o líneas de ese mes.', v_month
      using errcode = '23514';
  end if;
end;
$function$;

revoke all on function public.assert_bank_reconciliation_open(uuid, uuid, date) from public, anon, authenticated;
grant execute on function public.assert_bank_reconciliation_open(uuid, uuid, date) to service_role;

create or replace function public.guard_reconciled_transaction_void()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.record_status = 'voided' and old.record_status = 'active' then
    if exists (
      select 1
      from public.bank_statement_line_matches m
      join public.bank_statement_lines l
        on l.id = m.statement_line_id and l.dealer_id = m.dealer_id
      where m.dealer_id = new.dealer_id
        and m.transaction_id = new.id
        and l.status = 'matched'
    ) or exists (
      select 1
      from public.bank_statement_lines l
      where l.dealer_id = new.dealer_id
        and l.matched_transaction_id = new.id
        and l.status = 'matched'
    ) then
      raise exception 'Este movimiento está conciliado; deshaz la conciliación de la línea o reabre el mes antes de anularlo.'
        using errcode = '23514';
    end if;

    if new.bank_account_id is not null then
      perform public.assert_bank_reconciliation_open(new.dealer_id, new.bank_account_id, new.date);
    end if;
  end if;
  return new;
end;
$function$;

revoke all on function public.guard_reconciled_transaction_void() from public, anon, authenticated, service_role;

drop trigger if exists trg_guard_reconciled_transaction_void on public.transactions;
create trigger trg_guard_reconciled_transaction_void
  before update of record_status on public.transactions
  for each row execute function public.guard_reconciled_transaction_void();

-- Envolver create_bank_charge_credit_from_line para validar mes abierto y registrar en bank_statement_line_matches
alter function public.create_bank_charge_credit_from_line(uuid, uuid, uuid, uuid, text, text, text)
  rename to create_bank_charge_credit_from_line_inner;
revoke all on function public.create_bank_charge_credit_from_line_inner(uuid, uuid, uuid, uuid, text, text, text)
  from public, anon, authenticated, service_role;

create function public.create_bank_charge_credit_from_line(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_line_id uuid,
  p_concept_id uuid default null,
  p_counterparty text default null,
  p_ncf text default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_line public.bank_statement_lines%rowtype;
  v_res jsonb;
  v_tx_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may create bank documents' using errcode = '42501';
  end if;
  select * into v_line
  from public.bank_statement_lines l
  where l.id = p_line_id and l.dealer_id = p_dealer_id;
  if found then
    perform public.assert_bank_reconciliation_open(p_dealer_id, v_line.bank_account_id, v_line.posted_on);
  end if;

  v_res := public.create_bank_charge_credit_from_line_inner(
    p_dealer_id, p_actor_id, p_line_id, p_concept_id, p_counterparty, p_ncf, p_note
  );
  v_tx_id := (v_res->>'transaction_id')::uuid;
  if v_tx_id is not null and v_line.id is not null then
    insert into public.bank_statement_line_matches (
      dealer_id, statement_line_id, transaction_id, matched_amount_cents, created_by
    ) values (
      p_dealer_id, v_line.id, v_tx_id, greatest(v_line.debit_cents, v_line.credit_cents), p_actor_id
    )
    on conflict (dealer_id, statement_line_id, transaction_id) do nothing;
  end if;
  return v_res;
end;
$function$;

revoke all on function public.create_bank_charge_credit_from_line(uuid, uuid, uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.create_bank_charge_credit_from_line(uuid, uuid, uuid, uuid, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- 4. RPCs atómicos de conciliación bancaria (parte 2)
-- ---------------------------------------------------------------------------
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
  v_count integer;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servidor puede importar extractos bancarios.' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  if p_lines is null or jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'El extracto debe contener al menos una línea.' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_lines);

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
    v_posted_on := (v_line->>'posted_on')::date;
    v_debit := coalesce((v_line->>'debit_cents')::bigint, 0);
    v_credit := coalesce((v_line->>'credit_cents')::bigint, 0);
    if (v_debit > 0 and v_credit > 0) or (v_debit <= 0 and v_credit <= 0) then
      raise exception 'Cada línea debe tener un monto positivo en débito o en crédito.' using errcode = '22023';
    end if;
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
  from jsonb_array_elements(p_lines) l;

  return v_import_id;
end;
$function$;

revoke all on function public.import_bank_statement_atomic(uuid, uuid, uuid, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.import_bank_statement_atomic(uuid, uuid, uuid, text, text, text, jsonb) to service_role;

create or replace function public.reverse_bank_statement_import_atomic(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_import_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_import public.bank_statement_imports%rowtype;
  v_month text;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servidor puede revertir importaciones.' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 3 then
    raise exception 'Debe indicar el motivo del reverso.' using errcode = '22023';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_import
  from public.bank_statement_imports i
  where i.id = p_import_id and i.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'Importación no encontrada.' using errcode = 'P0002';
  end if;
  if v_import.status = 'reversed' then
    raise exception 'La importación ya está revertida.' using errcode = '23514';
  end if;

  for v_month in
    select distinct to_char(l.posted_on, 'YYYY-MM')
    from public.bank_statement_lines l
    where l.dealer_id = p_dealer_id and l.import_id = p_import_id
  loop
    if exists (
      select 1 from public.bank_reconciliations r
      where r.dealer_id = p_dealer_id
        and r.bank_account_id = v_import.bank_account_id
        and r.period_month = v_month
        and r.status = 'closed'
    ) then
      raise exception 'El extracto tiene líneas en el mes cerrado %; reábrelo antes de revertir.', v_month
        using errcode = '23514';
    end if;
  end loop;

  delete from public.bank_statement_line_matches m
  where m.dealer_id = p_dealer_id
    and m.statement_line_id in (
      select l.id from public.bank_statement_lines l
      where l.dealer_id = p_dealer_id and l.import_id = p_import_id
    );

  update public.bank_statement_lines
  set status = 'reversed',
      matched_transaction_id = null,
      matched_by = null,
      matched_at = null,
      reviewed_by = p_actor_id,
      reviewed_at = now(),
      review_note = 'Reverso: ' || btrim(p_reason)
  where dealer_id = p_dealer_id and import_id = p_import_id;

  update public.bank_statement_imports
  set status = 'reversed',
      reversed_by = p_actor_id,
      reversed_at = now(),
      reversal_reason = btrim(p_reason)
  where id = p_import_id and dealer_id = p_dealer_id;
end;
$function$;

revoke all on function public.reverse_bank_statement_import_atomic(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.reverse_bank_statement_import_atomic(uuid, uuid, uuid, text) to service_role;

create or replace function public.match_bank_statement_lines(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_line_ids uuid[],
  p_transaction_ids uuid[],
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_line_ids uuid[];
  v_tx_ids uuid[];
  v_bank_id uuid;
  v_currency public.currency;
  v_line record;
  v_tx record;
  v_line_total bigint := 0;
  v_tx_total bigint := 0;
  v_expected_type text;
  v_first_type text;
  v_note text := coalesce(nullif(btrim(coalesce(p_note, '')), ''), 'Conciliación confirmada');
  v_is_one_to_one boolean;
  v_line_rem bigint[];
  v_tx_rem bigint[];
  v_i integer;
  v_j integer;
  v_alloc bigint;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servidor puede conciliar líneas.' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select array_agg(distinct id) into v_line_ids from unnest(coalesce(p_line_ids, '{}'::uuid[])) id;
  select array_agg(distinct id) into v_tx_ids from unnest(coalesce(p_transaction_ids, '{}'::uuid[])) id;

  if coalesce(array_length(v_line_ids, 1), 0) = 0 or coalesce(array_length(v_tx_ids, 1), 0) = 0 then
    raise exception 'Selecciona al menos una línea del extracto y un movimiento.' using errcode = '22023';
  end if;
  if array_length(v_line_ids, 1) > 1 and array_length(v_tx_ids, 1) > 1 then
    raise exception 'Empareja 1 línea con N movimientos o N líneas con 1 movimiento.' using errcode = '22023';
  end if;

  for v_line in
    select l.* from public.bank_statement_lines l
    where l.dealer_id = p_dealer_id and l.id = any(v_line_ids)
    order by l.id
    for update
  loop
    if v_line.status <> 'unmatched' then
      raise exception 'Una de las líneas seleccionadas ya no está pendiente.' using errcode = '23514';
    end if;
    perform public.assert_bank_reconciliation_open(p_dealer_id, v_line.bank_account_id, v_line.posted_on);

    if v_bank_id is null then
      v_bank_id := v_line.bank_account_id;
      v_currency := v_line.currency;
      v_expected_type := case when v_line.credit_cents > 0 then 'income' else 'expense' end;
    else
      if v_line.bank_account_id <> v_bank_id or v_line.currency <> v_currency then
        raise exception 'Todas las líneas deben pertenecer a la misma cuenta y moneda.' using errcode = '23514';
      end if;
      if (case when v_line.credit_cents > 0 then 'income' else 'expense' end) <> v_expected_type then
        raise exception 'No puedes mezclar débitos y créditos en el mismo emparejamiento.' using errcode = '23514';
      end if;
    end if;

    v_line_total := v_line_total + greatest(v_line.debit_cents, v_line.credit_cents);
    v_line_rem := array_append(v_line_rem, greatest(v_line.debit_cents, v_line.credit_cents));
  end loop;

  if coalesce(array_length(v_line_rem, 1), 0) <> array_length(v_line_ids, 1) then
    raise exception 'Alguna línea del extracto no existe para este concesionario.' using errcode = 'P0002';
  end if;

  for v_tx in
    select t.* from public.transactions t
    where t.dealer_id = p_dealer_id and t.id = any(v_tx_ids)
    order by t.id
    for update
  loop
    if v_tx.record_status <> 'active' then
      raise exception 'No se puede conciliar una transacción anulada.' using errcode = '23514';
    end if;
    if v_tx.bank_account_id is distinct from v_bank_id or v_tx.currency <> v_currency then
      raise exception 'Todos los movimientos deben pertenecer a la misma cuenta bancaria y moneda.' using errcode = '23514';
    end if;
    perform public.assert_bank_reconciliation_open(p_dealer_id, v_tx.bank_account_id, v_tx.date);

    if v_first_type is null then
      v_first_type := v_tx.type;
    elsif v_tx.type <> v_first_type then
      raise exception 'No puedes mezclar ingresos y egresos en el mismo emparejamiento.' using errcode = '23514';
    end if;
    if v_tx.type <> v_expected_type then
      raise exception 'El tipo de movimiento (ingreso/egreso) no coincide con la línea del extracto.' using errcode = '23514';
    end if;

    if exists (
      select 1
      from public.bank_statement_line_matches m
      join public.bank_statement_lines l on l.id = m.statement_line_id and l.dealer_id = m.dealer_id
      where m.dealer_id = p_dealer_id and m.transaction_id = v_tx.id and l.status = 'matched'
    ) or exists (
      select 1
      from public.bank_statement_lines l
      where l.dealer_id = p_dealer_id and l.matched_transaction_id = v_tx.id and l.status = 'matched'
    ) then
      raise exception 'Uno de los movimientos ya está conciliado con otra línea.' using errcode = '23505';
    end if;

    v_tx_total := v_tx_total + round(v_tx.amount * 100)::bigint;
    v_tx_rem := array_append(v_tx_rem, round(v_tx.amount * 100)::bigint);
  end loop;

  if coalesce(array_length(v_tx_rem, 1), 0) <> array_length(v_tx_ids, 1) then
    raise exception 'Algún movimiento no existe para este concesionario.' using errcode = 'P0002';
  end if;

  if v_line_total <> v_tx_total then
    raise exception 'La suma de las líneas (%) no coincide con la suma de los movimientos (%).',
      round(v_line_total / 100.0, 2), round(v_tx_total / 100.0, 2) using errcode = '23514';
  end if;

  -- Orden determinista para insertar parejas en bank_statement_line_matches
  select array_agg(id order by id) into v_line_ids from unnest(v_line_ids) id;
  select array_agg(id order by id) into v_tx_ids from unnest(v_tx_ids) id;

  v_i := 1;
  v_j := 1;
  while v_i <= array_length(v_line_ids, 1) and v_j <= array_length(v_tx_ids, 1) loop
    v_alloc := least(v_line_rem[v_i], v_tx_rem[v_j]);
    insert into public.bank_statement_line_matches (
      dealer_id, statement_line_id, transaction_id, matched_amount_cents, created_by
    ) values (
      p_dealer_id, v_line_ids[v_i], v_tx_ids[v_j], v_alloc, p_actor_id
    );
    v_line_rem[v_i] := v_line_rem[v_i] - v_alloc;
    v_tx_rem[v_j] := v_tx_rem[v_j] - v_alloc;
    if v_line_rem[v_i] = 0 then v_i := v_i + 1; end if;
    if v_tx_rem[v_j] = 0 then v_j := v_j + 1; end if;
  end loop;

  v_is_one_to_one := (array_length(v_line_ids, 1) = 1 and array_length(v_tx_ids, 1) = 1);

  update public.bank_statement_lines
  set status = 'matched',
      matched_transaction_id = case when v_is_one_to_one then v_tx_ids[1] else null end,
      matched_by = p_actor_id,
      matched_at = now(),
      reviewed_by = p_actor_id,
      reviewed_at = now(),
      review_note = v_note
  where dealer_id = p_dealer_id and id = any(v_line_ids);
end;
$function$;

revoke all on function public.match_bank_statement_lines(uuid, uuid, uuid[], uuid[], text) from public, anon, authenticated;
grant execute on function public.match_bank_statement_lines(uuid, uuid, uuid[], uuid[], text) to service_role;

create or replace function public.unmatch_bank_statement_line(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_line_id uuid,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_line public.bank_statement_lines%rowtype;
  v_group_line_ids uuid[];
  v_note text := coalesce(nullif(btrim(coalesce(p_reason, '')), ''), 'Conciliación deshecha');
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servidor puede deshacer la conciliación de una línea.' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_line
  from public.bank_statement_lines l
  where l.id = p_line_id and l.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'La línea del extracto no existe.' using errcode = 'P0002';
  end if;
  if v_line.status not in ('matched', 'discarded') then
    raise exception 'Solo se puede deshacer una línea conciliada o descartada.' using errcode = '23514';
  end if;

  perform public.assert_bank_reconciliation_open(p_dealer_id, v_line.bank_account_id, v_line.posted_on);

  if v_line.status = 'matched' then
    -- Si la línea forma parte de un emparejamiento N:1, liberar todo el grupo vinculado a las mismas transacciones
    select array_agg(distinct m2.statement_line_id) into v_group_line_ids
    from public.bank_statement_line_matches m1
    join public.bank_statement_line_matches m2
      on m2.dealer_id = m1.dealer_id and m2.transaction_id = m1.transaction_id
    where m1.dealer_id = p_dealer_id and m1.statement_line_id = p_line_id;

    if coalesce(array_length(v_group_line_ids, 1), 0) = 0 then
      v_group_line_ids := array[p_line_id];
    end if;

    -- Verificar que ninguna línea hermana esté en un mes cerrado
    if exists (
      select 1 from public.bank_statement_lines l
      join public.bank_reconciliations r
        on r.dealer_id = l.dealer_id and r.bank_account_id = l.bank_account_id
       and r.period_month = to_char(l.posted_on, 'YYYY-MM')
      where l.dealer_id = p_dealer_id and l.id = any(v_group_line_ids) and r.status = 'closed'
    ) then
      raise exception 'Una línea del mismo emparejamiento pertenece a un mes cerrado.' using errcode = '23514';
    end if;

    delete from public.bank_statement_line_matches
    where dealer_id = p_dealer_id and statement_line_id = any(v_group_line_ids);

    update public.bank_statement_lines
    set status = 'unmatched',
        matched_transaction_id = null,
        matched_by = null,
        matched_at = null,
        reviewed_by = p_actor_id,
        reviewed_at = now(),
        review_note = v_note
    where dealer_id = p_dealer_id and id = any(v_group_line_ids);
  else
    update public.bank_statement_lines
    set status = 'unmatched',
        reviewed_by = p_actor_id,
        reviewed_at = now(),
        review_note = v_note
    where dealer_id = p_dealer_id and id = p_line_id;
  end if;
end;
$function$;

revoke all on function public.unmatch_bank_statement_line(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.unmatch_bank_statement_line(uuid, uuid, uuid, text) to service_role;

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
      )
      or exists (
        select 1 from public.bank_statement_lines l
        where l.dealer_id = p_dealer_id and l.matched_transaction_id = t.id and l.status = 'matched'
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
    )
    and not exists (
      select 1 from public.bank_statement_lines l
      where l.dealer_id = p_dealer_id and l.matched_transaction_id = t.id and l.status = 'matched'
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

create or replace function public.reopen_bank_reconciliation(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_bank_account_id uuid,
  p_period_month text,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_rec public.bank_reconciliations%rowtype;
  v_month_start date;
  v_month_end date;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servidor puede reabrir la conciliación.' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 then
    raise exception 'Indica un motivo de reapertura de al menos cinco caracteres.' using errcode = '22023';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_rec
  from public.bank_reconciliations r
  where r.dealer_id = p_dealer_id
    and r.bank_account_id = p_bank_account_id
    and r.period_month = p_period_month
  for update;
  if not found or v_rec.status <> 'closed' then
    raise exception 'La conciliación de % no está cerrada.', p_period_month using errcode = '23514';
  end if;

  update public.bank_reconciliations
  set status = 'open',
      reopen_reason = btrim(p_reason),
      reopened_by = p_actor_id,
      reopened_at = now(),
      updated_at = now()
  where id = v_rec.id;

  v_month_start := to_date(p_period_month || '-01', 'YYYY-MM-DD');
  v_month_end := (v_month_start + interval '1 month - 1 day')::date;

  update public.bank_statement_imports i
  set status = 'imported'
  where i.dealer_id = p_dealer_id
    and i.bank_account_id = p_bank_account_id
    and i.status = 'reconciled'
    and exists (
      select 1 from public.bank_statement_lines l
      where l.dealer_id = p_dealer_id and l.import_id = i.id
        and l.posted_on between v_month_start and v_month_end
    );
end;
$function$;

revoke all on function public.reopen_bank_reconciliation(uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.reopen_bank_reconciliation(uuid, uuid, uuid, text, text) to service_role;
