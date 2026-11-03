create table public.lead_activities (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  lead_id uuid not null references public.leads (id) on delete restrict,
  activity_type text not null check (activity_type in ('note', 'stage_changed', 'assignment_changed')),
  note text,
  old_stage public.lead_stage,
  new_stage public.lead_stage,
  old_assigned_to uuid,
  new_assigned_to uuid,
  actor_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint lead_activities_payload_check check (
    (activity_type = 'note'
      and note is not null
      and char_length(btrim(note)) between 1 and 2000
      and old_stage is null and new_stage is null
      and old_assigned_to is null and new_assigned_to is null)
    or (activity_type = 'stage_changed'
      and note is null
      and old_stage is not null and new_stage is not null
      and old_assigned_to is null and new_assigned_to is null)
    or (activity_type = 'assignment_changed'
      and note is null
      and old_stage is null and new_stage is null
      and old_assigned_to is distinct from new_assigned_to)
  )
);

create index lead_activities_dealer_lead_created_idx
  on public.lead_activities (dealer_id, lead_id, created_at desc);

alter table public.lead_activities enable row level security;
revoke all on table public.lead_activities from public, anon, authenticated, service_role;
grant select on table public.lead_activities to authenticated;
grant insert (dealer_id, lead_id, activity_type, note) on table public.lead_activities to authenticated;

create policy lead_activities_read_crm
  on public.lead_activities for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
  );

create policy lead_activities_add_note
  on public.lead_activities for insert to authenticated
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales']))
    and actor_id = (select auth.uid())
    and activity_type = 'note'
    and old_stage is null and new_stage is null
    and old_assigned_to is null and new_assigned_to is null
    and exists (
      select 1 from public.leads l
      where l.id = lead_activities.lead_id
        and l.dealer_id = lead_activities.dealer_id
        and l.archived_at is null
    )
  );

create function public.record_lead_stage_and_assignment_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.stage is distinct from old.stage then
    insert into public.lead_activities (
      dealer_id, lead_id, activity_type, actor_id, old_stage, new_stage
    ) values (
      new.dealer_id, new.id, 'stage_changed', auth.uid(), old.stage, new.stage
    );
  end if;

  if new.assigned_to is distinct from old.assigned_to then
    insert into public.lead_activities (
      dealer_id, lead_id, activity_type, actor_id, old_assigned_to, new_assigned_to
    ) values (
      new.dealer_id, new.id, 'assignment_changed', auth.uid(), old.assigned_to, new.assigned_to
    );
  end if;

  return new;
end;
$$;

revoke all on function public.record_lead_stage_and_assignment_activity()
  from public, anon, authenticated, service_role;

create trigger leads_record_activity_after_update
  after update of stage, assigned_to on public.leads
  for each row
  when (old.stage is distinct from new.stage or old.assigned_to is distinct from new.assigned_to)
  execute function public.record_lead_stage_and_assignment_activity();
