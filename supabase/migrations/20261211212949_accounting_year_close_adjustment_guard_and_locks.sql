create schema if not exists private;
revoke all on schema private from public, anon, authenticated, service_role;

create table private.accounting_year_close_capabilities (
  backend_pid integer not null,
  transaction_id bigint not null,
  dealer_id uuid not null,
  fiscal_year integer not null,
  entry_date date not null,
  source_id uuid not null,
  primary key (backend_pid, transaction_id, dealer_id, fiscal_year)
);
revoke all on table private.accounting_year_close_capabilities
  from public, anon, authenticated, service_role;

create or replace function public.dealer_posting_lock_held(p_dealer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from pg_catalog.pg_locks l
    where l.locktype = 'advisory'
      and l.pid = pg_catalog.pg_backend_pid()
      and l.granted
      and l.objsubid = 1
      and l.classid::bigint = (
        (pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0) >> 32)
        & 4294967295
      )
      and l.objid::bigint = (
        pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
        & 4294967295
      )
  )
$function$;

revoke all on function public.dealer_posting_lock_held(uuid) from public, anon, authenticated;
grant execute on function public.dealer_posting_lock_held(uuid) to service_role;

create or replace function public.lock_journal_entry_dealer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'Un asiento debe insertarse como borrador y contabilizarse después.'
        using errcode = '23514';
    end if;
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(new.dealer_id::text || ':posting', 0)
    );
    return new;
  end if;

  if old.dealer_id is distinct from new.dealer_id then
    raise exception 'El concesionario de un asiento no se puede cambiar.' using errcode = '23514';
  end if;

  if old.status is distinct from new.status and new.status in ('posted', 'reversed')
    and not public.dealer_posting_lock_held(old.dealer_id)
  then
    raise exception 'Adquiere el lock de posting del concesionario antes de cambiar el estado del asiento.'
      using errcode = '55P03';
  end if;
  if new.status = 'reversed' and old.status <> 'posted' then
    raise exception 'Solo un asiento contabilizado se puede marcar como reversado.' using errcode = '23514';
  end if;
  if old.status = 'posted' and new.status = 'reversed' and not exists (
    select 1 from public.journal_entries reversal
    where reversal.dealer_id = old.dealer_id
      and reversal.reversal_of = old.id
      and reversal.status = 'posted'
  ) then
    raise exception 'El reverso requiere un asiento compensatorio contabilizado.' using errcode = '23514';
  end if;
  return new;
end;
$function$;

revoke all on function public.lock_journal_entry_dealer() from public, anon, authenticated;
drop trigger if exists journal_entries_dealer_posting_lock on public.journal_entries;
create trigger journal_entries_dealer_posting_lock
before insert or update of dealer_id, status on public.journal_entries
for each row execute function public.lock_journal_entry_dealer();

