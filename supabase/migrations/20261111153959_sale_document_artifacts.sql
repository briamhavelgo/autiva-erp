-- Artefactos exactos de documentos generados. Un artefacto emitido no se
-- sobrescribe: una nueva generación crea otra versión y conserva la anterior.
create table public.sale_document_artifacts (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  sale_order_id uuid not null,
  document_code text not null,
  template_id uuid not null,
  template_version_id uuid not null,
  version_no integer not null,
  request_id uuid not null,
  file_path text not null,
  file_name text not null,
  mime text not null default 'application/pdf',
  size bigint not null,
  sha256 text not null,
  snapshot jsonb not null default '{}'::jsonb,
  generated_by uuid references public.profiles (id) on delete set null,
  generated_at timestamptz not null default now(),
  unique (dealer_id, request_id),
  unique (dealer_id, sale_order_id, document_code, version_no),
  unique (dealer_id, file_path),
  constraint sale_document_artifacts_order_fkey foreign key (dealer_id, sale_order_id)
    references public.sale_orders (dealer_id, id) on delete cascade,
  constraint sale_document_artifacts_template_fkey foreign key (dealer_id, template_id)
    references public.document_templates (dealer_id, id),
  constraint sale_document_artifacts_version_fkey foreign key (dealer_id, template_version_id)
    references public.document_template_versions (dealer_id, id),
  constraint sale_document_artifacts_code_check check (char_length(btrim(document_code)) > 0),
  constraint sale_document_artifacts_version_check check (version_no > 0),
  constraint sale_document_artifacts_size_check check (size > 0),
  constraint sale_document_artifacts_sha_check check (sha256 ~ '^[0-9a-f]{64}$'),
  constraint sale_document_artifacts_path_check check (char_length(btrim(file_path)) > 0)
);

create index sale_document_artifacts_order_idx
  on public.sale_document_artifacts (dealer_id, sale_order_id, document_code, version_no desc);

create or replace function public.guard_sale_document_artifact_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  raise exception 'Un artefacto documental emitido es inmutable.' using errcode = '23514';
end;
$function$;

create trigger sale_document_artifacts_immutable
before update or delete on public.sale_document_artifacts
for each row execute function public.guard_sale_document_artifact_mutation();

create or replace function public.create_sale_document_artifact(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_sale_order_id uuid,
  p_document_code text,
  p_template_version_id uuid,
  p_request_id uuid,
  p_file_path text,
  p_file_name text,
  p_mime text,
  p_size bigint,
  p_sha256 text,
  p_snapshot jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_existing_id uuid;
  v_template_id uuid;
  v_template_code text;
  v_template_status text;
  v_version_status text;
  v_effective_from date;
  v_next_version integer;
  v_artifact_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server document flow may create artifacts' using errcode = '42501';
  end if;
  if p_request_id is null then
    raise exception 'La solicitud de generación es obligatoria.' using errcode = '22023';
  end if;

  select a.id into v_existing_id
  from public.sale_document_artifacts a
  where a.dealer_id = p_dealer_id and a.request_id = p_request_id;
  if v_existing_id is not null then
    return v_existing_id;
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = p_actor_id and p.dealer_id = p_dealer_id and p.is_active
  ) then
    raise exception 'El usuario no puede generar documentos para este concesionario' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.sale_orders o
    where o.id = p_sale_order_id and o.dealer_id = p_dealer_id
  ) then
    raise exception 'Orden de venta no encontrada.' using errcode = '22023';
  end if;

  select v.template_id, t.code, t.status, v.status, v.effective_from
    into v_template_id, v_template_code, v_template_status, v_version_status, v_effective_from
  from public.document_template_versions v
  join public.document_templates t
    on t.id = v.template_id and t.dealer_id = v.dealer_id
  where v.id = p_template_version_id and v.dealer_id = p_dealer_id;

  if v_template_id is null then
    raise exception 'Versión de plantilla no encontrada.' using errcode = '22023';
  end if;
  if v_template_status <> 'active' or v_version_status <> 'approved' then
    raise exception 'La plantilla debe estar aprobada y vigente.' using errcode = '23514';
  end if;
  if v_effective_from is null or v_effective_from > current_date then
    raise exception 'La plantilla aún no está vigente.' using errcode = '23514';
  end if;
  if v_template_code <> p_document_code then
    raise exception 'La plantilla no corresponde al documento solicitado.' using errcode = '23514';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(p_dealer_id::text || ':' || p_sale_order_id::text || ':' || p_document_code, 0)
  );

  select coalesce(max(a.version_no), 0) + 1 into v_next_version
  from public.sale_document_artifacts a
  where a.dealer_id = p_dealer_id
    and a.sale_order_id = p_sale_order_id
    and a.document_code = p_document_code;

  insert into public.sale_document_artifacts (
    dealer_id, sale_order_id, document_code, template_id, template_version_id,
    version_no, request_id, file_path, file_name, mime, size, sha256, snapshot, generated_by
  )
  values (
    p_dealer_id, p_sale_order_id, p_document_code, v_template_id, p_template_version_id,
    v_next_version, p_request_id, p_file_path, p_file_name, p_mime, p_size, p_sha256,
    coalesce(p_snapshot, '{}'::jsonb), p_actor_id
  )
  on conflict (dealer_id, request_id) do nothing
  returning id into v_artifact_id;

  if v_artifact_id is null then
    select a.id into v_artifact_id
    from public.sale_document_artifacts a
    where a.dealer_id = p_dealer_id and a.request_id = p_request_id;
  end if;

  return v_artifact_id;
end;
$function$;

revoke all on function public.guard_sale_document_artifact_mutation() from public, anon, authenticated;
revoke all on function public.create_sale_document_artifact(uuid, uuid, uuid, text, uuid, uuid, text, text, text, bigint, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_sale_document_artifact(uuid, uuid, uuid, text, uuid, uuid, text, text, text, bigint, text, jsonb)
  to service_role;

alter table public.sale_document_artifacts enable row level security;

revoke all on public.sale_document_artifacts from public, anon, authenticated;
grant select on public.sale_document_artifacts to authenticated;
grant all on public.sale_document_artifacts to service_role;

create policy sale_document_artifacts_select on public.sale_document_artifacts
  for select to authenticated
  using (dealer_id = public.current_dealer_id() or public.is_superadmin());
