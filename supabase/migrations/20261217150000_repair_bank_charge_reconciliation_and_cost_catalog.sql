-- Preserve catalog guards and the existing reconciliation contract after the finance integrations.

create or replace function public.guard_vehicle_cost_types()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op = 'DELETE' then
    -- A direct delete must not remove Compra. The dealer FK may cascade
    -- only after an authorized delete of the parent row.
    if (old.is_system or old.code = 'purchase')
       and exists (select 1 from public.dealers d where d.id = old.dealer_id) then
      raise exception 'No se puede eliminar el tipo de costo del sistema (%).', old.code;
    end if;
    return old;
  end if;

  if new.code is distinct from old.code then
    raise exception 'El código del tipo de costo no se puede modificar.';
  end if;

  if old.is_system or old.code = 'purchase' then
    if new.is_active is distinct from true then
      raise exception 'El tipo de costo "Compra" (purchase) no se puede desactivar.';
    end if;
    if btrim(new.name) is distinct from old.name then
      raise exception 'El tipo de costo "Compra" (purchase) no se puede renombrar.';
    end if;
    new.is_system := true;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

revoke all on function public.trg_seed_vehicle_cost_types_on_dealer() from public, anon, authenticated, service_role;
revoke all on function public.guard_vehicle_cost_types() from public, anon, authenticated, service_role;
revoke all on function public.guard_active_vehicle_cost_type() from public, anon, authenticated, service_role;
revoke all on function public.guard_bank_charge_type_account() from public, anon, authenticated, service_role;
revoke all on function public.guard_bank_charge_link() from public, anon, authenticated, service_role;
revoke all on function public.enforce_transaction_attachment() from public, anon, authenticated, service_role;

