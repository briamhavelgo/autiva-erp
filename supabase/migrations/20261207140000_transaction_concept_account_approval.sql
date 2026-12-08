create table public.transaction_concept_proposals (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null,
  concept_id uuid not null,
  proposed_account_id uuid not null,
  previous_account_id uuid,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  proposed_by uuid not null,
  proposed_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  rejection_reason text,
  constraint fk_proposal_dealer foreign key (dealer_id)
    references public.dealers (id) on delete cascade,
  constraint fk_proposal_concept foreign key (concept_id)
    references public.transaction_concepts (id) on delete restrict,
  constraint fk_proposal_proposed_account foreign key (proposed_account_id)
    references public.accounting_accounts (id) on delete restrict,
  constraint fk_proposal_previous_account foreign key (previous_account_id)
    references public.accounting_accounts (id) on delete restrict,
  constraint fk_proposal_proposed_by foreign key (proposed_by)
    references public.profiles (id) on delete restrict,
  constraint fk_proposal_decided_by foreign key (decided_by)
    references public.profiles (id) on delete restrict,
  constraint transaction_concept_proposals_decision_check check (
    (status = 'pending' and decided_by is null and decided_at is null and previous_account_id is null)
    or (status = 'approved' and decided_by is not null and decided_at is not null)
    or (status = 'rejected' and decided_by is not null and decided_at is not null and previous_account_id is null)
  )
);

create unique index transaction_concept_proposals_pending_key
  on public.transaction_concept_proposals (concept_id) where status = 'pending';
create index transaction_concept_proposals_dealer_status_idx
  on public.transaction_concept_proposals (dealer_id, status);

create table public.transaction_concept_approvers (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null,
  profile_id uuid not null,
  designated_by uuid not null,
  designated_at timestamptz not null default now(),
  is_active boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint fk_approver_dealer foreign key (dealer_id)
    references public.dealers (id) on delete cascade,
  constraint fk_approver_profile foreign key (profile_id)
    references public.profiles (id) on delete restrict,
  constraint fk_approver_designated_by foreign key (designated_by)
    references public.profiles (id) on delete restrict,
  constraint transaction_concept_approvers_dealer_profile_key unique (dealer_id, profile_id)
);

create trigger transaction_concept_approvers_set_updated_at
before update on public.transaction_concept_approvers
for each row execute function public.set_updated_at();

create function public.validate_transaction_concept_approver()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_profile public.profiles%rowtype;
begin
  if new.is_active then
    select p.* into v_profile
    from public.profiles p
    where p.id = new.profile_id
    for update;

    if not found
      or not v_profile.is_active
      or v_profile.dealer_id is distinct from new.dealer_id
      or v_profile.role::text not in ('viewer', 'owner', 'admin', 'manager', 'finance') then
      raise exception 'El contador debe ser un perfil activo del concesionario con acceso a finanzas.'
        using errcode = '23514';
    end if;
    if new.profile_id = new.designated_by
      or (auth.uid() is not null and new.profile_id = auth.uid()) then
      raise exception 'No puede designarse a sí mismo como contador.'
        using errcode = '23514';
    end if;
    if auth.uid() is not null and new.designated_by is distinct from auth.uid() then
      raise exception 'Solo puede designar al contador el usuario de la sesión.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$function$;

create trigger transaction_concept_approvers_validate_profile
before insert or update of dealer_id, profile_id, designated_by, is_active
on public.transaction_concept_approvers
for each row execute function public.validate_transaction_concept_approver();

alter table public.transaction_concept_proposals enable row level security;
alter table public.transaction_concept_approvers enable row level security;

revoke all on public.transaction_concept_proposals from public, anon, authenticated, service_role;
grant select on public.transaction_concept_proposals to authenticated, service_role;
revoke all on public.transaction_concept_approvers from public, anon, authenticated, service_role;
grant select on public.transaction_concept_approvers to authenticated, service_role;
grant insert (dealer_id, profile_id, designated_by, designated_at, is_active)
  on public.transaction_concept_approvers to authenticated;
grant update (designated_by, designated_at, is_active)
  on public.transaction_concept_approvers to authenticated;