drop function if exists public.validate_posted_journal_entry(uuid, uuid, date, text);
create function public.validate_posted_journal_entry(
  p_entry_id uuid,
  p_dealer_id uuid,
  p_entry_date date,
  p_source_type text,
  p_check_period boolean,
  p_source_id uuid,
  p_reversal_of uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_line_count integer;
  v_debit numeric;
  v_credit numeric;
  v_base_debit numeric;
  v_base_credit numeric;
  v_after_close boolean;
  v_is_controlled_year_close boolean;
  v_adjustment_count bigint;
begin
  if not public.dealer_posting_lock_held(p_dealer_id) then
    raise exception 'El posting requiere el lock transaccional del concesionario.' using errcode = '55P03';
  end if;

  if not exists (
    select 1 from public.journal_entries e
    where e.id = p_entry_id and e.dealer_id = p_dealer_id
      and e.entry_date is not distinct from p_entry_date
      and e.source_type is not distinct from p_source_type
      and e.source_id is not distinct from p_source_id
      and e.reversal_of is not distinct from p_reversal_of
  ) then
    raise exception 'La cabecera del asiento no se puede cambiar al contabilizarlo.'
      using errcode = '23514';
  end if;

  if p_source_type = 'year_close' and p_reversal_of is not null and not exists (
    select 1
    from public.journal_entries e
    join public.journal_entries original
      on original.id = p_reversal_of
     and original.dealer_id = e.dealer_id
     and original.source_type = e.source_type
     and original.source_id = e.source_id
     and original.reversal_of is null
     and original.status in ('posted', 'reversed')
    where e.id = p_entry_id and e.dealer_id = p_dealer_id
  ) then
    raise exception 'El cierre anual solo puede generarse mediante el flujo interno validado.'
      using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.journal_lines l
    left join public.accounting_accounts a
      on a.id = l.account_id and a.dealer_id = l.dealer_id
    where l.entry_id = p_entry_id
      and l.dealer_id = p_dealer_id
      and (
        a.id is null or not a.is_active or not a.is_postable
        or exists (
          select 1 from public.accounting_accounts child
          where child.dealer_id = a.dealer_id and child.parent_id = a.id
        )
      )
  ) then
    raise exception 'El asiento usa una cuenta inexistente, inactiva, no imputable o con hijos.'
      using errcode = '23514';
  end if;

  select count(*), coalesce(sum(l.debit), 0), coalesce(sum(l.credit), 0),
    coalesce(sum(l.base_debit), 0), coalesce(sum(l.base_credit), 0)
  into v_line_count, v_debit, v_credit, v_base_debit, v_base_credit
  from public.journal_lines l
  where l.entry_id = p_entry_id and l.dealer_id = p_dealer_id;

  if v_line_count < 2
    or (coalesce(p_source_type, '') <> 'opening_import' and v_debit <> v_credit)
    or v_debit <= 0 or v_base_debit <> v_base_credit or v_base_debit <= 0
  then
    raise exception 'El asiento debe estar balanceado y tener importes positivos.' using errcode = '23514';
  end if;

  if p_check_period then
    if coalesce(p_source_type, '') = 'year_close' then
      delete from private.accounting_year_close_capabilities c
      using public.journal_entries e
      where e.id = p_entry_id
        and e.dealer_id = p_dealer_id
        and p_reversal_of is null
        and c.backend_pid = pg_catalog.pg_backend_pid()
        and c.transaction_id = pg_catalog.txid_current()
        and c.dealer_id = e.dealer_id
        and e.source_type = 'year_close'
        and c.entry_date = e.entry_date
        and c.source_id = e.source_id;
      v_is_controlled_year_close := found;

      if not v_is_controlled_year_close and p_reversal_of is null then
        raise exception 'El cierre anual solo puede generarse mediante el flujo interno validado.'
          using errcode = '23514';
      end if;
    end if;
  end if;

  if p_check_period then
    select exists (
      select 1
      from public.journal_entries c
      where c.dealer_id = p_dealer_id
        and c.source_type = 'year_close'
        and c.status = 'posted'
        and c.reversal_of is null
        and c.id <> p_entry_id
        and p_entry_date between
          (date_trunc('month', c.entry_date)::date + interval '1 month' - interval '1 year')::date
          and c.entry_date
    ) into v_after_close;

    if v_after_close then
      select count(*) into v_adjustment_count
      from public.accounting_periods p
      where p.dealer_id = p_dealer_id
        and p.is_adjustment
        and p.status = 'open'
        and p.starts_on <= p_entry_date
        and p.ends_on >= p_entry_date;

      if v_adjustment_count <> 1 then
        raise exception 'Se requiere exactamente un período de ajuste abierto para contabilizar en este año.'
          using errcode = '23514';
      end if;
    elsif not exists (
      select 1 from public.accounting_periods p
      where p.dealer_id = p_dealer_id
        and p.status = 'open'
        and p.starts_on <= p_entry_date
        and p.ends_on >= p_entry_date
    ) then
      raise exception 'No hay un período abierto para la fecha del asiento.' using errcode = '23514';
    end if;

    if v_after_close and exists (
      select 1
      from public.journal_lines l
      join public.accounting_accounts a on a.id = l.account_id and a.dealer_id = l.dealer_id
      where l.entry_id = p_entry_id
        and l.dealer_id = p_dealer_id
        and a.type not in ('asset', 'liability', 'equity')
    ) then
      raise exception 'Después del cierre anual, el período de ajuste solo admite cuentas de balance.'
        using errcode = '23514';
    end if;
  end if;
