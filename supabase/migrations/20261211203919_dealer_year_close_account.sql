create table public.dealer_accounting_settings (
  dealer_id uuid primary key references public.dealers (id) on delete cascade,
  default_result_account_id uuid,
  updated_at timestamptz not null default now(),
  constraint dealer_accounting_settings_account_fkey
    foreign key (dealer_id, default_result_account_id)
    references public.accounting_accounts (dealer_id, id) on delete set null (default_result_account_id)
);

alter table public.dealer_accounting_settings enable row level security;
revoke all on public.dealer_accounting_settings from public, anon, authenticated;
grant select on public.dealer_accounting_settings to authenticated;
grant all on public.dealer_accounting_settings to service_role;

create policy dealer_accounting_settings_select
  on public.dealer_accounting_settings
  for select to authenticated
  using (dealer_id = (select public.current_dealer_id()) or (select public.is_superadmin()));

insert into public.dealer_accounting_settings (dealer_id, default_result_account_id)
select p.dealer_id, p.default_result_account_id
from public.dealer_accounting_profiles p
join public.accounting_accounts a
  on a.id = p.default_result_account_id and a.dealer_id = p.dealer_id
where p.status = 'active'
  and p.default_result_account_id is not null
  and a.type = 'equity'
  and a.is_active
  and a.is_postable
  and not exists (
    select 1 from public.accounting_accounts child
    where child.dealer_id = a.dealer_id and child.parent_id = a.id
  )
on conflict (dealer_id) do nothing;

alter function public.preview_accounting_year_close(uuid, integer, uuid)
  rename to preview_accounting_year_close_with_account;
alter function public.close_accounting_year(uuid, integer, uuid, text, uuid, boolean)
  rename to close_accounting_year_with_account;

revoke all on function public.preview_accounting_year_close_with_account(uuid, integer, uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.close_accounting_year_with_account(uuid, integer, uuid, text, uuid, boolean)
  from public, anon, authenticated, service_role;

create function public.set_dealer_year_close_result_account(p_dealer_id uuid, p_account_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servicio interno puede configurar la cuenta del cierre anual.' using errcode = '42501';
  end if;
  if p_dealer_id is null then
    raise exception 'Concesionario requerido.' using errcode = '22023';
  end if;

  -- Lock order for annual close: dealer :posting, then dealer :year:<year>.
  -- Task 2 operations must acquire monetary/posting locks before year locks.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );
  if p_account_id is not null and not exists (
    select 1
    from public.accounting_accounts a
    where a.id = p_account_id
      and a.dealer_id = p_dealer_id
      and a.type = 'equity'
      and a.is_active
      and a.is_postable
      and not exists (
        select 1 from public.accounting_accounts child
        where child.dealer_id = a.dealer_id and child.parent_id = a.id
      )
  ) then
    raise exception 'La cuenta de resultado debe ser patrimonio activa, imputable y sin cuentas hijas.' using errcode = '23514';
  end if;

  insert into public.dealer_accounting_settings (dealer_id, default_result_account_id, updated_at)
  values (p_dealer_id, p_account_id, now())
  on conflict (dealer_id) do update
    set default_result_account_id = excluded.default_result_account_id,
        updated_at = excluded.updated_at;
end;
$function$;

create function public.preview_accounting_year_close(p_dealer_id uuid, p_fiscal_year integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_account_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servicio interno puede previsualizar el cierre anual.' using errcode = '42501';
  end if;
  -- Serialize account selection with preview/close; order is :posting before :year:<year>.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );
  select s.default_result_account_id into v_account_id
  from public.dealer_accounting_settings s
  where s.dealer_id = p_dealer_id;

  if v_account_id is null or not exists (
    select 1 from public.accounting_accounts a
    where a.id = v_account_id and a.dealer_id = p_dealer_id
      and a.type = 'equity' and a.is_active and a.is_postable
      and not exists (
        select 1 from public.accounting_accounts child
        where child.dealer_id = a.dealer_id and child.parent_id = a.id
      )
  ) then
    return jsonb_build_object(
      'fiscal_year', p_fiscal_year,
      'can_close', false,
      'blocking_reasons', jsonb_build_array('Configura una cuenta de resultado operativa, activa, imputable y sin cuentas hijas.')
    );
  end if;
  return public.preview_accounting_year_close_with_account(p_dealer_id, p_fiscal_year, v_account_id)
    || jsonb_build_object('result_account_id', v_account_id);
end;
$function$;

create function public.close_accounting_year(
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
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servicio interno puede ejecutar el cierre anual.' using errcode = '42501';
  end if;
  -- Acquire :posting before reading configuration; the implementation then takes :year:<year>.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );
  select s.default_result_account_id into v_account_id
  from public.dealer_accounting_settings s
  where s.dealer_id = p_dealer_id;

  if v_account_id is null or not exists (
    select 1 from public.accounting_accounts a
    where a.id = v_account_id and a.dealer_id = p_dealer_id
      and a.type = 'equity' and a.is_active and a.is_postable
      and not exists (
        select 1 from public.accounting_accounts child
        where child.dealer_id = a.dealer_id and child.parent_id = a.id
      )
  ) then
    raise exception 'Configura una cuenta de resultado operativa, activa, imputable y sin cuentas hijas.' using errcode = '23514';
  end if;
  if p_expected_result_account_id is distinct from v_account_id then
    raise exception 'La cuenta de resultado cambió desde la vista previa; regenera la vista previa antes de cerrar.' using errcode = '40001';
  end if;
  return public.close_accounting_year_with_account(
    p_dealer_id, p_year, v_account_id, p_reason, p_actor_id, p_close_open_periods
  );
end;
$function$;

revoke all on function public.set_dealer_year_close_result_account(uuid, uuid) from public, anon, authenticated;
revoke all on function public.preview_accounting_year_close(uuid, integer) from public, anon, authenticated;
revoke all on function public.close_accounting_year(uuid, integer, uuid, text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_dealer_year_close_result_account(uuid, uuid) to service_role;
grant execute on function public.preview_accounting_year_close(uuid, integer) to service_role;
grant execute on function public.close_accounting_year(uuid, integer, uuid, text, uuid, boolean) to service_role;
