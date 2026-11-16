alter table public.documents
  add column sale_document_code text;

comment on column public.documents.sale_document_code is
  'Exact code of a sale document attached to this same-dealer sale order.';

create table public.sale_document_policies (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  modality text not null check (modality in ('alfa_global', 'bank', 'bank_cash', 'bank_additional')),
  version integer not null check (version > 0),
  status text not null default 'draft' check (status in ('draft', 'verified', 'active', 'retired')),
  approved_by_profile_id uuid references public.profiles (id) on delete restrict,
  approved_by_function text,
  approved_at timestamptz,
  evidence_reference text,
  created_at timestamptz not null default now(),
  unique (dealer_id, id),
  unique (dealer_id, modality, version),
  check (
    (approved_by_profile_id is null and approved_by_function is null and approved_at is null and evidence_reference is null)
    or
    (approved_by_profile_id is not null and nullif(btrim(approved_by_function), '') is not null
      and approved_at is not null and nullif(btrim(evidence_reference), '') is not null)
  ),
  check (status not in ('verified', 'active') or approved_by_profile_id is not null)
);

comment on column public.sale_document_policies.modality is
  'Base modes plus bank_additional overlay. bank_trade_in is intentionally unsupported until a persisted received-vehicle relationship exists.';

create unique index sale_document_policies_one_active_idx
  on public.sale_document_policies (dealer_id, modality)
  where status = 'active';

create table public.sale_document_policy_requirements (
  dealer_id uuid not null,
  policy_id uuid not null,
  stage text not null check (stage in ('before_confirm', 'before_invoice', 'before_delivery')),
  document_code text not null check (document_code = btrim(document_code) and length(document_code) between 1 and 100),
  created_at timestamptz not null default now(),
  primary key (dealer_id, policy_id, stage, document_code),
  foreign key (dealer_id, policy_id)
    references public.sale_document_policies (dealer_id, id) on delete cascade
);

alter table public.sale_document_policies enable row level security;
alter table public.sale_document_policy_requirements enable row level security;

revoke all on public.sale_document_policies from public, anon, authenticated;
revoke all on public.sale_document_policy_requirements from public, anon, authenticated;
grant select on public.sale_document_policies to authenticated;
grant select on public.sale_document_policy_requirements to authenticated;
grant all on public.sale_document_policies to service_role;
grant all on public.sale_document_policy_requirements to service_role;

create policy sale_document_policies_select on public.sale_document_policies
  for select to authenticated
  using (dealer_id = public.current_dealer_id() or public.is_superadmin());

create policy sale_document_policy_requirements_select on public.sale_document_policy_requirements
  for select to authenticated
  using (dealer_id = public.current_dealer_id() or public.is_superadmin());

create or replace function public.guard_sale_document_policy_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_transition text := current_setting('autiva.sale_document_policy_transition', true);
begin
  if tg_op = 'INSERT' then
    if new.status <> 'draft'
      or new.approved_by_profile_id is not null
      or new.approved_by_function is not null
      or new.approved_at is not null
      or new.evidence_reference is not null then
      raise exception 'Una política documental debe crearse como borrador y requiere una aprobación explícita.' using errcode = '23514';
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if exists (select 1 from public.dealers d where d.id = old.dealer_id)
      and old.status <> 'draft' then
      raise exception 'Solo se puede eliminar una política documental en borrador.' using errcode = '23514';
    end if;
    return old;
  end if;

  if new.id <> old.id
    or new.dealer_id <> old.dealer_id
    or new.modality <> old.modality
    or new.version <> old.version then
    raise exception 'La identidad de una versión de política documental es inmutable.' using errcode = '23514';
  end if;

  if old.approved_at is not null and (
    new.approved_by_profile_id is distinct from old.approved_by_profile_id
    or new.approved_by_function is distinct from old.approved_by_function
    or new.approved_at is distinct from old.approved_at
    or new.evidence_reference is distinct from old.evidence_reference
  ) then
    raise exception 'La evidencia de aprobación de una política documental es inmutable.' using errcode = '23514';
  end if;

  if new.status is distinct from old.status then
    if not (
      (old.status = 'draft' and new.status = 'verified' and v_transition = 'approve')
      or (old.status = 'verified' and new.status = 'active' and v_transition = 'activate')
      or (old.status = 'active' and new.status = 'retired' and v_transition in ('activate', 'retire'))
    ) then
      raise exception 'El estado de una política documental solo cambia mediante su acción explícita.' using errcode = '23514';
    end if;
  end if;

  return new;
end;
$function$;

create trigger sale_document_policies_guard
before insert or update or delete on public.sale_document_policies
for each row execute function public.guard_sale_document_policy_mutation();

