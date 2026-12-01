alter table public.bank_accounts
  add column accounting_account_id uuid;

alter table public.cash_boxes
  add column accounting_account_id uuid,
  add column adjustment_account_id uuid;

alter table public.bank_accounts
  add constraint bank_accounts_accounting_account_fkey
  foreign key (dealer_id, accounting_account_id)
  references public.accounting_accounts (dealer_id, id) on delete restrict;

alter table public.cash_boxes
  add constraint cash_boxes_accounting_account_fkey
  foreign key (dealer_id, accounting_account_id)
  references public.accounting_accounts (dealer_id, id) on delete restrict,
  add constraint cash_boxes_adjustment_account_fkey
  foreign key (dealer_id, adjustment_account_id)
  references public.accounting_accounts (dealer_id, id) on delete restrict;

grant update (accounting_account_id, adjustment_account_id) on public.cash_boxes to authenticated;

alter table public.transactions
  add column counterparty_account_id uuid,
  add column document_number text,
  add column reference text,
  add column exchange_rate numeric(18, 6),
  add column origin_type text not null default 'legacy',
  add column transfer_group_id uuid,
  add constraint transactions_origin_type_check
    check (origin_type in ('legacy', 'manual', 'transfer_leg', 'audit_adjustment', 'automatic')),
  add constraint transactions_counterparty_account_fkey
    foreign key (dealer_id, counterparty_account_id)
    references public.accounting_accounts (dealer_id, id) on delete restrict;

create unique index journal_entries_manual_transaction_source_uidx
  on public.journal_entries (dealer_id, source_type, source_id)
  where source_type in ('manual_transaction', 'transaction_transfer') and reversal_of is null;

create or replace function public.validate_finance_accounting_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_account_id uuid;
begin
  if tg_table_name = 'bank_accounts' then
    v_account_id := new.accounting_account_id;
  else
    v_account_id := coalesce(new.accounting_account_id, new.adjustment_account_id);
    if new.accounting_account_id is not null and new.adjustment_account_id is not null then
      if exists (
        select 1 from public.accounting_accounts a
        where a.dealer_id = new.dealer_id
          and a.id in (new.accounting_account_id, new.adjustment_account_id)
          and (not a.is_active or not a.is_postable)
      ) then
        raise exception 'La cuenta contable debe estar activa y ser imputable' using errcode = '23514';
      end if;
      return new;
    end if;
  end if;
  if v_account_id is not null and not exists (
    select 1 from public.accounting_accounts a
    where a.dealer_id = new.dealer_id and a.id = v_account_id
      and a.is_active and a.is_postable
  ) then
    raise exception 'La cuenta contable debe pertenecer al concesionario, estar activa y ser imputable' using errcode = '23514';
  end if;
  return new;
end;
$function$;

create trigger bank_accounts_validate_accounting_account
before insert or update of accounting_account_id on public.bank_accounts
for each row execute function public.validate_finance_accounting_account();

create trigger cash_boxes_validate_accounting_account
before insert or update of accounting_account_id, adjustment_account_id on public.cash_boxes
for each row execute function public.validate_finance_accounting_account();
revoke all on function public.validate_finance_accounting_account() from public, anon, authenticated;

create or replace function public.classify_finance_transaction_origin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.origin_type = 'legacy' and (
    new.sale_order_id is not null
    or new.category in ('Cobros', 'Pagos', 'Ventas', 'Consignaciones')
  ) then
    new.origin_type := 'automatic';
  end if;
  return new;
end;
$function$;

create trigger transactions_classify_origin
before insert on public.transactions
for each row execute function public.classify_finance_transaction_origin();
revoke all on function public.classify_finance_transaction_origin() from public, anon, authenticated;

