-- =====================================================================
-- Caja y tesoreria · Fase 1
-- Movimientos con una sola fuente (banco o caja), saldo atomico y
-- anulacion auditada. Los tipos se normalizan a income|expense.
-- =====================================================================

update public.transactions set type = 'income' where type = 'deposit';
update public.transactions set type = 'expense' where type = 'withdrawal';

alter table public.transactions
  add column record_status text not null default 'active'
    check (record_status in ('active', 'voided')),
  add column void_reason text,
  add column voided_at timestamptz,
  add column voided_by uuid references public.profiles on delete set null,
  add constraint transactions_type_check check (type in ('income', 'expense')),
  add constraint transactions_source_check check (num_nonnulls(bank_account_id, cash_box_id) = 1),
  add constraint transactions_void_details_check check (
    (record_status = 'active' and void_reason is null and voided_at is null and voided_by is null)
    or (record_status = 'voided' and nullif(btrim(void_reason), '') is not null and voided_at is not null)
  );

create index transactions_cash_box_idx
  on public.transactions (dealer_id, cash_box_id, date desc);

comment on column public.transactions.record_status is
  'Los movimientos no se editan ni borran: se anulan y el trigger revierte el saldo.';

-- Solo el backend puede tocar movimientos existentes (anulacion via RPC).
revoke update, delete on public.transactions from authenticated;

-- ---------------------------------------------------------------------
-- Validacion de la fuente y de la moneda
-- ---------------------------------------------------------------------
create or replace function public.validate_transaction_source()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_currency public.currency;
begin
  if num_nonnulls(new.bank_account_id, new.cash_box_id) <> 1 then
    raise exception 'El movimiento debe pertenecer a una cuenta bancaria o a una caja, no a ambas'
      using errcode = '23514';
  end if;
  if new.type not in ('income', 'expense') then
    raise exception 'Tipo de movimiento invalido' using errcode = '23514';
  end if;
  if new.amount is null or new.amount <= 0 then
    raise exception 'El monto del movimiento debe ser mayor que cero' using errcode = '23514';
  end if;

  if new.bank_account_id is not null then
    select b.currency into v_currency
    from public.bank_accounts b
    where b.id = new.bank_account_id and b.dealer_id = new.dealer_id;
    if not found then
      raise exception 'La cuenta bancaria no existe para este concesionario' using errcode = '23514';
    end if;
  else
    select c.currency into v_currency
    from public.cash_boxes c
    where c.id = new.cash_box_id and c.dealer_id = new.dealer_id;
    if not found then
      raise exception 'La caja no existe para este concesionario' using errcode = '23514';
    end if;
  end if;

  if new.currency <> v_currency then
    raise exception 'La moneda del movimiento no coincide con la de la cuenta o caja' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_transaction_source on public.transactions;
create trigger validate_transaction_source
  before insert or update of bank_account_id, cash_box_id, type, amount, currency, dealer_id
  on public.transactions
  for each row execute function public.validate_transaction_source();

-- ---------------------------------------------------------------------
-- Saldo: una caja/cuenta nunca se actualiza desde la app, solo aqui.
-- ---------------------------------------------------------------------
create or replace function public.apply_transaction_balance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delta numeric(14, 2);
begin
  if tg_op in ('UPDATE', 'DELETE') and old.record_status = 'active' then
    v_delta := case when old.type = 'income' then -old.amount else old.amount end;
    if old.bank_account_id is not null then
      update public.bank_accounts
      set balance = balance + v_delta
      where id = old.bank_account_id and dealer_id = old.dealer_id;
    elsif old.cash_box_id is not null then
      update public.cash_boxes
      set balance = balance + v_delta
      where id = old.cash_box_id and dealer_id = old.dealer_id;
    end if;
  end if;

  if tg_op in ('INSERT', 'UPDATE') and new.record_status = 'active' then
    v_delta := case when new.type = 'income' then new.amount else -new.amount end;
    if new.bank_account_id is not null then
      update public.bank_accounts
      set balance = balance + v_delta
      where id = new.bank_account_id and dealer_id = new.dealer_id;
    elsif new.cash_box_id is not null then
      update public.cash_boxes
      set balance = balance + v_delta
      where id = new.cash_box_id and dealer_id = new.dealer_id;
    end if;
  end if;
  return null;
end;
$$;

drop trigger if exists transactions_apply_balance on public.transactions;
create trigger transactions_apply_balance
  after insert or update or delete on public.transactions
  for each row execute function public.apply_transaction_balance();

-- ---------------------------------------------------------------------
-- Actor financiero compartido por los RPC de caja
-- ---------------------------------------------------------------------
create or replace function public.assert_finance_actor(p_dealer_id uuid, p_actor_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_dealer uuid;
  v_role text;
  v_active boolean;
begin
  select p.dealer_id, p.role::text, p.is_active
  into v_dealer, v_role, v_active
  from public.profiles p
  where p.id = p_actor_id;

  if v_dealer is distinct from p_dealer_id or v_active is distinct from true
    or v_role not in ('owner', 'admin', 'manager', 'finance')
  then
    raise exception 'El usuario no puede operar la caja de este concesionario' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.assert_finance_actor(uuid, uuid) from public, anon, authenticated;
grant execute on function public.assert_finance_actor(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------
-- Anulacion de movimientos
-- ---------------------------------------------------------------------
create or replace function public.void_transaction(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_transaction_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_transaction public.transactions%rowtype;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may void transactions' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'Indica un motivo de anulacion de al menos cinco caracteres' using errcode = '22023';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_transaction
  from public.transactions t
  where t.id = p_transaction_id and t.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'El movimiento no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_transaction.record_status <> 'active' then
    raise exception 'El movimiento ya esta anulado' using errcode = '23514';
  end if;

  update public.transactions
  set record_status = 'voided',
      void_reason = btrim(p_reason),
      voided_at = now(),
      voided_by = p_actor_id
  where id = p_transaction_id and dealer_id = p_dealer_id;
end;
$$;

revoke all on function public.void_transaction(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_transaction(uuid, uuid, uuid, text) to service_role;