create or replace function public.guard_sale_document_policy_requirement_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_dealer_id uuid;
  v_policy_id uuid;
  v_status text;
begin
  if tg_op = 'DELETE' then
    v_dealer_id := old.dealer_id;
    v_policy_id := old.policy_id;
  else
    v_dealer_id := new.dealer_id;
    v_policy_id := new.policy_id;
  end if;

  if tg_op = 'UPDATE' and (new.dealer_id <> old.dealer_id or new.policy_id <> old.policy_id) then
    raise exception 'Un requisito no se puede mover entre políticas.' using errcode = '23514';
  end if;

  if tg_op = 'DELETE' and not exists (select 1 from public.dealers d where d.id = v_dealer_id) then
    return old;
  end if;

  select p.status into v_status
  from public.sale_document_policies p
  where p.dealer_id = v_dealer_id and p.id = v_policy_id;

  if not found then
    if tg_op = 'DELETE' then return old; end if;
    raise exception 'La política documental del requisito no existe.' using errcode = '23503';
  end if;
  if v_status <> 'draft' then
    raise exception 'Los requisitos solo se pueden cambiar mientras la política está en borrador.' using errcode = '23514';
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$function$;

create trigger sale_document_policy_requirements_guard
before insert or update or delete on public.sale_document_policy_requirements
for each row execute function public.guard_sale_document_policy_requirement_mutation();

create or replace function public.approve_sale_document_policy(
  p_policy_id uuid,
  p_approver_profile_id uuid,
  p_approver_function text,
  p_evidence_reference text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_policy public.sale_document_policies%rowtype;
  v_approver_function text := nullif(btrim(p_approver_function), '');
  v_evidence_reference text := nullif(btrim(p_evidence_reference), '');
  v_previous_transition text := current_setting('autiva.sale_document_policy_transition', true);
  v_stage_count integer;
begin
  select * into v_policy
  from public.sale_document_policies p
  where p.id = p_policy_id
  for update;

  if not found then
    raise exception 'La política documental no existe.' using errcode = 'P0002';
  end if;
  if v_policy.status <> 'draft' then
    raise exception 'Solo se puede aprobar una política documental en borrador.' using errcode = '23514';
  end if;
  if p_approver_profile_id is null or not exists (
    select 1 from public.profiles p
    where p.id = p_approver_profile_id
      and p.dealer_id = v_policy.dealer_id
      and p.is_active
  ) then
    raise exception 'La aprobación requiere un perfil activo del mismo dealer.' using errcode = '23514';
  end if;
  if v_approver_function is null or length(v_approver_function) > 120
    or v_evidence_reference is null or length(v_evidence_reference) > 500 then
    raise exception 'La aprobación requiere función y referencia de evidencia válidas.' using errcode = '23514';
  end if;

  select count(distinct r.stage)::integer into v_stage_count
  from public.sale_document_policy_requirements r
  where r.dealer_id = v_policy.dealer_id and r.policy_id = v_policy.id;
  if v_stage_count <> 3 then
    raise exception 'Configura al menos un documento para cada etapa antes de aprobar la política.' using errcode = '23514';
  end if;

  perform set_config('autiva.sale_document_policy_transition', 'approve', true);
  update public.sale_document_policies
  set status = 'verified',
      approved_by_profile_id = p_approver_profile_id,
      approved_by_function = v_approver_function,
      approved_at = now(),
      evidence_reference = v_evidence_reference
  where id = v_policy.id;
  perform set_config('autiva.sale_document_policy_transition', coalesce(v_previous_transition, ''), true);

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    v_policy.dealer_id, p_approver_profile_id, 'custom', 'sale_document_policy', v_policy.id::text,
    jsonb_build_object(
      'event', 'approved', 'modality', v_policy.modality, 'version', v_policy.version,
      'approver_function', v_approver_function, 'evidence_reference', v_evidence_reference
    )
  );
  return v_policy.id;
end;
$function$;

