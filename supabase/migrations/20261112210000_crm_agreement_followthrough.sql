-- Tarjeta #36: seguimiento y evidencia de cumplimiento de los acuerdos de venta.
-- Un acuerdo no se cierra por pasar su fecha: se cumple con fecha real, se cancela con motivo y se reabre con motivo.
-- Estados y permisos de cierre son una propuesta pendiente de aprobación del negocio.

-- ---------------------------------------------------------------------------------------------
-- Estado del acuerdo
-- ---------------------------------------------------------------------------------------------
alter table public.sale_agreements
  add column fulfilled_on date,
  add column status_reason text check (status_reason is null or char_length(btrim(status_reason)) between 1 and 1000),
  add column status_changed_at timestamptz,
  add column status_changed_by uuid references public.profiles (id) on delete set null,
  add constraint sale_agreements_dealer_id_id_unique unique (dealer_id, id),
  add constraint sale_agreements_fulfilled_date_check check ((status = 'fulfilled') = (fulfilled_on is not null)),
  add constraint sale_agreements_cancel_reason_check check (status <> 'cancelled' or status_reason is not null);

grant update (status, fulfilled_on, status_reason) on public.sale_agreements to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Historial inmutable
-- ---------------------------------------------------------------------------------------------
create table public.sale_agreement_events (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  agreement_id uuid not null,
  event_type text not null check (event_type in (
    'created', 'step_added', 'step_done', 'step_reopened', 'evidence_added', 'fulfilled', 'cancelled', 'reopened'
  )),
  reason text,
  meta jsonb not null default '{}'::jsonb,
  actor_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  constraint sale_agreement_events_agreement_fkey
    foreign key (dealer_id, agreement_id) references public.sale_agreements (dealer_id, id) on delete cascade
);
create index sale_agreement_events_agreement_idx on public.sale_agreement_events (dealer_id, agreement_id, created_at);

alter table public.sale_agreement_events enable row level security;
revoke all on table public.sale_agreement_events from public, anon, authenticated, service_role;
grant select on table public.sale_agreement_events to authenticated;
grant all on table public.sale_agreement_events to service_role;

create policy sale_agreement_events_read_crm
  on public.sale_agreement_events for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
  );
create policy crm_pro_plan_access on public.sale_agreement_events as restrictive for all to authenticated
  using ((select public.has_crm_access()))
  with check ((select public.has_crm_access()));

create function public.log_sale_agreement_event(
  p_dealer_id uuid, p_agreement_id uuid, p_type text, p_reason text default null, p_meta jsonb default '{}'::jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.sale_agreement_events (dealer_id, agreement_id, event_type, reason, meta, actor_id)
  values (p_dealer_id, p_agreement_id, p_type, p_reason, coalesce(p_meta, '{}'::jsonb), auth.uid());
$$;
revoke all on function public.log_sale_agreement_event(uuid, uuid, text, text, jsonb) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Pasos
-- ---------------------------------------------------------------------------------------------
create table public.sale_agreement_steps (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  agreement_id uuid not null,
  title text not null check (char_length(btrim(title)) between 1 and 300),
  assigned_to uuid references public.profiles (id) on delete set null,
  position integer,
  status text not null default 'pending' check (status in ('pending', 'done')),
  completed_at timestamptz,
  completed_by uuid references public.profiles (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint sale_agreement_steps_agreement_fkey
    foreign key (dealer_id, agreement_id) references public.sale_agreements (dealer_id, id) on delete restrict,
  constraint sale_agreement_steps_dealer_id_id_unique unique (dealer_id, id),
  constraint sale_agreement_steps_done_check check ((status = 'done') = (completed_at is not null))
);
create index sale_agreement_steps_agreement_idx on public.sale_agreement_steps (dealer_id, agreement_id, position);

alter table public.sale_agreement_steps enable row level security;
revoke all on table public.sale_agreement_steps from public, anon, authenticated, service_role;
grant select on table public.sale_agreement_steps to authenticated;
grant insert (dealer_id, agreement_id, title, assigned_to) on public.sale_agreement_steps to authenticated;
grant update (title, assigned_to, status) on public.sale_agreement_steps to authenticated;
grant all on table public.sale_agreement_steps to service_role;

create policy sale_agreement_steps_read_crm
  on public.sale_agreement_steps for select to authenticated
  using (dealer_id = (select public.current_dealer_id()) and (select public.has_role(array['owner', 'admin', 'manager', 'sales'])));
create policy sale_agreement_steps_insert_crm
  on public.sale_agreement_steps for insert to authenticated
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
    and created_by = (select auth.uid())
  );
create policy sale_agreement_steps_update_crm
  on public.sale_agreement_steps for update to authenticated
  using (dealer_id = (select public.current_dealer_id()) and (select public.has_role(array['owner', 'admin', 'manager', 'sales'])))
  with check (dealer_id = (select public.current_dealer_id()) and (select public.has_role(array['owner', 'admin', 'manager', 'sales'])));
create policy crm_pro_plan_access on public.sale_agreement_steps as restrictive for all to authenticated
  using ((select public.has_crm_access()))
  with check ((select public.has_crm_access()));

-- ---------------------------------------------------------------------------------------------
-- Evidencia privada
-- ---------------------------------------------------------------------------------------------
create table public.sale_agreement_evidence (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  agreement_id uuid not null,
  step_id uuid,
  file_path text not null unique,
  file_name text not null check (char_length(file_name) between 1 and 255),
  content_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 10485760),
  description text check (description is null or char_length(btrim(description)) between 1 and 300),
  uploaded_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint sale_agreement_evidence_agreement_fkey
    foreign key (dealer_id, agreement_id) references public.sale_agreements (dealer_id, id) on delete restrict,
  constraint sale_agreement_evidence_step_fkey
    foreign key (dealer_id, step_id) references public.sale_agreement_steps (dealer_id, id) on delete restrict
);
create index sale_agreement_evidence_agreement_idx on public.sale_agreement_evidence (dealer_id, agreement_id);

