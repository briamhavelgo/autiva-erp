-- Capture the down payment and its cash/bank movement in the same transaction
-- that creates the sale order and reserves the vehicle.
create unique index if not exists sale_orders_id_dealer_unique
  on public.sale_orders (id, dealer_id);

alter table public.payments
  add column if not exists sale_order_id uuid;

alter table public.transactions
  add column if not exists sale_order_id uuid;

alter table public.payments
  add constraint payments_sale_order_dealer_fkey
  foreign key (sale_order_id, dealer_id)
  references public.sale_orders (id, dealer_id)
  on delete restrict;

alter table public.transactions
  add constraint transactions_sale_order_dealer_fkey
  foreign key (sale_order_id, dealer_id)
  references public.sale_orders (id, dealer_id)
  on delete restrict;

create unique index payments_one_initial_payment_per_sale_order_idx
  on public.payments (sale_order_id)
  where sale_order_id is not null;

create index transactions_sale_order_idx
  on public.transactions (dealer_id, sale_order_id)
  where sale_order_id is not null;

create or replace function public.create_sale_order_with_initial_payment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_order jsonb,
  p_payment_id uuid,
  p_payment_method text,
  p_cash_box_id uuid,
  p_bank_account_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order_id uuid;
  v_customer_id uuid;
  v_vehicle_id uuid;
  v_customer_name text;
  v_vehicle public.vehicles%rowtype;
  v_cash_box public.cash_boxes%rowtype;
  v_bank_account public.bank_accounts%rowtype;
  v_currency public.currency;
  v_sale_type text;
  v_total numeric(14, 2);
  v_down_payment numeric(14, 2);
  v_financed_amount numeric(14, 2);
  v_payment_date date;
  v_order_no text;
  v_initial_payment_note text;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server sales flow may create sale orders' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or jsonb_typeof(p_order) <> 'object' then
    raise exception 'Invalid sale order details' using errcode = '22023';
  end if;
  if not exists (
    select 1
    from public.profiles p
    where p.id = p_actor_id
      and p.dealer_id = p_dealer_id
      and p.is_active
      and p.role::text in ('owner', 'admin', 'manager', 'sales')
  ) then
    raise exception 'El usuario no puede crear ventas para este concesionario' using errcode = '42501';
  end if;

  v_customer_id := nullif(p_order->>'customer_id', '')::uuid;
  v_vehicle_id := nullif(p_order->>'vehicle_id', '')::uuid;
  v_currency := nullif(p_order->>'sale_currency', '')::public.currency;
  v_sale_type := nullif(p_order->>'sale_type', '');
  v_total := round(nullif(p_order->>'total', '')::numeric, 2);
  v_down_payment := round(coalesce(nullif(p_order->>'down_payment', '')::numeric, 0), 2);
  v_financed_amount := round(coalesce(nullif(p_order->>'financed_amount', '')::numeric, 0), 2);
  v_payment_date := coalesce(nullif(p_order->>'sale_date', '')::date, current_date);
  v_order_no := nullif(p_order->>'order_no', '');

  if v_customer_id is null or v_vehicle_id is null or v_currency is null
    or v_sale_type not in ('cash', 'financed') or v_order_no is null
    or v_total is null or v_total <= 0 or v_down_payment < 0 or v_financed_amount < 0
    or abs(v_down_payment + v_financed_amount - v_total) > 0.005
  then
    raise exception 'La orden tiene un desglose de pago inválido' using errcode = '22023';
  end if;

  select c.full_name into v_customer_name
  from public.customers c
  where c.id = v_customer_id and c.dealer_id = p_dealer_id
  for share;
  if not found then
    raise exception 'El cliente no existe para este concesionario' using errcode = 'P0002';
  end if;

  select * into v_vehicle
  from public.vehicles v
  where v.id = v_vehicle_id and v.dealer_id = p_dealer_id
  for update;
  if not found or v_vehicle.status::text not in ('available', 'in_stock', 'reserved') then
    raise exception 'El vehículo no está disponible para venta' using errcode = '23514';
  end if;

  if v_down_payment > 0 then
    if p_payment_id is null or p_payment_method not in ('cash', 'transfer', 'card', 'check') then
      raise exception 'Selecciona la forma de cobro de la cuota inicial' using errcode = '22023';
    end if;
    if p_payment_method = 'cash' then
      if p_cash_box_id is null or p_bank_account_id is not null then
        raise exception 'Selecciona una caja para recibir el efectivo' using errcode = '22023';
      end if;
      select * into v_cash_box
      from public.cash_boxes c
      where c.id = p_cash_box_id and c.dealer_id = p_dealer_id
      for update;
      if not found or not v_cash_box.is_active or v_cash_box.open_at is null or v_cash_box.closed_at is not null then
        raise exception 'La caja seleccionada no está abierta para este concesionario' using errcode = '23514';
      end if;
      if v_cash_box.currency <> v_currency then
        raise exception 'La moneda de la caja no coincide con la venta' using errcode = '23514';
      end if;
    else
      if p_bank_account_id is null or p_cash_box_id is not null then
        raise exception 'Selecciona una cuenta bancaria para recibir el pago' using errcode = '22023';
      end if;
      select * into v_bank_account
      from public.bank_accounts b
      where b.id = p_bank_account_id and b.dealer_id = p_dealer_id
      for update;
      if not found or not v_bank_account.is_active then
        raise exception 'La cuenta bancaria no está activa para este concesionario' using errcode = '23514';
      end if;
      if v_bank_account.currency <> v_currency then
        raise exception 'La moneda de la cuenta no coincide con la venta' using errcode = '23514';
      end if;
    end if;
  elsif p_payment_id is not null or p_payment_method is not null or p_cash_box_id is not null or p_bank_account_id is not null then
    raise exception 'No se debe registrar un cobro cuando la cuota inicial es cero' using errcode = '22023';
  end if;

  insert into public.sale_orders (
    dealer_id, order_no, customer_id, vehicle_id, status, sale_price, sale_currency,
    subtotal, itbis, total, down_payment, financed_amount, dealer_financed_amount,
    dealer_term_months, dealer_interest_rate, term_months, interest_rate,
    placa_amount, marbete_amount, co2_amount, exchange_rate, financing_institution,
    financing_institution_id, origin_bank_id, salesperson_id, sale_date, sale_type,
    due_date, payment_method, bank_origin_destination, notes, ncf_type
  ) values (
    p_dealer_id, v_order_no, v_customer_id, v_vehicle_id, 'draft'::public.order_status,
    nullif(p_order->>'sale_price', '')::numeric, v_currency,
    coalesce(nullif(p_order->>'subtotal', '')::numeric, 0),
    coalesce(nullif(p_order->>'itbis', '')::numeric, 0), v_total, v_down_payment,
    v_financed_amount,
    coalesce(nullif(p_order->>'dealer_financed_amount', '')::numeric, 0),
    coalesce(nullif(p_order->>'dealer_term_months', '')::integer, 0),
    coalesce(nullif(p_order->>'dealer_interest_rate', '')::numeric, 0),
    coalesce(nullif(p_order->>'term_months', '')::integer, 0),
    coalesce(nullif(p_order->>'interest_rate', '')::numeric, 0),
    coalesce(nullif(p_order->>'placa_amount', '')::numeric, 0),
    coalesce(nullif(p_order->>'marbete_amount', '')::numeric, 0),
    coalesce(nullif(p_order->>'co2_amount', '')::numeric, 0),
    nullif(p_order->>'exchange_rate', '')::numeric,
    nullif(p_order->>'financing_institution', ''),
    nullif(p_order->>'financing_institution_id', '')::uuid,
    nullif(p_order->>'origin_bank_id', '')::uuid,
    nullif(p_order->>'salesperson_id', '')::uuid, v_payment_date, v_sale_type,
    nullif(p_order->>'due_date', '')::date,
    nullif(p_order->>'payment_method', ''),
    nullif(p_order->>'bank_origin_destination', ''),
    nullif(p_order->>'notes', ''),
    nullif(p_order->>'ncf_type', '')::public.ncf_type
  ) returning id into v_order_id;

  update public.vehicles
  set status = 'reserved'
  where id = v_vehicle_id and dealer_id = p_dealer_id;

  if v_down_payment > 0 then
    v_initial_payment_note := 'Cuota inicial de la orden ' || v_order_no;
    insert into public.payments (
      id, dealer_id, sale_order_id, amount, currency, method, date, note,
      bank_account_id, created_by
    ) values (
      p_payment_id, p_dealer_id, v_order_id, v_down_payment, v_currency,
      p_payment_method, v_payment_date, v_initial_payment_note,
      p_bank_account_id, p_actor_id
    );

    insert into public.transactions (
      dealer_id, sale_order_id, cash_box_id, bank_account_id, type, amount,
      currency, counterparty, category, note, date, created_by
    ) values (
      p_dealer_id, v_order_id, p_cash_box_id, p_bank_account_id, 'income',
      v_down_payment, v_currency, v_customer_name, 'Ventas', v_initial_payment_note,
      v_payment_date, p_actor_id
    );
  end if;

  return v_order_id;
