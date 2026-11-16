-- Dealer-scoped, immutable auxiliary snapshots used for an exact period-close gate.

create table public.accounting_auxiliary_imports (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  period_id uuid not null,
  version integer not null default 1,
  cut_date date not null,
  idempotency_key text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (dealer_id, id),
  unique (dealer_id, period_id, version),
  unique (dealer_id, idempotency_key),
  foreign key (dealer_id, period_id)
    references public.accounting_periods (dealer_id, id) on delete restrict,
  constraint accounting_auxiliary_imports_key_check
    check (char_length(btrim(idempotency_key)) between 8 and 200),
  constraint accounting_auxiliary_imports_version_check check (version > 0)
);

create table public.accounting_auxiliary_import_lines (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null,
  import_id uuid not null,
  role text not null,
  reference text not null,
  amount numeric(18, 2) not null,
  currency public.currency not null,
  exchange_rate numeric(18, 6),
  base_amount numeric(18, 2) not null,
  created_at timestamptz not null default now(),
  foreign key (dealer_id, import_id)
    references public.accounting_auxiliary_imports (dealer_id, id) on delete restrict,
  constraint accounting_auxiliary_import_lines_role_check
    check (role in ('accounts_receivable', 'accounts_payable', 'cash', 'bank', 'inventory')),
  constraint accounting_auxiliary_import_lines_reference_check
    check (char_length(btrim(reference)) between 1 and 200),
  constraint accounting_auxiliary_import_lines_amount_check
    check (amount >= 0 and amount < 'Infinity'::numeric and base_amount >= 0 and base_amount < 'Infinity'::numeric),
  constraint accounting_auxiliary_import_lines_rate_check
    check (
      (currency = 'DOP' and exchange_rate is null and base_amount = amount)
      or (currency = 'USD' and exchange_rate > 0 and exchange_rate < 'Infinity'::numeric
          and base_amount = round(amount * exchange_rate, 2))
    )
);

create unique index accounting_auxiliary_import_lines_reference_idx
  on public.accounting_auxiliary_import_lines (dealer_id, import_id, role, lower(reference));
create index accounting_auxiliary_import_lines_role_idx
  on public.accounting_auxiliary_import_lines (dealer_id, import_id, role);

alter table public.accounting_auxiliary_imports enable row level security;
alter table public.accounting_auxiliary_import_lines enable row level security;
revoke all on public.accounting_auxiliary_imports, public.accounting_auxiliary_import_lines
  from public, anon, authenticated;
grant select on public.accounting_auxiliary_imports, public.accounting_auxiliary_import_lines to authenticated;
grant all on public.accounting_auxiliary_imports, public.accounting_auxiliary_import_lines to service_role;

create policy accounting_auxiliary_imports_select on public.accounting_auxiliary_imports
  for select to authenticated using (dealer_id = public.current_dealer_id() or public.is_superadmin());
create policy accounting_auxiliary_import_lines_select on public.accounting_auxiliary_import_lines
  for select to authenticated using (dealer_id = public.current_dealer_id() or public.is_superadmin());

