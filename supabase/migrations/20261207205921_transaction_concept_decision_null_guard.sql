create or replace function public.decide_transaction_concept_account(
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
  if p_decision is null or p_decision not in ('approved', 'rejected') then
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

revoke all on function public.decide_transaction_concept_account(uuid, text, text) from public, anon, authenticated;
grant execute on function public.decide_transaction_concept_account(uuid, text, text) to authenticated;