end;
$function$;

revoke all on function public.validate_posted_journal_entry(uuid, uuid, date, text, boolean, uuid, uuid) from public, anon, authenticated;
grant execute on function public.validate_posted_journal_entry(uuid, uuid, date, text, boolean, uuid, uuid) to service_role;

create or replace function public.guard_journal_entry_posting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' then
    if new.status = 'posted' then
      raise exception 'Crea el asiento en borrador y contabilízalo después de agregar sus líneas.'
        using errcode = '23514';
    end if;
    return new;
  end if;

  if old.status is distinct from new.status and new.status = 'posted' then
    perform public.validate_posted_journal_entry(
      new.id, new.dealer_id, new.entry_date, new.source_type, true, new.source_id, new.reversal_of
    );
  end if;
  return new;
end;
$function$;

revoke all on function public.guard_journal_entry_posting() from public, anon, authenticated;
drop trigger if exists journal_entries_posting_guard on public.journal_entries;
create trigger journal_entries_posting_guard
before insert or update of status on public.journal_entries
for each row execute function public.guard_journal_entry_posting();

create or replace function public.guard_journal_entry_posting_deferred()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_entry public.journal_entries%rowtype;
begin
  select * into v_entry
  from public.journal_entries
  where id = new.id and dealer_id = new.dealer_id;
  if found and v_entry.status = 'posted' then
    perform public.validate_posted_journal_entry(
      v_entry.id, v_entry.dealer_id, v_entry.entry_date, v_entry.source_type, false,
      v_entry.source_id, v_entry.reversal_of
    );
  end if;
  return null;
end;
$function$;

revoke all on function public.guard_journal_entry_posting_deferred() from public, anon, authenticated;
drop trigger if exists journal_entries_posting_guard_deferred on public.journal_entries;
create constraint trigger journal_entries_posting_guard_deferred
after insert or update on public.journal_entries
deferrable initially deferred
for each row execute function public.guard_journal_entry_posting_deferred();

create or replace function public.lock_journal_line_dealer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_dealer_id uuid;
begin
  v_dealer_id := case when tg_op = 'DELETE' then old.dealer_id else new.dealer_id end;
  if tg_op = 'UPDATE' and (
    old.dealer_id is distinct from new.dealer_id or old.entry_id is distinct from new.entry_id
  ) then
    raise exception 'La línea no se puede reasignar a otro asiento o concesionario.' using errcode = '23514';
  end if;
  if tg_op <> 'INSERT' and not public.dealer_posting_lock_held(v_dealer_id) then
    raise exception 'Adquiere el lock de posting del concesionario antes de modificar o eliminar líneas.'
      using errcode = '55P03';
  end if;
  if tg_op = 'INSERT' then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
    );
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$function$;

revoke all on function public.lock_journal_line_dealer() from public, anon, authenticated;
drop trigger if exists journal_lines_dealer_posting_lock on public.journal_lines;
create trigger journal_lines_zz_dealer_posting_lock
before insert or update or delete on public.journal_lines
for each row execute function public.lock_journal_line_dealer();

create or replace function public.lock_accounting_period_dealer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'INSERT' then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(new.dealer_id::text || ':posting', 0)
    );
    return new;
  end if;

  if tg_op = 'DELETE' then
    if not public.dealer_posting_lock_held(old.dealer_id) then
      raise exception 'Adquiere el lock de posting del concesionario antes de eliminar el período.'
        using errcode = '55P03';
    end if;
    return old;
  end if;

  if old.dealer_id is distinct from new.dealer_id then
    raise exception 'El concesionario de un período no se puede cambiar.' using errcode = '23514';
  end if;
  if not public.dealer_posting_lock_held(old.dealer_id) then
    raise exception 'Adquiere el lock de posting del concesionario antes de modificar el período.'
      using errcode = '55P03';
  end if;
  return new;