create or replace function public.create_bank_charge_credit_from_line_inner(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_line_id uuid,
  p_concept_id uuid default null,
  p_counterparty text default null,
  p_ncf text default null,
  p_note text default null,
  p_bank_charge_type text default null,
  p_linked_transaction_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_bank_account_id uuid;
  v_bank public.bank_accounts%rowtype;
  v_line public.bank_statement_lines%rowtype;
  v_concept public.transaction_concepts%rowtype;
  v_doc_kind text;
  v_type text;
  v_amount numeric(14,2);
  v_ncf text := nullif(btrim(coalesce(p_ncf, '')), '');
  v_note text;
  v_transaction_id uuid;
  v_charge_type text := nullif(btrim(coalesce(p_bank_charge_type, '')), '');
  v_linked_transaction_id uuid := p_linked_transaction_id;
  v_posting_account_id uuid;
  v_entry_id uuid;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Only the server finance flow may create bank documents' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select l.bank_account_id into v_bank_account_id
  from public.bank_statement_lines l
  where l.id = p_line_id and l.dealer_id = p_dealer_id;

  if not found then
    raise exception 'La línea del extracto bancario no existe' using errcode = 'P0002';
  end if;

  -- T5a antes de T7 para respetar el orden de bloqueos con triggers de saldo.
  select * into v_bank
  from public.bank_accounts b
  where b.id = v_bank_account_id and b.dealer_id = p_dealer_id
  for update;

  if not found or not v_bank.is_active then
    raise exception 'La cuenta bancaria no está activa' using errcode = '23514';
  end if;

  select * into v_line
  from public.bank_statement_lines l
  where l.id = p_line_id and l.dealer_id = p_dealer_id
  for update;

  if not found then
    raise exception 'La línea del extracto bancario no existe' using errcode = 'P0002';
  end if;
  if v_line.bank_account_id is distinct from v_bank_account_id then
    raise exception 'La cuenta de la línea cambió durante el registro; reintenta la operación' using errcode = '40001';
  end if;
  perform public.assert_bank_reconciliation_open(p_dealer_id, v_line.bank_account_id, v_line.posted_on);

  if v_line.status <> 'unmatched' then
    raise exception 'Solo se pueden generar cargos o créditos desde líneas pendientes' using errcode = '23514';
  end if;

  if v_line.debit_cents > 0 and v_line.credit_cents = 0 then
    v_doc_kind := 'bank_charge';
    v_type := 'expense';
    v_amount := round(v_line.debit_cents / 100.0, 2);
  elsif v_line.credit_cents > 0 and v_line.debit_cents = 0 then
    v_doc_kind := 'bank_credit';
    v_type := 'income';
    v_amount := round(v_line.credit_cents / 100.0, 2);
  else
    raise exception 'La línea del extracto no tiene un importe válido de débito o crédito' using errcode = '22023';
  end if;

  if v_doc_kind = 'bank_credit' then
    v_charge_type := null;
    v_linked_transaction_id := null;
  end if;

  if p_concept_id is not null then
    select * into v_concept
    from public.transaction_concepts c
    where c.id = p_concept_id and c.dealer_id = p_dealer_id;

    if not found or not v_concept.is_active then
      raise exception 'El concepto seleccionado no está disponible' using errcode = '23514';
    end if;
    if v_concept.scope not in ('banco', 'ambos') then
      raise exception 'El concepto seleccionado no aplica para banco' using errcode = '23514';
    end if;
    if v_type = 'expense' and v_concept.direction not in ('salida', 'ambos') then
      raise exception 'El concepto seleccionado no aplica para cargos bancarios' using errcode = '23514';
    end if;
    if v_type = 'income' and v_concept.direction not in ('entrada', 'ambos') then
      raise exception 'El concepto seleccionado no aplica para créditos bancarios' using errcode = '23514';
    end if;
    v_posting_account_id := v_concept.account_id;
  end if;

  if v_posting_account_id is null and v_charge_type is not null then
    select a.accounting_account_id
      into v_posting_account_id
      from public.bank_charge_type_accounts a
     where a.dealer_id = p_dealer_id and a.charge_type = v_charge_type;
  end if;

  v_note := coalesce(nullif(btrim(coalesce(p_note, '')), ''), v_line.description);

  insert into public.transactions (
    dealer_id,
    bank_account_id,
    type,
    document_kind,
    amount,
    currency,
    date,
    reference,
    counterparty,
    concept_id,
    ncf,
    note,
    origin_type,
    bank_charge_type,
    linked_transaction_id,
    created_by
  ) values (
    p_dealer_id,
    v_line.bank_account_id,
    v_type,
    v_doc_kind,
    v_amount,
    v_bank.currency,
    v_line.posted_on,
    v_line.reference,
    nullif(btrim(coalesce(p_counterparty, '')), ''),
    p_concept_id,
    v_ncf,
    v_note,
    'manual',
    v_charge_type,
    v_linked_transaction_id,
    p_actor_id
  )
  returning id into v_transaction_id;

  update public.bank_statement_lines
  set status = 'matched',
      matched_transaction_id = v_transaction_id,
      matched_by = p_actor_id,
      matched_at = now(),
      reviewed_by = p_actor_id,
      reviewed_at = now(),
      review_note = case
        when v_doc_kind = 'bank_charge' then 'Cargo bancario registrado desde extracto'
        else 'Crédito bancario registrado desde extracto'
      end
  where id = p_line_id and dealer_id = p_dealer_id;

  if v_posting_account_id is not null then
    v_entry_id := public.post_manual_transaction(v_transaction_id, v_posting_account_id);
  end if;

  return jsonb_build_object(
    'transaction_id', v_transaction_id,
    'posted', v_entry_id is not null,
    'journal_entry_id', v_entry_id,
    'amount', v_amount,
    'document_kind', v_doc_kind,
    'type', v_type
  );
end;
$function$;

revoke all on function public.create_bank_charge_credit_from_line_inner(uuid, uuid, uuid, uuid, text, text, text, text, uuid)
  from public, anon, authenticated, service_role;

create or replace function public.create_bank_charge_credit_from_line(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_line_id uuid,
  p_concept_id uuid default null,
  p_counterparty text default null,
  p_ncf text default null,
  p_note text default null,
  p_bank_charge_type text default null,
  p_linked_transaction_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_res jsonb;
  v_tx_id uuid;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Only the server finance flow may create bank documents' using errcode = '42501';
  end if;
  -- Take the dealer posting lock before bank and transaction row locks.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0));

  v_res := public.create_bank_charge_credit_from_line_inner(
    p_dealer_id, p_actor_id, p_line_id, p_concept_id, p_counterparty, p_ncf, p_note,
    p_bank_charge_type, p_linked_transaction_id
  );
  v_tx_id := (v_res->>'transaction_id')::uuid;
  if v_tx_id is not null then
    insert into public.bank_statement_line_matches (
      dealer_id, statement_line_id, transaction_id, matched_amount_cents, created_by
    )
    select p_dealer_id, l.id, v_tx_id, greatest(l.debit_cents, l.credit_cents), p_actor_id
    from public.bank_statement_lines l
    where l.id = p_line_id and l.dealer_id = p_dealer_id
    on conflict (dealer_id, statement_line_id, transaction_id) do nothing;
  end if;
  return v_res;
end;
$function$;

revoke all on function public.create_bank_charge_credit_from_line(uuid, uuid, uuid, uuid, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.create_bank_charge_credit_from_line(uuid, uuid, uuid, uuid, text, text, text, text, uuid) to service_role;