alter table public.sale_agreement_evidence enable row level security;
revoke all on table public.sale_agreement_evidence from public, anon, authenticated, service_role;
grant select on table public.sale_agreement_evidence to authenticated;
grant insert (dealer_id, agreement_id, step_id, file_path, file_name, content_type, size_bytes, description)
  on public.sale_agreement_evidence to authenticated;
grant all on table public.sale_agreement_evidence to service_role;

create policy sale_agreement_evidence_read_crm
  on public.sale_agreement_evidence for select to authenticated
  using (dealer_id = (select public.current_dealer_id()) and (select public.has_role(array['owner', 'admin', 'manager', 'sales'])));
create policy sale_agreement_evidence_insert_crm
  on public.sale_agreement_evidence for insert to authenticated
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
    and uploaded_by = (select auth.uid())
  );
create policy crm_pro_plan_access on public.sale_agreement_evidence as restrictive for all to authenticated
  using ((select public.has_crm_access()))
  with check ((select public.has_crm_access()));

-- Bucket privado; carpeta <dealer_id>/<agreement_id>/archivo.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'agreement-evidence', 'agreement-evidence', false, 10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Tenant read agreement-evidence"
on storage.objects for select to authenticated
using (
  bucket_id = 'agreement-evidence'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
  and (select public.has_crm_access())
);
create policy "Tenant insert agreement-evidence"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'agreement-evidence'
  and (storage.foldername(name))[1] = (select public.current_dealer_id())::text
  and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
  and (select public.has_crm_access())
);