end;
$function$;

revoke all on function public.lock_accounting_period_dealer() from public, anon, authenticated;
drop trigger if exists accounting_periods_dealer_posting_lock on public.accounting_periods;
create trigger accounting_periods_dealer_posting_lock
before insert or update or delete on public.accounting_periods
for each row execute function public.lock_accounting_period_dealer();

create or replace function public.post_journal_entry(p_entry_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_entry public.journal_entries%rowtype;
  v_dealer_id uuid;
  v_debit numeric;
  v_credit numeric;
  v_base_debit numeric;
  v_base_credit numeric;
  v_line_count integer;
begin
  select dealer_id into v_dealer_id from public.journal_entries where id = p_entry_id;
  if not found then raise exception 'Asiento no encontrado.' using errcode = '22023'; end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );
  select * into v_entry from public.journal_entries where id = p_entry_id for update;
  if not found or v_entry.dealer_id is distinct from v_dealer_id then
    raise exception 'Asiento no encontrado o concesionario modificado.' using errcode = '22023';
  end if;

  if auth.role() <> 'service_role' and (
    not public.has_role(array['owner', 'admin', 'manager', 'finance'])
    or v_entry.dealer_id is distinct from public.current_dealer_id()
  ) then
    raise exception 'No tienes permisos para contabilizar este asiento.' using errcode = '42501';
  end if;
  if v_entry.status <> 'draft' then
    raise exception 'Solo un asiento en borrador se puede contabilizar.' using errcode = '23514';
  end if;

  select count(*), coalesce(sum(debit), 0), coalesce(sum(credit), 0),
    coalesce(sum(base_debit), 0), coalesce(sum(base_credit), 0)
  into v_line_count, v_debit, v_credit, v_base_debit, v_base_credit
  from public.journal_lines
  where entry_id = p_entry_id and dealer_id = v_dealer_id;
  if v_line_count < 2
    or (coalesce(v_entry.source_type, '') <> 'opening_import' and v_debit <> v_credit)
    or v_debit <= 0 or v_base_debit <> v_base_credit or v_base_debit <= 0
  then
    raise exception 'El asiento debe estar balanceado y tener importes positivos.' using errcode = '23514';
  end if;

  update public.journal_entries
  set status = 'posted', posted_at = now(), posted_by = auth.uid()
  where id = p_entry_id and dealer_id = v_dealer_id;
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
  v_dealer_id uuid;
  v_original public.journal_entries%rowtype;
  v_reversal_id uuid;
