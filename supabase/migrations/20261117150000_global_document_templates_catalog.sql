-- Global master document templates catalog (SuperAdmin-managed) with
-- 10 functional families, process/variant metadata, and tenant-isolated
-- historical artifacts in sale_document_artifacts.

alter table public.document_templates
  alter column dealer_id drop not null,
  add column if not exists scope text not null default 'dealer',
  add column if not exists family text not null default 'contratos',
  add column if not exists parent_code text,
  add column if not exists variant_code text,
  add column if not exists process_code text not null default 'formalizacion_venta',
  add column if not exists fulfillment_mode text not null default 'generable',
  add column if not exists rules jsonb not null default '{}'::jsonb;

alter table public.document_templates
  drop constraint if exists document_templates_scope_check,
  add constraint document_templates_scope_check check (scope in ('global', 'dealer')),
  drop constraint if exists document_templates_scope_dealer_check,
  add constraint document_templates_scope_dealer_check check (
    (scope = 'global' and dealer_id is null) or (scope = 'dealer' and dealer_id is not null)
  ),
  drop constraint if exists document_templates_family_check,
  add constraint document_templates_family_check check (
    family in (
      'contratos',
      'formularios',
      'cuadre_cierre',
      'recepcion_entrega',
      'declaraciones_reconocimientos',
      'garantia_vehiculo',
      'pagares',
      'autorizaciones_poderes',
      'cartas_solicitudes',
      'recuperacion'
    )
  ),
  drop constraint if exists document_templates_fulfillment_mode_check,
  add constraint document_templates_fulfillment_mode_check check (
    fulfillment_mode in ('generable', 'pending_content', 'external_evidence')
  ),
  drop constraint if exists document_templates_rules_object_check,
  add constraint document_templates_rules_object_check check (jsonb_typeof(rules) = 'object');

create unique index if not exists document_templates_global_code_uidx
  on public.document_templates (code)
  where scope = 'global';

create index if not exists document_templates_scope_family_idx
  on public.document_templates (scope, family, status);

-- Versions may belong either to a global template (dealer_id is null) or a dealer template.
alter table public.document_template_versions
  alter column dealer_id drop not null,
  drop constraint if exists document_template_versions_template_fkey,
  add constraint document_template_versions_template_fkey foreign key (template_id)
    references public.document_templates (id) on delete cascade;

create unique index if not exists document_template_versions_global_ver_uidx
  on public.document_template_versions (template_id, version_no)
  where dealer_id is null;

create unique index if not exists document_template_versions_global_approved_uidx
  on public.document_template_versions (template_id)
  where dealer_id is null and status = 'approved' and retired_at is null;

create or replace function public.guard_document_template_version_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_template_dealer_id uuid;
begin
  select t.dealer_id into v_template_dealer_id
  from public.document_templates t
  where t.id = new.template_id;

  if not found or v_template_dealer_id is distinct from new.dealer_id then
    raise exception 'La versión documental debe coincidir con el ámbito de su plantilla.' using errcode = '23503';
  end if;
  return new;
end;
$function$;

drop trigger if exists document_template_versions_scope_guard on public.document_template_versions;
create trigger document_template_versions_scope_guard
before insert or update on public.document_template_versions
for each row execute function public.guard_document_template_version_scope();

revoke all on function public.guard_document_template_version_scope() from public, anon, authenticated;

-- Artifacts remain strictly tenant-scoped via (dealer_id, sale_order_id),
-- while allowing generation from either global or same-dealer templates.
alter table public.sale_document_artifacts
  drop constraint if exists sale_document_artifacts_template_fkey,
  add constraint sale_document_artifacts_template_fkey foreign key (template_id)
    references public.document_templates (id),
  drop constraint if exists sale_document_artifacts_version_fkey,
  add constraint sale_document_artifacts_version_fkey foreign key (template_version_id)
    references public.document_template_versions (id);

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
    on t.id = v.template_id
  where v.id = p_template_version_id
    and (v.dealer_id = p_dealer_id or (t.scope = 'global' and v.dealer_id is null));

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

