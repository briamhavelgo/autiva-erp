-- Extiende las definiciones efectivas de #6 conservando sus firmas y locks.
-- Solo los RPCs autorizados pueden emitir capacidades privadas de INSERT/void con el lock :posting ya tomado.
create table if not exists private.petty_cash_transaction_authorizations (
  backend_pid integer not null,
  transaction_id uuid not null,
  dealer_id uuid not null,
  cash_box_id uuid not null,
  transaction_id_xid bigint not null,
  operation text not null check (operation in ('insert', 'supplier_payment_void')),
  primary key (backend_pid, transaction_id, transaction_id_xid, operation)
);
revoke all on table private.petty_cash_transaction_authorizations
  from public, anon, authenticated, service_role;

create or replace function private.authorize_petty_cash_transaction(
  p_transaction_id uuid, p_dealer_id uuid, p_cash_box_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only an authorized server flow may register a petty cash movement' using errcode = '42501';
  end if;
  if not public.dealer_posting_lock_held(p_dealer_id) then
    raise exception 'Adquiere el lock de posting antes de autorizar movimientos de caja chica.' using errcode = '55P03';
  end if;
  if not exists (
    select 1 from public.petty_cash_boxes p
    where p.dealer_id = p_dealer_id and p.cash_box_id = p_cash_box_id
  ) then
    raise exception 'La caja no esta configurada como caja chica' using errcode = '23514';
  end if;
  insert into private.petty_cash_transaction_authorizations (
    backend_pid, transaction_id, dealer_id, cash_box_id, transaction_id_xid, operation
  ) values (
    pg_catalog.pg_backend_pid(), p_transaction_id, p_dealer_id, p_cash_box_id,
    pg_catalog.txid_current(), 'insert'
  );
end;
$function$;
revoke all on function private.authorize_petty_cash_transaction(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;

create or replace function private.authorize_petty_cash_transaction_void(
  p_transaction_id uuid, p_dealer_id uuid, p_cash_box_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the server payment flow may authorize a petty cash payment void' using errcode = '42501';
  end if;
  if not public.dealer_posting_lock_held(p_dealer_id) then
    raise exception 'Adquiere el lock de posting antes de autorizar el void de caja chica.' using errcode = '55P03';
  end if;
  if not exists (
    select 1 from public.petty_cash_boxes p
    where p.dealer_id = p_dealer_id and p.cash_box_id = p_cash_box_id
  ) then
    raise exception 'La caja no esta configurada como caja chica' using errcode = '23514';
  end if;
  insert into private.petty_cash_transaction_authorizations (
    backend_pid, transaction_id, dealer_id, cash_box_id, transaction_id_xid, operation
  ) values (
    pg_catalog.pg_backend_pid(), p_transaction_id, p_dealer_id, p_cash_box_id,
    pg_catalog.txid_current(), 'supplier_payment_void'
  );
end;
$function$;
revoke all on function private.authorize_petty_cash_transaction_void(uuid, uuid, uuid)
  from public, anon, authenticated, service_role;

create or replace function private.guard_manual_petty_cash_transaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_old_petty boolean := false;
  v_new_petty boolean := false;
  v_operation text;
begin
  if tg_op = 'UPDATE' then
    select exists (
      select 1 from public.petty_cash_boxes p
      where p.dealer_id = old.dealer_id and p.cash_box_id = old.cash_box_id
    ) into v_old_petty;
    select exists (
      select 1 from public.petty_cash_boxes p
      where p.dealer_id = new.dealer_id and p.cash_box_id = new.cash_box_id
    ) into v_new_petty;

    if (v_old_petty or v_new_petty) and not public.dealer_posting_lock_held(old.dealer_id) then
      raise exception 'Adquiere el lock :posting antes de modificar un movimiento de caja chica.'
        using errcode = '55P03';
    end if;

    if not v_old_petty and not v_new_petty then return new; end if;
    if row(
      new.dealer_id, new.bank_account_id, new.cash_box_id, new.cost_center_id,
      new.type, new.amount, new.currency, new.category, new.date,
      new.counterparty_account_id, new.exchange_rate, new.origin_type,
      new.transfer_group_id, new.record_status, new.document_kind,
      new.document_number, new.ncf, new.reference
    ) is not distinct from row(
      old.dealer_id, old.bank_account_id, old.cash_box_id, old.cost_center_id,
      old.type, old.amount, old.currency, old.category, old.date,
      old.counterparty_account_id, old.exchange_rate, old.origin_type,
      old.transfer_group_id, old.record_status, old.document_kind,
      old.document_number, old.ncf, old.reference
    ) then
      return new;
    end if;

    select a.operation into v_operation
    from private.petty_cash_transaction_authorizations a
    where a.backend_pid = pg_catalog.pg_backend_pid()
      and a.transaction_id = old.id
      and a.dealer_id = old.dealer_id
      and a.cash_box_id = old.cash_box_id
      and a.transaction_id_xid = pg_catalog.txid_current()
      and a.operation = 'supplier_payment_void';
    if v_operation is distinct from 'supplier_payment_void'
      or old.dealer_id is distinct from new.dealer_id
      or old.bank_account_id is distinct from new.bank_account_id
      or old.cash_box_id is distinct from new.cash_box_id
      or old.cost_center_id is distinct from new.cost_center_id
      or old.type is distinct from new.type
      or old.amount is distinct from new.amount
      or old.currency is distinct from new.currency
      or old.category is distinct from new.category
      or old.date is distinct from new.date
      or old.counterparty_account_id is distinct from new.counterparty_account_id
      or old.exchange_rate is distinct from new.exchange_rate
      or old.origin_type is distinct from new.origin_type
      or old.transfer_group_id is distinct from new.transfer_group_id
      or old.document_kind is distinct from new.document_kind
      or old.document_number is distinct from new.document_number
      or old.ncf is distinct from new.ncf
      or old.reference is distinct from new.reference
      or old.record_status <> 'active'
      or new.record_status <> 'voided'
    then
      raise exception 'La modificaci?n contable de caja chica no est? autorizada.' using errcode = '23514';
    end if;

    delete from private.petty_cash_transaction_authorizations a
    where a.backend_pid = pg_catalog.pg_backend_pid()
      and a.transaction_id = old.id and a.dealer_id = old.dealer_id
      and a.cash_box_id = old.cash_box_id and a.transaction_id_xid = pg_catalog.txid_current()
      and a.operation = 'supplier_payment_void';
    return new;
  end if;

  if new.cash_box_id is null then
    return new;
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(
    pg_catalog.hashtextextended(new.dealer_id::text || ':posting', 0)
  ) then
    raise exception 'Reintenta el movimiento de caja tras completar la configuración de caja chica.'
      using errcode = '55P03';
  end if;
  if not exists (
    select 1 from public.petty_cash_boxes p
    where p.dealer_id = new.dealer_id and p.cash_box_id = new.cash_box_id
  ) then
    return new;
  end if;
  if not public.dealer_posting_lock_held(new.dealer_id) then
    raise exception 'Adquiere el lock :posting antes de insertar un movimiento de caja chica.'
      using errcode = '55P03';
  end if;

  delete from private.petty_cash_transaction_authorizations a
  where a.backend_pid = pg_catalog.pg_backend_pid()
    and a.transaction_id = new.id and a.dealer_id = new.dealer_id
    and a.cash_box_id = new.cash_box_id and a.transaction_id_xid = pg_catalog.txid_current()
    and a.operation = 'insert';
  if not found then
    raise exception 'La caja chica solo admite movimientos de sus operaciones autorizadas.'
      using errcode = '23514';
  end if;
  return new;
end;
$function$;
revoke all on function private.guard_manual_petty_cash_transaction()
  from public, anon, authenticated, service_role;
drop trigger if exists transactions_guard_manual_petty_cash on public.transactions;
create trigger transactions_guard_manual_petty_cash
before insert or update on public.transactions
for each row execute function private.guard_manual_petty_cash_transaction();

create or replace function public.post_manual_transaction(
  p_transaction_id uuid,
  p_counterparty_account_id uuid,
  p_exchange_rate numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_transaction public.transactions%rowtype;
  v_dealer_id uuid;
  v_account_id uuid;
  v_entry_id uuid;
  v_rate numeric;
  v_role text;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may post manual transactions' using errcode = '42501';
  end if;

  select t.dealer_id into v_dealer_id
  from public.transactions t
  where t.id = p_transaction_id;
  if not found then
    raise exception 'El movimiento no existe' using errcode = 'P0002';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );

  select * into v_transaction
  from public.transactions t
  where t.id = p_transaction_id
  for update;
  if not found then
    raise exception 'El movimiento no existe' using errcode = 'P0002';
  end if;
  if v_transaction.dealer_id is distinct from v_dealer_id then
    raise exception 'El movimiento cambió de dealer durante la contabilización; reintenta la operación'
      using errcode = '40001';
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

  if p_counterparty_account_id is not null then
    update public.transactions
    set counterparty_account_id = p_counterparty_account_id
    where id = v_transaction.id and dealer_id = v_transaction.dealer_id
    returning * into v_transaction;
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
  if p_exchange_rate is not null and p_exchange_rate <= 0 then
    raise exception 'Indica una tasa USD positiva para la fecha del movimiento' using errcode = '23514';
  end if;
  if v_transaction.currency = 'USD' then
    v_rate := coalesce(p_exchange_rate, v_transaction.exchange_rate);
    if v_rate is null or v_rate <= 0 then
      raise exception 'Indica una tasa USD positiva para la fecha del movimiento antes de contabilizarlo' using errcode = '23514';
    end if;
    if v_transaction.exchange_rate is distinct from v_rate then
      update public.transactions
      set exchange_rate = v_rate
      where id = v_transaction.id and dealer_id = v_transaction.dealer_id
      returning exchange_rate into v_rate;
      if not found or v_rate is null or v_rate <= 0 then
        raise exception 'Indica una tasa USD positiva para la fecha del movimiento antes de contabilizarlo' using errcode = '23514';
      end if;
      v_transaction.exchange_rate := v_rate;
    end if;
  else
    if p_exchange_rate is not null then
      raise exception 'La tasa USD solo aplica a movimientos en dólares' using errcode = '23514';
    end if;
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

revoke all on function public.post_manual_transaction(uuid, uuid, numeric) from public, anon, authenticated;
grant execute on function public.post_manual_transaction(uuid, uuid, numeric) to service_role;
create or replace function public.reverse_journal_entry(
  p_entry_id uuid,
  p_date date,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_dealer_id uuid;
  v_original public.journal_entries%rowtype;
  v_reversal_id uuid;
begin
  select dealer_id into v_dealer_id from public.journal_entries where id = p_entry_id;
  if not found then raise exception 'Asiento no encontrado.' using errcode = '22023'; end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );
  select * into v_original from public.journal_entries where id = p_entry_id for update;
  if not found or v_original.dealer_id is distinct from v_dealer_id then
    raise exception 'Asiento no encontrado o concesionario modificado.' using errcode = '22023';
  end if;
  if auth.role() <> 'service_role' and (
    not public.has_role(array['owner', 'admin', 'manager', 'finance'])
    or v_original.dealer_id is distinct from public.current_dealer_id()
  ) then
    raise exception 'No tienes permisos para reversar este asiento.' using errcode = '42501';
  end if;
  if coalesce(auth.role(), '') <> 'service_role'
    and v_original.source_type in ('manual_transaction', 'transaction_transfer')
  then
    raise exception 'El asiento de un movimiento de Finanzas solo se reversa al anular su movimiento.'
      using errcode = '42501';
  end if;
  if coalesce(auth.role(), '') <> 'service_role'
    and v_original.source_type = 'supplier_tax_payment'
    and exists (
      select 1
      from public.supplier_tax_document_payments fiscal
      join public.payments payment
        on payment.id = fiscal.payment_id and payment.dealer_id = fiscal.dealer_id
      join public.transactions transaction_row
        on transaction_row.id = payment.transaction_id and transaction_row.dealer_id = payment.dealer_id
      join public.petty_cash_boxes petty
        on petty.cash_box_id = transaction_row.cash_box_id and petty.dealer_id = transaction_row.dealer_id
      join public.petty_cash_disbursements disbursement
        on disbursement.payable_id = payment.payable_id
       and disbursement.dealer_id = petty.dealer_id
      join public.payables payable
        on payable.id = disbursement.payable_id and payable.dealer_id = disbursement.dealer_id
       and payable.supplier_tax_document_id = fiscal.document_id
      where fiscal.id = v_original.source_id
        and fiscal.dealer_id = v_original.dealer_id
    )
  then
    raise exception 'Este pago 606 se anula desde la operacion de pago al proveedor.'
      using errcode = '23514';
  end if;
  if v_original.status <> 'posted' then
    raise exception 'Solo un asiento contabilizado y no reversado se puede reversar.' using errcode = '23514';
  end if;
  if p_date is null or coalesce(btrim(p_reason), '') = '' then
    raise exception 'La fecha y el motivo del reverso son obligatorios.' using errcode = '22023';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, reason, source_type, source_id,
    reversal_of, created_by, sale_order_id, invoice_id, vehicle_id, customer_id
  ) values (
    v_dealer_id, p_date, 'Reverso: ' || v_original.description,
    nullif(btrim(p_reason), ''), v_original.source_type, v_original.source_id,
    p_entry_id, auth.uid(), v_original.sale_order_id, v_original.invoice_id,
    v_original.vehicle_id, v_original.customer_id
  ) returning id into v_reversal_id;

  insert into public.journal_lines (
    dealer_id, entry_id, account_id, debit, credit, currency,
    base_debit, base_credit, exchange_rate, memo
  )
  select dealer_id, v_reversal_id, account_id, credit, debit, currency,
    base_credit, base_debit, exchange_rate, memo
  from public.journal_lines
  where entry_id = p_entry_id and dealer_id = v_dealer_id;

  update public.journal_entries
  set status = 'posted', posted_at = now(), posted_by = auth.uid()
  where id = v_reversal_id and dealer_id = v_dealer_id;
  update public.journal_entries
  set status = 'reversed'
  where id = p_entry_id and dealer_id = v_dealer_id;
  return v_reversal_id;
end;
$function$;

revoke all on function public.reverse_journal_entry(uuid, date, text) from public, anon;
grant execute on function public.reverse_journal_entry(uuid, date, text) to authenticated, service_role;
create or replace function public.transfer_funds(
  p_dealer_id uuid, p_actor_id uuid, p_from_bank_id uuid, p_from_cash_id uuid,
  p_to_bank_id uuid, p_to_cash_id uuid, p_amount numeric, p_date date, p_note text,
  p_exchange_rate numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may transfer funds' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );

  -- Match transfer_funds_unlocked's bank-then-cash ID order before checking configuration.
  perform 1
  from public.bank_accounts b
  where b.dealer_id = p_dealer_id
    and b.id in (p_from_bank_id, p_to_bank_id)
  order by b.id
  for update;

  perform 1
  from public.cash_boxes c
  where c.dealer_id = p_dealer_id
    and c.id in (p_from_cash_id, p_to_cash_id)
  order by c.id
  for update;

  if exists (
    select 1 from public.petty_cash_boxes petty
    where petty.dealer_id = p_dealer_id
      and petty.cash_box_id in (p_from_cash_id, p_to_cash_id)
  ) then
    raise exception 'La caja chica se opera mediante vales y reposiciones, no transferencias manuales'
      using errcode = '23514';
  end if;

  perform 1
  from public.accounting_posting_rules r
  where r.dealer_id = p_dealer_id
    and r.event_type = 'transfer'
    and r.role in ('bank', 'cash')
  order by r.role
  for share;

  if exists (
    select 1
    from (values
      (p_from_bank_id, 'bank'::text),
      (p_from_cash_id, 'cash'::text),
      (p_to_bank_id, 'bank'::text),
      (p_to_cash_id, 'cash'::text)
    ) as endpoint(id, role)
    where endpoint.id is not null
      and (
        (endpoint.role = 'bank' and exists (
          select 1 from public.bank_accounts b
          where b.id = endpoint.id and b.dealer_id = p_dealer_id
            and b.accounting_account_id is null
        ))
        or (endpoint.role = 'cash' and exists (
          select 1 from public.cash_boxes c
          where c.id = endpoint.id and c.dealer_id = p_dealer_id
            and c.accounting_account_id is null
        ))
      )
      and not exists (
        select 1 from public.accounting_posting_rules r
        where r.dealer_id = p_dealer_id
          and r.event_type = 'transfer'
          and r.role = endpoint.role
          and r.account_id is not null
      )
  ) then
    raise exception 'Transfer endpoints require an accounting account or transfer posting rule'
      using errcode = '23514';
  end if;

  perform public.transfer_funds_unlocked(
    p_dealer_id, p_actor_id, p_from_bank_id, p_from_cash_id,
    p_to_bank_id, p_to_cash_id, p_amount, p_date, p_note, p_exchange_rate
  );
end;
$function$;

revoke all on function public.transfer_funds(uuid, uuid, uuid, uuid, uuid, uuid, numeric, date, text, numeric) from public, anon, authenticated;
grant execute on function public.transfer_funds(uuid, uuid, uuid, uuid, uuid, uuid, numeric, date, text, numeric) to service_role;

create or replace function public.create_petty_cash_disbursement(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_petty_cash_box_id uuid,
  p_amount numeric,
  p_disbursement_date date,
  p_beneficiary text,
  p_description text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_box public.petty_cash_boxes%rowtype;
  v_cash_box public.cash_boxes%rowtype;
  v_tx_id uuid;
  v_disb_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may create petty cash disbursements' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );

  select * into v_box
  from public.petty_cash_boxes b
  where b.id = p_petty_cash_box_id and b.dealer_id = p_dealer_id;

  if not found or not v_box.is_active then
    raise exception 'La caja chica no existe o está inactiva' using errcode = '23514';
  end if;

  select * into v_cash_box
  from public.cash_boxes c
  where c.id = v_box.cash_box_id and c.dealer_id = p_dealer_id
  for update;

  if not found or not v_cash_box.is_active or v_cash_box.open_at is null or v_cash_box.closed_at is not null then
    raise exception 'La caja chica debe estar abierta para registrar vales' using errcode = '23514';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'El monto del vale debe ser mayor que cero' using errcode = '22023';
  end if;
  if v_box.max_disbursement_amount is not null and p_amount > v_box.max_disbursement_amount then
    raise exception 'El monto supera el tope configurado por desembolso' using errcode = '23514';
  end if;
  if v_cash_box.balance < p_amount then
    raise exception 'Saldo insuficiente en la caja chica' using errcode = '23514';
  end if;

  v_tx_id := pg_catalog.gen_random_uuid();
  perform private.authorize_petty_cash_transaction(v_tx_id, p_dealer_id, v_cash_box.id);

  insert into public.transactions (
    id, dealer_id, cash_box_id, type, amount, currency, date,
    counterparty, note, origin_type, created_by
  ) values (
    v_tx_id, p_dealer_id, v_cash_box.id, 'expense', p_amount, v_cash_box.currency, p_disbursement_date,
    btrim(p_beneficiary), 'Vale caja chica: ' || btrim(p_description), 'automatic', p_actor_id
  )
  returning id into v_tx_id;

  insert into public.petty_cash_disbursements (
    dealer_id, petty_cash_box_id, cash_box_id, disbursement_date, amount,
    currency, beneficiary, description, transaction_id, created_by
  ) values (
    p_dealer_id, v_box.id, v_cash_box.id, p_disbursement_date, p_amount,
    v_cash_box.currency, btrim(p_beneficiary), btrim(p_description), v_tx_id, p_actor_id
  )
  returning id into v_disb_id;

  return v_disb_id;
end;
$function$;

revoke all on function public.create_petty_cash_disbursement(uuid, uuid, uuid, numeric, date, text, text) from public, anon, authenticated, service_role;
grant execute on function public.create_petty_cash_disbursement(uuid, uuid, uuid, numeric, date, text, text) to service_role;

create or replace function public.return_petty_cash_surplus(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_disbursement_id uuid,
  p_return_amount numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_disb public.petty_cash_disbursements%rowtype;
  v_tx_id uuid;
  v_new_returned numeric(14, 2);
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may return petty cash surplus' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );

  select * into v_disb
  from public.petty_cash_disbursements d
  where d.id = p_disbursement_id and d.dealer_id = p_dealer_id;

  if not found then
    raise exception 'El vale de caja chica no existe' using errcode = 'P0002';
  end if;

  perform 1 from public.cash_boxes c
  where c.id = v_disb.cash_box_id and c.dealer_id = p_dealer_id
  for update;

  select * into v_disb
  from public.petty_cash_disbursements d
  where d.id = p_disbursement_id and d.dealer_id = p_dealer_id
  for update;

  if v_disb.status <> 'pending_formalization' then
    raise exception 'Solo se puede devolver sobrante de vales pendientes de formalizar' using errcode = '23514';
  end if;
  if p_return_amount is null or p_return_amount <= 0 or (v_disb.returned_amount + p_return_amount) > v_disb.amount then
    raise exception 'El monto devuelto es inválido o supera el vale' using errcode = '22023';
  end if;

  v_tx_id := pg_catalog.gen_random_uuid();
  perform private.authorize_petty_cash_transaction(v_tx_id, p_dealer_id, v_disb.cash_box_id);

  insert into public.transactions (
    id, dealer_id, cash_box_id, type, amount, currency, date,
    counterparty, note, origin_type, created_by
  ) values (
    v_tx_id, p_dealer_id, v_disb.cash_box_id, 'income', p_return_amount, v_disb.currency, current_date,
    v_disb.beneficiary, 'Devolución sobrante caja chica', 'automatic', p_actor_id
  )
  returning id into v_tx_id;

  v_new_returned := v_disb.returned_amount + p_return_amount;
  update public.petty_cash_disbursements
  set returned_amount = v_new_returned,
      return_transaction_id = v_tx_id,
      status = case when v_new_returned = v_disb.amount then 'voided' else status end
  where id = p_disbursement_id and dealer_id = p_dealer_id;
end;
$function$;

revoke all on function public.return_petty_cash_surplus(uuid, uuid, uuid, numeric) from public, anon, authenticated, service_role;
grant execute on function public.return_petty_cash_surplus(uuid, uuid, uuid, numeric) to service_role;

create or replace function public.pay_petty_cash_replenishment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_replenishment_id uuid,
  p_bank_account_id uuid,
  p_payment_reference text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_repl public.petty_cash_replenishments%rowtype;
  v_bank public.bank_accounts%rowtype;
  v_cash_box public.cash_boxes%rowtype;
  v_bank_tx_id uuid;
  v_cash_tx_id uuid;
  v_entry_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may pay replenishment' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );

  select * into v_repl
  from public.petty_cash_replenishments r
  where r.id = p_replenishment_id and r.dealer_id = p_dealer_id
  for update;

  if not found or v_repl.status <> 'approved' then
    raise exception 'La reposición debe estar aprobada antes de pagarse' using errcode = '23514';
  end if;

  select * into v_bank
  from public.bank_accounts b
  where b.id = p_bank_account_id and b.dealer_id = p_dealer_id and b.is_active
  for update;

  if not found or v_bank.accounting_account_id is null or v_bank.currency <> v_repl.currency then
    raise exception 'La cuenta bancaria no es válida, está inactiva o no coincide en moneda' using errcode = '23514';
  end if;

  select * into v_cash_box
  from public.cash_boxes c
  where c.id = v_repl.cash_box_id and c.dealer_id = p_dealer_id
  for update;

  insert into public.transactions (
    dealer_id, bank_account_id, type, amount, currency, date,
    reference, note, origin_type, created_by
  ) values (
    p_dealer_id, v_bank.id, 'expense', v_repl.total_amount, v_repl.currency, current_date,
    nullif(btrim(coalesce(p_payment_reference, '')), ''), 'Reposición de caja chica', 'automatic', p_actor_id
  )
  returning id into v_bank_tx_id;

  v_cash_tx_id := pg_catalog.gen_random_uuid();
  perform private.authorize_petty_cash_transaction(v_cash_tx_id, p_dealer_id, v_cash_box.id);

  insert into public.transactions (
    id, dealer_id, cash_box_id, type, amount, currency, date,
    reference, note, origin_type, created_by
  ) values (
    v_cash_tx_id, p_dealer_id, v_cash_box.id, 'income', v_repl.total_amount, v_repl.currency, current_date,
    nullif(btrim(coalesce(p_payment_reference, '')), ''), 'Reposición de caja chica', 'automatic', p_actor_id
  )
  returning id into v_cash_tx_id;

  v_entry_id := public.post_petty_cash_journal_entry(
    p_dealer_id, p_actor_id, current_date,
    'petty_cash_replenishment', v_repl.id,
    'Reposición de caja chica',
    v_repl.currency, v_cash_box.accounting_account_id, v_bank.accounting_account_id, v_repl.total_amount
  );

  update public.petty_cash_replenishments
  set status = 'paid',
      bank_account_id = v_bank.id,
      payment_reference = nullif(btrim(coalesce(p_payment_reference, '')), ''),
      paid_by = p_actor_id,
      paid_at = now(),
      bank_transaction_id = v_bank_tx_id,
      cash_transaction_id = v_cash_tx_id
  where id = v_repl.id;

  update public.petty_cash_disbursements
  set status = 'replenished'
  where replenishment_id = v_repl.id and dealer_id = p_dealer_id;

  return v_entry_id;
end;
$function$;

revoke all on function public.pay_petty_cash_replenishment(uuid, uuid, uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.pay_petty_cash_replenishment(uuid, uuid, uuid, uuid, text) to service_role;

drop function if exists public.close_cash_box(uuid, uuid, uuid, numeric, text);

create or replace function public.close_cash_box(
  p_dealer_id uuid, p_actor_id uuid, p_cash_box_id uuid, p_counted_balance numeric, p_notes text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_box public.cash_boxes%rowtype;
  v_difference numeric(14, 2);
  v_transaction_id uuid;
  v_adjustment_posted boolean := false;
  v_pending_reason text := null;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may close cash boxes' using errcode = '42501';
  end if;
  if p_counted_balance is null or p_counted_balance < 0 then
    raise exception 'El efectivo contado debe ser mayor o igual a cero' using errcode = '22023';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );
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
    v_transaction_id := pg_catalog.gen_random_uuid();
    if exists (select 1 from public.petty_cash_boxes p where p.dealer_id = p_dealer_id and p.cash_box_id = p_cash_box_id) then
      perform private.authorize_petty_cash_transaction(v_transaction_id, p_dealer_id, p_cash_box_id);
    end if;
    insert into public.transactions (
      id, dealer_id, cash_box_id, type, amount, currency, category, note, date, created_by,
      origin_type, counterparty_account_id
    ) values (
      v_transaction_id, p_dealer_id, p_cash_box_id, case when v_difference > 0 then 'income' else 'expense' end,
      abs(v_difference), v_box.currency, 'Ajuste de arqueo',
      nullif(btrim(p_notes), ''), current_date, p_actor_id, 'audit_adjustment', v_box.adjustment_account_id
    ) returning id into v_transaction_id;
    if v_box.adjustment_account_id is null then
      v_pending_reason := 'missing_adjustment_account';
    elsif not exists (
      select 1 from public.accounting_periods p
      where p.dealer_id = p_dealer_id and p.status = 'open'
        and p.starts_on <= current_date and p.ends_on >= current_date
    ) then
      v_pending_reason := 'no_open_period';
    else
      perform public.post_manual_transaction(v_transaction_id, null);
      v_adjustment_posted := true;
    end if;
  end if;
  update public.cash_boxes set balance = p_counted_balance, closed_at = now()
  where id = p_cash_box_id and dealer_id = p_dealer_id;
  return jsonb_build_object(
    'difference', v_difference,
    'adjustment_posted', v_adjustment_posted,
    'adjustment_pending_reason', v_pending_reason
  );
end;
$function$;

revoke all on function public.close_cash_box(uuid, uuid, uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.close_cash_box(uuid, uuid, uuid, numeric, text) to service_role;

create or replace function public.configure_petty_cash_box(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_cash_box_id uuid,
  p_custodian_profile_id uuid,
  p_supervisor_profile_id uuid,
  p_permanent_fund_amount numeric,
  p_max_disbursement_amount numeric default null,
  p_replenishment_threshold_amount numeric default null,
  p_is_active boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_cash_box public.cash_boxes%rowtype;
  v_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may configure petty cash' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );

  select * into v_cash_box
  from public.cash_boxes c
  where c.id = p_cash_box_id and c.dealer_id = p_dealer_id
  for update;

  if not found or not v_cash_box.is_active then
    raise exception 'La caja seleccionada no existe o está inactiva' using errcode = '23514';
  end if;
  if v_cash_box.accounting_account_id is null then
    raise exception 'La caja debe tener una cuenta contable asignada para operar como caja chica' using errcode = '23514';
  end if;
  if p_permanent_fund_amount is null or p_permanent_fund_amount <= 0 then
    raise exception 'El fondo fijo debe ser mayor que cero' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = p_custodian_profile_id and p.dealer_id = p_dealer_id and p.is_active
  ) then
    raise exception 'El custodio debe ser un usuario activo del concesionario' using errcode = '23514';
  end if;

  if p_supervisor_profile_id is not null and not exists (
    select 1 from public.profiles p
    where p.id = p_supervisor_profile_id and p.dealer_id = p_dealer_id and p.is_active
  ) then
    raise exception 'El supervisor debe ser un usuario activo del concesionario' using errcode = '23514';
  end if;

  insert into public.petty_cash_boxes (
    dealer_id, cash_box_id, custodian_profile_id, supervisor_profile_id,
    permanent_fund_amount, max_disbursement_amount, replenishment_threshold_amount,
    is_active, created_by
  ) values (
    p_dealer_id, p_cash_box_id, p_custodian_profile_id, p_supervisor_profile_id,
    p_permanent_fund_amount, p_max_disbursement_amount, p_replenishment_threshold_amount,
    coalesce(p_is_active, true), p_actor_id
  )
  on conflict (cash_box_id) do update
  set custodian_profile_id = excluded.custodian_profile_id,
      supervisor_profile_id = excluded.supervisor_profile_id,
      permanent_fund_amount = excluded.permanent_fund_amount,
      max_disbursement_amount = excluded.max_disbursement_amount,
      replenishment_threshold_amount = excluded.replenishment_threshold_amount,
      is_active = excluded.is_active,
      updated_at = now()
  returning id into v_id;

  return v_id;
end;
$function$;

revoke all on function public.configure_petty_cash_box(uuid, uuid, uuid, uuid, uuid, numeric, numeric, numeric, boolean) from public, anon, authenticated, service_role;
grant execute on function public.configure_petty_cash_box(uuid, uuid, uuid, uuid, uuid, numeric, numeric, numeric, boolean) to service_role;


create or replace function public.void_supplier_payable_payment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payment_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_payable public.payables%rowtype;
  v_event public.supplier_tax_document_payments%rowtype;
  v_event_found boolean;
  v_settled numeric(14, 2);
  v_actor_dealer uuid;
  v_actor_role text;
  v_actor_active boolean;
  v_petty_cash_box_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server payment flow may void supplier payments' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'A void reason of at least five characters is required' using errcode = '22023';
  end if;

  select p.dealer_id, p.role::text, p.is_active
  into v_actor_dealer, v_actor_role, v_actor_active
  from public.profiles p where p.id = p_actor_id;
  if v_actor_dealer is distinct from p_dealer_id or v_actor_active is distinct from true
    or v_actor_role not in ('owner', 'admin', 'manager', 'finance')
  then
    raise exception 'Actor cannot void a supplier payment for this dealer' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );

  select * into v_payment from public.payments p
  where p.id = p_payment_id and p.dealer_id = p_dealer_id
  for update;
  if not found or v_payment.record_status <> 'active' or v_payment.payable_id is null then
    raise exception 'Payment is not active for this dealer' using errcode = 'P0002';
  end if;

  -- Un pago de un lote solo se anula con todo el lote (un único movimiento bancario por el total).
  if v_payment.payment_batch_id is not null
    and coalesce(current_setting('autiva.voiding_supplier_batch', true), '') <> v_payment.payment_batch_id::text
  then
    raise exception 'This payment belongs to a payment batch; void the whole batch' using errcode = '23514';
  end if;

  -- Registrar y anular pagos se serializan sobre la cuenta por pagar antes de recalcular su saldo.
  select * into v_payable from public.payables p
  where p.id = v_payment.payable_id and p.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'Payable is not available for this dealer' using errcode = 'P0002';
  end if;

  -- La factura 606 es opcional: un pago sin ella también se anula.
  select * into v_event from public.supplier_tax_document_payments e
  where e.payment_id = p_payment_id and e.dealer_id = p_dealer_id
  for update;
  v_event_found := found;
  if v_event_found and v_event.record_status <> 'active' then
    raise exception 'Linked fiscal payment is not active' using errcode = 'P0002';
  end if;

  if v_event_found and v_payment.transaction_id is not null then
    select petty.cash_box_id into v_petty_cash_box_id
    from public.petty_cash_disbursements disbursement
    join public.payables payable
      on payable.id = disbursement.payable_id and payable.dealer_id = disbursement.dealer_id
    join public.petty_cash_boxes petty
      on petty.dealer_id = disbursement.dealer_id and petty.cash_box_id = disbursement.cash_box_id
    join public.transactions transaction_row
      on transaction_row.id = v_payment.transaction_id
     and transaction_row.dealer_id = disbursement.dealer_id
     and transaction_row.cash_box_id = petty.cash_box_id
    where disbursement.dealer_id = p_dealer_id
      and disbursement.payable_id = v_payment.payable_id
      and disbursement.transaction_id = v_payment.transaction_id
      and payable.supplier_tax_document_id = v_event.document_id
    limit 1;
    if v_petty_cash_box_id is not null then
      perform private.authorize_petty_cash_transaction_void(
        v_payment.transaction_id, p_dealer_id, v_petty_cash_box_id
      );
    end if;
  end if;

  update public.payments
  set record_status = 'voided', void_reason = btrim(p_reason), voided_at = now(), voided_by = p_actor_id
  where id = p_payment_id and dealer_id = p_dealer_id;
  if v_event_found then
    update public.supplier_tax_document_payments
    set record_status = 'voided', void_reason = btrim(p_reason), voided_at = now(), voided_by = p_actor_id
    where id = v_event.id and dealer_id = p_dealer_id;
  end if;

  -- El dinero vuelve a la caja o al banco: se anula el movimiento enlazado (el saldo se revierte por trigger).
  if v_payment.transaction_id is not null then
    perform public.void_transaction_internal(p_dealer_id, p_actor_id, v_payment.transaction_id, p_reason, true);
  end if;

  select coalesce(sum(p.amount + coalesce(e.itbis_retained, 0) + coalesce(e.isr_retained, 0)), 0)
  into v_settled
  from public.payments p
  left join public.supplier_tax_document_payments e
    on e.payment_id = p.id and e.dealer_id = p.dealer_id and e.record_status = 'active'
  where p.dealer_id = p_dealer_id and p.payable_id = v_payment.payable_id and p.record_status = 'active';
  update public.payables
  set status = case when v_settled >= amount - 0.005 then 'paid'::public.payable_status else 'open'::public.payable_status end,
      paid_at = case when v_settled >= amount - 0.005 then (select max(p.date)::timestamptz from public.payments p where p.dealer_id = p_dealer_id and p.payable_id = v_payment.payable_id and p.record_status = 'active') else null end
  where id = v_payment.payable_id and dealer_id = p_dealer_id and status <> 'cancelled';
end;
$$;

revoke all on function public.void_supplier_payable_payment(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_supplier_payable_payment(uuid, uuid, uuid, text) to service_role;

-- Formalization must serialize before it takes voucher/payable row locks.
create or replace function public.formalize_petty_cash_disbursement(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_disbursement_id uuid,
  p_kind text,
  p_concept_id uuid default null,
  p_expense_account_id uuid default null,
  p_payable_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_disb public.petty_cash_disbursements%rowtype;
  v_cash_box public.cash_boxes%rowtype;
  v_concept public.transaction_concepts%rowtype;
  v_payable public.payables%rowtype;
  v_account_id uuid;
  v_entry_id uuid;
  v_payment_id uuid;
  v_tax_payment_id uuid;
  v_event_status text;
  v_event_error text;
  v_settled numeric(14, 2);
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may formalize petty cash' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  -- Acquire posting before locking the voucher or payable, matching the void/payment lock order.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_dealer_id::text || ':posting', 0)
  );

  if p_kind not in ('minor_expense', 'supplier_606') then
    raise exception 'Tipo de formalización inválido' using errcode = '22023';
  end if;

  select * into v_disb
  from public.petty_cash_disbursements d
  where d.id = p_disbursement_id and d.dealer_id = p_dealer_id
  for update;

  if not found or v_disb.status <> 'pending_formalization' then
    raise exception 'El vale no está pendiente de formalización' using errcode = '23514';
  end if;
  if v_disb.net_amount <= 0 then
    raise exception 'El monto neto a formalizar debe ser mayor que cero' using errcode = '23514';
  end if;

  select * into v_cash_box
  from public.cash_boxes c
  where c.id = v_disb.cash_box_id and c.dealer_id = p_dealer_id;

  if v_cash_box.accounting_account_id is null then
    raise exception 'La caja chica no tiene cuenta contable configurada' using errcode = '23514';
  end if;

  if p_kind = 'minor_expense' then
    if p_concept_id is not null then
      select * into v_concept
      from public.transaction_concepts c
      where c.id = p_concept_id and c.dealer_id = p_dealer_id and c.is_active;
      if not found or v_concept.account_id is null then
        raise exception 'El concepto seleccionado no está activo o no tiene cuenta contable asignada' using errcode = '23514';
      end if;
      v_account_id := v_concept.account_id;
    elsif p_expense_account_id is not null then
      select a.id into v_account_id
      from public.accounting_accounts a
      where a.id = p_expense_account_id and a.dealer_id = p_dealer_id and a.is_active and a.is_postable;
      if v_account_id is null then
        raise exception 'La cuenta de gasto seleccionada no es válida' using errcode = '23514';
      end if;
    else
      raise exception 'Selecciona un concepto o una cuenta de gasto para formalizar' using errcode = '22023';
    end if;

    if not exists (
      select 1 from public.accounting_accounts a
      where a.id = v_account_id and a.dealer_id = p_dealer_id and a.type = 'expense'
    ) then
      raise exception 'La cuenta del gasto debe ser de tipo gasto. Elige otra cuenta o un concepto cuya cuenta sea de gasto' using errcode = '23514';
    end if;

    v_entry_id := public.post_petty_cash_journal_entry(
      p_dealer_id, p_actor_id, v_disb.disbursement_date,
      'petty_cash_disbursement', v_disb.id,
      'Formalización caja chica: ' || v_disb.description,
      v_disb.currency, v_account_id, v_cash_box.accounting_account_id, v_disb.net_amount
    );

    update public.petty_cash_disbursements
    set status = 'formalized',
        formalization_kind = 'minor_expense',
        concept_id = p_concept_id,
        expense_account_id = v_account_id,
        formalized_by = p_actor_id,
        formalized_at = now()
    where id = v_disb.id;

    return v_entry_id;
  end if;

  -- Ruta 606: liquida la CxP de la factura sin duplicar el asiento de gasto.
  select * into v_payable
  from public.payables p
  where p.id = p_payable_id and p.dealer_id = p_dealer_id
  for update;

  if not found or v_payable.status <> 'open' or v_payable.supplier_tax_document_id is null then
    raise exception 'La cuenta por pagar 606 no existe o no está abierta' using errcode = '23514';
  end if;
  if v_disb.currency <> 'DOP' then
    raise exception 'La formalización con 606 desde caja chica solo admite DOP; no hay tasa de cambio configurada' using errcode = '23514';
  end if;
  if v_payable.currency <> v_disb.currency then
    raise exception 'La moneda de la factura 606 no coincide con la caja chica' using errcode = '23514';
  end if;

  select coalesce(sum(p.amount), 0) into v_settled
  from public.payments p
  where p.payable_id = v_payable.id and p.record_status = 'active';

  if (v_payable.amount - v_settled) < v_disb.net_amount then
    raise exception 'El monto neto del vale supera el saldo pendiente de la factura 606' using errcode = '23514';
  end if;

  -- Un pago con factura 606 deja un solo asiento: lo genera el evento fiscal de
  -- supplier_tax_document_payments (el único que conoce las retenciones). La fila de payments no
  -- encola el suyo gracias a esta variable de transacción (mismo patrón que
  -- record_supplier_payable_payment).
  v_payment_id := gen_random_uuid();
  perform set_config('autiva.supplier_payment_single_entry', v_payment_id::text, true);

  insert into public.payments (
    id, dealer_id, payable_id, amount, currency, method, date,
    cash_box_id, transaction_id, note, created_by
  ) values (
    v_payment_id, p_dealer_id, v_payable.id, v_disb.net_amount, v_disb.currency, 'cash', v_disb.disbursement_date,
    v_disb.cash_box_id, v_disb.transaction_id, 'Pago caja chica: ' || v_disb.description, p_actor_id
  );

  insert into public.supplier_tax_document_payments (
    dealer_id, document_id, payment_id, paid_at, payment_form, amount_paid, created_by
  ) values (
    p_dealer_id, v_payable.supplier_tax_document_id, v_payment_id, v_disb.disbursement_date, 1, v_disb.net_amount, p_actor_id
  ) returning id into v_tax_payment_id;

  if (v_settled + v_disb.net_amount) >= v_payable.amount - 0.005 then
    update public.payables
    set status = 'paid', paid_at = v_disb.disbursement_date::timestamptz
    where id = v_payable.id;
  end if;

  -- El disparador contabiliza en la misma transacción pero no propaga el error: si el evento no
  -- quedó procesado (regla o período faltante), se revierte todo con su mensaje.
  select o.status, o.last_error, o.processed_entry_id
  into v_event_status, v_event_error, v_entry_id
  from public.accounting_event_outbox o
  where o.dealer_id = p_dealer_id
    and o.event_type = 'supplier_payment_withholding'
    and o.source_type = 'supplier_tax_payment'
    and o.source_id = v_tax_payment_id;

  if v_entry_id is null then
    raise exception 'No se pudo contabilizar el pago de la factura 606: %',
      coalesce(v_event_error, 'el evento contable no se procesó') using errcode = '23514';
  end if;

  update public.petty_cash_disbursements
  set status = 'formalized',
      formalization_kind = 'supplier_606',
      payable_id = v_payable.id,
      supplier_tax_document_id = v_payable.supplier_tax_document_id,
      formalized_by = p_actor_id,
      formalized_at = now()
  where id = v_disb.id;

  return v_entry_id;
end;
$function$;

revoke all on function public.formalize_petty_cash_disbursement(uuid, uuid, uuid, text, uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.formalize_petty_cash_disbursement(uuid, uuid, uuid, text, uuid, uuid, uuid) to service_role;