begin
  select dealer_id into v_dealer_id from public.journal_entries where id = p_entry_id;
  if not found then raise exception 'Asiento no encontrado.' using errcode = '22023'; end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );
  select * into v_original from public.journal_entries where id = p_entry_id for update;
  if not found or v_original.dealer_id is distinct from v_dealer_id then
    raise exception 'Asiento no encontrado o concesionario modificado.' using errcode = '22023';
  end if;
  if auth.role() <> 'service_role' and (
    not public.has_role(array['owner', 'admin', 'manager', 'finance'])
    or v_original.dealer_id is distinct from public.current_dealer_id()
  ) then
    raise exception 'No tienes permisos para reversar este asiento.' using errcode = '42501';
  end if;
  if coalesce(auth.role(), '') <> 'service_role'
    and v_original.source_type in ('manual_transaction', 'transaction_transfer')
  then
    raise exception 'El asiento de un movimiento de Finanzas solo se reversa al anular su movimiento.'
      using errcode = '42501';
  end if;
  if v_original.status <> 'posted' then
    raise exception 'Solo un asiento contabilizado y no reversado se puede reversar.' using errcode = '23514';
  end if;
  if p_date is null or coalesce(btrim(p_reason), '') = '' then
    raise exception 'La fecha y el motivo del reverso son obligatorios.' using errcode = '22023';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, reason, source_type, source_id,
    reversal_of, created_by, sale_order_id, invoice_id, vehicle_id, customer_id
  ) values (
    v_dealer_id, p_date, 'Reverso: ' || v_original.description,
    nullif(btrim(p_reason), ''), v_original.source_type, v_original.source_id,
    p_entry_id, auth.uid(), v_original.sale_order_id, v_original.invoice_id,
    v_original.vehicle_id, v_original.customer_id
  ) returning id into v_reversal_id;

  insert into public.journal_lines (
    dealer_id, entry_id, account_id, debit, credit, currency,
    base_debit, base_credit, exchange_rate, memo
  )
  select dealer_id, v_reversal_id, account_id, credit, debit, currency,
    base_credit, base_debit, exchange_rate, memo
  from public.journal_lines
  where entry_id = p_entry_id and dealer_id = v_dealer_id;

  update public.journal_entries
  set status = 'posted', posted_at = now(), posted_by = auth.uid()
  where id = v_reversal_id and dealer_id = v_dealer_id;
  update public.journal_entries
  set status = 'reversed'
  where id = p_entry_id and dealer_id = v_dealer_id;
  return v_reversal_id;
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
  v_dealer_id uuid;
  v_entry public.journal_entries%rowtype;
  v_date date;
begin
  select dealer_id into v_dealer_id from public.journal_entries where id = p_entry_id;
  if not found then raise exception 'Asiento no encontrado.' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );
  select * into v_entry from public.journal_entries where id = p_entry_id for update;
  if not found or v_entry.dealer_id is distinct from v_dealer_id then
    raise exception 'Asiento no encontrado o concesionario modificado.' using errcode = '22023';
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
    where p.dealer_id = v_dealer_id and p.status = 'open'
      and p.starts_on <= v_date and p.ends_on >= v_date
  ) then
    raise exception 'No hay un período abierto para la fecha del asiento.' using errcode = '23514';
  end if;

  update public.journal_entries
  set entry_date = v_date,
      description = btrim(p_entry->>'description'),
      reason = nullif(btrim(p_entry->>'reason'), ''),
      document_number = nullif(btrim(p_entry->>'document_number'), '')
  where id = p_entry_id and dealer_id = v_dealer_id;
  delete from public.journal_lines where entry_id = p_entry_id and dealer_id = v_dealer_id;
  insert into public.journal_lines (
    dealer_id, entry_id, account_id, debit, credit, currency,
    base_debit, base_credit, exchange_rate, memo
  )
  select v_dealer_id, p_entry_id, (l->>'account_id')::uuid,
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
  v_dealer_id uuid;
  v_entry public.journal_entries%rowtype;
begin
  select dealer_id into v_dealer_id from public.journal_entries where id = p_entry_id;
  if not found then raise exception 'Asiento no encontrado.' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );
  select * into v_entry from public.journal_entries where id = p_entry_id for update;
  if not found or v_entry.dealer_id is distinct from v_dealer_id then
    raise exception 'Asiento no encontrado o concesionario modificado.' using errcode = '22023';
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
  delete from public.journal_entries where id = p_entry_id and dealer_id = v_dealer_id;
  return p_entry_id;
end;
$function$;

