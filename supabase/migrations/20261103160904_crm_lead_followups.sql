create table public.lead_followups (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  lead_id uuid not null references public.leads (id) on delete restrict,
  followup_type text not null check (followup_type in ('call', 'visit', 'test_drive', 'delivery', 'task')),
  assigned_to uuid references public.profiles (id) on delete set null,
  scheduled_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'completed', 'cancelled')),
  note text check (note is null or (char_length(btrim(note)) between 1 and 2000)),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lead_followups_status_timestamp_check check (
    (status = 'pending' and completed_at is null and cancelled_at is null)
    or (status = 'completed' and completed_at is not null and cancelled_at is null)
    or (status = 'cancelled' and cancelled_at is not null and completed_at is null)
  )
);

create index lead_followups_lead_id_idx on public.lead_followups (lead_id);
create index lead_followups_assigned_to_idx on public.lead_followups (assigned_to) where assigned_to is not null;
create index lead_followups_dealer_pending_schedule_idx
  on public.lead_followups (dealer_id, scheduled_at)
  where status = 'pending';

alter table public.lead_followups enable row level security;
revoke all on table public.lead_followups from public, anon, authenticated, service_role;
grant select on table public.lead_followups to authenticated;
grant insert (dealer_id, lead_id, followup_type, assigned_to, scheduled_at, note) on public.lead_followups to authenticated;
grant update (assigned_to, scheduled_at, note, status) on public.lead_followups to authenticated;
grant all on table public.lead_followups to service_role;

create policy lead_followups_read_crm
  on public.lead_followups for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
  );

create policy lead_followups_insert_crm
  on public.lead_followups for insert to authenticated
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
    and created_by = (select auth.uid())
    and status = 'pending'
    and assigned_to is not null
    and exists (
      select 1 from public.leads l
      where l.id = lead_followups.lead_id
        and l.dealer_id = lead_followups.dealer_id
        and l.archived_at is null
    )
    and exists (
      select 1 from public.profiles p
      where p.id = lead_followups.assigned_to
        and p.dealer_id = lead_followups.dealer_id
        and p.is_active
        and p.role in ('owner', 'admin', 'manager', 'sales')
    )
  );

create policy lead_followups_update_crm
  on public.lead_followups for update to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
  )
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
    and exists (
      select 1 from public.leads l
      where l.id = lead_followups.lead_id
        and l.dealer_id = lead_followups.dealer_id
        and l.archived_at is null
    )
    and (
      lead_followups.assigned_to is null
      or exists (
        select 1 from public.profiles p
        where p.id = lead_followups.assigned_to
          and p.dealer_id = lead_followups.dealer_id
      )
    )
  );

create function public.enforce_lead_followup_lifecycle()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'pending' or new.completed_at is not null or new.cancelled_at is not null then
      raise exception 'New follow-ups must start pending'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id
    or new.dealer_id is distinct from old.dealer_id
    or new.lead_id is distinct from old.lead_id
    or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at then
    raise exception 'Follow-up identity fields are immutable'
      using errcode = '42501';
  end if;

  if old.status <> 'pending' and (
    new.status is distinct from old.status
    or new.scheduled_at is distinct from old.scheduled_at
    or new.note is distinct from old.note
    or (new.assigned_to is distinct from old.assigned_to and new.assigned_to is not null)
  ) then
    raise exception 'Completed or cancelled follow-ups cannot be reopened or edited'
      using errcode = '42501';
  end if;

  if new.assigned_to is not null and new.assigned_to is distinct from old.assigned_to
    and not exists (
      select 1 from public.profiles p
      where p.id = new.assigned_to
        and p.dealer_id = new.dealer_id
        and p.is_active
        and p.role in ('owner', 'admin', 'manager', 'sales')
    ) then
    raise exception 'Follow-ups must be assigned to an active CRM user in the same dealer'
      using errcode = '42501';
  end if;

  if new.status is distinct from old.status then
    if old.status <> 'pending' or new.status not in ('completed', 'cancelled') then
      raise exception 'Invalid follow-up status transition'
        using errcode = '42501';
    end if;
    new.completed_at := case when new.status = 'completed' then pg_catalog.clock_timestamp() else null end;
    new.cancelled_at := case when new.status = 'cancelled' then pg_catalog.clock_timestamp() else null end;
  else
    new.completed_at := old.completed_at;
    new.cancelled_at := old.cancelled_at;
  end if;

  new.updated_at := pg_catalog.clock_timestamp();
  return new;
end;
$$;

revoke all on function public.enforce_lead_followup_lifecycle() from public, anon, authenticated, service_role;

create trigger lead_followups_enforce_lifecycle
  before insert or update on public.lead_followups
  for each row execute function public.enforce_lead_followup_lifecycle();
