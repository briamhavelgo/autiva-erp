-- Card #42: Períodos contables (12 meses del año fiscal, período de ajuste),
-- reimportación de apertura tras reverso, y cierre anual en moneda base (DOP) con vista previa.

alter table public.accounting_periods
  add column if not exists is_adjustment boolean not null default false,
  add column if not exists scheduled_open_on date,
  add column if not exists scheduled_close_on date;

alter table public.accounting_periods
  drop constraint if exists accounting_periods_schedule_check;

alter table public.accounting_periods
  add constraint accounting_periods_schedule_check
  check (scheduled_close_on is null or scheduled_open_on is null or scheduled_close_on >= scheduled_open_on);

alter table public.dealer_accounting_profiles
  add column if not exists default_result_account_id uuid references public.accounting_accounts(id) on delete set null;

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
      and p.is_adjustment = new.is_adjustment
      and daterange(p.starts_on, p.ends_on, '[]') && daterange(new.starts_on, new.ends_on, '[]')
  ) then
    raise exception 'Los períodos contables no pueden solaparse.' using errcode = '23P01';
  end if;
  return new;
end;
$function$;

drop trigger if exists accounting_periods_overlap on public.accounting_periods;
create trigger accounting_periods_overlap
before insert or update of starts_on, ends_on, is_adjustment on public.accounting_periods
for each row execute function public.guard_accounting_period_overlap();

-- Permitir reimportar apertura y re-cerrar año fiscal cuando el asiento anterior fue reversado.
drop index if exists public.journal_entries_single_opening_per_dealer;
create unique index journal_entries_single_opening_per_dealer
  on public.journal_entries (dealer_id)
  where source_type in ('opening', 'opening_import')
    and reversal_of is null
    and status <> 'reversed';