drop function if exists public.post_manual_transaction(uuid);
create function public.post_manual_transaction(p_transaction_id uuid, p_counterparty_account_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_transaction public.transactions%rowtype;
  v_account_id uuid;
  v_entry_id uuid;
  v_rate numeric;
  v_role text;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may post manual transactions' using errcode = '42501';
  end if;
  select * into v_transaction
  from public.transactions t
  where t.id = p_transaction_id
  for update;
  if not found then
    raise exception 'El movimiento no existe' using errcode = 'P0002';
  end if;
  if p_counterparty_account_id is not null then
    update public.transactions
    set counterparty_account_id = p_counterparty_account_id
    where id = v_transaction.id and dealer_id = v_transaction.dealer_id
    returning * into v_transaction;
  end if;
  select e.id into v_entry_id
  from public.journal_entries e
  where e.dealer_id = v_transaction.dealer_id
    and e.source_type = 'manual_transaction'
    and e.source_id = v_transaction.id
    and e.reversal_of is null;
  if v_entry_id is not null then
    return v_entry_id;
  end if;
  if v_transaction.record_status <> 'active' then
    raise exception 'No se puede contabilizar un movimiento anulado' using errcode = '23514';
  end if;
  if v_transaction.origin_type not in ('legacy', 'manual', 'audit_adjustment') then
    raise exception 'Solo se contabilizan movimientos manuales o ajustes de arqueo' using errcode = '23514';
  end if;
  if v_transaction.counterparty_account_id is null then
    raise exception 'Configure una cuenta de contrapartida para contabilizar el movimiento' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.accounting_periods p
    where p.dealer_id = v_transaction.dealer_id and p.status = 'open'
      and p.starts_on <= v_transaction.date and p.ends_on >= v_transaction.date
  ) then
    raise exception 'No hay un período contable abierto para la fecha del movimiento' using errcode = '23514';
  end if;

  if v_transaction.bank_account_id is not null then
    select b.accounting_account_id into v_account_id
    from public.bank_accounts b
    where b.id = v_transaction.bank_account_id and b.dealer_id = v_transaction.dealer_id;
    v_role := 'bank';
  else
    select c.accounting_account_id into v_account_id
    from public.cash_boxes c
    where c.id = v_transaction.cash_box_id and c.dealer_id = v_transaction.dealer_id;
    v_role := 'cash';
  end if;
  if v_account_id is null then
    select r.account_id into v_account_id
    from public.accounting_posting_rules r
    where r.dealer_id = v_transaction.dealer_id
      and r.event_type = 'transfer' and r.role = v_role;
  end if;
  if v_account_id is null then
    raise exception 'Configure la cuenta contable del banco/caja o una regla contable genérica' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.accounting_accounts a
    where a.dealer_id = v_transaction.dealer_id and a.id = v_account_id
      and a.is_active and a.is_postable
  ) or not exists (
    select 1 from public.accounting_accounts a
    where a.dealer_id = v_transaction.dealer_id
      and a.id = v_transaction.counterparty_account_id and a.is_active and a.is_postable
  ) then
    raise exception 'El movimiento usa una cuenta contable inactiva o no imputable' using errcode = '23514';
  end if;
  if v_transaction.currency = 'USD' then
    v_rate := v_transaction.exchange_rate;
    if v_rate is null or v_rate <= 0 then
      raise exception 'Indica una tasa USD positiva para la fecha del movimiento antes de contabilizarlo' using errcode = '23514';
    end if;
  else
    v_rate := 1;
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, source_type, source_id, created_by
  ) values (
    v_transaction.dealer_id, v_transaction.date,
    coalesce(nullif(v_transaction.note, ''), 'Movimiento manual'),
    'manual_transaction', v_transaction.id, v_transaction.created_by
  ) returning id into v_entry_id;

  insert into public.journal_lines (
    dealer_id, entry_id, account_id, debit, credit, currency,
    base_debit, base_credit, exchange_rate, memo
  ) values
  (
    v_transaction.dealer_id, v_entry_id, v_account_id,
    case when v_transaction.type = 'income' then v_transaction.amount else 0 end,
    case when v_transaction.type = 'expense' then v_transaction.amount else 0 end,
    v_transaction.currency,
    case when v_transaction.type = 'income' then round(v_transaction.amount * v_rate, 2) else 0 end,
    case when v_transaction.type = 'expense' then round(v_transaction.amount * v_rate, 2) else 0 end,
    case when v_transaction.currency = 'USD' then v_rate else null end, v_transaction.note
  ),
  (
    v_transaction.dealer_id, v_entry_id, v_transaction.counterparty_account_id,
    case when v_transaction.type = 'expense' then v_transaction.amount else 0 end,
    case when v_transaction.type = 'income' then v_transaction.amount else 0 end,
    v_transaction.currency,
    case when v_transaction.type = 'expense' then round(v_transaction.amount * v_rate, 2) else 0 end,
    case when v_transaction.type = 'income' then round(v_transaction.amount * v_rate, 2) else 0 end,
    case when v_transaction.currency = 'USD' then v_rate else null end, v_transaction.note
  );
  perform public.post_journal_entry(v_entry_id);
  return v_entry_id;
