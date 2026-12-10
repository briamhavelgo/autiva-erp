create table public.journal_reasons (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  name text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (dealer_id, id),
  unique (dealer_id, name),
  constraint journal_reasons_name_check check (char_length(btrim(name)) > 0)
);

alter table public.journal_reasons enable row level security;
create policy journal_reasons_select on public.journal_reasons
  for select to authenticated
  using (dealer_id = public.current_dealer_id() or public.is_superadmin());
grant select on public.journal_reasons to authenticated;
grant all on public.journal_reasons to service_role;

insert into public.journal_reasons (dealer_id, name)
select d.id, r.name
from public.dealers d
cross join (values
  ('Depreciación'), ('Cierre fiscal'), ('Reclasificación'), ('Diferencia cambiaria'),
  ('Registro de nómina'), ('Rectificativa ITBIS'), ('IR-17'), ('Prestaciones laborales'),
  ('Ajuste/Provisión'), ('Otro')
) as r(name);

alter table public.journal_entries
  add column reason text,
  add column document_number text;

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
    dealer_id, entry_date, description, reason, document_number,
    source_type, source_id, created_by
  ) values (
    v_dealer,
    (p_entry->>'entry_date')::date,
    btrim(p_entry->>'description'),
    nullif(btrim(p_entry->>'reason'), ''),
    nullif(btrim(p_entry->>'document_number'), ''),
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

  select count(*), coalesce(sum(debit), 0), coalesce(sum(credit), 0),
    coalesce(sum(base_debit), 0), coalesce(sum(base_credit), 0)
  into v_line_count, v_debit, v_credit, v_base_debit, v_base_credit
  from public.journal_lines
  where entry_id = p_entry_id and dealer_id = v_entry.dealer_id;

  if v_line_count < 2
    or (coalesce(v_entry.source_type, '') <> 'opening_import' and v_debit <> v_credit)
    or v_debit <= 0
    or v_base_debit <> v_base_credit
    or v_base_debit <= 0
  then
    raise exception 'El asiento debe estar balanceado y tener importes positivos.' using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.journal_lines l
    join public.accounting_accounts a on a.id = l.account_id and a.dealer_id = l.dealer_id
    where l.entry_id = p_entry_id and l.dealer_id = v_entry.dealer_id
      and (not a.is_active or not a.is_postable or exists (
        select 1 from public.accounting_accounts child
        where child.parent_id = a.id and child.dealer_id = a.dealer_id
      ))
  ) then
    raise exception 'El asiento usa una cuenta inactiva, no imputable o con hijos.' using errcode = '23514';
  end if;

  if not exists (
    select 1 from public.accounting_periods p
    where p.dealer_id = v_entry.dealer_id and p.status = 'open'
      and p.starts_on <= v_entry.entry_date and p.ends_on >= v_entry.entry_date
  ) then
    raise exception 'No hay un período abierto para la fecha del asiento.' using errcode = '23514';
  end if;

  update public.journal_entries
  set status = 'posted', posted_at = now(), posted_by = auth.uid()
  where id = p_entry_id;
  return p_entry_id;
end;
$function$;

create or replace function public.update_journal_entry_draft(
  p_entry_id uuid,
  p_entry jsonb,
  p_lines jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_entry public.journal_entries%rowtype;
  v_date date;
begin
  select * into v_entry from public.journal_entries where id = p_entry_id for update;
  if not found then
    raise exception 'Asiento no encontrado.' using errcode = '22023';
  end if;
  if auth.role() <> 'service_role' and (
    not public.has_role(array['owner', 'admin', 'manager', 'finance'])
    or v_entry.dealer_id is distinct from public.current_dealer_id()
  ) then
    raise exception 'No tienes permisos para editar este asiento.' using errcode = '42501';
  end if;
  if v_entry.status <> 'draft' then
    raise exception 'Solo se puede editar un asiento en borrador.' using errcode = '23514';
  end if;
  if p_entry is null or jsonb_typeof(p_entry) is distinct from 'object'
    or p_lines is null or jsonb_typeof(p_lines) is distinct from 'array'
    or jsonb_array_length(p_lines) < 2
  then
    raise exception 'Datos de asiento inválidos.' using errcode = '22023';
  end if;

  v_date := (p_entry->>'entry_date')::date;
  if not exists (
    select 1 from public.accounting_periods p
    where p.dealer_id = v_entry.dealer_id and p.status = 'open'
      and p.starts_on <= v_date and p.ends_on >= v_date
  ) then
    raise exception 'No hay un período abierto para la fecha del asiento.' using errcode = '23514';
  end if;

  update public.journal_entries
  set entry_date = v_date,
      description = btrim(p_entry->>'description'),
      reason = nullif(btrim(p_entry->>'reason'), ''),
      document_number = nullif(btrim(p_entry->>'document_number'), '')
  where id = p_entry_id and dealer_id = v_entry.dealer_id;

  delete from public.journal_lines where entry_id = p_entry_id and dealer_id = v_entry.dealer_id;
  insert into public.journal_lines (
    dealer_id, entry_id, account_id, debit, credit, currency,
    base_debit, base_credit, exchange_rate, memo
  )
  select v_entry.dealer_id, p_entry_id, (l->>'account_id')::uuid,
    coalesce((l->>'debit')::numeric, 0), coalesce((l->>'credit')::numeric, 0),
    coalesce(nullif(l->>'currency', ''), 'DOP')::public.currency,
    coalesce(nullif(l->>'base_debit', '')::numeric, coalesce((l->>'debit')::numeric, 0)),
    coalesce(nullif(l->>'base_credit', '')::numeric, coalesce((l->>'credit')::numeric, 0)),
    nullif(l->>'exchange_rate', '')::numeric, nullif(l->>'memo', '')
  from jsonb_array_elements(p_lines) l;

  return p_entry_id;
end;
$function$;

create or replace function public.delete_journal_entry_draft(p_entry_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_entry public.journal_entries%rowtype;
begin
  select * into v_entry from public.journal_entries where id = p_entry_id for update;
  if not found then
    raise exception 'Asiento no encontrado.' using errcode = '22023';
  end if;
  if auth.role() <> 'service_role' and (
    not public.has_role(array['owner', 'admin', 'manager', 'finance'])
    or v_entry.dealer_id is distinct from public.current_dealer_id()
  ) then
    raise exception 'No tienes permisos para eliminar este asiento.' using errcode = '42501';
  end if;
  if v_entry.status <> 'draft' then
    raise exception 'Solo se puede eliminar un asiento en borrador.' using errcode = '23514';
  end if;

  delete from public.journal_entries where id = p_entry_id and dealer_id = v_entry.dealer_id;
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
    dealer_id, entry_date, description, reason, source_type, source_id,
    reversal_of, created_by
  ) values (
    v_original.dealer_id, p_date, 'Reverso: ' || v_original.description,
    nullif(btrim(p_reason), ''),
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
revoke all on function public.update_journal_entry_draft(uuid, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.delete_journal_entry_draft(uuid) from public, anon, authenticated;
grant execute on function public.create_journal_entry(uuid, jsonb) to authenticated, service_role;
grant execute on function public.post_journal_entry(uuid) to authenticated, service_role;
grant execute on function public.update_journal_entry_draft(uuid, jsonb, jsonb) to authenticated, service_role;
grant execute on function public.delete_journal_entry_draft(uuid) to authenticated, service_role;