-- RLS: global templates/versions are readable by all authenticated dealers;
-- dealer rows stay isolated by dealer_id.
drop policy if exists document_templates_select on public.document_templates;
create policy document_templates_select on public.document_templates
  for select to authenticated
  using ((scope = 'global' and dealer_id is null) or dealer_id = public.current_dealer_id() or public.is_superadmin());

drop policy if exists document_template_versions_select on public.document_template_versions;
create policy document_template_versions_select on public.document_template_versions
  for select to authenticated
  using (dealer_id is null or dealer_id = public.current_dealer_id() or public.is_superadmin());

-- SuperAdmin-only global version approval & retirement RPCs.
create or replace function public.admin_approve_global_template_version(
  p_version_id uuid,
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
  v_scope text;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server document flow may approve global template versions' using errcode = '42501';
  end if;
  if p_effective_from is null then
    raise exception 'La fecha de vigencia es obligatoria.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from auth.users u
    where u.id = p_actor_id
      and coalesce(u.raw_app_meta_data->>'superadmin', 'false') = 'true'
  ) then
    raise exception 'Solo SuperAdmin puede aprobar versiones globales.' using errcode = '42501';
  end if;

  select * into v_version
  from public.document_template_versions
  where id = p_version_id and dealer_id is null
  for update;
  if not found then
    raise exception 'Versión global no encontrada.' using errcode = '22023';
  end if;

  select scope into v_scope from public.document_templates where id = v_version.template_id;
  if v_scope <> 'global' then
    raise exception 'La plantilla no pertenece al catálogo global.' using errcode = '23514';
  end if;
  if v_version.status <> 'draft' then
    raise exception 'Solo una versión global en borrador se puede aprobar.' using errcode = '23514';
  end if;

  update public.document_template_versions
  set status = 'retired', retired_at = now(), retired_by = p_actor_id
  where dealer_id is null
    and template_id = v_version.template_id
    and status = 'approved'
    and retired_at is null;

  update public.document_template_versions
  set status = 'approved', approved_at = now(), approved_by = p_actor_id, effective_from = p_effective_from
  where id = p_version_id and dealer_id is null;

  update public.document_templates
  set status = 'active'
  where id = v_version.template_id and scope = 'global';

  return p_version_id;
end;
$function$;

