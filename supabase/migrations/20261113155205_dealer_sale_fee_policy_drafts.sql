create table public.dealer_sale_fee_policy_versions (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  version integer not null check (version > 0),
  status text not null default 'draft' check (status = 'draft'),
  rules jsonb not null,
  proposed_valid_from date,
  proposed_valid_until date,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint dealer_sale_fee_policy_versions_dealer_version_key unique (dealer_id, version),
  constraint dealer_sale_fee_policy_versions_rules_check check (
    jsonb_typeof(rules) = 'object'
    and coalesce(rules ->> 'schema_version', '') = '1'
  ),
  constraint dealer_sale_fee_policy_versions_dates_check check (
    proposed_valid_from is null
    or proposed_valid_until is null
    or proposed_valid_until >= proposed_valid_from
  )
);

create index dealer_sale_fee_policy_versions_dealer_created_idx
  on public.dealer_sale_fee_policy_versions (dealer_id, created_at desc);

alter table public.dealer_sale_fee_policy_versions enable row level security;
revoke all on public.dealer_sale_fee_policy_versions from public, anon, authenticated, service_role;
grant select on public.dealer_sale_fee_policy_versions to authenticated, service_role;

create policy dealer_sale_fee_policy_versions_select on public.dealer_sale_fee_policy_versions
  for select to authenticated using (
    dealer_id = (select public.current_dealer_id())
    and exists (
      select 1
      from public.profiles p
      where p.id = (select auth.uid())
        and p.dealer_id = dealer_sale_fee_policy_versions.dealer_id
        and p.is_active
        and p.role in ('owner', 'admin')
    )
  );

create or replace function public.create_dealer_sale_fee_policy_draft(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_policy_rules jsonb,
  p_proposed_valid_from date,
  p_proposed_valid_until date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_version integer;
  v_id uuid;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Only the server may create sale fee policy drafts' using errcode = '42501';
  end if;

  if p_dealer_id is null or p_actor_id is null
    or p_policy_rules is null
    or jsonb_typeof(p_policy_rules) <> 'object'
    or p_policy_rules ->> 'schema_version' is distinct from '1'
    or (
      p_proposed_valid_from is not null
      and p_proposed_valid_until is not null
      and p_proposed_valid_until < p_proposed_valid_from
    )
  then
    raise exception 'Invalid sale fee policy draft' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.profiles p
    where p.id = p_actor_id
      and p.dealer_id = p_dealer_id
      and p.is_active
      and p.role in ('owner', 'admin')
  ) then
    raise exception 'Only an active dealer owner or admin may create sale fee policy drafts' using errcode = '42501';
  end if;

  perform 1
  from public.dealers d
  where d.id = p_dealer_id
  for update;
  if not found then
    raise exception 'Dealer not found' using errcode = '22023';
  end if;

  select coalesce(max(v.version), 0) + 1
  into v_version
  from public.dealer_sale_fee_policy_versions v
  where v.dealer_id = p_dealer_id;

  insert into public.dealer_sale_fee_policy_versions (
    dealer_id, version, rules, proposed_valid_from, proposed_valid_until, created_by
  ) values (
    p_dealer_id, v_version, p_policy_rules, p_proposed_valid_from, p_proposed_valid_until, p_actor_id
  )
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'version', v_version, 'status', 'draft');
end;
$function$;

revoke all on function public.create_dealer_sale_fee_policy_draft(uuid, uuid, jsonb, date, date)
  from public, anon, authenticated;
grant execute on function public.create_dealer_sale_fee_policy_draft(uuid, uuid, jsonb, date, date)
  to service_role;
