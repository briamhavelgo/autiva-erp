alter table public.leads
  add column archived_at timestamptz,
  add column archived_by uuid references public.profiles (id) on delete set null,
  add column phone_normalized text generated always as (
    nullif(pg_catalog.regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g'), '')
  ) stored,
  add column email_normalized text generated always as (
    nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(email, ''))), '')
  ) stored;

create index leads_dealer_archive_created_idx
  on public.leads (dealer_id, archived_at, created_at desc);

create index leads_dealer_phone_normalized_idx
  on public.leads (dealer_id, phone_normalized)
  where archived_at is null and phone_normalized is not null;

create index leads_dealer_email_normalized_idx
  on public.leads (dealer_id, email_normalized)
  where archived_at is null and email_normalized is not null;

create or replace function public.enforce_lead_assignment_and_archive_metadata()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.archived_at := null;
    new.archived_by := null;
  elsif new.archived_at is distinct from old.archived_at then
    if new.archived_at is null then
      new.archived_by := null;
    else
      new.archived_at := pg_catalog.now();
      new.archived_by := auth.uid();
    end if;
  else
    new.archived_by := old.archived_by;
  end if;

  if tg_op = 'INSERT'
    or new.assigned_to is distinct from old.assigned_to
    or new.dealer_id is distinct from old.dealer_id
  then
    if new.assigned_to is not null and not exists (
      select 1
      from public.profiles p
      where p.id = new.assigned_to
        and p.dealer_id = new.dealer_id
        and p.is_active
        and p.role::text = any (array['owner', 'admin', 'manager', 'sales']::text[])
    ) then
      raise exception 'Lead assignee must be an active CRM user in the same dealer'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_lead_assignment_and_archive_metadata()
  from public, anon, authenticated;

create trigger leads_validate_assignment_and_archive
  before insert or update on public.leads
  for each row execute function public.enforce_lead_assignment_and_archive_metadata();

drop policy if exists tenant_delete on public.leads;
revoke delete on public.leads from anon, authenticated;
grant select, insert, update on public.leads to authenticated;
