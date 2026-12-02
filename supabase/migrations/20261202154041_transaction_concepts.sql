create table public.transaction_concepts (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  scope text not null check (scope in ('banco', 'caja', 'gasto')),
  direction text not null check (direction in ('entrada', 'salida')),
  account_id uuid references public.accounting_accounts (id) on delete restrict,
  is_active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index transaction_concepts_dealer_name_key
  on public.transaction_concepts (dealer_id, lower(btrim(name)));

create or replace function public.validate_transaction_concept_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.account_id is not null and not exists (
    select 1
    from public.accounting_accounts a
    where a.id = new.account_id
      and a.dealer_id = new.dealer_id
      and a.is_active
      and a.is_postable
  ) then
    raise exception 'La cuenta debe pertenecer al concesionario, estar activa y ser imputable.'
      using errcode = '23514';
  end if;
  return new;
end;
$function$;

create trigger transaction_concepts_validate_account
before insert or update of dealer_id, account_id on public.transaction_concepts
for each row execute function public.validate_transaction_concept_account();

create trigger transaction_concepts_set_updated_at
before update on public.transaction_concepts
for each row execute function public.set_updated_at();

alter table public.transaction_concepts enable row level security;
revoke all on public.transaction_concepts from public, anon, authenticated;
grant select, insert, update on public.transaction_concepts to authenticated;
grant all on public.transaction_concepts to service_role;
revoke delete on public.transaction_concepts from authenticated;

create policy transaction_concepts_select on public.transaction_concepts
for select to authenticated
using (
  dealer_id = (select public.current_dealer_id())
  and (select public.has_role(array['owner', 'admin', 'manager', 'finance', 'viewer']))
  or (select public.is_superadmin())
);

create policy transaction_concepts_insert on public.transaction_concepts
for insert to authenticated
with check (
  dealer_id = (select public.current_dealer_id())
  and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))
);

create policy transaction_concepts_update on public.transaction_concepts
for update to authenticated
using (
  dealer_id = (select public.current_dealer_id())
  and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))
)
with check (
  dealer_id = (select public.current_dealer_id())
  and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))
);

revoke all on function public.validate_transaction_concept_account() from public, anon, authenticated;

alter table public.transactions
  add column concept_id uuid references public.transaction_concepts (id) on delete restrict,
  add column concept_name text;

create or replace function public.set_transaction_concept_snapshot()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_name text;
begin
  if tg_op = 'UPDATE'
    and new.dealer_id is not distinct from old.dealer_id
    and new.concept_id is not distinct from old.concept_id then
    new.concept_name := old.concept_name;
    return new;
  end if;

  if new.concept_id is null then
    if new.concept_name is not null then
      raise exception 'concept_name requiere concept_id.'
        using errcode = '23514';
    end if;
    return new;
  end if;

  select c.name
  into v_name
  from public.transaction_concepts c
  where c.id = new.concept_id
    and c.dealer_id = new.dealer_id
    and c.is_active;

  if not found then
    raise exception 'El concepto debe pertenecer al concesionario y estar activo.'
      using errcode = '23514';
  end if;

  new.concept_name := v_name;
  return new;
end;
$function$;

create trigger transactions_set_concept_name
before insert or update of dealer_id, concept_id, concept_name on public.transactions
for each row execute function public.set_transaction_concept_snapshot();

revoke all on function public.set_transaction_concept_snapshot() from public, anon, authenticated;