-- ---------------------------------------------------------------------------------------------
-- Reglas del acuerdo (reemplaza la función de #35)
-- ---------------------------------------------------------------------------------------------
create or replace function public.enforce_sale_agreement_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
  v_has_pending boolean;
  v_reason text;
  v_new_reason text;
begin
  if tg_op = 'INSERT' then
    select o.customer_id, o.vehicle_id, o.status::text as status
    into v_order
    from public.sale_orders o
    where o.id = new.sale_order_id and o.dealer_id = new.dealer_id;

    if not found then
      raise exception 'La venta no existe para este concesionario' using errcode = '23503';
    end if;
    if v_order.status = 'cancelled' then
      raise exception 'No se pueden registrar acuerdos sobre una venta cancelada' using errcode = '23514';
    end if;
    if new.status <> 'pending' then
      raise exception 'Los acuerdos nuevos deben iniciar pendientes' using errcode = '42501';
    end if;

    new.customer_id := v_order.customer_id;
    new.vehicle_id := v_order.vehicle_id;
    new.fulfilled_on := null;
    new.status_reason := null;
  else
    if new.id is distinct from old.id
      or new.dealer_id is distinct from old.dealer_id
      or new.sale_order_id is distinct from old.sale_order_id
      or new.customer_id is distinct from old.customer_id
      or new.vehicle_id is distinct from old.vehicle_id
      or new.idempotency_key is distinct from old.idempotency_key
      or new.created_by is distinct from old.created_by
      or new.created_at is distinct from old.created_at then
      raise exception 'Los campos de identidad del acuerdo no se pueden modificar' using errcode = '42501';
    end if;

    v_reason := nullif(btrim(coalesce(new.status_reason, '')), '');
    -- Solo cuenta como motivo del cambio uno escrito en este cambio, no el que quedó de uno anterior.
    v_new_reason := case when new.status_reason is distinct from old.status_reason then v_reason end;

    if new.status is distinct from old.status then
      if old.status = 'pending' and new.status = 'fulfilled' then
        if new.fulfilled_on is null then
          raise exception 'Indica la fecha real de cumplimiento' using errcode = '23514';
        end if;
        if new.fulfilled_on > (now() at time zone 'America/Santo_Domingo')::date then
          raise exception 'La fecha de cumplimiento no puede ser futura' using errcode = '23514';
        end if;
        select exists (
          select 1 from public.sale_agreement_steps s
          where s.dealer_id = new.dealer_id and s.agreement_id = new.id and s.status = 'pending'
        ) into v_has_pending;
        if v_has_pending and v_new_reason is null then
          raise exception 'Hay pasos pendientes: indica el motivo para cerrar el acuerdo' using errcode = '23514';
        end if;
        if not v_has_pending and v_new_reason is null then
          new.status_reason := null;
        end if;
      elsif old.status = 'pending' and new.status = 'cancelled' then
        if v_new_reason is null then
          raise exception 'Indica el motivo de la cancelación' using errcode = '23514';
        end if;
      elsif old.status in ('fulfilled', 'cancelled') and new.status = 'pending' then
        if coalesce(auth.role(), '') <> 'service_role'
          and not (select public.has_role(array['owner', 'admin', 'manager'])) then
          raise exception 'Solo owner, admin o gerente puede reabrir un acuerdo' using errcode = '42501';
        end if;
        if v_new_reason is null then
          raise exception 'Indica el motivo de la reapertura' using errcode = '23514';
        end if;
        new.fulfilled_on := null;
      else
        raise exception 'Transición de estado inválida' using errcode = '42501';
      end if;
      new.status_changed_at := pg_catalog.clock_timestamp();
      new.status_changed_by := auth.uid();
    else
      if new.fulfilled_on is distinct from old.fulfilled_on or new.status_reason is distinct from old.status_reason then
        raise exception 'La fecha real y el motivo solo cambian junto con el estado' using errcode = '42501';
      end if;
      if old.status <> 'pending' and (
        new.agreement_type is distinct from old.agreement_type
        or new.description is distinct from old.description
        or new.conditions is distinct from old.conditions
        or new.assigned_to is distinct from old.assigned_to
        or new.committed_date is distinct from old.committed_date
      ) then
        raise exception 'Un acuerdo cumplido o cancelado no se puede editar' using errcode = '42501';
      end if;
    end if;

    new.updated_by := auth.uid();
    new.updated_at := pg_catalog.clock_timestamp();
  end if;

  if new.assigned_to is not null
    and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
    and not exists (
      select 1 from public.profiles p
      where p.id = new.assigned_to
        and p.dealer_id = new.dealer_id
        and p.is_active
        and p.role in ('owner', 'admin', 'manager', 'sales')
    ) then
    raise exception 'El responsable debe ser un usuario activo del equipo comercial del mismo concesionario'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create function public.record_sale_agreement_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_sale_agreement_event(new.dealer_id, new.id, 'created', null, jsonb_build_object('sale_order_id', new.sale_order_id));
  elsif new.status is distinct from old.status then
    perform public.log_sale_agreement_event(
      new.dealer_id, new.id,
      case when new.status = 'fulfilled' then 'fulfilled' when new.status = 'cancelled' then 'cancelled' else 'reopened' end,
      new.status_reason,
      jsonb_build_object('from', old.status, 'to', new.status, 'fulfilled_on', new.fulfilled_on)
    );
  end if;
  return null;
end;
$$;
revoke all on function public.record_sale_agreement_events() from public, anon, authenticated, service_role;

create trigger sale_agreements_record_events
  after insert or update of status on public.sale_agreements
  for each row execute function public.record_sale_agreement_events();

-- ---------------------------------------------------------------------------------------------
-- Reglas de pasos y evidencia
-- ---------------------------------------------------------------------------------------------
create function public.enforce_sale_agreement_step()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  select a.status into v_status
  from public.sale_agreements a
  where a.id = new.agreement_id and a.dealer_id = new.dealer_id
  for update;

  if not found then
    raise exception 'El acuerdo no existe para este concesionario' using errcode = '23503';
  end if;
  if v_status <> 'pending' then
    raise exception 'Solo se gestionan pasos de un acuerdo pendiente' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.completed_at := null;
    new.completed_by := null;
    select coalesce(max(s.position), 0) + 1 into new.position
    from public.sale_agreement_steps s
    where s.dealer_id = new.dealer_id and s.agreement_id = new.agreement_id;
  else
    if new.id is distinct from old.id
      or new.dealer_id is distinct from old.dealer_id
      or new.agreement_id is distinct from old.agreement_id
      or new.position is distinct from old.position
      or new.created_by is distinct from old.created_by
      or new.created_at is distinct from old.created_at then
      raise exception 'Los campos de identidad del paso no se pueden modificar' using errcode = '42501';
    end if;
    if new.status is distinct from old.status then
      if new.status = 'done' then
        new.completed_at := pg_catalog.clock_timestamp();
        new.completed_by := auth.uid();
      else
        new.completed_at := null;
        new.completed_by := null;
      end if;
    else
      new.completed_at := old.completed_at;
      new.completed_by := old.completed_by;
    end if;
  end if;

  if new.assigned_to is not null
    and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
    and not exists (
      select 1 from public.profiles p
      where p.id = new.assigned_to and p.dealer_id = new.dealer_id and p.is_active
        and p.role in ('owner', 'admin', 'manager', 'sales')
    ) then
    raise exception 'El responsable debe ser un usuario activo del equipo comercial del mismo concesionario'
      using errcode = '42501';
  end if;

  return new;
end;
$$;
revoke all on function public.enforce_sale_agreement_step() from public, anon, authenticated, service_role;

create trigger sale_agreement_steps_enforce
  before insert or update on public.sale_agreement_steps
  for each row execute function public.enforce_sale_agreement_step();

create function public.record_sale_agreement_step_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform public.log_sale_agreement_event(new.dealer_id, new.agreement_id, 'step_added', null, jsonb_build_object('step_id', new.id, 'title', new.title));
  elsif new.status is distinct from old.status then
    perform public.log_sale_agreement_event(
      new.dealer_id, new.agreement_id,
      case when new.status = 'done' then 'step_done' else 'step_reopened' end,
      null, jsonb_build_object('step_id', new.id, 'title', new.title)
    );
  end if;
  return null;
end;
$$;
revoke all on function public.record_sale_agreement_step_events() from public, anon, authenticated, service_role;

create trigger sale_agreement_steps_record_events
  after insert or update of status on public.sale_agreement_steps
  for each row execute function public.record_sale_agreement_step_events();

create function public.enforce_sale_agreement_evidence()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  select a.status into v_status
  from public.sale_agreements a
  where a.id = new.agreement_id and a.dealer_id = new.dealer_id
  for update;

  if not found then
    raise exception 'El acuerdo no existe para este concesionario' using errcode = '23503';
  end if;
  if v_status = 'cancelled' then
    raise exception 'No se adjunta evidencia a un acuerdo cancelado' using errcode = '23514';
  end if;
  if new.file_path not like new.dealer_id::text || '/' || new.agreement_id::text || '/%' then
    raise exception 'La ruta del archivo no corresponde al acuerdo' using errcode = '23514';
  end if;
  if new.step_id is not null and not exists (
    select 1 from public.sale_agreement_steps s
    where s.id = new.step_id and s.dealer_id = new.dealer_id and s.agreement_id = new.agreement_id
  ) then
    raise exception 'El paso no pertenece a este acuerdo' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_sale_agreement_evidence() from public, anon, authenticated, service_role;

create trigger sale_agreement_evidence_enforce
  before insert on public.sale_agreement_evidence
  for each row execute function public.enforce_sale_agreement_evidence();

create function public.record_sale_agreement_evidence_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.log_sale_agreement_event(
    new.dealer_id, new.agreement_id, 'evidence_added', null,
    jsonb_build_object('evidence_id', new.id, 'file_name', new.file_name, 'step_id', new.step_id)
  );
  return null;
end;
$$;
revoke all on function public.record_sale_agreement_evidence_event() from public, anon, authenticated, service_role;

create trigger sale_agreement_evidence_record_event
  after insert on public.sale_agreement_evidence
  for each row execute function public.record_sale_agreement_evidence_event();
