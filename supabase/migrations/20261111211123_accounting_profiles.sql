-- Perfil contable configurable por dealer (tenant = dealer).
-- Una versión activa como máximo; los cambios posteriores se registran como
-- nuevas versiones y no reescriben la historia contable.

create table public.dealer_accounting_profiles (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  version integer not null,
  status text not null default 'draft',
  legal_name text not null,
  document_type text not null default 'rnc',
  document_number text not null,
  country_code text not null default 'DO',
  framework_code text not null,
  framework_name text not null,
  framework_reference text,
  framework_version text,
  base_currency public.currency not null default 'DOP',
  presentation_currency public.currency not null default 'DOP',
  fiscal_year_start_month smallint not null default 1,
  effective_from date,
  approver_name text,
  approver_function text,
  evidence_reference text,
  approved_at timestamptz,
  approved_by uuid references public.profiles (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (dealer_id, version),
  unique (dealer_id, id),
  constraint dealer_accounting_profiles_version_check check (version > 0),
  constraint dealer_accounting_profiles_status_check check (status in ('draft', 'active', 'retired')),
  constraint dealer_accounting_profiles_document_check check (document_type in ('rnc', 'cedula') and document_number ~ '^[0-9]{9,11}$'),
  constraint dealer_accounting_profiles_framework_check check (framework_code in ('niif_pymes', 'niif_completas', 'base_fiscal_local', 'custom')),
  constraint dealer_accounting_profiles_name_check check (char_length(btrim(legal_name)) > 0 and char_length(btrim(framework_name)) > 0),
  constraint dealer_accounting_profiles_month_check check (fiscal_year_start_month between 1 and 12),
  constraint dealer_accounting_profiles_active_check check (
    status <> 'active'
    or (approved_at is not null and approved_by is not null and effective_from is not null
      and nullif(btrim(approver_name), '') is not null
      and nullif(btrim(approver_function), '') is not null
      and nullif(btrim(evidence_reference), '') is not null)
  )
);

create unique index dealer_accounting_profiles_one_active_idx
  on public.dealer_accounting_profiles (dealer_id)
  where status = 'active';

create index dealer_accounting_profiles_dealer_idx
  on public.dealer_accounting_profiles (dealer_id, version desc);

create trigger dealer_accounting_profiles_updated_at
before update on public.dealer_accounting_profiles
for each row execute function public.set_updated_at();

alter table public.dealer_accounting_profiles enable row level security;
revoke all on public.dealer_accounting_profiles from public, anon, authenticated;
grant select on public.dealer_accounting_profiles to authenticated;
grant all on public.dealer_accounting_profiles to service_role;

create policy dealer_accounting_profiles_select on public.dealer_accounting_profiles
  for select to authenticated
  using (dealer_id = public.current_dealer_id() or public.is_superadmin());

create function public.has_active_accounting_profile(p_dealer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1 from public.dealer_accounting_profiles p
    where p.dealer_id = p_dealer_id
      and p.status = 'active'
      and p.effective_from <= current_date
  );
$function$;

create function public.activate_dealer_accounting_profile(
  p_profile_id uuid,
  p_actor_id uuid,
  p_approver_name text,
  p_approver_function text,
  p_evidence_reference text,
  p_effective_from date
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_profile public.dealer_accounting_profiles%rowtype;
  v_dealer_id uuid;
  v_approver_name text := nullif(btrim(p_approver_name), '');
  v_approver_function text := nullif(btrim(p_approver_function), '');
  v_evidence text := nullif(btrim(p_evidence_reference), '');
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el flujo del servidor puede activar un perfil contable.' using errcode = '42501';
  end if;
  if p_effective_from is null then
    raise exception 'La fecha de vigencia es obligatoria.' using errcode = '22023';
  end if;
  if v_approver_name is null or v_approver_function is null or v_evidence is null then
    raise exception 'Aprobador, función y evidencia son obligatorios.' using errcode = '22023';
  end if;

  select p.dealer_id into v_dealer_id
  from public.profiles p
  join public.dealers d on d.id = p.dealer_id
  where p.id = p_actor_id
    and p.is_active
    and p.role::text in ('owner', 'admin')
    and d.status <> 'suspended';
  if v_dealer_id is null then
    raise exception 'El usuario no puede aprobar la configuración contable de este dealer.' using errcode = '42501';
  end if;

  select * into v_profile
  from public.dealer_accounting_profiles
  where id = p_profile_id and dealer_id = v_dealer_id
  for update;
  if not found then
    raise exception 'Perfil contable no encontrado.' using errcode = '22023';
  end if;
  if v_profile.status <> 'draft' then
    raise exception 'Solo un perfil en borrador se puede activar.' using errcode = '23514';
  end if;

  update public.dealer_accounting_profiles
  set status = 'retired'
  where dealer_id = v_dealer_id and status = 'active';

  update public.dealer_accounting_profiles
  set status = 'active',
      approved_at = now(),
      approved_by = p_actor_id,
      approver_name = v_approver_name,
      approver_function = v_approver_function,
      evidence_reference = v_evidence,
      effective_from = p_effective_from
  where id = p_profile_id and dealer_id = v_dealer_id;

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (v_dealer_id, p_actor_id, 'update', 'dealer_accounting_profile', p_profile_id::text,
    jsonb_build_object('status', 'active', 'version', v_profile.version, 'framework_code', v_profile.framework_code,
      'framework_name', v_profile.framework_name, 'effective_from', p_effective_from,
      'approver_name', v_approver_name, 'approver_function', v_approver_function));

  return p_profile_id;
end;
$function$;

revoke all on function public.has_active_accounting_profile(uuid) from public, anon, authenticated;
revoke all on function public.activate_dealer_accounting_profile(uuid, uuid, text, text, text, date) from public, anon, authenticated;
grant execute on function public.has_active_accounting_profile(uuid) to service_role;
grant execute on function public.activate_dealer_accounting_profile(uuid, uuid, text, text, text, date) to service_role;
