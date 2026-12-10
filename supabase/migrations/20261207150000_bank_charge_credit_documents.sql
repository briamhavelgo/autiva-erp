-- Cargos y créditos bancarios sobre transactions, conciliación desde extracto y liberación al anular.

alter table public.transactions
  add column if not exists document_kind text not null default 'standard'
    check (document_kind in ('standard', 'bank_charge', 'bank_credit')),
  add column if not exists ncf text;

alter table public.transactions
  drop constraint if exists transactions_bank_document_kind_check;

alter table public.transactions
  add constraint transactions_bank_document_kind_check check (
    document_kind = 'standard'
    or (
      bank_account_id is not null
      and cash_box_id is null
      and (
        (document_kind = 'bank_charge' and type = 'expense')
        or (document_kind = 'bank_credit' and type = 'income')
      )
    )
  );

alter table public.transactions
  drop constraint if exists transactions_ncf_format_check;

alter table public.transactions
  add constraint transactions_ncf_format_check check (
    ncf is null
    or (btrim(ncf) = ncf and length(ncf) between 8 and 30)
  );

create or replace function public.void_transaction_internal(
  p_dealer_id uuid, p_actor_id uuid, p_transaction_id uuid, p_reason text, p_allow_automatic boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_transaction public.transactions%rowtype;
  v_tx_bank_id uuid;
  v_tx_cash_id uuid;
  v_entry_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may void transactions' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'Indica un motivo de anulacion de al menos cinco caracteres' using errcode = '22023';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select t.bank_account_id, t.cash_box_id
  into v_tx_bank_id, v_tx_cash_id
  from public.transactions t
  where t.id = p_transaction_id and t.dealer_id = p_dealer_id;

  -- T5a / T5b antes de T6 para no invertir el orden contra triggers de saldo.
  if v_tx_bank_id is not null then
    perform 1 from public.bank_accounts b where b.id = v_tx_bank_id and b.dealer_id = p_dealer_id for update;
  end if;
  if v_tx_cash_id is not null then
    perform 1 from public.cash_boxes c where c.id = v_tx_cash_id and c.dealer_id = p_dealer_id for update;
  end if;

  -- T6
  select * into v_transaction from public.transactions t
  where t.id = p_transaction_id and t.dealer_id = p_dealer_id for update;
  if not found then
    raise exception 'El movimiento no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_transaction.record_status <> 'active' then
    raise exception 'El movimiento ya esta anulado' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.consignment_settlement_payments p
    where p.transaction_id = p_transaction_id and p.dealer_id = p_dealer_id
      and p.reversal_transaction_id is not null
  ) then
    raise exception 'El movimiento ya tiene una reversa compensatoria' using errcode = '23514';
  end if;
  if v_transaction.origin_type in ('automatic', 'transfer_leg') and not p_allow_automatic then
    raise exception 'Este movimiento automático se anula desde su operación de origen' using errcode = '23514';
  end if;
  select e.id into v_entry_id from public.journal_entries e
  where e.dealer_id = p_dealer_id and e.source_type = 'manual_transaction'
    and e.source_id = p_transaction_id and e.reversal_of is null and e.status = 'posted';
  if v_entry_id is not null then
    if exists (select 1 from public.journal_entries where reversal_of = v_entry_id) then
      raise exception 'El asiento ya fue reversado' using errcode = '23514';
    end if;
    perform public.reverse_journal_entry(v_entry_id, current_date, btrim(p_reason));
  end if;
  update public.transactions
  set record_status = 'voided', void_reason = btrim(p_reason),
      voided_at = now(), voided_by = p_actor_id
  where id = p_transaction_id and dealer_id = p_dealer_id;

  -- T7: liberar líneas de extracto bancario conciliadas con el movimiento anulado.
  update public.bank_statement_lines
  set status = 'unmatched',
      matched_transaction_id = null,
      matched_by = null,
      matched_at = null,
      reviewed_by = p_actor_id,
      reviewed_at = now(),
      review_note = 'Liberada por anulación: ' || btrim(p_reason)
  where dealer_id = p_dealer_id
    and matched_transaction_id = p_transaction_id
    and status = 'matched';
end;
$function$;

revoke all on function public.void_transaction_internal(uuid, uuid, uuid, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.void_transaction_internal(uuid, uuid, uuid, text, boolean) to service_role;

create or replace function public.create_bank_charge_credit_from_line(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_line_id uuid,
  p_concept_id uuid default null,
  p_counterparty text default null,
  p_ncf text default null,
  p_note text default null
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
  v_posted boolean := false;
begin
  if auth.role() <> 'service_role' then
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

  if p_concept_id is not null and v_concept.account_id is not null then
    perform public.post_manual_transaction(v_transaction_id, v_concept.account_id);
    v_posted := true;
  end if;

  return jsonb_build_object(
    'transaction_id', v_transaction_id,
    'posted', v_posted,
    'document_kind', v_doc_kind,
    'type', v_type
  );
end;
$function$;

revoke all on function public.create_bank_charge_credit_from_line(uuid, uuid, uuid, uuid, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.create_bank_charge_credit_from_line(uuid, uuid, uuid, uuid, text, text, text) to service_role;
