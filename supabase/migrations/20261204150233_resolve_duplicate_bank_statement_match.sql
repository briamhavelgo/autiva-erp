create or replace function public.resolve_duplicate_bank_statement_match(
  p_dealer_id uuid,
  p_line_id uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_id uuid := auth.uid();
  v_role text;
  v_active boolean;
  v_transaction_id uuid;
  v_group_size integer;
  v_selected_in_group boolean;
  v_released_line_ids uuid[];
begin
  select p.role::text, p.is_active
  into v_role, v_active
  from public.profiles p
  where p.id = v_actor_id
    and p.dealer_id = p_dealer_id;

  if v_actor_id is null or v_active is distinct from true
    or v_role not in ('owner', 'admin', 'manager', 'finance')
  then
    raise exception 'Not authorized to resolve bank statement matches'
      using errcode = '42501';
  end if;

  select l.matched_transaction_id
  into v_transaction_id
  from public.bank_statement_lines l
  where l.dealer_id = p_dealer_id
    and l.id = p_line_id
    and l.status = 'matched'
    and l.matched_transaction_id is not null;

  if not found then
    raise exception 'The selected line is not part of a duplicate matched group'
      using errcode = '55000';
  end if;

  -- Follow the matching trigger's transaction-then-lines lock order. NOWAIT
  -- prevents deadlocks with updates that already hold a statement-line row.
  perform 1
  from public.transactions t
  where t.dealer_id = p_dealer_id
    and t.id = v_transaction_id
  for update nowait;

  if not found then
    raise exception 'The selected line is not part of a duplicate matched group'
      using errcode = '55000';
  end if;

  perform 1
  from public.bank_statement_lines l
  where l.dealer_id = p_dealer_id
    and l.status = 'matched'
    and l.matched_transaction_id = v_transaction_id
  order by l.id
  for update nowait;

  select exists (
    select 1
    from public.bank_statement_lines l
    where l.dealer_id = p_dealer_id
      and l.status = 'matched'
      and l.matched_transaction_id = v_transaction_id
      and l.id = p_line_id
  )
  into v_selected_in_group;

  select count(*)::integer
  into v_group_size
  from public.bank_statement_lines l
  where l.dealer_id = p_dealer_id
    and l.status = 'matched'
    and l.matched_transaction_id = v_transaction_id;

  if not v_selected_in_group or v_group_size < 2 then
    raise exception 'The selected line is not part of a duplicate matched group'
      using errcode = '55000';
  end if;

  select array_agg(l.id order by l.id)
  into v_released_line_ids
  from public.bank_statement_lines l
  where l.dealer_id = p_dealer_id
    and l.status = 'matched'
    and l.matched_transaction_id = v_transaction_id
    and l.id <> p_line_id;

  update public.bank_statement_lines l
  set status = 'unmatched',
      matched_transaction_id = null,
      matched_journal_entry_id = null,
      matched_by = null,
      matched_at = null
  where l.dealer_id = p_dealer_id
    and l.id = any(v_released_line_ids);

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    p_dealer_id,
    v_actor_id,
    'bank_statement_duplicate_match_resolved',
    'bank_statement_lines',
    p_line_id::text,
    pg_catalog.jsonb_build_object('released_line_ids', v_released_line_ids)
  );

  return pg_catalog.cardinality(v_released_line_ids);
end;
$$;

revoke all on function public.resolve_duplicate_bank_statement_match(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.resolve_duplicate_bank_statement_match(uuid, uuid)
  to authenticated;