drop index if exists public.journal_entries_source_unique;
create unique index journal_entries_source_unique
  on public.journal_entries (dealer_id, source_type, source_id)
  where source_id is not null
    and reversal_of is null
    and status <> 'reversed';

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
  where dealer_id = p_dealer_id
    and source_type = 'opening_import'
    and source_id = v_source_id
    and reversal_of is null
    and status <> 'reversed';
  if v_existing is not null then
    return v_existing;
  end if;

  if exists (
    select 1 from public.journal_entries
    where dealer_id = p_dealer_id
      and source_type in ('opening', 'opening_import')
      and reversal_of is null
      and status <> 'reversed'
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
    v_base_debit := v_base_debit + round(v_line.debit * v_rate, 2);
    v_base_credit := v_base_credit + round(v_line.credit * v_rate, 2);
  end loop;

  if round(v_base_debit, 2) <> round(v_base_credit, 2) then
    raise exception 'La apertura no está balanceada en moneda base.' using errcode = '23514';
  end if;

  perform public.post_journal_entry(v_entry_id);
  return v_entry_id;
end;
$function$;

revoke all on function public.import_accounting_opening(uuid, uuid, date, jsonb, text) from public, anon, authenticated;
grant execute on function public.import_accounting_opening(uuid, uuid, date, jsonb, text) to service_role;

create or replace function public.compute_fiscal_year_bounds(
  p_dealer_id uuid,
  p_fiscal_year integer
)
returns table (starts_on date, ends_on date, start_month smallint)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_start_month smallint;
  v_starts_on date;
begin
  if p_fiscal_year < 2000 or p_fiscal_year > 9999 then
    raise exception 'Año contable inválido.' using errcode = '22023';
  end if;

  select coalesce(p.fiscal_year_start_month, 1)
  into v_start_month
  from public.dealer_accounting_profiles p
  where p.dealer_id = p_dealer_id
    and p.status = 'active'
  order by p.version desc
  limit 1;

  v_start_month := coalesce(v_start_month, 1);
  v_starts_on := make_date(p_fiscal_year, v_start_month::integer, 1);

  return query
  select
    v_starts_on,
    (v_starts_on + interval '1 year' - interval '1 day')::date,
    v_start_month;
end;
$function$;

revoke all on function public.compute_fiscal_year_bounds(uuid, integer) from public, anon, authenticated;
grant execute on function public.compute_fiscal_year_bounds(uuid, integer) to service_role;

create or replace function public.generate_fiscal_year_periods(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_fiscal_year integer,
  p_include_adjustment boolean default false
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_bounds record;
  v_month integer;
  v_start date;
  v_end date;
  v_created integer := 0;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servicio interno puede generar períodos contables.' using errcode = '42501';
  end if;
  if p_dealer_id is null then
    raise exception 'Concesionario requerido.' using errcode = '22023';
  end if;

  select * into v_bounds from public.compute_fiscal_year_bounds(p_dealer_id, p_fiscal_year);

  for v_month in 0..11 loop
    v_start := (v_bounds.starts_on + make_interval(months => v_month))::date;
    v_end := (v_start + interval '1 month' - interval '1 day')::date;

    if not exists (
      select 1
      from public.accounting_periods p
      where p.dealer_id = p_dealer_id
        and p.is_adjustment = false
        and p.starts_on = v_start
        and p.ends_on = v_end
    ) then
      insert into public.accounting_periods (
        dealer_id, name, starts_on, ends_on, status, is_adjustment
      ) values (
        p_dealer_id, to_char(v_start, 'YYYY-MM'), v_start, v_end, 'open', false
      );
      v_created := v_created + 1;
    end if;
  end loop;

  if coalesce(p_include_adjustment, false) then
    if not exists (
      select 1
      from public.accounting_periods p
      where p.dealer_id = p_dealer_id
        and p.is_adjustment = true
        and p.starts_on = v_bounds.ends_on
        and p.ends_on = v_bounds.ends_on
    ) then
      insert into public.accounting_periods (
        dealer_id, name, starts_on, ends_on, status, is_adjustment
      ) values (
        p_dealer_id, 'Ajuste ' || p_fiscal_year, v_bounds.ends_on, v_bounds.ends_on, 'open', true
      );
      v_created := v_created + 1;
    end if;
  end if;

  if v_created > 0 then
    insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
    values (
      p_dealer_id,
      p_actor_id,
      'create',
      'accounting_period',
      p_fiscal_year::text,
      jsonb_build_object(
        'fiscal_year', p_fiscal_year,
        'created_count', v_created,
        'include_adjustment', coalesce(p_include_adjustment, false),
        'starts_on', v_bounds.starts_on,
        'ends_on', v_bounds.ends_on
      )
    );
  end if;

  return v_created;
end;
$function$;

revoke all on function public.generate_fiscal_year_periods(uuid, uuid, integer, boolean) from public, anon, authenticated;
grant execute on function public.generate_fiscal_year_periods(uuid, uuid, integer, boolean) to service_role;

create or replace function public.preview_accounting_year_close(
  p_dealer_id uuid,
  p_fiscal_year integer,
  p_result_account_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_bounds record;
  v_source_id uuid;
  v_existing uuid;
  v_draft_count integer := 0;
  v_pending_outbox integer := 0;
  v_open_periods integer := 0;
  v_has_open_closing_period boolean := false;
  v_income numeric := 0;
  v_expense numeric := 0;
  v_net numeric := 0;
  v_lines jsonb := '[]'::jsonb;
  v_reasons text[] := array[]::text[];
  v_result_account record;
  v_acc record;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servicio interno puede previsualizar el cierre anual.' using errcode = '42501';
  end if;

  select * into v_bounds from public.compute_fiscal_year_bounds(p_dealer_id, p_fiscal_year);
  v_source_id := ('00000000-0000-0000-0000-' || lpad(p_fiscal_year::text, 12, '0'))::uuid;

  select id into v_existing
  from public.journal_entries
  where dealer_id = p_dealer_id
    and source_type = 'year_close'
    and source_id = v_source_id
    and reversal_of is null
    and status <> 'reversed';

  select id, code, name, type, is_active, is_postable
  into v_result_account
  from public.accounting_accounts
  where id = p_result_account_id and dealer_id = p_dealer_id;

  if not found or v_result_account.type <> 'equity' or not v_result_account.is_active or not v_result_account.is_postable then
    v_reasons := array_append(v_reasons, 'La cuenta de resultado debe ser patrimonio activa e imputable.');
  end if;

  select count(*) into v_open_periods
  from public.accounting_periods
  where dealer_id = p_dealer_id
    and status = 'open'
    and starts_on <= v_bounds.ends_on
    and ends_on >= v_bounds.starts_on;

  select exists (
    select 1
    from public.accounting_periods
    where dealer_id = p_dealer_id
      and status = 'open'
      and v_bounds.ends_on between starts_on and ends_on
  ) into v_has_open_closing_period;

  if not v_has_open_closing_period then
    v_reasons := array_append(v_reasons, 'Debe existir un período abierto (regular o de ajuste) que cubra ' || v_bounds.ends_on::text || '.');
  end if;

  select count(*) into v_draft_count
  from public.journal_entries
  where dealer_id = p_dealer_id
    and status = 'draft'
    and entry_date between v_bounds.starts_on and v_bounds.ends_on;
  if v_draft_count > 0 then
    v_reasons := array_append(v_reasons, 'Hay ' || v_draft_count || ' asiento(s) en borrador dentro del año fiscal.');
  end if;

  select count(*) into v_pending_outbox
  from public.accounting_event_outbox
  where dealer_id = p_dealer_id
    and status <> 'processed'
    and entry_date between v_bounds.starts_on and v_bounds.ends_on;
  if v_pending_outbox > 0 then
    v_reasons := array_append(v_reasons, 'Hay ' || v_pending_outbox || ' evento(s) contables pendientes o fallidos dentro del año fiscal.');
  end if;

  if v_existing is not null then
    v_reasons := array_append(v_reasons, 'El año fiscal ya tiene un cierre anual activo.');
  end if;

  for v_acc in
    select
      a.id,
      a.code,
      a.name,
      a.type,
      round(sum(l.base_debit - l.base_credit), 2) as net
    from public.journal_lines l
    join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
    join public.accounting_accounts a on a.id = l.account_id and a.dealer_id = l.dealer_id
    where l.dealer_id = p_dealer_id
      and e.status in ('posted', 'reversed')
      and e.entry_date between v_bounds.starts_on and v_bounds.ends_on
      and a.type in ('income', 'expense')
    group by a.id, a.code, a.name, a.type
    having round(sum(l.base_debit - l.base_credit), 2) <> 0
    order by a.code
  loop
    if v_acc.type = 'income' then
      v_income := v_income + (-v_acc.net);
    else
      v_expense := v_expense + v_acc.net;
    end if;

    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'account_id', v_acc.id,
      'code', v_acc.code,
      'name', v_acc.name,
      'debit', case when v_acc.net < 0 then round(-v_acc.net, 2) else 0 end,
      'credit', case when v_acc.net > 0 then round(v_acc.net, 2) else 0 end,
      'memo', 'Cierre anual ' || p_fiscal_year
    ));
  end loop;

  v_net := round(v_income - v_expense, 2);
  if v_income = 0 and v_expense = 0 then
    v_reasons := array_append(v_reasons, 'El año fiscal no tiene resultados para cerrar.');
  elsif v_net <> 0 and v_result_account.id is not null then
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'account_id', v_result_account.id,
      'code', v_result_account.code,
      'name', v_result_account.name,
      'debit', case when v_net < 0 then round(-v_net, 2) else 0 end,
      'credit', case when v_net > 0 then round(v_net, 2) else 0 end,
      'memo', 'Resultado del ejercicio ' || p_fiscal_year
    ));
  end if;

  return jsonb_build_object(
    'fiscal_year', p_fiscal_year,
    'starts_on', v_bounds.starts_on,
    'ends_on', v_bounds.ends_on,
    'start_month', v_bounds.start_month,
    'total_income', round(v_income, 2),
    'total_expense', round(v_expense, 2),
    'net_income', v_net,
    'draft_count', v_draft_count,
    'pending_outbox_count', v_pending_outbox,
    'open_periods_count', v_open_periods,
    'has_open_closing_period', v_has_open_closing_period,
    'existing_close_entry_id', v_existing,
    'can_close', coalesce(array_length(v_reasons, 1), 0) = 0,
    'blocking_reasons', to_jsonb(v_reasons),
    'lines', v_lines
  );