create or replace function public.close_accounting_period(p_period_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_dealer_id uuid;
  v_period public.accounting_periods%rowtype;
  v_import_id uuid;
  v_role text;
  v_auxiliary numeric;
  v_control numeric;
begin
  select dealer_id into v_dealer_id from public.accounting_periods where id = p_period_id;
  if not found then raise exception 'Período no encontrado.' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );
  select * into v_period from public.accounting_periods where id = p_period_id for update;
  if not found or v_period.dealer_id is distinct from v_dealer_id then
    raise exception 'Período no encontrado o concesionario modificado.' using errcode = '22023';
  end if;
  if auth.role() <> 'service_role' and (
    not public.has_role(array['owner', 'admin', 'manager', 'finance'])
    or v_period.dealer_id is distinct from public.current_dealer_id()
  ) then
    raise exception 'No tienes permisos para cerrar períodos.' using errcode = '42501';
  end if;
  if v_period.status <> 'open' then
    raise exception 'Solo un período abierto se puede cerrar.' using errcode = '23514';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'El motivo de cierre es obligatorio.' using errcode = '22023';
  end if;
  if not public.has_active_accounting_profile(v_period.dealer_id) then
    raise exception 'El dealer no tiene perfil contable activo.' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.journal_entries e
    where e.dealer_id = v_period.dealer_id
      and e.entry_date <= v_period.ends_on
      and e.status = 'draft'
  ) then
    raise exception 'Hay asientos en borrador hasta la fecha de corte; contabilízalos o cancélalos antes de cerrar.'
      using errcode = '23514';
  end if;
  if exists (
    select 1 from public.accounting_event_outbox e
    where e.dealer_id = v_period.dealer_id
      and e.entry_date <= v_period.ends_on
      and e.status <> 'processed'
  ) then
    raise exception 'Hay eventos contables pendientes o fallidos hasta la fecha de corte.' using errcode = '23514';
  end if;
  select i.id into v_import_id
  from public.accounting_auxiliary_imports i
  where i.dealer_id = v_period.dealer_id
    and i.period_id = v_period.id
    and i.cut_date = v_period.ends_on
  order by i.version desc
  limit 1
  for update;
  if not found then
    raise exception 'Falta importar los auxiliares al corte exacto del período.' using errcode = '23514';
  end if;
  if exists (
    select 1
    from public.accounting_posting_rules r
    join public.accounting_accounts a on a.dealer_id = r.dealer_id and a.id = r.account_id
    where r.dealer_id = v_period.dealer_id
      and r.role in ('accounts_receivable', 'accounts_payable', 'cash', 'bank', 'inventory')
      and (
        not a.is_active or not a.is_postable
        or a.type <> case when r.role = 'accounts_payable'
          then 'liability'::public.accounting_account_type
          else 'asset'::public.accounting_account_type end
      )
  ) then
    raise exception 'Una cuenta de control está inactiva, no es imputable o tiene tipo incompatible.' using errcode = '23514';
  end if;
  if exists (
    select r.account_id
    from public.accounting_posting_rules r
    where r.dealer_id = v_period.dealer_id
      and r.role in ('accounts_receivable', 'accounts_payable', 'cash', 'bank', 'inventory')
    group by r.account_id
    having count(distinct r.role) > 1
  ) then
    raise exception 'Una cuenta de control no puede representar varios auxiliares.' using errcode = '23514';
  end if;
  foreach v_role in array array['accounts_receivable', 'accounts_payable', 'cash', 'bank', 'inventory'] loop
    if not exists (
      select 1 from public.accounting_posting_rules r
      where r.dealer_id = v_period.dealer_id and r.role = v_role
    ) then
      raise exception 'Falta asignar una cuenta de control para el rol %.', v_role using errcode = '23514';
    end if;
    select coalesce(sum(l.base_amount), 0) into v_auxiliary
    from public.accounting_auxiliary_import_lines l
    where l.dealer_id = v_period.dealer_id and l.import_id = v_import_id and l.role = v_role;
    select coalesce(sum(l.base_debit - l.base_credit), 0) into v_control
    from public.journal_lines l
    join public.journal_entries e on e.dealer_id = l.dealer_id and e.id = l.entry_id
    where l.dealer_id = v_period.dealer_id
      and e.entry_date <= v_period.ends_on
      and e.status in ('posted', 'reversed')
      and l.account_id in (
        select distinct r.account_id from public.accounting_posting_rules r
        where r.dealer_id = v_period.dealer_id and r.role = v_role
      );
    if v_role = 'accounts_payable' then v_control := -v_control; end if;
    if round(v_control, 2) <> round(v_auxiliary, 2) then
      raise exception 'Conciliación fallida para %: auxiliar %, control % (tolerancia 0).',
        v_role, v_auxiliary, v_control using errcode = '23514';
    end if;
  end loop;
  update public.accounting_periods
  set status = 'closed', closed_at = now(), closed_by = auth.uid(), close_reason = btrim(p_reason)
  where id = p_period_id and dealer_id = v_dealer_id;
  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (v_dealer_id, auth.uid(), 'update', 'accounting_period', p_period_id::text,
    jsonb_build_object('event', 'close', 'reason', btrim(p_reason), 'auxiliary_import_id', v_import_id));