create or replace function public.import_accounting_auxiliaries(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_period_id uuid,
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
  v_period public.accounting_periods%rowtype;
  v_import_id uuid;
  v_existing_period_id uuid;
  v_version integer;
  v_line record;
  v_role_count integer;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servidor puede importar auxiliares contables.' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_period_id is null or p_cut_date is null then
    raise exception 'Dealer, período y fecha de corte son obligatorios.' using errcode = '22023';
  end if;
  if p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 8 and 200 then
    raise exception 'La clave de idempotencia debe tener entre 8 y 200 caracteres.' using errcode = '22023';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) is distinct from 'array'
    or jsonb_array_length(p_lines) not between 5 and 10000
  then
    raise exception 'Los auxiliares deben incluir entre 5 y 10000 líneas.' using errcode = '22023';
  end if;

  select * into v_period
  from public.accounting_periods
  where dealer_id = p_dealer_id and id = p_period_id
  for update;
  if not found or v_period.status <> 'open' then
    raise exception 'El período no existe o no está abierto para este dealer.' using errcode = '23514';
  end if;
  if p_cut_date <> v_period.ends_on then
    raise exception 'La fecha de corte debe coincidir con el fin del período.' using errcode = '23514';
  end if;

  select id, period_id into v_import_id, v_existing_period_id
  from public.accounting_auxiliary_imports
  where dealer_id = p_dealer_id and idempotency_key = p_idempotency_key;
  if found then
    if v_existing_period_id = p_period_id then return v_import_id; end if;
    raise exception 'La clave de idempotencia ya se usó en otro período.' using errcode = '23505';
  end if;
  select coalesce(max(version), 0) + 1 into v_version
  from public.accounting_auxiliary_imports
  where dealer_id = p_dealer_id and period_id = p_period_id;

  if exists (
    select 1
    from jsonb_array_elements(p_lines) as line(value)
    where jsonb_typeof(line.value) is distinct from 'object'
      or jsonb_typeof(line.value->'role') is distinct from 'string'
      or jsonb_typeof(line.value->'reference') is distinct from 'string'
      or jsonb_typeof(line.value->'amount') is distinct from 'string'
      or jsonb_typeof(line.value->'currency') is distinct from 'string'
      or (line.value ? 'exchange_rate' and jsonb_typeof(line.value->'exchange_rate') not in ('string', 'null'))
  ) then
    raise exception 'Cada línea requiere rol, referencia, saldo y moneda válidos.' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_lines) as x(role text, reference text)
    group by lower(btrim(role)), lower(btrim(reference))
    having count(*) > 1
  ) then
    raise exception 'Hay referencias duplicadas dentro del mismo rol.' using errcode = '23505';
  end if;

  select count(distinct role) into v_role_count
  from jsonb_to_recordset(p_lines) as x(role text);
  if v_role_count <> 5 or exists (
    select 1
    from unnest(array['accounts_receivable', 'accounts_payable', 'cash', 'bank', 'inventory']) as required(role)
    where not exists (
      select 1 from jsonb_to_recordset(p_lines) as x(role text) where x.role = required.role
    )
  ) then
    raise exception 'La importación debe contener los cinco roles de auxiliar.' using errcode = '23514';
  end if;

  insert into public.accounting_auxiliary_imports
    (dealer_id, period_id, version, cut_date, idempotency_key, created_by)
  values (p_dealer_id, p_period_id, v_version, p_cut_date, p_idempotency_key, p_actor_id)
  returning id into v_import_id;

  for v_line in
    select * from jsonb_to_recordset(p_lines) as x(
      role text, reference text, amount numeric, currency text, exchange_rate numeric
    )
  loop
    if v_line.role not in ('accounts_receivable', 'accounts_payable', 'cash', 'bank', 'inventory')
      or coalesce(btrim(v_line.reference), '') = ''
      or char_length(btrim(v_line.reference)) > 200
      or v_line.amount is null or v_line.amount < 0 or v_line.amount >= 'Infinity'::numeric
      or v_line.currency not in ('DOP', 'USD')
    then
      raise exception 'Línea auxiliar inválida: rol, referencia, saldo o moneda.' using errcode = '22023';
    end if;
    if v_line.currency = 'DOP' and v_line.exchange_rate is not null then
      raise exception 'La tasa de cambio debe estar vacía para DOP.' using errcode = '22023';
    end if;
    if v_line.currency = 'USD' and (
      v_line.exchange_rate is null or v_line.exchange_rate <= 0
      or v_line.exchange_rate >= 'Infinity'::numeric
    ) then
      raise exception 'Cada saldo USD requiere una tasa positiva.' using errcode = '22023';
    end if;

    insert into public.accounting_auxiliary_import_lines (
      dealer_id, import_id, role, reference, amount, currency, exchange_rate, base_amount
    ) values (
      p_dealer_id, v_import_id, v_line.role, btrim(v_line.reference), v_line.amount,
      v_line.currency::public.currency, v_line.exchange_rate,
      round(v_line.amount * coalesce(v_line.exchange_rate, 1), 2)
    );
  end loop;

  return v_import_id;
end;
$function$;

revoke all on function public.import_accounting_auxiliaries(uuid, uuid, uuid, date, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.import_accounting_auxiliaries(uuid, uuid, uuid, date, jsonb, text)
  to service_role;

create or replace function public.close_accounting_period(
  p_period_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_period public.accounting_periods%rowtype;
  v_import_id uuid;
  v_role text;
  v_auxiliary numeric;
  v_control numeric;
begin
  select * into v_period
  from public.accounting_periods
  where id = p_period_id
  for update;
  if not found then
    raise exception 'Período no encontrado.' using errcode = '22023';
  end if;

  if auth.role() <> 'service_role' then
    if not public.has_role(array['owner', 'admin', 'manager', 'finance'])
      or v_period.dealer_id is distinct from public.current_dealer_id()
    then
      raise exception 'No tienes permisos para cerrar períodos.' using errcode = '42501';
    end if;
  end if;

  if v_period.status <> 'open' then
    raise exception 'Solo un período abierto se puede cerrar.' using errcode = '23514';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'El motivo de cierre es obligatorio.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_period.dealer_id::text || ':posting', 0));

  if not public.has_active_accounting_profile(v_period.dealer_id) then
    raise exception 'El dealer no tiene perfil contable activo.' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.journal_entries e
    where e.dealer_id = v_period.dealer_id
      and e.entry_date <= v_period.ends_on
      and e.status = 'draft'
  ) then
    raise exception 'Hay asientos en borrador hasta la fecha de corte; contabilízalos o cancélalos antes de cerrar.' using errcode = '23514';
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
    join public.accounting_accounts a
      on a.dealer_id = r.dealer_id and a.id = r.account_id
    where r.dealer_id = v_period.dealer_id
      and r.role in ('accounts_receivable', 'accounts_payable', 'cash', 'bank', 'inventory')
      and (
        not a.is_active or not a.is_postable
        or a.type <> case when r.role = 'accounts_payable' then 'liability'::public.accounting_account_type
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

    if v_role = 'accounts_payable' then
      v_control := -v_control;
    end if;
    if round(v_control, 2) <> round(v_auxiliary, 2) then
      raise exception 'Conciliación fallida para %: auxiliar %, control % (tolerancia 0).',
        v_role, v_auxiliary, v_control using errcode = '23514';
    end if;
  end loop;

  update public.accounting_periods
  set status = 'closed', closed_at = now(), closed_by = auth.uid(), close_reason = btrim(p_reason)
  where id = p_period_id;

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    v_period.dealer_id, auth.uid(), 'update', 'accounting_period', p_period_id::text,
    jsonb_build_object('event', 'close', 'reason', btrim(p_reason), 'auxiliary_import_id', v_import_id)
  );
end;
$function$;

revoke all on function public.close_accounting_period(uuid, text) from public, anon;
grant execute on function public.close_accounting_period(uuid, text) to authenticated, service_role;
