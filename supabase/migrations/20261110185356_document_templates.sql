create table public.document_templates (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  code text not null,
  name text not null,
  document_type text not null,
  status text not null default 'draft',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (dealer_id, code),
  unique (dealer_id, id),
  constraint document_templates_code_check check (char_length(btrim(code)) > 0),
  constraint document_templates_name_check check (char_length(btrim(name)) > 0),
  constraint document_templates_status_check check (status in ('draft', 'active', 'retired'))
);

create table public.document_template_versions (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null,
  template_id uuid not null,
  version_no integer not null,
  status text not null default 'draft',
  file_path text not null,
  file_name text not null,
  mime text,
  size bigint,
  sha256 text not null,
  variables jsonb not null default '{}'::jsonb,
  change_note text,
  approved_at timestamptz,
  approved_by uuid references public.profiles (id) on delete set null,
  effective_from date,
  retired_at timestamptz,
  retired_by uuid references public.profiles (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (dealer_id, template_id, version_no),
  unique (dealer_id, id),
  constraint document_template_versions_template_fkey foreign key (dealer_id, template_id)
    references public.document_templates (dealer_id, id) on delete cascade,
  constraint document_template_versions_version_check check (version_no > 0),
  constraint document_template_versions_status_check check (status in ('draft', 'approved', 'retired')),
  constraint document_template_versions_path_check check (char_length(btrim(file_path)) > 0),
  constraint document_template_versions_size_check check (size is null or size > 0),
  constraint document_template_versions_sha_check check (sha256 ~ '^[0-9a-f]{64}$'),
  constraint document_template_versions_approval_check check (
    status <> 'approved'
    or (approved_at is not null and approved_by is not null and effective_from is not null)
  )
);

create index document_templates_dealer_idx on public.document_templates (dealer_id, status);
create index document_template_versions_template_idx on public.document_template_versions (dealer_id, template_id, version_no desc);
create unique index document_template_versions_current_approved_idx
  on public.document_template_versions (dealer_id, template_id)
  where status = 'approved' and retired_at is null;

create or replace function public.guard_document_template_version_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'UPDATE'
    and old.status = 'approved'
    and new.status = 'retired'
    and new.retired_at is not null
    and new.retired_by is not null
    and (to_jsonb(new) - 'status' - 'retired_at' - 'retired_by')
      = (to_jsonb(old) - 'status' - 'retired_at' - 'retired_by')
  then
    return new;
  end if;

  if old.status in ('approved', 'retired') then
    raise exception 'Una versión documental aprobada o retirada es inmutable.' using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

create trigger document_template_versions_immutable
before update or delete on public.document_template_versions
for each row execute function public.guard_document_template_version_mutation();

create or replace function public.approve_document_template_version(
  p_version_id uuid,
  p_dealer_id uuid,
  p_actor_id uuid,
  p_effective_from date
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_version public.document_template_versions%rowtype;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server document flow may approve template versions' using errcode = '42501';
  end if;
  if p_effective_from is null then
    raise exception 'La fecha de vigencia es obligatoria.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_actor_id and p.dealer_id = p_dealer_id and p.is_active
      and p.role::text in ('owner', 'admin', 'manager')
  ) then
    raise exception 'El usuario no puede aprobar plantillas para este concesionario' using errcode = '42501';
  end if;

  select * into v_version
  from public.document_template_versions
  where id = p_version_id and dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'Versión documental no encontrada.' using errcode = '22023';
  end if;
  if v_version.status <> 'draft' then
    raise exception 'Solo una versión en borrador se puede aprobar.' using errcode = '23514';
  end if;

  update public.document_template_versions
  set status = 'retired', retired_at = now(), retired_by = p_actor_id
  where dealer_id = p_dealer_id
    and template_id = v_version.template_id
    and status = 'approved'
    and retired_at is null;

  update public.document_template_versions
  set status = 'approved', approved_at = now(), approved_by = p_actor_id, effective_from = p_effective_from
  where id = p_version_id and dealer_id = p_dealer_id;

  update public.document_templates
  set status = 'active'
  where id = v_version.template_id and dealer_id = p_dealer_id;

  return p_version_id;
end;
$function$;

revoke all on function public.approve_document_template_version(uuid, uuid, uuid, date) from public, anon, authenticated;
grant execute on function public.approve_document_template_version(uuid, uuid, uuid, date) to service_role;

alter table public.document_templates enable row level security;
alter table public.document_template_versions enable row level security;

revoke all on public.document_templates, public.document_template_versions from public, anon, authenticated;
grant select on public.document_templates, public.document_template_versions to authenticated;
grant all on public.document_templates, public.document_template_versions to service_role;

create policy document_templates_select on public.document_templates
  for select to authenticated using (dealer_id = public.current_dealer_id() or public.is_superadmin());
create policy document_template_versions_select on public.document_template_versions
  for select to authenticated using (dealer_id = public.current_dealer_id() or public.is_superadmin());

revoke all on function public.guard_document_template_version_mutation() from public, anon, authenticated;