create policy transaction_concept_proposals_select
on public.transaction_concept_proposals for select to authenticated
using (
  (dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'finance', 'viewer'])))
  or (select public.is_superadmin())
);

create policy transaction_concept_approvers_select
on public.transaction_concept_approvers for select to authenticated
using (
  (dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'finance', 'viewer'])))
  or (select public.is_superadmin())
);

create policy transaction_concept_approvers_insert
on public.transaction_concept_approvers for insert to authenticated
with check (
  dealer_id = (select public.current_dealer_id())
  and (select public.has_role(array['owner', 'admin']))
);

create policy transaction_concept_approvers_update
on public.transaction_concept_approvers for update to authenticated
using (
  dealer_id = (select public.current_dealer_id())
  and (select public.has_role(array['owner', 'admin']))
)
with check (
  dealer_id = (select public.current_dealer_id())
  and (select public.has_role(array['owner', 'admin']))
);

-- Column ACLs, rather than a session setting, are the account_id write barrier.
do $acl$
begin
  if has_table_privilege('authenticated', 'public.transaction_concepts', 'INSERT')
    or has_table_privilege('authenticated', 'public.transaction_concepts', 'UPDATE')
    or has_table_privilege('service_role', 'public.transaction_concepts', 'INSERT')
    or has_table_privilege('service_role', 'public.transaction_concepts', 'UPDATE')
    or has_column_privilege('authenticated', 'public.transaction_concepts', 'account_id', 'INSERT')
    or has_column_privilege('authenticated', 'public.transaction_concepts', 'account_id', 'UPDATE')
    or has_column_privilege('service_role', 'public.transaction_concepts', 'account_id', 'INSERT')
    or has_column_privilege('service_role', 'public.transaction_concepts', 'account_id', 'UPDATE') then
    execute 'revoke insert, update on public.transaction_concepts from public, authenticated, service_role';
  end if;
  execute 'revoke insert (account_id), update (account_id) on public.transaction_concepts from public, authenticated, service_role';
  if has_table_privilege('authenticated', 'public.transaction_concepts', 'INSERT')
    or has_table_privilege('authenticated', 'public.transaction_concepts', 'UPDATE')
    or has_table_privilege('service_role', 'public.transaction_concepts', 'INSERT')
    or has_table_privilege('service_role', 'public.transaction_concepts', 'UPDATE')
    or has_column_privilege('authenticated', 'public.transaction_concepts', 'account_id', 'INSERT')
    or has_column_privilege('authenticated', 'public.transaction_concepts', 'account_id', 'UPDATE')
    or has_column_privilege('service_role', 'public.transaction_concepts', 'account_id', 'INSERT')
    or has_column_privilege('service_role', 'public.transaction_concepts', 'account_id', 'UPDATE') then
    raise exception 'Direct INSERT/UPDATE privileges remain on transaction_concepts.';
  end if;
end;
$acl$;
grant insert (id, dealer_id, name, scope, direction, is_active, created_by, created_at, updated_at)
  on public.transaction_concepts to authenticated, service_role;
grant update (dealer_id, name, scope, direction, is_active, created_by, created_at, updated_at)
  on public.transaction_concepts to authenticated, service_role;

