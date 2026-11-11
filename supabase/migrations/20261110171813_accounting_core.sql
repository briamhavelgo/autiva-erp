create type public.accounting_account_type as enum ('asset', 'liability', 'equity', 'income', 'expense');

create table public.accounting_accounts (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  code text not null,
  name text not null,
  type public.accounting_account_type not null,
  parent_id uuid,
  is_postable boolean not null default true,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (dealer_id, code),
  unique (dealer_id, id),
  constraint accounting_accounts_code_check check (char_length(btrim(code)) > 0),
  constraint accounting_accounts_name_check check (char_length(btrim(name)) > 0),
  constraint accounting_accounts_parent_fkey foreign key (dealer_id, parent_id)
    references public.accounting_accounts (dealer_id, id) on delete restrict
);

create table public.accounting_periods (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  name text not null,
  starts_on date not null,
  ends_on date not null,
  status text not null default 'open',
  closed_at timestamptz,
  closed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (dealer_id, id),
  constraint accounting_periods_name_check check (char_length(btrim(name)) > 0),
  constraint accounting_periods_range_check check (ends_on >= starts_on),
  constraint accounting_periods_status_check check (status in ('open', 'closed'))
);

create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  entry_no bigint generated always as identity,
  entry_date date not null,
  description text not null,
  status text not null default 'draft',
  source_type text,
  source_id uuid,
  reversal_of uuid,
  posted_at timestamptz,
  posted_by uuid references public.profiles (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (dealer_id, id),
  constraint journal_entries_description_check check (char_length(btrim(description)) > 0),
  constraint journal_entries_status_check check (status in ('draft', 'posted', 'reversed')),
  constraint journal_entries_source_check check ((source_type is null) = (source_id is null)),
  constraint journal_entries_reversal_fkey foreign key (dealer_id, reversal_of)
    references public.journal_entries (dealer_id, id) on delete restrict
);

create table public.journal_lines (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null,
  entry_id uuid not null,
  account_id uuid not null,
  debit numeric(18, 2) not null default 0,
  credit numeric(18, 2) not null default 0,
  currency public.currency not null default 'DOP',
  base_debit numeric(18, 2) not null default 0,
  base_credit numeric(18, 2) not null default 0,
  exchange_rate numeric(18, 6),
  memo text,
  created_at timestamptz not null default now(),
  constraint journal_lines_entry_fkey foreign key (dealer_id, entry_id)
    references public.journal_entries (dealer_id, id) on delete cascade,
  constraint journal_lines_account_fkey foreign key (dealer_id, account_id)
    references public.accounting_accounts (dealer_id, id) on delete restrict,
  constraint journal_lines_debit_check check (debit >= 0 and debit < 'Infinity'::numeric),
  constraint journal_lines_credit_check check (credit >= 0 and credit < 'Infinity'::numeric),
  constraint journal_lines_base_debit_check check (base_debit >= 0 and base_debit < 'Infinity'::numeric),
  constraint journal_lines_base_credit_check check (base_credit >= 0 and base_credit < 'Infinity'::numeric),
  constraint journal_lines_one_side_check check ((debit > 0) <> (credit > 0)),
  constraint journal_lines_base_one_side_check check ((base_debit > 0) <> (base_credit > 0)),
  constraint journal_lines_rate_check check (exchange_rate is null or exchange_rate > 0)
);

create index accounting_accounts_dealer_idx on public.accounting_accounts (dealer_id, code);
create index accounting_periods_dealer_idx on public.accounting_periods (dealer_id, starts_on);
create index journal_entries_dealer_date_idx on public.journal_entries (dealer_id, entry_date);
create unique index journal_entries_source_unique
  on public.journal_entries (dealer_id, source_type, source_id)
  where source_id is not null and reversal_of is null;
create unique index journal_entries_reversal_unique
  on public.journal_entries (dealer_id, reversal_of)
  where reversal_of is not null;
create index journal_lines_entry_idx on public.journal_lines (dealer_id, entry_id);
create index journal_lines_account_idx on public.journal_lines (dealer_id, account_id);

-- ---------------------------------------------------------------------------
-- Structural guards
-- ---------------------------------------------------------------------------

create or replace function public.guard_accounting_account_cycle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.parent_id is null then
    return new;
  end if;
  if new.parent_id = new.id then
    raise exception 'Una cuenta no puede ser su propio padre.' using errcode = '23514';
  end if;
  if exists (
    with recursive ancestors as (
      select a.id, a.parent_id
      from public.accounting_accounts a
      where a.id = new.parent_id and a.dealer_id = new.dealer_id
      union all
      select a.id, a.parent_id
      from public.accounting_accounts a
      join ancestors p on a.id = p.parent_id
      where a.dealer_id = new.dealer_id
    )
    select 1 from ancestors where id = new.id
  ) then
    raise exception 'La jerarquía de cuentas no puede contener ciclos.' using errcode = '23514';
  end if;
  return new;
end;
$function$;

create trigger accounting_accounts_cycle
before insert or update of parent_id on public.accounting_accounts
for each row execute function public.guard_accounting_account_cycle();