end;
$function$;

revoke all on function public.preview_accounting_year_close(uuid, integer, uuid) from public, anon, authenticated;
grant execute on function public.preview_accounting_year_close(uuid, integer, uuid) to service_role;

drop function if exists public.close_accounting_year(uuid, integer, uuid, text);

create or replace function public.close_accounting_year(
  p_dealer_id uuid,
  p_year integer,
  p_result_account_id uuid,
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
  v_bounds record;
  v_source_id uuid;
  v_existing uuid;
  v_entry_id uuid;
  v_income numeric := 0;
  v_expense numeric := 0;
  v_net numeric := 0;
  v_account record;
  v_period record;
  v_debit numeric := 0;
  v_credit numeric := 0;
  v_actor uuid := coalesce(p_actor_id, auth.uid());
begin
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));
  if p_year < 2000 or p_year > 9999 then
    raise exception 'Año contable inválido.' using errcode = '22023';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'El motivo del cierre anual es obligatorio.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.accounting_accounts
    where id = p_result_account_id and dealer_id = p_dealer_id
      and type = 'equity' and is_active and is_postable
  ) then
    raise exception 'La cuenta de resultado debe ser patrimonio activa e imputable.' using errcode = '23514';
  end if;

  select * into v_bounds from public.compute_fiscal_year_bounds(p_dealer_id, p_year);

  v_source_id := ('00000000-0000-0000-0000-' || lpad(p_year::text, 12, '0'))::uuid;
  select id into v_existing from public.journal_entries
  where dealer_id = p_dealer_id
    and source_type = 'year_close'
    and source_id = v_source_id
    and reversal_of is null
    and status <> 'reversed';
  if v_existing is not null then
    return v_existing;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':year:' || p_year::text, 0));

  if not exists (
    select 1 from public.accounting_periods
    where dealer_id = p_dealer_id and status = 'open'
      and v_bounds.ends_on between starts_on and ends_on
  ) then
    raise exception 'No hay períodos abiertos para el cierre anual.' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.journal_entries
    where dealer_id = p_dealer_id and status = 'draft'
      and entry_date between v_bounds.starts_on and v_bounds.ends_on
  ) then
    raise exception 'El cierre anual requiere resolver los asientos en borrador.' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.accounting_event_outbox
    where dealer_id = p_dealer_id and status <> 'processed'
      and entry_date between v_bounds.starts_on and v_bounds.ends_on
  ) then
    raise exception 'El cierre anual requiere resolver los eventos contables pendientes.' using errcode = '23514';
  end if;

  select
    coalesce(sum(case when a.type = 'income' then -x.net else 0 end), 0),
    coalesce(sum(case when a.type = 'expense' then x.net else 0 end), 0)
  into v_income, v_expense
  from (
    select l.account_id, round(sum(l.base_debit - l.base_credit), 2) as net
    from public.journal_lines l
    join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
    join public.accounting_accounts a on a.id = l.account_id and a.dealer_id = l.dealer_id
    where l.dealer_id = p_dealer_id
      and e.status in ('posted', 'reversed')
      and e.entry_date between v_bounds.starts_on and v_bounds.ends_on
      and a.type in ('income', 'expense')
    group by l.account_id
  ) x
  join public.accounting_accounts a on a.id = x.account_id and a.dealer_id = p_dealer_id;

  v_net := round(v_income - v_expense, 2);
  if v_income = 0 and v_expense = 0 then
    raise exception 'El año no tiene resultados para cerrar.' using errcode = '23514';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, reason, source_type, source_id, created_by
  ) values (
    p_dealer_id, v_bounds.ends_on, 'Cierre anual ' || p_year, btrim(p_reason),
    'year_close', v_source_id, v_actor
  ) returning id into v_entry_id;

  for v_account in
    select a.id, a.type, round(sum(l.base_debit - l.base_credit), 2) as net
    from public.journal_lines l
    join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
    join public.accounting_accounts a on a.id = l.account_id and a.dealer_id = l.dealer_id
    where l.dealer_id = p_dealer_id
      and e.status in ('posted', 'reversed')
      and e.entry_date between v_bounds.starts_on and v_bounds.ends_on
      and a.type in ('income', 'expense')
    group by a.id, a.type
    having round(sum(l.base_debit - l.base_credit), 2) <> 0
  loop
    if v_account.net < 0 then
      insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, memo)
      values (p_dealer_id, v_entry_id, v_account.id, round(-v_account.net, 2), 0, 'DOP', round(-v_account.net, 2), 0, 'Cierre anual');
      v_debit := v_debit + round(-v_account.net, 2);
    else
      insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, memo)
      values (p_dealer_id, v_entry_id, v_account.id, 0, round(v_account.net, 2), 'DOP', 0, round(v_account.net, 2), 'Cierre anual');
      v_credit := v_credit + round(v_account.net, 2);
    end if;
  end loop;

  if v_net > 0 then
    insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, memo)
    values (p_dealer_id, v_entry_id, p_result_account_id, 0, v_net, 'DOP', 0, v_net, 'Resultado del ejercicio');
    v_credit := v_credit + v_net;
  elsif v_net < 0 then
    insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, memo)
    values (p_dealer_id, v_entry_id, p_result_account_id, -v_net, 0, 'DOP', -v_net, 0, 'Resultado del ejercicio');
    v_debit := v_debit + (-v_net);
  end if;

  if round(v_debit, 2) <> round(v_credit, 2) then
    raise exception 'El cierre anual no está balanceado.' using errcode = '23514';
  end if;

  perform public.post_journal_entry(v_entry_id);

  if coalesce(p_close_open_periods, false) then
    for v_period in
      select id from public.accounting_periods
      where dealer_id = p_dealer_id and status = 'open'
        and starts_on <= v_bounds.ends_on
        and ends_on >= v_bounds.starts_on
      order by starts_on, is_adjustment
    loop
      perform public.close_accounting_period(v_period.id, p_reason);
    end loop;
  end if;

  return v_entry_id;
end;
$function$;

revoke all on function public.close_accounting_year(uuid, integer, uuid, text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.close_accounting_year(uuid, integer, uuid, text, uuid, boolean) to service_role;