create or replace function public.admin_retire_global_template_version(
  p_version_id uuid,
  p_actor_id uuid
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
    raise exception 'Only the server document flow may retire global template versions' using errcode = '42501';
  end if;
  if not exists (
    select 1 from auth.users u
    where u.id = p_actor_id
      and coalesce(u.raw_app_meta_data->>'superadmin', 'false') = 'true'
  ) then
    raise exception 'Solo SuperAdmin puede retirar versiones globales.' using errcode = '42501';
  end if;

  select * into v_version
  from public.document_template_versions
  where id = p_version_id and dealer_id is null
  for update;
  if not found then
    raise exception 'Versión global no encontrada.' using errcode = '22023';
  end if;
  if v_version.status <> 'approved' then
    raise exception 'Solo una versión global aprobada se puede retirar.' using errcode = '23514';
  end if;

  update public.document_template_versions
  set status = 'retired', retired_at = now(), retired_by = p_actor_id
  where id = p_version_id and dealer_id is null;

  if not exists (
    select 1 from public.document_template_versions v2
    where v2.template_id = v_version.template_id
      and v2.dealer_id is null
      and v2.status = 'approved'
      and v2.retired_at is null
  ) then
    update public.document_templates
    set status = 'draft'
    where id = v_version.template_id and scope = 'global';
  end if;

  return p_version_id;
end;
$function$;

revoke all on function public.admin_approve_global_template_version(uuid, uuid, date) from public, anon, authenticated;
grant execute on function public.admin_approve_global_template_version(uuid, uuid, date) to service_role;

revoke all on function public.admin_retire_global_template_version(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_retire_global_template_version(uuid, uuid) to service_role;

-- Update validate_sale_order_documents to exclude recovery and blank-buyer contract
-- codes from normal sale policy checks even if older policies mention them.
create or replace function public.validate_sale_order_documents(
  p_order_id uuid,
  p_dealer_id uuid,
  p_stage text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_base_modality text;
  v_has_dealer_additional boolean;
  v_modalities text[];
  v_modality text;
  v_policy_id uuid;
  v_missing_codes text[] := array[]::text[];
  v_policy_missing_codes text[];
  v_missing_modalities text[] := array[]::text[];
begin
  if p_stage is null or p_stage not in ('before_confirm', 'before_invoice', 'before_delivery') then
    return jsonb_build_object('allowed', false, 'message', 'Etapa documental inválida.', 'missing_codes', array[]::text[]);
  end if;

  select
    case
      when o.sale_type::text = 'cash' then 'bank_cash'
      when lower(btrim(coalesce(fe.name, o.financing_institution, ''))) = 'alfa global' then 'alfa_global'
      else 'bank'
    end,
    coalesce(o.dealer_financed_amount, 0) > 0
  into v_base_modality, v_has_dealer_additional
  from public.sale_orders o
  left join public.dealer_financial_entities fe
    on fe.id = o.financing_institution_id and fe.dealer_id = o.dealer_id
  where o.id = p_order_id and o.dealer_id = p_dealer_id;

  if not found then
    return jsonb_build_object('allowed', false, 'message', 'La orden no existe para este dealer.', 'missing_codes', array[]::text[]);
  end if;

  v_modalities := array[v_base_modality];
  if v_has_dealer_additional then
    v_modalities := array_append(v_modalities, 'bank_additional');
  end if;

  foreach v_modality in array v_modalities loop
    select p.id into v_policy_id
    from public.sale_document_policies p
    where p.dealer_id = p_dealer_id and p.modality = v_modality and p.status = 'active';

    if not found then
      v_missing_modalities := array_append(v_missing_modalities, v_modality);
      continue;
    end if;

    select coalesce(array_agg(r.document_code order by r.document_code), array[]::text[])
      into v_policy_missing_codes
    from public.sale_document_policy_requirements r
    where r.dealer_id = p_dealer_id
      and r.policy_id = v_policy_id
      and r.stage = p_stage
      and r.document_code not in (
        'autorizacion_incautar_vehiculo',
        'autorizacion_venta_entrega_voluntaria',
        'contrato_venta_blanco'
      )
      and not exists (
        select 1
        from public.documents d
        where d.dealer_id = p_dealer_id
          and d.sale_order_id = p_order_id
          and d.sale_document_code = r.document_code
      );

    v_missing_codes := v_missing_codes || v_policy_missing_codes;
  end loop;

  select coalesce(array_agg(distinct code order by code), array[]::text[])
    into v_missing_codes
  from unnest(v_missing_codes) as missing(code);

  if cardinality(v_missing_modalities) > 0 then
    return jsonb_build_object(
      'allowed', false,
      'message', format(
        'No existe una política documental activa para modalidad %s en etapa %s; crea y aprueba la configuración antes de continuar.',
        array_to_string(v_missing_modalities, ', '), p_stage
      ),
      'missing_codes', to_jsonb(v_missing_codes)
    );
  end if;

  if cardinality(v_missing_codes) > 0 then
    return jsonb_build_object(
      'allowed', false,
      'message', format('Faltan documentos requeridos para etapa %s.', p_stage),
      'missing_codes', to_jsonb(v_missing_codes)
    );
  end if;

  return jsonb_build_object('allowed', true, 'message', null, 'missing_codes', array[]::text[]);
end;
$function$;