create function public.propose_transaction_concept_account(p_concept_id uuid, p_account_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_dealer_id uuid := public.current_dealer_id();
  v_profile public.profiles%rowtype;
  v_concept public.transaction_concepts%rowtype;
  v_account public.accounting_accounts%rowtype;
  v_proposal_id uuid;
begin
  if v_actor is null or v_dealer_id is null then
    raise exception 'Sesión inválida o concesionario no disponible.' using errcode = '42501';
  end if;

  select p.* into v_profile
  from public.profiles p where p.id = v_actor for update;
  if not found or not v_profile.is_active or v_profile.dealer_id <> v_dealer_id
    or v_profile.role::text not in ('owner', 'admin', 'manager', 'finance') then
    raise exception 'Se requiere acceso de escritura a finanzas para proponer una cuenta.'
      using errcode = '42501';
  end if;

  select c.* into v_concept
  from public.transaction_concepts c
  where c.id = p_concept_id and c.dealer_id = v_dealer_id
  for update;
  if not found or not v_concept.is_active then
    raise exception 'El concepto debe pertenecer al concesionario y estar activo.'
      using errcode = '23514';
  end if;

  select a.* into v_account
  from public.accounting_accounts a where a.id = p_account_id for update;
  if not found or v_account.dealer_id <> v_dealer_id or not v_account.is_active or not v_account.is_postable then
    raise exception 'La cuenta debe pertenecer al concesionario, estar activa y ser imputable.'
      using errcode = '23514';
  end if;
  if v_concept.account_id is not distinct from p_account_id then
    raise exception 'La cuenta propuesta ya está asignada al concepto.'
      using errcode = '23514';
  end if;

  insert into public.transaction_concept_proposals
    (dealer_id, concept_id, proposed_account_id, proposed_by)
  values (v_dealer_id, p_concept_id, p_account_id, v_actor)
  returning id into v_proposal_id;
  return v_proposal_id;
exception
  when unique_violation then
    raise exception 'Ya existe una propuesta pendiente para este concepto.'
      using errcode = '23505';
end;
$function$;

create function public.decide_transaction_concept_account(
  p_proposal_id uuid,
  p_decision text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_dealer_id uuid := public.current_dealer_id();
  v_proposal public.transaction_concept_proposals%rowtype;
  v_profile public.profiles%rowtype;
  v_approver public.transaction_concept_approvers%rowtype;
  v_concept public.transaction_concepts%rowtype;
  v_account public.accounting_accounts%rowtype;
  v_id uuid;
begin
  if p_decision not in ('approved', 'rejected') then
    raise exception 'La decisión debe ser aprobada o rechazada.' using errcode = '22023';
  end if;
  if v_actor is null or v_dealer_id is null then
    raise exception 'Sesión inválida o concesionario no disponible.' using errcode = '42501';
  end if;

  select p.* into v_proposal
  from public.transaction_concept_proposals p
  where p.id = p_proposal_id and p.dealer_id = v_dealer_id
  for update;
  if not found then
    raise exception 'La propuesta no existe en este concesionario.' using errcode = '42501';
  end if;
  if v_proposal.status <> 'pending' then
    raise exception 'La propuesta ya fue decidida.' using errcode = '23514';
  end if;

  if p_decision = 'rejected' and v_actor = v_proposal.proposed_by then
    select p.* into v_profile
    from public.profiles p where p.id = v_actor for update;
    if not found or not v_profile.is_active or v_profile.dealer_id <> v_dealer_id
      or v_profile.role::text not in ('owner', 'admin', 'manager', 'finance', 'viewer') then
      raise exception 'Se requiere acceso de lectura a finanzas para retirar la propuesta.'
        using errcode = '42501';
    end if;

    update public.transaction_concept_proposals
    set status = 'rejected', decided_by = v_actor, decided_at = now(),
        rejection_reason = p_reason
    where id = v_proposal.id;
    return;
  end if;

  select a.* into v_approver
  from public.transaction_concept_approvers a
  where a.dealer_id = v_dealer_id and a.profile_id = v_actor
  for update;
  if not found or not v_approver.is_active then
    raise exception 'Se requiere una designación vigente de contador para decidir.'
      using errcode = '42501';
  end if;

  -- Designation changes also lock this row before the target profile in their trigger.
  select p.* into v_profile
  from public.profiles p where p.id = v_actor for update;
  if not found or not v_profile.is_active or v_profile.dealer_id <> v_dealer_id
    or v_profile.role::text not in ('owner', 'admin', 'manager', 'finance', 'viewer') then
    raise exception 'Se requiere acceso de lectura a finanzas para decidir.'
      using errcode = '42501';
  end if;

  if p_decision = 'approved' and v_actor = v_proposal.proposed_by then
    raise exception 'No puede aprobar su propia propuesta.'
      using errcode = '42501';
  end if;

  if p_decision = 'approved' then
    select c.* into v_concept
    from public.transaction_concepts c
    where c.id = v_proposal.concept_id and c.dealer_id = v_dealer_id
    for update;
    if not found or not v_concept.is_active then
      raise exception 'El concepto debe pertenecer al concesionario y estar activo para aprobar.'
        using errcode = '23514';
    end if;

    for v_id in
      select a.id
      from public.accounting_accounts a
      where a.id = v_proposal.proposed_account_id
         or a.id = v_concept.account_id
      order by a.id
      for update
    loop
      null;
    end loop;

    select a.* into v_account
    from public.accounting_accounts a
    where a.id = v_proposal.proposed_account_id;
    if not found or v_account.dealer_id <> v_dealer_id
      or not v_account.is_active or not v_account.is_postable then
      raise exception 'La cuenta propuesta debe pertenecer al concesionario, estar activa y ser imputable.'
        using errcode = '23514';
    end if;
    if v_concept.account_id is not null and not exists (
      select 1 from public.accounting_accounts a
      where a.id = v_concept.account_id and a.dealer_id = v_dealer_id
        and a.is_active and a.is_postable
    ) then
      raise exception 'La cuenta vigente debe pertenecer al concesionario, estar activa y ser imputable.'
        using errcode = '23514';
    end if;

    update public.transaction_concepts
    set account_id = v_proposal.proposed_account_id
    where id = v_concept.id;
    update public.transaction_concept_proposals
    set status = 'approved', decided_by = v_actor, decided_at = now(),
        previous_account_id = v_concept.account_id, rejection_reason = null
    where id = v_proposal.id;
  else
    update public.transaction_concept_proposals
    set status = 'rejected', decided_by = v_actor, decided_at = now(),
        rejection_reason = p_reason
    where id = v_proposal.id;
  end if;
end;
$function$;

revoke all on function public.validate_transaction_concept_approver() from public, anon, authenticated;
revoke all on function public.propose_transaction_concept_account(uuid, uuid) from public, anon, authenticated;
revoke all on function public.decide_transaction_concept_account(uuid, text, text) from public, anon, authenticated;
grant execute on function public.propose_transaction_concept_account(uuid, uuid) to authenticated;
grant execute on function public.decide_transaction_concept_account(uuid, text, text) to authenticated;

-- Hallazgo F: no se puede desactivar una cuenta contable usada por un concepto activo o una propuesta pendiente.
create or replace function public.guard_accounting_account_updates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if (new.code is distinct from old.code or new.type is distinct from old.type)
    and exists (
      select 1
      from public.journal_lines line
      where line.dealer_id = old.dealer_id
        and line.account_id = old.id
    )
  then
    raise exception 'No se puede cambiar el código o tipo de una cuenta con movimientos.'
      using errcode = '23514';
  end if;

  if old.is_active and not new.is_active then
    if exists (
      select 1
      from public.accounting_posting_rules rule
      where rule.dealer_id = old.dealer_id
        and rule.account_id = old.id
    ) then
      raise exception 'No se puede desactivar una cuenta usada por una regla de contabilización activa.'
        using errcode = '23514';
    end if;

    if exists (
      select 1
      from public.bank_accounts bank
      where bank.dealer_id = old.dealer_id
        and bank.accounting_account_id = old.id
    ) or exists (
      select 1
      from public.cash_boxes box
      where box.dealer_id = old.dealer_id
        and (box.accounting_account_id = old.id or box.adjustment_account_id = old.id)
    ) then
      raise exception 'No se puede desactivar una cuenta contable ligada a un banco o a una caja.'
        using errcode = '23514';
    end if;

    if exists (
      select 1
      from public.transaction_concepts concept
      where concept.dealer_id = old.dealer_id
        and concept.is_active
        and concept.account_id = old.id
    ) or exists (
      select 1
      from public.transaction_concept_proposals proposal
      where proposal.dealer_id = old.dealer_id
        and proposal.status = 'pending'
        and proposal.proposed_account_id = old.id
    ) then
      raise exception 'No se puede desactivar una cuenta contable usada por un concepto activo o una propuesta pendiente.'
        using errcode = '23514';
    end if;

    if coalesce((
      select sum(line.base_debit - line.base_credit)
      from public.journal_lines line
      join public.journal_entries entry
        on entry.dealer_id = line.dealer_id
       and entry.id = line.entry_id
      where line.dealer_id = old.dealer_id
        and line.account_id = old.id
        and entry.status <> 'draft'
    ), 0) <> 0 then
      raise exception 'No se puede desactivar una cuenta con saldo distinto de cero.'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function public.guard_accounting_account_updates() from public, anon, authenticated;
