-- =====================================================================
-- Caja y tesoreria · Fase 2
-- Apertura/cierre con arqueo, sucursal, estado y bloqueo de movimientos
-- en cajas cerradas.
-- =====================================================================

alter table public.cash_boxes
  add column is_active boolean not null default true,
  add column opening_balance numeric(14, 2) not null default 0,
  add column opened_by uuid references public.profiles on delete set null;

update public.cash_boxes
set open_at = coalesce(open_at, created_at),
    opening_balance = balance
where closed_at is null;

-- El saldo solo lo mueven los triggers y los RPC; la app edita nombre/sucursal/estado.
revoke update on public.cash_boxes from authenticated;
grant update (name, branch_id, is_active) on public.cash_boxes to authenticated;

create table public.cash_box_audits (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  cash_box_id uuid not null references public.cash_boxes on delete cascade,
  opened_at timestamptz not null,
  opened_by uuid references public.profiles on delete set null,
  closed_at timestamptz not null default now(),
  closed_by uuid references public.profiles on delete set null,
  opening_balance numeric(14, 2) not null,
  expected_balance numeric(14, 2) not null,
  counted_balance numeric(14, 2) not null check (counted_balance >= 0),
  difference numeric(14, 2) generated always as (counted_balance - expected_balance) stored,
  notes text,
  created_at timestamptz not null default now()
);

create index cash_box_audits_box_idx
  on public.cash_box_audits (dealer_id, cash_box_id, closed_at desc);

comment on table public.cash_box_audits is
  'Arqueos de cierre: saldo esperado por el sistema, efectivo contado y diferencia.';

alter table public.cash_box_audits enable row level security;
revoke all on public.cash_box_audits from anon, authenticated;
grant select on public.cash_box_audits to authenticated;
grant all on public.cash_box_audits to service_role;

create policy cash_box_audits_select on public.cash_box_audits
  for select to authenticated
  using (
    (dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'finance', 'viewer'])))
    or (select public.is_superadmin())
  );

-- ---------------------------------------------------------------------
-- Validacion: la caja debe existir, estar activa y abierta.
-- ---------------------------------------------------------------------
create or replace function public.validate_transaction_source()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_currency public.currency;
  v_active boolean;
  v_open_at timestamptz;
  v_closed_at timestamptz;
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
    select b.currency, b.is_active into v_currency, v_active
    from public.bank_accounts b
    where b.id = new.bank_account_id and b.dealer_id = new.dealer_id;
    if not found then
      raise exception 'La cuenta bancaria no existe para este concesionario' using errcode = '23514';
    end if;
    if not v_active then
      raise exception 'La cuenta bancaria esta inactiva' using errcode = '23514';
    end if;
  else
    select c.currency, c.is_active, c.open_at, c.closed_at
    into v_currency, v_active, v_open_at, v_closed_at
    from public.cash_boxes c
    where c.id = new.cash_box_id and c.dealer_id = new.dealer_id;
    if not found then
      raise exception 'La caja no existe para este concesionario' using errcode = '23514';
    end if;
    if not v_active then
      raise exception 'La caja esta inactiva' using errcode = '23514';
    end if;
    if v_open_at is null or v_closed_at is not null then
      raise exception 'La caja esta cerrada; abre la caja antes de registrar movimientos' using errcode = '23514';
    end if;
  end if;

  if new.currency <> v_currency then
    raise exception 'La moneda del movimiento no coincide con la de la cuenta o caja' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- Un movimiento de caja no se toca despues del cierre (ni para anular).
create or replace function public.guard_closed_cash_box_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_open_at timestamptz;
  v_closed_at timestamptz;
begin
  if old.cash_box_id is not null then
    select c.open_at, c.closed_at into v_open_at, v_closed_at
    from public.cash_boxes c
    where c.id = old.cash_box_id and c.dealer_id = old.dealer_id;
    if v_open_at is null or v_closed_at is not null then
      raise exception 'No se pueden modificar movimientos de una caja cerrada' using errcode = '23514';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_closed_cash_box_movement on public.transactions;
create trigger guard_closed_cash_box_movement
  before update or delete on public.transactions
  for each row execute function public.guard_closed_cash_box_movement();

-- ---------------------------------------------------------------------
-- Apertura y cierre
-- ---------------------------------------------------------------------
create or replace function public.open_cash_box(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_cash_box_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_box public.cash_boxes%rowtype;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may open cash boxes' using errcode = '42501';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_box
  from public.cash_boxes c
  where c.id = p_cash_box_id and c.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'La caja no existe para este concesionario' using errcode = 'P0002';
  end if;
  if not v_box.is_active then
    raise exception 'La caja esta inactiva' using errcode = '23514';
  end if;
  if v_box.open_at is not null and v_box.closed_at is null then
    raise exception 'La caja ya esta abierta' using errcode = '23514';
  end if;

  update public.cash_boxes
  set open_at = now(),
      closed_at = null,
      opening_balance = balance,
      opened_by = p_actor_id
  where id = p_cash_box_id and dealer_id = p_dealer_id;
end;
$$;

revoke all on function public.open_cash_box(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.open_cash_box(uuid, uuid, uuid) to service_role;

create or replace function public.close_cash_box(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_cash_box_id uuid,
  p_counted_balance numeric,
  p_notes text
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_box public.cash_boxes%rowtype;
  v_difference numeric(14, 2);
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may close cash boxes' using errcode = '42501';
  end if;
  if p_counted_balance is null or p_counted_balance < 0 then
    raise exception 'El efectivo contado debe ser mayor o igual a cero' using errcode = '22023';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_box
  from public.cash_boxes c
  where c.id = p_cash_box_id and c.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'La caja no existe para este concesionario' using errcode = 'P0002';
  end if;
  if not v_box.is_active then
    raise exception 'La caja esta inactiva' using errcode = '23514';
  end if;
  if v_box.open_at is null or v_box.closed_at is not null then
    raise exception 'La caja no esta abierta' using errcode = '23514';
  end if;

  v_difference := p_counted_balance - v_box.balance;

  insert into public.cash_box_audits (
    dealer_id, cash_box_id, opened_at, opened_by, closed_at, closed_by,
    opening_balance, expected_balance, counted_balance, notes
  ) values (
    p_dealer_id, p_cash_box_id, v_box.open_at, v_box.opened_by, now(), p_actor_id,
    v_box.opening_balance, v_box.balance, p_counted_balance, nullif(btrim(p_notes), '')
  );

  update public.cash_boxes
  set balance = p_counted_balance,
      closed_at = now()
  where id = p_cash_box_id and dealer_id = p_dealer_id;

  return v_difference;
end;
$$;

revoke all on function public.close_cash_box(uuid, uuid, uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.close_cash_box(uuid, uuid, uuid, numeric, text) to service_role;