end;
$function$;
revoke all on function public.post_manual_transaction(uuid, uuid) from public, anon, authenticated;
grant execute on function public.post_manual_transaction(uuid, uuid) to service_role;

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
  v_entry_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may void transactions' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'Indica un motivo de anulacion de al menos cinco caracteres' using errcode = '22023';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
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
end;
$function$;
revoke all on function public.void_transaction_internal(uuid, uuid, uuid, text, boolean) from public, anon, authenticated, service_role;
grant execute on function public.void_transaction_internal(uuid, uuid, uuid, text, boolean) to service_role;

create or replace function public.void_transaction(
  p_dealer_id uuid, p_actor_id uuid, p_transaction_id uuid, p_reason text
)
returns void
language sql
security definer
set search_path = ''
as $function$
  select public.void_transaction_internal(p_dealer_id, p_actor_id, p_transaction_id, p_reason, false);
$function$;
revoke all on function public.void_transaction(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_transaction(uuid, uuid, uuid, text) to service_role;

drop function public.transfer_funds(uuid, uuid, uuid, uuid, uuid, uuid, numeric, date, text);
create function public.transfer_funds(
  p_dealer_id uuid, p_actor_id uuid, p_from_bank_id uuid, p_from_cash_id uuid,
  p_to_bank_id uuid, p_to_cash_id uuid, p_amount numeric, p_date date, p_note text,
  p_exchange_rate numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_from_currency public.currency;
  v_to_currency public.currency;
  v_from_name text;
  v_to_name text;
  v_from_account uuid;
  v_to_account uuid;
  v_active boolean;
  v_open_at timestamptz;
  v_closed_at timestamptz;
  v_group_id uuid := gen_random_uuid();
  v_entry_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may transfer funds' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 or p_date is null then
    raise exception 'Monto o fecha de transferencia invalidos' using errcode = '22023';
  end if;
  if num_nonnulls(p_from_bank_id, p_from_cash_id) <> 1 or num_nonnulls(p_to_bank_id, p_to_cash_id) <> 1 then
    raise exception 'La transferencia necesita un origen y un destino' using errcode = '22023';
  end if;
  if p_from_bank_id = p_to_bank_id and p_from_bank_id is not null
    or p_from_cash_id = p_to_cash_id and p_from_cash_id is not null then
    raise exception 'El origen y el destino no pueden ser iguales' using errcode = '23514';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  if p_from_bank_id is not null then
    select currency, is_active, name, accounting_account_id into v_from_currency, v_active, v_from_name, v_from_account
    from public.bank_accounts where id = p_from_bank_id and dealer_id = p_dealer_id for update;
  else
    select currency, is_active, name, accounting_account_id, open_at, closed_at
    into v_from_currency, v_active, v_from_name, v_from_account, v_open_at, v_closed_at
    from public.cash_boxes where id = p_from_cash_id and dealer_id = p_dealer_id for update;
  end if;
  if not found then raise exception 'La cuenta de origen no existe' using errcode = 'P0002'; end if;
  if not v_active or p_from_cash_id is not null and (v_open_at is null or v_closed_at is not null) then
    raise exception 'La cuenta o caja de origen no está disponible' using errcode = '23514';
  end if;
  if p_to_bank_id is not null then
    select currency, is_active, name, accounting_account_id into v_to_currency, v_active, v_to_name, v_to_account
    from public.bank_accounts where id = p_to_bank_id and dealer_id = p_dealer_id for update;
  else
    select currency, is_active, name, accounting_account_id, open_at, closed_at
    into v_to_currency, v_active, v_to_name, v_to_account, v_open_at, v_closed_at
    from public.cash_boxes where id = p_to_cash_id and dealer_id = p_dealer_id for update;
  end if;
  if not found then raise exception 'La cuenta de destino no existe' using errcode = 'P0002'; end if;
  if not v_active or p_to_cash_id is not null and (v_open_at is null or v_closed_at is not null) then
    raise exception 'La cuenta o caja de destino no está disponible' using errcode = '23514';
  end if;
  if v_from_currency <> v_to_currency then
    raise exception 'El origen y el destino deben usar la misma moneda' using errcode = '23514';
  end if;
  if v_from_currency = 'USD' and (p_exchange_rate is null or p_exchange_rate <= 0) then
    raise exception 'Indica una tasa de cambio positiva para transferencias en USD' using errcode = '23514';
  end if;
  insert into public.transactions (
    dealer_id, bank_account_id, cash_box_id, type, amount, currency, counterparty,
    category, note, date, created_by, origin_type, transfer_group_id
  ) values
    (p_dealer_id, p_from_bank_id, p_from_cash_id, 'expense', p_amount, v_from_currency,
     v_to_name, 'Transferencia', nullif(btrim(p_note), ''), p_date, p_actor_id, 'transfer_leg', v_group_id),
    (p_dealer_id, p_to_bank_id, p_to_cash_id, 'income', p_amount, v_to_currency,
     v_from_name, 'Transferencia', nullif(btrim(p_note), ''), p_date, p_actor_id, 'transfer_leg', v_group_id);

  if v_from_account is null then
    select account_id into v_from_account from public.accounting_posting_rules
    where dealer_id = p_dealer_id and event_type = 'transfer'
      and role = case when p_from_bank_id is not null then 'bank' else 'cash' end;
  end if;
  if v_to_account is null then
    select account_id into v_to_account from public.accounting_posting_rules
    where dealer_id = p_dealer_id and event_type = 'transfer'
      and role = case when p_to_bank_id is not null then 'bank' else 'cash' end;
  end if;
  if v_from_account is not null and v_to_account is not null then
    insert into public.journal_entries (dealer_id, entry_date, description, source_type, source_id, created_by)
    values (p_dealer_id, p_date, coalesce(nullif(btrim(p_note), ''), 'Transferencia interna'),
      'transaction_transfer', v_group_id, p_actor_id) returning id into v_entry_id;
    insert into public.journal_lines (
      dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, exchange_rate, memo
    ) values
      (p_dealer_id, v_entry_id, v_to_account, p_amount, 0, v_from_currency,
       round(p_amount * coalesce(p_exchange_rate, 1), 2), 0, case when v_from_currency = 'USD' then p_exchange_rate end, p_note),
      (p_dealer_id, v_entry_id, v_from_account, 0, p_amount, v_from_currency,
       0, round(p_amount * coalesce(p_exchange_rate, 1), 2), case when v_from_currency = 'USD' then p_exchange_rate end, p_note);
    perform public.post_journal_entry(v_entry_id);
  end if;
end;
$function$;
revoke all on function public.transfer_funds(uuid, uuid, uuid, uuid, uuid, uuid, numeric, date, text, numeric) from public, anon, authenticated;
grant execute on function public.transfer_funds(uuid, uuid, uuid, uuid, uuid, uuid, numeric, date, text, numeric) to service_role;

create or replace function public.void_transfer(p_dealer_id uuid, p_actor_id uuid, p_group_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer;
  v_entry_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may void transfers' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'Indica un motivo de anulacion de al menos cinco caracteres' using errcode = '22023';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform 1 from public.transactions where dealer_id = p_dealer_id and transfer_group_id = p_group_id for update;
  select count(*) into v_count from public.transactions
  where dealer_id = p_dealer_id and transfer_group_id = p_group_id and origin_type = 'transfer_leg';
  if v_count <> 2 then raise exception 'La transferencia está incompleta o no existe' using errcode = '23514'; end if;
  if exists (select 1 from public.transactions where dealer_id = p_dealer_id and transfer_group_id = p_group_id and record_status <> 'active') then
    if (select count(*) from public.transactions where dealer_id = p_dealer_id and transfer_group_id = p_group_id and record_status = 'voided') = 2
      and not exists (
        select 1 from public.journal_entries e
        where e.dealer_id = p_dealer_id and e.source_type = 'transaction_transfer'
          and e.source_id = p_group_id and e.reversal_of is null and e.status = 'posted'
          and not exists (select 1 from public.journal_entries r where r.reversal_of = e.id)
      ) then
      return;
    end if;
    raise exception 'La transferencia ya fue anulada parcialmente' using errcode = '23514';
  end if;
  select id into v_entry_id from public.journal_entries
  where dealer_id = p_dealer_id and source_type = 'transaction_transfer' and source_id = p_group_id
    and reversal_of is null and status = 'posted';
  if v_entry_id is not null then
    perform public.reverse_journal_entry(v_entry_id, current_date, btrim(p_reason));
  end if;
  update public.transactions set record_status = 'voided',
    void_reason = btrim(p_reason), voided_at = now(), voided_by = p_actor_id
  where dealer_id = p_dealer_id and transfer_group_id = p_group_id and record_status = 'active';
end;
$function$;
revoke all on function public.void_transfer(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_transfer(uuid, uuid, uuid, text) to service_role;

create or replace function public.close_cash_box(
  p_dealer_id uuid, p_actor_id uuid, p_cash_box_id uuid, p_counted_balance numeric, p_notes text
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_box public.cash_boxes%rowtype;
  v_difference numeric(14, 2);
  v_transaction_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may close cash boxes' using errcode = '42501';
  end if;
  if p_counted_balance is null or p_counted_balance < 0 then
    raise exception 'El efectivo contado debe ser mayor o igual a cero' using errcode = '22023';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  select * into v_box from public.cash_boxes c
  where c.id = p_cash_box_id and c.dealer_id = p_dealer_id for update;
  if not found then raise exception 'La caja no existe para este concesionario' using errcode = 'P0002'; end if;
  if not v_box.is_active or v_box.open_at is null or v_box.closed_at is not null then
    raise exception 'La caja no está abierta o está inactiva' using errcode = '23514';
  end if;
  v_difference := p_counted_balance - v_box.balance;
  insert into public.cash_box_audits (
    dealer_id, cash_box_id, opened_at, opened_by, closed_at, closed_by,
    opening_balance, expected_balance, counted_balance, notes
  ) values (
    p_dealer_id, p_cash_box_id, v_box.open_at, v_box.opened_by, now(), p_actor_id,
    v_box.opening_balance, v_box.balance, p_counted_balance, nullif(btrim(p_notes), '')
  );
  if v_difference <> 0 then
    insert into public.transactions (
      dealer_id, cash_box_id, type, amount, currency, category, note, date, created_by,
      origin_type, counterparty_account_id
    ) values (
      p_dealer_id, p_cash_box_id, case when v_difference > 0 then 'income' else 'expense' end,
      abs(v_difference), v_box.currency, 'Ajuste de arqueo',
      nullif(btrim(p_notes), ''), current_date, p_actor_id, 'audit_adjustment', v_box.adjustment_account_id
    ) returning id into v_transaction_id;
    if v_box.adjustment_account_id is not null and exists (
      select 1 from public.accounting_periods p
      where p.dealer_id = p_dealer_id and p.status = 'open'
        and p.starts_on <= current_date and p.ends_on >= current_date
    ) then
      perform public.post_manual_transaction(v_transaction_id, null);
    end if;
  end if;
  update public.cash_boxes set balance = p_counted_balance, closed_at = now()
  where id = p_cash_box_id and dealer_id = p_dealer_id;
  return v_difference;
end;
$function$;
revoke all on function public.close_cash_box(uuid, uuid, uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.close_cash_box(uuid, uuid, uuid, numeric, text) to service_role;


-- The consignment settlement flow is the sole internal path allowed to void its automatic payment movement.
create or replace function public.void_consignment_settlement_payment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payment_id uuid,
  p_reason text,
  p_reversal_cash_box_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payment public.consignment_settlement_payments%rowtype;
  v_transaction public.transactions%rowtype;
  v_original_cash_box public.cash_boxes%rowtype;
  v_reversal_cash_box public.cash_boxes%rowtype;
  v_reversal_transaction_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el flujo del servidor puede anular pagos al propietario' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) < 5 then
    raise exception 'Indica un motivo de anulación de al menos cinco caracteres' using errcode = '22023';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_payment
  from public.consignment_settlement_payments p
  where p.id = p_payment_id and p.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'El pago no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_payment.status <> 'active' then
    raise exception 'El pago ya está anulado' using errcode = '23514';
  end if;

  -- Serializa con los pagos nuevos de la misma liquidación.
  perform 1
  from public.consignment_settlements s
  where s.id = v_payment.settlement_id and s.dealer_id = p_dealer_id
  for update;

  select * into v_transaction
  from public.transactions t
  where t.id = v_payment.transaction_id and t.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'El movimiento del pago no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_transaction.record_status <> 'active' then
    raise exception 'El movimiento del pago ya está anulado' using errcode = '23514';
  end if;
  if v_transaction.type <> 'expense' or v_transaction.amount <> v_payment.amount then
    raise exception 'El movimiento no coincide con el pago al propietario' using errcode = '23514';
  end if;

  if v_payment.method = 'cash' then
    if v_transaction.cash_box_id is distinct from v_payment.cash_box_id then
      raise exception 'El movimiento no coincide con la caja del pago' using errcode = '23514';
    end if;

    select * into v_original_cash_box
    from public.cash_boxes c
    where c.id = v_payment.cash_box_id and c.dealer_id = p_dealer_id
    for update;
    if not found then
      raise exception 'La caja original no existe para este concesionario' using errcode = 'P0002';
    end if;

    if v_original_cash_box.open_at is null or v_original_cash_box.closed_at is not null then
      if p_reversal_cash_box_id is null then
        raise exception 'Selecciona una caja abierta de la misma moneda para registrar la reversa' using errcode = '23514';
      end if;

      select * into v_reversal_cash_box
      from public.cash_boxes c
      where c.id = p_reversal_cash_box_id and c.dealer_id = p_dealer_id
      for update;
      if not found then
        raise exception 'La caja de reversa no pertenece a este concesionario' using errcode = 'P0002';
      end if;
      if not v_reversal_cash_box.is_active
        or v_reversal_cash_box.open_at is null
        or v_reversal_cash_box.closed_at is not null
      then
        raise exception 'La caja de reversa no está abierta' using errcode = '23514';
      end if;
      if v_reversal_cash_box.currency <> v_payment.currency then
        raise exception 'La caja de reversa debe usar la misma moneda del pago' using errcode = '23514';
      end if;

      insert into public.transactions (
        dealer_id, cash_box_id, type, amount, currency,
        counterparty, category, note, date, created_by
      ) values (
        p_dealer_id, p_reversal_cash_box_id, 'income', v_payment.amount, v_payment.currency,
        v_transaction.counterparty, 'Consignaciones',
        'Reversa del pago al propietario ' || p_payment_id::text || ': ' || btrim(p_reason),
        (pg_catalog.clock_timestamp() at time zone 'America/Santo_Domingo')::date, p_actor_id
      ) returning id into v_reversal_transaction_id;
    else
      if p_reversal_cash_box_id is not null then
        raise exception 'La caja original sigue abierta; no se necesita otra caja para la reversa' using errcode = '22023';
      end if;
      perform public.void_transaction_internal(p_dealer_id, p_actor_id, v_payment.transaction_id, p_reason, true);
    end if;
  else
    if p_reversal_cash_box_id is not null then
      raise exception 'Solo los pagos en efectivo admiten una caja de reversa' using errcode = '22023';
    end if;
    perform public.void_transaction_internal(p_dealer_id, p_actor_id, v_payment.transaction_id, p_reason, true);
  end if;

  update public.consignment_settlement_payments
  set status = 'void',
      reversal_transaction_id = v_reversal_transaction_id,
      voided_at = now(),
      voided_by = p_actor_id,
      void_reason = btrim(p_reason)
  where id = p_payment_id and dealer_id = p_dealer_id;

  update public.consignment_settlements
  set status = 'open'
  where id = v_payment.settlement_id and dealer_id = p_dealer_id and status = 'paid';
end;
$function$;