create or replace function public.guard_accounting_period_overlap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.dealer_id::text, 0));
  if exists (
    select 1
    from public.accounting_periods p
    where p.dealer_id = new.dealer_id
      and p.id <> new.id
      and daterange(p.starts_on, p.ends_on, '[]') && daterange(new.starts_on, new.ends_on, '[]')
  ) then
    raise exception 'Los períodos contables no pueden solaparse.' using errcode = '23P01';
  end if;
  return new;
end;
$function$;

create trigger accounting_periods_overlap
before insert or update of starts_on, ends_on on public.accounting_periods
for each row execute function public.guard_accounting_period_overlap();

create or replace function public.guard_closed_accounting_period_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if old.status = 'closed' then
    raise exception 'Un período cerrado no se puede modificar por este flujo.' using errcode = '23514';
  end if;
  return new;
end;
$function$;

create trigger accounting_periods_closed_immutable
before update on public.accounting_periods
for each row execute function public.guard_closed_accounting_period_update();

-- ---------------------------------------------------------------------------
-- Journal immutability
-- ---------------------------------------------------------------------------

create or replace function public.guard_journal_entry_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if old.status = 'posted'
    and new.status = 'reversed'
    and (to_jsonb(new) - 'status') = (to_jsonb(old) - 'status')
  then
    return new;
  end if;
  if old.status in ('posted', 'reversed') then
    raise exception 'Un asiento contabilizado no se puede editar.' using errcode = '23514';
  end if;
  return new;
end;
$function$;

create trigger journal_entries_posted_immutable
before update on public.journal_entries
for each row execute function public.guard_journal_entry_update();

create or replace function public.guard_journal_entry_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if old.status <> 'draft' then
    raise exception 'Un asiento contabilizado no se puede borrar.' using errcode = '23514';
  end if;
  return old;
end;
$function$;

create trigger journal_entries_posted_no_delete
before delete on public.journal_entries
for each row execute function public.guard_journal_entry_delete();

create or replace function public.guard_journal_line_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_status text;
begin
  select e.status::text into v_status
  from public.journal_entries e
  where e.id = old.entry_id and e.dealer_id = old.dealer_id;
  if found and v_status <> 'draft' then
    raise exception 'Las líneas de un asiento contabilizado son inmutables.' using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

create trigger journal_lines_immutable
before update or delete on public.journal_lines
for each row execute function public.guard_journal_line_mutation();

create or replace function public.guard_journal_line_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_status text;
begin
  select e.status::text into v_status
  from public.journal_entries e
  where e.id = new.entry_id and e.dealer_id = new.dealer_id;
  if found and v_status <> 'draft' then
    raise exception 'Solo se pueden agregar líneas a un asiento en borrador.' using errcode = '23514';
  end if;
  return new;
end;
$function$;

create trigger journal_lines_insert_draft
before insert on public.journal_lines
for each row execute function public.guard_journal_line_insert();

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------

alter table public.accounting_accounts enable row level security;
alter table public.accounting_periods enable row level security;
alter table public.journal_entries enable row level security;
alter table public.journal_lines enable row level security;

revoke all on public.accounting_accounts, public.accounting_periods, public.journal_entries, public.journal_lines
  from public, anon, authenticated;
grant select on public.accounting_accounts, public.accounting_periods, public.journal_entries, public.journal_lines
  to authenticated;
grant all on public.accounting_accounts, public.accounting_periods, public.journal_entries, public.journal_lines
  to service_role;

create policy accounting_accounts_select on public.accounting_accounts
  for select to authenticated using (dealer_id = public.current_dealer_id() or public.is_superadmin());
create policy accounting_periods_select on public.accounting_periods
  for select to authenticated using (dealer_id = public.current_dealer_id() or public.is_superadmin());
create policy journal_entries_select on public.journal_entries
  for select to authenticated using (dealer_id = public.current_dealer_id() or public.is_superadmin());
create policy journal_lines_select on public.journal_lines
  for select to authenticated using (dealer_id = public.current_dealer_id() or public.is_superadmin());

revoke all on function public.guard_accounting_account_cycle() from public, anon, authenticated;
revoke all on function public.guard_accounting_period_overlap() from public, anon, authenticated;
revoke all on function public.guard_closed_accounting_period_update() from public, anon, authenticated;
revoke all on function public.guard_journal_entry_update() from public, anon, authenticated;
revoke all on function public.guard_journal_entry_delete() from public, anon, authenticated;
revoke all on function public.guard_journal_line_mutation() from public, anon, authenticated;
revoke all on function public.guard_journal_line_insert() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Atomic journal RPCs
-- ---------------------------------------------------------------------------