end;
$function$;

create or replace function public.reopen_accounting_period(p_period_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_dealer_id uuid;
  v_period public.accounting_periods%rowtype;
begin
  select dealer_id into v_dealer_id from public.accounting_periods where id = p_period_id;
  if not found then raise exception 'Período no encontrado.' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );
  select * into v_period from public.accounting_periods where id = p_period_id for update;
  if not found or v_period.dealer_id is distinct from v_dealer_id then
    raise exception 'Período no encontrado o concesionario modificado.' using errcode = '22023';
  end if;
  if auth.role() <> 'service_role' and (
    not public.has_role(array['owner', 'admin', 'manager', 'finance'])
    or v_period.dealer_id is distinct from public.current_dealer_id()
  ) then
    raise exception 'No tienes permisos para reabrir períodos.' using errcode = '42501';
  end if;
  if v_period.status <> 'closed' then
    raise exception 'Solo un período cerrado se puede reabrir.' using errcode = '23514';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'El motivo de reapertura es obligatorio.' using errcode = '22023';
  end if;
  update public.accounting_periods
  set status = 'open', closed_at = null, closed_by = null, reopen_reason = btrim(p_reason)
  where id = p_period_id and dealer_id = v_dealer_id;
  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (v_dealer_id, auth.uid(), 'update', 'accounting_period', p_period_id::text,
    jsonb_build_object('event', 'reopen', 'reason', btrim(p_reason)));
end;
$function$;