end;
$function$;

create or replace function public.cancel_sale_order_with_initial_payment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_order_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.sale_orders%rowtype;
  v_payment public.payments%rowtype;
  v_transaction public.transactions%rowtype;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server sales flow may cancel sale orders' using errcode = '42501';
  end if;
  if not exists (
    select 1
    from public.profiles p
    where p.id = p_actor_id
      and p.dealer_id = p_dealer_id
      and p.is_active
      and p.role::text in ('owner', 'admin', 'manager', 'sales')
  ) then
    raise exception 'El usuario no puede cancelar ventas para este concesionario' using errcode = '42501';
  end if;

  select * into v_order
  from public.sale_orders o
  where o.id = p_order_id and o.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'La orden no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_order.status not in ('draft', 'confirmed') then
    raise exception 'Solo se pueden cancelar órdenes sin factura' using errcode = '23514';
  end if;

  select * into v_payment
  from public.payments p
  where p.sale_order_id = p_order_id and p.dealer_id = p_dealer_id
  for update;
  if found and v_payment.record_status = 'active' then
    select * into v_transaction
    from public.transactions t
    where t.sale_order_id = p_order_id and t.dealer_id = p_dealer_id
    for update;
    if not found or v_transaction.record_status <> 'active' then
      raise exception 'El cobro inicial no tiene un movimiento activo conciliable' using errcode = '23514';
    end if;

    update public.transactions
    set record_status = 'voided',
        void_reason = 'Orden cancelada antes de facturar',
        voided_at = now(),
        voided_by = p_actor_id
    where id = v_transaction.id and dealer_id = p_dealer_id;

    update public.payments
    set record_status = 'voided',
        void_reason = 'Orden cancelada antes de facturar',
        voided_at = now(),
        voided_by = p_actor_id
    where id = v_payment.id and dealer_id = p_dealer_id;
  elsif found then
    if exists (
      select 1 from public.transactions t
      where t.sale_order_id = p_order_id and t.dealer_id = p_dealer_id and t.record_status = 'active'
    ) then
      raise exception 'El cobro inicial tiene un movimiento activo sin pago vigente' using errcode = '23514';
    end if;
  end if;

  update public.sale_orders
  set status = 'cancelled'::public.order_status
  where id = p_order_id and dealer_id = p_dealer_id;

  if v_order.vehicle_id is not null then
    update public.vehicles
    set status = 'available'
    where id = v_order.vehicle_id and dealer_id = p_dealer_id;
  end if;
end;
$function$;

revoke all on function public.create_sale_order_with_initial_payment(uuid, uuid, jsonb, uuid, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.create_sale_order_with_initial_payment(uuid, uuid, jsonb, uuid, text, uuid, uuid) to service_role;

revoke all on function public.cancel_sale_order_with_initial_payment(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.cancel_sale_order_with_initial_payment(uuid, uuid, uuid) to service_role;