create or replace function public.create_journal_entry(
  p_dealer_id uuid,
  p_entry jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
  v_dealer uuid;
  v_actor uuid := auth.uid();
  v_line_count integer;
begin
  if p_entry is null or jsonb_typeof(p_entry) is distinct from 'object' then
    raise exception 'Datos de asiento inválidos.' using errcode = '22023';
  end if;

  if auth.role() = 'service_role' then
    v_dealer := p_dealer_id;
  else
    if not public.has_role(array['owner', 'admin', 'manager', 'finance']) then
      raise exception 'No tienes permisos para crear asientos.' using errcode = '42501';
    end if;
    v_dealer := public.current_dealer_id();
    if p_dealer_id is distinct from v_dealer then
      raise exception 'El asiento no pertenece a tu concesionario.' using errcode = '42501';
    end if;
  end if;

  if v_dealer is null then
    raise exception 'Concesionario requerido.' using errcode = '22023';
  end if;

  v_line_count := jsonb_array_length(coalesce(p_entry->'lines', '[]'::jsonb));
  if v_line_count < 2 then
    raise exception 'El asiento requiere al menos dos líneas.' using errcode = '22023';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, source_type, source_id, created_by
  ) values (
    v_dealer,
    (p_entry->>'entry_date')::date,
    btrim(p_entry->>'description'),
    nullif(p_entry->>'source_type', ''),
    nullif(p_entry->>'source_id', '')::uuid,
    v_actor
  ) returning id into v_id;

  insert into public.journal_lines (
    dealer_id, entry_id, account_id, debit, credit, currency,
    base_debit, base_credit, exchange_rate, memo
  )
  select
    v_dealer,
    v_id,
    (l->>'account_id')::uuid,
    coalesce((l->>'debit')::numeric, 0),
    coalesce((l->>'credit')::numeric, 0),
    coalesce(nullif(l->>'currency', ''), 'DOP')::public.currency,
    coalesce(nullif(l->>'base_debit', '')::numeric, coalesce((l->>'debit')::numeric, 0)),
    coalesce(nullif(l->>'base_credit', '')::numeric, coalesce((l->>'credit')::numeric, 0)),
    nullif(l->>'exchange_rate', '')::numeric,
    nullif(l->>'memo', '')
  from jsonb_array_elements(p_entry->'lines') l;

  return v_id;
end;
$function$;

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
    raise exception 'No hay un período abierto para la fecha del asiento.' using errcode = '23514';
  end if;

  update public.journal_entries
  set status = 'posted', posted_at = now(), posted_by = auth.uid()
  where id = p_entry_id;

  return p_entry_id;
end;
$function$;

create or replace function public.reverse_journal_entry(
  p_entry_id uuid,
  p_date date,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_original public.journal_entries%rowtype;
  v_reversal_id uuid;
begin
  select * into v_original
  from public.journal_entries
  where id = p_entry_id
  for update;
  if not found then
    raise exception 'Asiento no encontrado.' using errcode = '22023';
  end if;

  if auth.role() <> 'service_role' then
    if not public.has_role(array['owner', 'admin', 'manager', 'finance'])
      or v_original.dealer_id is distinct from public.current_dealer_id()
    then
      raise exception 'No tienes permisos para reversar este asiento.' using errcode = '42501';
    end if;
  end if;

  if v_original.status <> 'posted' then
    raise exception 'Solo un asiento contabilizado y no reversado se puede reversar.' using errcode = '23514';
  end if;
  if p_date is null or coalesce(btrim(p_reason), '') = '' then
    raise exception 'La fecha y el motivo del reverso son obligatorios.' using errcode = '22023';
  end if;
  if not exists (
    select 1
    from public.accounting_periods p
    where p.dealer_id = v_original.dealer_id
      and p.status = 'open'
      and p.starts_on <= p_date
      and p.ends_on >= p_date
  ) then
    raise exception 'No hay un período abierto para la fecha del reverso.' using errcode = '23514';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, source_type, source_id,
    reversal_of, created_by
  ) values (
    v_original.dealer_id, p_date, 'Reverso: ' || v_original.description,
    v_original.source_type, v_original.source_id, p_entry_id, auth.uid()
  ) returning id into v_reversal_id;

  insert into public.journal_lines (
    dealer_id, entry_id, account_id, debit, credit, currency,
    base_debit, base_credit, exchange_rate, memo
  )
  select
    dealer_id, v_reversal_id, account_id, credit, debit, currency,
    base_credit, base_debit, exchange_rate, memo
  from public.journal_lines
  where entry_id = p_entry_id and dealer_id = v_original.dealer_id;

  update public.journal_entries
  set status = 'posted', posted_at = now(), posted_by = auth.uid()
  where id = v_reversal_id;

  update public.journal_entries
  set status = 'reversed'
  where id = p_entry_id;

  return v_reversal_id;
end;
$function$;

revoke all on function public.create_journal_entry(uuid, jsonb) from public, anon;
revoke all on function public.post_journal_entry(uuid) from public, anon;
revoke all on function public.reverse_journal_entry(uuid, date, text) from public, anon;
grant execute on function public.create_journal_entry(uuid, jsonb) to authenticated, service_role;
grant execute on function public.post_journal_entry(uuid) to authenticated, service_role;
grant execute on function public.reverse_journal_entry(uuid, date, text) to authenticated, service_role;