create or replace function public.preview_accounting_year_close(p_dealer_id uuid, p_fiscal_year integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_account_id uuid;
  v_preview jsonb;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servicio interno puede previsualizar el cierre anual.' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );
  select s.default_result_account_id into v_account_id
  from public.dealer_accounting_settings s where s.dealer_id = p_dealer_id;
  if v_account_id is null or not exists (
    select 1 from public.accounting_accounts a
    where a.id = v_account_id and a.dealer_id = p_dealer_id
      and a.type = 'equity' and a.is_active and a.is_postable
      and not exists (
        select 1 from public.accounting_accounts child
        where child.dealer_id = a.dealer_id and child.parent_id = a.id
      )
  ) then
    return jsonb_build_object('fiscal_year', p_fiscal_year, 'can_close', false,
      'blocking_reasons', jsonb_build_array('Configura una cuenta de resultado operativa, activa, imputable y sin cuentas hijas.'));
  end if;

  v_preview := public.preview_accounting_year_close_with_account(p_dealer_id, p_fiscal_year, v_account_id);
  return v_preview || jsonb_build_object('result_account_id', v_account_id);
end;
$function$;

create or replace function public.close_accounting_year(
  p_dealer_id uuid,
  p_year integer,
  p_expected_result_account_id uuid,
  p_reason text,
  p_actor_id uuid default null,
  p_close_open_periods boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_account_id uuid;
  v_bounds record;
  v_source_id uuid;
  v_existing uuid;
  v_entry_id uuid;
  v_period_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servicio interno puede ejecutar el cierre anual.' using errcode = '42501';
  end if;
  if p_year < 2000 or p_year > 9999 then
    raise exception 'Año contable inválido.' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':year:' || p_year::text, 0)
  );
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'El motivo del cierre anual es obligatorio.' using errcode = '22023';
  end if;

  select s.default_result_account_id into v_account_id
  from public.dealer_accounting_settings s where s.dealer_id = p_dealer_id;
  if v_account_id is null or not exists (
      select 1 from public.accounting_accounts a
      where a.id = v_account_id and a.dealer_id = p_dealer_id
        and a.type = 'equity' and a.is_active and a.is_postable
        and not exists (
          select 1 from public.accounting_accounts child
          where child.dealer_id = a.dealer_id and child.parent_id = a.id
        )
    )
  then
    raise exception 'Configura una cuenta de resultado operativa, activa, imputable y sin cuentas hijas.'
      using errcode = '23514';
  end if;
  if p_expected_result_account_id is distinct from v_account_id then
    raise exception 'La cuenta de resultado cambió; regenera la vista previa.'
      using errcode = '40001';
  end if;

  select * into v_bounds from public.compute_fiscal_year_bounds(p_dealer_id, p_year);

  v_source_id := ('00000000-0000-0000-0000-' || pg_catalog.lpad(p_year::text, 12, '0'))::uuid;
  select id into v_existing from public.journal_entries
  where dealer_id = p_dealer_id and source_type = 'year_close' and source_id = v_source_id
    and reversal_of is null and status <> 'reversed';
  if v_existing is not null then
    return v_existing;
  end if;

  insert into private.accounting_year_close_capabilities (
    backend_pid, transaction_id, dealer_id, fiscal_year, entry_date, source_id
  ) values (
    pg_catalog.pg_backend_pid(), pg_catalog.txid_current(), p_dealer_id,
    p_year, v_bounds.ends_on, v_source_id
  );
  v_entry_id := public.close_accounting_year_with_account(
    p_dealer_id, p_year, v_account_id, p_reason, p_actor_id, false
  );
  delete from private.accounting_year_close_capabilities
  where backend_pid = pg_catalog.pg_backend_pid()
    and transaction_id = pg_catalog.txid_current()
    and dealer_id = p_dealer_id and fiscal_year = p_year;
  if coalesce(p_close_open_periods, false) then
    for v_period_id in
      select id from public.accounting_periods
      where dealer_id = p_dealer_id and status = 'open' and not is_adjustment
        and starts_on <= v_bounds.ends_on and ends_on >= v_bounds.starts_on
      order by starts_on, id
    loop
      perform public.close_accounting_period(v_period_id, p_reason);
    end loop;
  end if;
  return v_entry_id;
end;
$function$;

revoke all on function public.post_journal_entry(uuid) from public, anon;
grant execute on function public.post_journal_entry(uuid) to authenticated, service_role;
revoke all on function public.reverse_journal_entry(uuid, date, text) from public, anon;
grant execute on function public.reverse_journal_entry(uuid, date, text) to authenticated, service_role;
revoke all on function public.update_journal_entry_draft(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.update_journal_entry_draft(uuid, jsonb, jsonb) to authenticated, service_role;
revoke all on function public.delete_journal_entry_draft(uuid) from public, anon, authenticated;
grant execute on function public.delete_journal_entry_draft(uuid) to authenticated, service_role;
revoke all on function public.close_accounting_period(uuid, text) from public, anon;
grant execute on function public.close_accounting_period(uuid, text) to authenticated, service_role;
revoke all on function public.reopen_accounting_period(uuid, text) from public, anon;
grant execute on function public.reopen_accounting_period(uuid, text) to authenticated, service_role;
revoke all on function public.preview_accounting_year_close(uuid, integer) from public, anon, authenticated;
grant execute on function public.preview_accounting_year_close(uuid, integer) to service_role;
revoke all on function public.close_accounting_year(uuid, integer, uuid, text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.close_accounting_year(uuid, integer, uuid, text, uuid, boolean) to service_role;
