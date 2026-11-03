create table public.dealer_lead_stages (
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  stage_key text not null check (stage_key ~ '^[a-z][a-z0-9_-]{0,49}$'),
  label text not null check (char_length(btrim(label)) between 2 and 60),
  category text not null check (category in ('open', 'won', 'lost')),
  sort_order integer not null check (sort_order between 0 and 10000),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (dealer_id, stage_key)
);

revoke all on table public.dealer_lead_stages from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.dealer_lead_stages to authenticated;
grant all on table public.dealer_lead_stages to service_role;

alter table public.dealer_lead_stages enable row level security;

create policy dealer_lead_stages_read_tenant
  on public.dealer_lead_stages for select to authenticated
  using (dealer_id = (select public.current_dealer_id()));

create policy dealer_lead_stages_insert_manager
  on public.dealer_lead_stages for insert to authenticated
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager']))
  );

create policy dealer_lead_stages_update_manager
  on public.dealer_lead_stages for update to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager']))
  )
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager']))
  );

create policy dealer_lead_stages_delete_manager
  on public.dealer_lead_stages for delete to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager']))
  );

create function public.seed_dealer_lead_stages()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.dealer_lead_stages (dealer_id, stage_key, label, category, sort_order, is_default)
  values
    (new.id, 'new', 'Nuevo', 'open', 10, true),
    (new.id, 'contacted', 'Contactado', 'open', 20, true),
    (new.id, 'qualified', 'Calificado', 'open', 30, true),
    (new.id, 'proposal', 'Propuesta', 'open', 40, true),
    (new.id, 'negotiation', 'Negociación', 'open', 50, true),
    (new.id, 'won', 'Ganado', 'won', 60, true),
    (new.id, 'lost', 'Perdido', 'lost', 70, true);
  return new;
end;
$$;

revoke all on function public.seed_dealer_lead_stages() from public, anon, authenticated, service_role;

create trigger dealers_seed_lead_stages_after_insert
  after insert on public.dealers
  for each row execute function public.seed_dealer_lead_stages();

insert into public.dealer_lead_stages (dealer_id, stage_key, label, category, sort_order, is_default)
select d.id, s.stage_key, s.label, s.category, s.sort_order, true
from public.dealers d
cross join (values
  ('new', 'Nuevo', 'open', 10),
  ('contacted', 'Contactado', 'open', 20),
  ('qualified', 'Calificado', 'open', 30),
  ('proposal', 'Propuesta', 'open', 40),
  ('negotiation', 'Negociación', 'open', 50),
  ('won', 'Ganado', 'won', 60),
  ('lost', 'Perdido', 'lost', 70)
) as s(stage_key, label, category, sort_order)
on conflict (dealer_id, stage_key) do nothing;

alter table public.leads alter column stage drop default;
drop trigger leads_record_activity_after_update on public.leads;
alter table public.leads alter column stage type text using stage::text;
alter table public.leads alter column stage set default 'new';

drop policy lead_activities_add_note on public.lead_activities;
alter table public.lead_activities drop constraint lead_activities_payload_check;
alter table public.lead_activities
  alter column old_stage type text using old_stage::text,
  alter column new_stage type text using new_stage::text,
  add column reason text;

alter table public.lead_activities add constraint lead_activities_payload_check check (
  (activity_type = 'note'
    and note is not null
    and char_length(btrim(note)) between 1 and 2000
    and old_stage is null and new_stage is null
    and old_assigned_to is null and new_assigned_to is null
    and reason is null)
  or (activity_type = 'stage_changed'
    and note is null
    and old_stage is not null and new_stage is not null
    and old_assigned_to is null and new_assigned_to is null
    and (reason is null or char_length(btrim(reason)) between 3 and 500))
  or (activity_type = 'assignment_changed'
    and note is null
    and old_stage is null and new_stage is null
    and old_assigned_to is distinct from new_assigned_to
    and reason is null)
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
    and reason is null
    and exists (
      select 1 from public.leads l
      where l.id = lead_activities.lead_id
        and l.dealer_id = lead_activities.dealer_id
        and l.archived_at is null
    )
  );

update public.leads
set lost_reason = 'No especificado (registro anterior)'
where stage = 'lost' and nullif(btrim(lost_reason), '') is null;

alter table public.leads
  add constraint leads_dealer_stage_fkey
  foreign key (dealer_id, stage)
  references public.dealer_lead_stages (dealer_id, stage_key)
  on delete restrict;

drop type public.lead_stage;

create function public.enforce_lead_stage_state()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_category text;
  v_old_category text;
begin
  select s.category into v_category
  from public.dealer_lead_stages s
  where s.dealer_id = new.dealer_id and s.stage_key = new.stage;
  if not found then
    raise exception 'Lead stage does not exist for dealer'
      using errcode = '23503';
  end if;

  if v_category = 'lost' then
    if tg_op = 'UPDATE' then
      select s.category into v_old_category
      from public.dealer_lead_stages s
      where s.dealer_id = old.dealer_id and s.stage_key = old.stage;
    end if;
    if nullif(btrim(new.lost_reason), '') is null and v_old_category = 'lost' then
      new.lost_reason := old.lost_reason;
    end if;
    if char_length(btrim(coalesce(new.lost_reason, ''))) not between 3 and 500 then
      raise exception 'A loss reason between 3 and 500 characters is required'
        using errcode = '23514';
    end if;
    new.lost_reason := btrim(new.lost_reason);
    new.won_at := null;
  elsif v_category = 'won' then
    if tg_op = 'INSERT' then
      new.won_at := coalesce(new.won_at, pg_catalog.now());
    else
      select s.category into v_old_category
      from public.dealer_lead_stages s
      where s.dealer_id = old.dealer_id and s.stage_key = old.stage;
      new.won_at := case
        when v_old_category = 'won' then coalesce(old.won_at, pg_catalog.now())
        else pg_catalog.now()
      end;
    end if;
    new.lost_reason := null;
  else
    new.won_at := null;
    new.lost_reason := null;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_lead_stage_state() from public, anon, authenticated, service_role;

create trigger leads_enforce_stage_state
  before insert or update of dealer_id, stage, lost_reason, won_at on public.leads
  for each row execute function public.enforce_lead_stage_state();

create or replace function public.record_lead_stage_and_assignment_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.stage is distinct from old.stage then
    insert into public.lead_activities (
      dealer_id, lead_id, activity_type, actor_id, old_stage, new_stage, reason
    ) values (
      new.dealer_id, new.id, 'stage_changed', auth.uid(), old.stage, new.stage,
      case when exists (
        select 1 from public.dealer_lead_stages s
        where s.dealer_id = new.dealer_id and s.stage_key = new.stage and s.category = 'lost'
      ) then new.lost_reason else null end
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

create function public.enforce_lead_stage_config()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.is_default then
      raise exception 'Default lead stages cannot be deleted'
        using errcode = '42501';
    end if;
    return old;
  end if;

  if (
    new.stage_key is distinct from old.stage_key
    or new.category is distinct from old.category
    or new.is_default is distinct from old.is_default
  ) then
    raise exception 'Stage key, outcome category, and default status are immutable'
      using errcode = '42501';
  end if;

  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function public.enforce_lead_stage_config() from public, anon, authenticated, service_role;

create trigger dealer_lead_stages_enforce_config
  before update or delete on public.dealer_lead_stages
  for each row execute function public.enforce_lead_stage_config();