create or replace function public.activate_sale_document_policy(
  p_policy_id uuid,
  p_actor_profile_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_policy public.sale_document_policies%rowtype;
  v_previous_transition text := current_setting('autiva.sale_document_policy_transition', true);
  v_stage_count integer;
begin
  select * into v_policy
  from public.sale_document_policies p
  where p.id = p_policy_id
  for update;

  if not found then
    raise exception 'La política documental no existe.' using errcode = 'P0002';
  end if;
  if v_policy.status <> 'verified' then
    raise exception 'Solo se puede activar una política documental verificada.' using errcode = '23514';
  end if;
  if p_actor_profile_id is null or not exists (
    select 1 from public.profiles p
    where p.id = p_actor_profile_id and p.dealer_id = v_policy.dealer_id and p.is_active
  ) then
    raise exception 'La activación requiere un perfil activo del mismo dealer.' using errcode = '23514';
  end if;

  select count(distinct r.stage)::integer into v_stage_count
  from public.sale_document_policy_requirements r
  where r.dealer_id = v_policy.dealer_id and r.policy_id = v_policy.id;
  if v_stage_count <> 3 then
    raise exception 'La política debe tener documentos configurados para las tres etapas.' using errcode = '23514';
  end if;

  perform 1 from public.dealers d where d.id = v_policy.dealer_id for update;
  perform set_config('autiva.sale_document_policy_transition', 'activate', true);
  update public.sale_document_policies
  set status = 'retired'
  where dealer_id = v_policy.dealer_id and modality = v_policy.modality and status = 'active';
  update public.sale_document_policies set status = 'active' where id = v_policy.id;
  perform set_config('autiva.sale_document_policy_transition', coalesce(v_previous_transition, ''), true);

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    v_policy.dealer_id, p_actor_profile_id, 'custom', 'sale_document_policy', v_policy.id::text,
    jsonb_build_object('event', 'activated', 'modality', v_policy.modality, 'version', v_policy.version)
  );
  return v_policy.id;
end;
$function$;

create or replace function public.retire_sale_document_policy(
  p_policy_id uuid,
  p_actor_profile_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_policy public.sale_document_policies%rowtype;
  v_previous_transition text := current_setting('autiva.sale_document_policy_transition', true);
begin
  select * into v_policy
  from public.sale_document_policies p
  where p.id = p_policy_id
  for update;

  if not found then
    raise exception 'La política documental no existe.' using errcode = 'P0002';
  end if;
  if v_policy.status <> 'active' then
    raise exception 'Solo se puede retirar una política documental activa.' using errcode = '23514';
  end if;
  if p_actor_profile_id is null or not exists (
    select 1 from public.profiles p
    where p.id = p_actor_profile_id and p.dealer_id = v_policy.dealer_id and p.is_active
  ) then
    raise exception 'El retiro requiere un perfil activo del mismo dealer.' using errcode = '23514';
  end if;

  perform set_config('autiva.sale_document_policy_transition', 'retire', true);
  update public.sale_document_policies set status = 'retired' where id = v_policy.id;
  perform set_config('autiva.sale_document_policy_transition', coalesce(v_previous_transition, ''), true);

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    v_policy.dealer_id, p_actor_profile_id, 'custom', 'sale_document_policy', v_policy.id::text,
    jsonb_build_object('event', 'retired', 'modality', v_policy.modality, 'version', v_policy.version)
  );
  return v_policy.id;
end;
$function$;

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

create or replace function public.guard_sale_order_document_transitions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_stages text[];
  v_stage text;
  v_validation jsonb;
begin
  if new.status::text is not distinct from old.status::text then
    return new;
  end if;

  case new.status::text
    when 'confirmed' then v_stages := array['before_confirm'];
    when 'invoiced' then v_stages := array['before_confirm', 'before_invoice'];
    when 'delivered' then v_stages := array['before_confirm', 'before_invoice', 'before_delivery'];
    else return new;
  end case;

  foreach v_stage in array v_stages loop
    v_validation := public.validate_sale_order_documents(new.id, new.dealer_id, v_stage);
    if coalesce((v_validation->>'allowed')::boolean, false) is not true then
      raise exception '%', coalesce(v_validation->>'message', 'No se pudo validar la documentación de la venta.')
        using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$function$;

create trigger sale_order_document_transitions
before update of status on public.sale_orders
for each row execute function public.guard_sale_order_document_transitions();

revoke all on function public.guard_sale_document_policy_mutation() from public, anon, authenticated;
revoke all on function public.guard_sale_document_policy_requirement_mutation() from public, anon, authenticated;
revoke all on function public.guard_sale_order_document_transitions() from public, anon, authenticated;
revoke all on function public.approve_sale_document_policy(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.activate_sale_document_policy(uuid, uuid) from public, anon, authenticated;
revoke all on function public.retire_sale_document_policy(uuid, uuid) from public, anon, authenticated;
revoke all on function public.validate_sale_order_documents(uuid, uuid, text) from public, anon, authenticated;

grant execute on function public.approve_sale_document_policy(uuid, uuid, text, text) to service_role;
grant execute on function public.activate_sale_document_policy(uuid, uuid) to service_role;
grant execute on function public.retire_sale_document_policy(uuid, uuid) to service_role;
grant execute on function public.validate_sale_order_documents(uuid, uuid, text) to service_role;
