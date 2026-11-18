-- -----------------------------------------------------------------------------
-- Tramos de financiamiento por venta (#16).
--
-- Una venta puede financiarse con varias financieras externas (banco, Alfa
-- Global, etc.) y, además, con crédito del propio dealer. Cada tramo guarda su
-- acreedor, monto, tasa y plazo. Alfa Global es una financiera externa: ya no
-- se confunde con el financiamiento directo del dealer.
--
-- Compatibilidad: las columnas anteriores de sale_orders se conservan (la
-- aplicación las llena como resumen). Las órdenes sin tramos siguen emitiéndose
-- por el flujo anterior (banco + porción del dealer).
-- -----------------------------------------------------------------------------

create table public.sale_order_financing_legs (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  sale_order_id uuid not null,
  position smallint not null check (position between 1 and 6),
  creditor_kind text not null check (creditor_kind in ('external', 'dealer')),
  financial_entity_id uuid references public.dealer_financial_entities on delete restrict,
  entity_name text not null check (length(btrim(entity_name)) between 2 and 80),
  principal numeric(14, 2) not null check (principal > 0),
  annual_rate numeric(5, 2) not null default 0 check (annual_rate >= 0),
  term_months integer not null default 0 check (term_months >= 0),
  contract_ref text check (contract_ref is null or char_length(contract_ref) <= 120),
  created_at timestamptz not null default now(),
  constraint sale_order_financing_legs_order_fkey
    foreign key (dealer_id, sale_order_id) references public.sale_orders (dealer_id, id) on delete cascade,
  constraint sale_order_financing_legs_position_key unique (sale_order_id, position),
  constraint sale_order_financing_legs_creditor_check check (
    (creditor_kind = 'external' and financial_entity_id is not null)
    or (creditor_kind = 'dealer' and financial_entity_id is null)
  )
);

create index sale_order_financing_legs_order_idx
  on public.sale_order_financing_legs (dealer_id, sale_order_id, position);

comment on table public.sale_order_financing_legs is
  'Tramos de financiamiento de una venta: acreedor externo (financiera del catálogo) o el propio dealer.';

alter table public.sale_order_financing_legs enable row level security;
revoke all on public.sale_order_financing_legs from public, anon, authenticated, service_role;
grant select on public.sale_order_financing_legs to authenticated, service_role;

create policy sale_order_financing_legs_select on public.sale_order_financing_legs
  for select to authenticated using (
    (
      dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'sales', 'finance']))
    )
    or (select public.is_superadmin())
  );

create or replace function public.enforce_sale_order_financing_legs_draft()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_status text;
begin
  select o.status::text into v_status
  from public.sale_orders o
  where o.id = coalesce(old.sale_order_id, new.sale_order_id)
    and o.dealer_id = coalesce(old.dealer_id, new.dealer_id);
  if v_status is not null and v_status <> 'draft' then
    raise exception 'Los tramos de financiamiento solo se modifican mientras la orden es borrador'
      using errcode = '23514';
  end if;
  return coalesce(new, old);
end;
$function$;

revoke all on function public.enforce_sale_order_financing_legs_draft() from public, anon, authenticated;

create trigger sale_order_financing_legs_draft_only
  before update or delete on public.sale_order_financing_legs
  for each row execute function public.enforce_sale_order_financing_legs_draft();

alter table public.receivables
  add column if not exists financing_leg_id uuid references public.sale_order_financing_legs on delete set null;

-- Cargos financiados del tramo (gastos de cierre); 0 hasta que existan las líneas de cargo.
create or replace function public.sale_leg_financed_charges(p_leg_id uuid)
returns numeric
language sql
stable
set search_path = ''
as $function$
  select 0::numeric;
$function$;

revoke all on function public.sale_leg_financed_charges(uuid) from public, anon, authenticated;
grant execute on function public.sale_leg_financed_charges(uuid) to service_role;

create or replace function public.internal_set_sale_order_financing_legs(
  p_dealer_id uuid,
  p_order_id uuid,
  p_legs jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.sale_orders%rowtype;
  v_leg jsonb;
  v_pos smallint := 0;
  v_kind text;
  v_entity_id uuid;
  v_entity public.dealer_financial_entities%rowtype;
  v_principal numeric(14, 2);
  v_total numeric(14, 2) := 0;
  v_dealer_total numeric(14, 2) := 0;
  v_dealer_legs integer := 0;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Only the server sales flow may set financing legs' using errcode = '42501';
  end if;
  if jsonb_typeof(p_legs) is distinct from 'array' then
    raise exception 'Los tramos de financiamiento no son válidos' using errcode = '22023';
  end if;

  select o.* into v_order
  from public.sale_orders o
  where o.id = p_order_id and o.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'La orden no existe para este dealer' using errcode = '22023';
  end if;
  if v_order.sale_type::text <> 'financed' and jsonb_array_length(p_legs) > 0 then
    raise exception 'Solo una venta financiada tiene tramos de financiamiento' using errcode = '22023';
  end if;
  if jsonb_array_length(p_legs) > 6 then
    raise exception 'Una venta admite como máximo 6 tramos de financiamiento' using errcode = '22023';
  end if;

  delete from public.sale_order_financing_legs
  where dealer_id = p_dealer_id and sale_order_id = p_order_id;

  for v_leg in select * from jsonb_array_elements(p_legs)
  loop
    if jsonb_typeof(v_leg) is distinct from 'object' then
      raise exception 'Los tramos de financiamiento no son válidos' using errcode = '22023';
    end if;
    v_pos := v_pos + 1;
    v_kind := v_leg->>'creditor_kind';
    v_principal := round(coalesce(nullif(v_leg->>'principal', '')::numeric, 0), 2);
    if v_kind not in ('external', 'dealer') or v_principal <= 0 then
      raise exception 'Tramo % de financiamiento inválido', v_pos using errcode = '22023';
    end if;

    if v_kind = 'external' then
      v_entity_id := nullif(v_leg->>'financial_entity_id', '')::uuid;
      select e.* into v_entity
      from public.dealer_financial_entities e
      where e.id = v_entity_id and e.dealer_id = p_dealer_id and e.kind = 'financing' and e.is_active;
      if not found then
        raise exception 'La financiera del tramo % no existe o está inactiva', v_pos using errcode = '23514';
      end if;
      insert into public.sale_order_financing_legs (
        dealer_id, sale_order_id, position, creditor_kind, financial_entity_id, entity_name,
        principal, annual_rate, term_months, contract_ref
      ) values (
        p_dealer_id, p_order_id, v_pos, 'external', v_entity.id, v_entity.name,
        v_principal, coalesce(nullif(v_leg->>'annual_rate', '')::numeric, 0),
        coalesce(nullif(v_leg->>'term_months', '')::integer, 0),
        nullif(btrim(coalesce(v_leg->>'contract_ref', '')), '')
      );
    else
      v_dealer_legs := v_dealer_legs + 1;
      v_dealer_total := v_dealer_total + v_principal;
      insert into public.sale_order_financing_legs (
        dealer_id, sale_order_id, position, creditor_kind, financial_entity_id, entity_name,
        principal, annual_rate, term_months, contract_ref
      ) values (
        p_dealer_id, p_order_id, v_pos, 'dealer', null, 'Dealer',
        v_principal, coalesce(nullif(v_leg->>'annual_rate', '')::numeric, 0),
        coalesce(nullif(v_leg->>'term_months', '')::integer, 0),
        nullif(btrim(coalesce(v_leg->>'contract_ref', '')), '')
      );
    end if;
    v_total := v_total + v_principal;
  end loop;

  if v_dealer_legs > 1 then
    raise exception 'Solo se admite un tramo con el dealer como acreedor' using errcode = '22023';
  end if;
  if jsonb_array_length(p_legs) > 0 then
    if abs(v_total - coalesce(v_order.financed_amount, 0)) > 0.01 then
      raise exception 'La suma de los tramos no coincide con el monto financiado de la orden' using errcode = '22023';
    end if;
    if abs(v_dealer_total - coalesce(v_order.dealer_financed_amount, 0)) > 0.01 then
      raise exception 'El tramo del dealer no coincide con el financiamiento directo de la orden' using errcode = '22023';
    end if;
  end if;
end;
$function$;

revoke all on function public.internal_set_sale_order_financing_legs(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.internal_set_sale_order_financing_legs(uuid, uuid, jsonb) to service_role;

-- Orden base: acepta p_order->'financing_legs' y los guarda de forma atómica.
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
  v_trade_in_amount numeric(14, 2);
  v_financed_amount numeric(14, 2);
  v_dealer_financed_amount numeric(14, 2);
  v_payment_date date;
  v_order_no text;
  v_initial_payment_note text;
  v_trade_in jsonb;
  v_trade_in_result jsonb;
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
  v_trade_in_amount := round(coalesce(nullif(p_order->>'trade_in_amount', '')::numeric, 0), 2);
  v_financed_amount := round(coalesce(nullif(p_order->>'financed_amount', '')::numeric, 0), 2);
  v_dealer_financed_amount := round(coalesce(nullif(p_order->>'dealer_financed_amount', '')::numeric, 0), 2);
  v_payment_date := coalesce(nullif(p_order->>'sale_date', '')::date, current_date);
  v_order_no := nullif(p_order->>'order_no', '');
  v_trade_in := p_order->'trade_in';

  if v_customer_id is null or v_vehicle_id is null or v_currency is null
    or v_sale_type not in ('cash', 'financed') or v_order_no is null
    or v_total is null or v_total <= 0 or v_down_payment < 0
    or v_trade_in_amount < 0 or v_financed_amount < 0 or v_dealer_financed_amount < 0
    or v_trade_in_amount > v_total
    or (v_sale_type = 'cash' and v_financed_amount <> 0)
    or (v_sale_type = 'financed' and v_dealer_financed_amount > v_financed_amount)
    or abs(v_down_payment + v_trade_in_amount + v_financed_amount - v_total) > 0.005
  then
    raise exception 'La orden tiene un desglose de pago inválido' using errcode = '22023';
  end if;

  if v_trade_in_amount > 0 and (v_trade_in is null or jsonb_typeof(v_trade_in) <> 'object') then
    raise exception 'Falta el detalle de la unidad recibida en permuta' using errcode = '22023';
  end if;
  if v_trade_in_amount = 0 and v_trade_in is not null and v_trade_in <> 'null'::jsonb then
    raise exception 'La permuta debe tener un monto aplicado mayor que cero' using errcode = '22023';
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
  if not found then
    raise exception 'El vehículo no está disponible para venta' using errcode = '23514';
  end if;
  if v_vehicle.status::text = 'consigned' then
    perform 1
    from public.consignments c
    where c.dealer_id = p_dealer_id
      and c.vehicle_id = v_vehicle_id
      and c.status::text = 'in'
    for update;
    if not found then
      raise exception 'El vehículo consignado no tiene una consignación vigente' using errcode = '23514';
    end if;
  elsif v_vehicle.status::text not in ('available', 'in_stock', 'reserved') then
    raise exception 'El vehículo no está disponible para venta' using errcode = '23514';
  end if;
  if exists (
    select 1
    from public.sale_orders o
    where o.dealer_id = p_dealer_id
      and o.vehicle_id = v_vehicle_id
      and o.status::text in ('draft', 'confirmed')
  ) then
    raise exception 'El vehículo ya tiene una orden de venta abierta' using errcode = '23514';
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
    subtotal, itbis, total, down_payment, trade_in_amount, financed_amount, dealer_financed_amount,
    dealer_term_months, dealer_interest_rate, term_months, interest_rate,
    placa_amount, marbete_amount, co2_amount, exchange_rate, financing_institution,
    financing_institution_id, origin_bank_id, salesperson_id, sale_date, sale_type,
    due_date, payment_method, bank_origin_destination, notes, ncf_type
  ) values (
    p_dealer_id, v_order_no, v_customer_id, v_vehicle_id, 'draft'::public.order_status,
    nullif(p_order->>'sale_price', '')::numeric, v_currency,
    coalesce(nullif(p_order->>'subtotal', '')::numeric, 0),
    coalesce(nullif(p_order->>'itbis', '')::numeric, 0), v_total, v_down_payment, v_trade_in_amount,
    v_financed_amount,
    v_dealer_financed_amount,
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

  if p_order ? 'financing_legs' then
    perform public.internal_set_sale_order_financing_legs(p_dealer_id, v_order_id, p_order->'financing_legs');
  end if;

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

  if v_trade_in_amount > 0 then
    v_trade_in_result := public.internal_record_sale_trade_in(p_dealer_id, p_actor_id, v_order_id, v_trade_in);
    if abs((v_trade_in_result->>'applied_amount')::numeric - v_trade_in_amount) > 0.01 then
      raise exception 'El valor aplicado de la permuta no coincide con el monto de la orden' using errcode = '22023';
    end if;
  end if;

  return v_order_id;
end;
$function$;

-- Emisión: crea una cuenta por cobrar por tramo cuando la orden los tiene.
create or replace function public.emit_invoice_transaction(
  p_order_id uuid,
  p_dealer_id uuid,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ncf text;
  v_invoice_id uuid;
  v_invoice_no text;
  v_order record;
  v_dealer record;
  v_customer record;
  v_trade_in public.sale_trade_ins%rowtype;
  v_has_trade_in boolean := false;
  v_salesperson text;
  v_issuer jsonb;
  v_customer_snapshot jsonb;
  v_line jsonb;
  v_subtotal numeric := 0;
  v_itbis numeric := 0;
  v_total numeric := 0;
  v_qty numeric;
  v_unit_price numeric;
  v_amount numeric;
  v_line_itbis numeric;
  v_itbis_rate numeric;
  v_is_exempt boolean;
  v_receivable_id uuid;
  v_dealer_receivable_id uuid;
  v_amort jsonb;
  v_dealer_amort jsonb;
  v_has_legs boolean;
  v_leg record;
  v_leg_payload jsonb;
  v_leg_receivable_id uuid;
  v_leg_amort jsonb;
  v_ncf_type text;
  v_ecf_enabled boolean := false;
  v_ecf_type text;
  v_doc_type text;
  v_doc_enc text;
  v_doc_hash text;
  v_due_date date;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden';
  end if;

  select * into v_order
  from public.sale_orders
  where id = p_order_id and dealer_id = p_dealer_id
  for update;

  if not found or v_order.status not in ('draft', 'confirmed') then
    raise exception 'Orden inválida o ya facturada.';
  end if;

  if coalesce(v_order.trade_in_amount, 0) < 0 then
    raise exception 'El monto de permuta de la orden es inválido.';
  end if;

  if (
    coalesce(v_order.trade_in_amount, 0) > 0
    or coalesce(v_order.down_payment, 0) > 0
    or coalesce(v_order.financed_amount, 0) > 0
  ) and abs(
    coalesce(v_order.down_payment, 0)
    + coalesce(v_order.trade_in_amount, 0)
    + coalesce(v_order.financed_amount, 0)
    - coalesce(v_order.total, 0)
  ) > 0.01 then
    raise exception 'El reparto de inicial, permuta y financiamiento no coincide con el total de la orden.';
  end if;

  select * into v_trade_in
  from public.sale_trade_ins
  where dealer_id = p_dealer_id
    and sale_order_id = p_order_id
    and status = 'active'
  for update;
  v_has_trade_in := found;

  if coalesce(v_order.trade_in_amount, 0) > 0 then
    if not v_has_trade_in or abs(v_trade_in.applied_amount - v_order.trade_in_amount) > 0.01 then
      raise exception 'La permuta aplicada no coincide con el vínculo activo de la orden.';
    end if;
    if v_trade_in.vehicle_id = v_order.vehicle_id then
      raise exception 'El vehículo recibido en permuta no puede ser el mismo vehículo vendido.';
    end if;
  elsif v_has_trade_in then
    raise exception 'Existe una permuta activa sin monto aplicado en la orden.';
  end if;

  if coalesce(v_order.dealer_financed_amount, 0) < 0
     or coalesce(v_order.dealer_financed_amount, 0) > coalesce(v_order.financed_amount, 0) then
    raise exception 'El financiamiento directo no puede superar el monto financiado.';
  end if;

  if v_order.sale_currency = 'USD' and coalesce(v_order.exchange_rate, 0) <= 0 then
    raise exception 'ERROR_TASA_CAMBIO_FALTANTE';
  end if;

  select name, legal_name, issuer_document_type, issuer_document, address, phone, email,
         ecf_enabled, ecf_cert_enc, ecf_cert_pass_enc
    into v_dealer
  from public.dealers
  where id = p_dealer_id;

  if not found
     or nullif(btrim(v_dealer.name), '') is null
     or nullif(btrim(v_dealer.legal_name), '') is null
     or nullif(btrim(v_dealer.issuer_document), '') is null
     or v_dealer.issuer_document_type not in ('rnc', 'cedula')
     or nullif(btrim(v_dealer.address), '') is null
     or nullif(btrim(v_dealer.phone), '') is null
     or nullif(btrim(v_dealer.email), '') is null then
    raise exception 'Completa los datos fiscales del emisor antes de emitir facturas.';
  end if;

  v_ecf_enabled := coalesce(v_dealer.ecf_enabled, false);

  if v_ecf_enabled
     and (v_dealer.ecf_cert_enc is null or v_dealer.ecf_cert_pass_enc is null) then
    raise exception 'ERROR_CERTIFICADO_ECF_FALTANTE';
  end if;

  v_issuer := jsonb_build_object(
    'name', v_dealer.name,
    'legal_name', v_dealer.legal_name,
    'document_type', v_dealer.issuer_document_type,
    'document', v_dealer.issuer_document,
    'address', v_dealer.address,
    'phone', v_dealer.phone,
    'email', v_dealer.email
  );

  select * into v_customer
  from public.customers
  where id = v_order.customer_id and dealer_id = p_dealer_id;

  if not found then
    raise exception 'Cliente no encontrado.';
  end if;

  v_ncf_type := coalesce(p_payload->>'ncf_type', 'B01');
  if v_ncf_type not in ('B01', 'B02') then
    raise exception 'Tipo NCF no soportado: %', v_ncf_type;
  end if;

  if v_customer.is_company and v_customer.rnc_enc is not null then
    v_doc_type := 'rnc';
    v_doc_enc := v_customer.rnc_enc;
    v_doc_hash := v_customer.rnc_hash;
  elsif v_customer.cedula_enc is not null then
    v_doc_type := 'cedula';
    v_doc_enc := v_customer.cedula_enc;
    v_doc_hash := v_customer.cedula_hash;
  elsif v_customer.rnc_enc is not null then
    v_doc_type := 'rnc';
    v_doc_enc := v_customer.rnc_enc;
    v_doc_hash := v_customer.rnc_hash;
  end if;

  if v_ncf_type = 'B01' and (v_doc_type is distinct from 'rnc') then
    raise exception 'Una Factura de Crédito Fiscal requiere el RNC del cliente.';
  end if;

  if v_order.sale_type = 'financed' and v_order.due_date is null then
    raise exception 'La fecha límite de pago es obligatoria para ventas a crédito.';
  end if;

  if v_order.sale_type = 'financed'
     and v_doc_type is null then
    raise exception 'El cliente debe tener una cédula o RNC válido para esta factura.';
  end if;

  if (coalesce(v_order.placa_amount, 0) + coalesce(v_order.marbete_amount, 0) + coalesce(v_order.co2_amount, 0)) > 0
     and v_doc_type is null then
    raise exception 'El cliente debe tener una cédula o RNC válido cuando existen tasas regulatorias.';
  end if;

  v_customer_snapshot := jsonb_build_object(
    'full_name', v_customer.full_name,
    'document_type', v_doc_type,
    'document_enc', v_doc_enc,
    'document_hash', v_doc_hash,
    'address', v_customer.address,
    'phone', v_customer.phone
  );

  select full_name into v_salesperson
  from public.profiles
  where id = v_order.salesperson_id;

  if jsonb_array_length(coalesce(p_payload->'lines', '[]'::jsonb)) = 0 then
    raise exception 'La factura debe tener al menos una línea.';
  end if;

  for v_line in select * from jsonb_array_elements(p_payload->'lines')
  loop
    v_qty := coalesce((v_line->>'qty')::numeric, 0);
    v_unit_price := coalesce((v_line->>'unit_price')::numeric, 0);
    v_amount := coalesce((v_line->>'amount')::numeric, 0);
    v_line_itbis := coalesce((v_line->>'itbis')::numeric, 0);
    v_itbis_rate := coalesce((v_line->>'itbis_rate')::numeric, 0);
    v_is_exempt := coalesce((v_line->>'is_exempt')::boolean, false);

    if v_qty <= 0 or v_unit_price < 0 or v_amount < 0 or v_line_itbis < 0 then
      raise exception 'Línea de factura inválida.';
    end if;
    if abs(v_amount - (v_qty * v_unit_price)) > 0.01 then
      raise exception 'El importe de una línea no coincide con cantidad por precio.';
    end if;
    if v_is_exempt and (v_line_itbis <> 0 or v_itbis_rate <> 0) then
      raise exception 'Una línea exenta no puede tener ITBIS.';
    end if;
    if not v_is_exempt and v_line_itbis > 0 and v_itbis_rate <= 0 then
      raise exception 'La tasa ITBIS es requerida para líneas gravadas.';
    end if;

    v_subtotal := v_subtotal + v_amount;
    v_itbis := v_itbis + v_line_itbis;
  end loop;
  v_total := v_subtotal + v_itbis;

  if v_ecf_enabled then
    v_ecf_type := case when v_ncf_type = 'B01' then 'E31' else 'E32' end;
    v_ncf := public.next_encf(p_dealer_id, v_ecf_type);
  else
    select * into v_ncf from public.next_ncf(p_dealer_id, v_ncf_type::public.ncf_type);
  end if;

  v_invoice_no := 'INV-' || substring(v_order.order_no from 4);
  v_due_date := coalesce(v_order.due_date, v_order.sale_date, current_date);

  insert into public.invoices (
    dealer_id, branch_id, invoice_no, order_id, ncf_type, ncf, customer_id,
    customer_name, customer_id_hash, subtotal, itbis, total, currency,
    due_date, issuer_snapshot, customer_snapshot, salesperson_name,
    payment_condition, payment_method, bank_origin_destination, notes
  ) values (
    p_dealer_id, v_order.branch_id, v_invoice_no, p_order_id, v_ncf_type::public.ncf_type,
    v_ncf, v_order.customer_id, v_customer.full_name,
    case when v_doc_type = 'rnc' then v_doc_hash else null end,
    v_subtotal, v_itbis, v_total, v_order.sale_currency, v_due_date,
    v_issuer, v_customer_snapshot, v_salesperson,
    case when v_order.sale_type = 'financed' then 'credit' else 'cash' end,
    coalesce(
      v_order.payment_method,
      case
        when v_order.sale_type = 'financed' then 'financiamiento'
        when coalesce(v_order.down_payment, 0) = 0 and coalesce(v_order.trade_in_amount, 0) > 0 then 'permuta'
        else 'efectivo'
      end
    ),
    v_order.bank_origin_destination,
    v_order.notes
  ) returning id into v_invoice_id;

  for v_line in select * from jsonb_array_elements(p_payload->'lines')
  loop
    insert into public.invoice_lines (
      dealer_id, invoice_id, description, qty, unit_price, amount, itbis, itbis_rate, is_exempt
    ) values (
      p_dealer_id, v_invoice_id, v_line->>'description',
      coalesce((v_line->>'qty')::numeric, 1),
      coalesce((v_line->>'unit_price')::numeric, 0),
      coalesce((v_line->>'amount')::numeric, 0),
      coalesce((v_line->>'itbis')::numeric, 0),
      coalesce((v_line->>'itbis_rate')::numeric, 0),
      coalesce((v_line->>'is_exempt')::boolean, false)
    );
  end loop;

  if v_ecf_enabled then
    insert into public.ecf_transmissions (dealer_id, invoice_id, encf, status)
    values (p_dealer_id, v_invoice_id, v_ncf, 'pending');
  end if;

  update public.sale_orders set status = 'invoiced', contract_id = null where id = p_order_id;
  if v_order.vehicle_id is not null then
    update public.vehicles set status = 'sold' where id = v_order.vehicle_id;
  end if;

  if v_has_trade_in then
    update public.vehicles
    set status = 'available'::public.vehicle_status
    where id = v_trade_in.vehicle_id
      and dealer_id = p_dealer_id
      and status = 'in_stock'::public.vehicle_status;
  end if;

  select exists (
    select 1 from public.sale_order_financing_legs l
    where l.dealer_id = p_dealer_id and l.sale_order_id = p_order_id
  ) into v_has_legs;

  if v_has_legs then
    for v_leg in
      select l.* from public.sale_order_financing_legs l
      where l.dealer_id = p_dealer_id and l.sale_order_id = p_order_id
      order by l.position
    loop
      if v_leg.term_months <= 0 then
        continue;
      end if;

      select e.value into v_leg_payload
      from jsonb_array_elements(coalesce(p_payload->'financing_legs', '[]'::jsonb)) as e(value)
      where e.value->>'leg_id' = v_leg.id::text;
      if v_leg_payload is null then
        raise exception 'Falta el calendario del tramo de financiamiento %', v_leg.position;
      end if;
      if abs((v_leg_payload->>'principal')::numeric - (v_leg.principal + public.sale_leg_financed_charges(v_leg.id))) > 0.01 then
        raise exception 'El monto del tramo de financiamiento % no coincide con la orden.', v_leg.position;
      end if;

      insert into public.receivables (
        dealer_id, sale_order_id, customer_id, description, principal, interest, total,
        currency, term_months, start_date, next_due_date, financing_leg_id
      ) values (
        p_dealer_id, p_order_id, v_order.customer_id,
        v_leg_payload->>'description',
        (v_leg_payload->>'principal')::numeric,
        (v_leg_payload->>'interest')::numeric,
        (v_leg_payload->>'total')::numeric,
        v_order.sale_currency, (v_leg_payload->>'months')::integer,
        (v_leg_payload->>'start_date')::date,
        (v_leg_payload->>'next_due_date')::date,
        v_leg.id
      ) returning id into v_leg_receivable_id;

      for v_leg_amort in select * from jsonb_array_elements(coalesce(v_leg_payload->'amortizations', '[]'::jsonb))
      loop
        insert into public.amortizations (dealer_id, receivable_id, due_date, amount, currency, status)
        values (p_dealer_id, v_leg_receivable_id, (v_leg_amort->>'due_date')::date, (v_leg_amort->>'amount')::numeric, v_order.sale_currency, 'pending');
      end loop;
    end loop;
  end if;

  if not v_has_legs and (p_payload->>'has_financing')::boolean then
    insert into public.receivables (
      dealer_id, sale_order_id, customer_id, description, principal, interest, total,
      currency, term_months, start_date, next_due_date
    ) values (
      p_dealer_id, p_order_id, v_order.customer_id,
      p_payload->'financing'->>'description',
      (p_payload->'financing'->>'principal')::numeric,
      (p_payload->'financing'->>'interest')::numeric,
      (p_payload->'financing'->>'total')::numeric,
      v_order.sale_currency, (p_payload->'financing'->>'months')::integer,
      (p_payload->'financing'->>'start_date')::date,
      (p_payload->'financing'->>'next_due_date')::date
    ) returning id into v_receivable_id;

    for v_amort in select * from jsonb_array_elements(p_payload->'amortizations')
    loop
      insert into public.amortizations (dealer_id, receivable_id, due_date, amount, currency, status)
      values (p_dealer_id, v_receivable_id, (v_amort->>'due_date')::date, (v_amort->>'amount')::numeric, v_order.sale_currency, 'pending');
    end loop;
  end if;

  if not v_has_legs and coalesce((p_payload->>'has_dealer_financing')::boolean, false) then
    if coalesce(v_order.dealer_financed_amount, 0) <= 0 then
      raise exception 'El financiamiento directo no tiene monto.';
    end if;
    if coalesce(v_order.dealer_term_months, 0) <= 0 then
      raise exception 'El financiamiento directo requiere un plazo.';
    end if;
    if abs((p_payload->'dealer_financing'->>'principal')::numeric - v_order.dealer_financed_amount) > 0.01 then
      raise exception 'El monto del financiamiento directo no coincide con la orden.';
    end if;

    insert into public.receivables (
      dealer_id, sale_order_id, customer_id, description, principal, interest, total,
      currency, term_months, start_date, next_due_date
    ) values (
      p_dealer_id, p_order_id, v_order.customer_id,
      p_payload->'dealer_financing'->>'description',
      (p_payload->'dealer_financing'->>'principal')::numeric,
      (p_payload->'dealer_financing'->>'interest')::numeric,
      (p_payload->'dealer_financing'->>'total')::numeric,
      v_order.sale_currency, (p_payload->'dealer_financing'->>'months')::integer,
      (p_payload->'dealer_financing'->>'start_date')::date,
      (p_payload->'dealer_financing'->>'next_due_date')::date
    ) returning id into v_dealer_receivable_id;

    for v_dealer_amort in select * from jsonb_array_elements(p_payload->'dealer_amortizations')
    loop
      insert into public.amortizations (dealer_id, receivable_id, due_date, amount, currency, status)
      values (p_dealer_id, v_dealer_receivable_id, (v_dealer_amort->>'due_date')::date, (v_dealer_amort->>'amount')::numeric, v_order.sale_currency, 'pending');
    end loop;
  end if;

  if (p_payload->>'has_commission')::boolean then
    insert into public.commissions (dealer_id, sale_order_id, salesperson_id, rate, amount, currency, status)
    select p_dealer_id, p_order_id, v_order.salesperson_id,
      (p_payload->'commission'->>'rate')::numeric,
      (p_payload->'commission'->>'amount')::numeric,
      v_order.sale_currency, 'pending'
    where not exists (select 1 from public.commissions where sale_order_id = p_order_id);
  end if;

  return jsonb_build_object('invoice_id', v_invoice_id, 'ncf', v_ncf, 'ecf', v_ecf_enabled);
end;
$$;

-- Documentos: la modalidad sale del acreedor del primer tramo; el resto es adicional.
create or replace function public.validate_sale_order_documents(
  p_order_id uuid,
  p_dealer_id uuid,
  p_stage text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_base_modality text;
  v_has_dealer_additional boolean;
  v_modalities text[];
  v_modality text;
  v_policy_id uuid;
  v_missing_codes text[] := array[]::text[];
  v_policy_missing_codes text[];
  v_missing_modalities text[] := array[]::text[];
begin
  if p_stage is null or p_stage not in ('before_confirm', 'before_invoice', 'before_delivery') then
    return jsonb_build_object('allowed', false, 'message', 'Etapa documental inválida.', 'missing_codes', array[]::text[]);
  end if;

  select
    case
      when o.sale_type::text = 'cash' then 'bank_cash'
      when lower(btrim(coalesce(fe.name, o.financing_institution, ''))) = 'alfa global' then 'alfa_global'
      else 'bank'
    end,
    coalesce(o.dealer_financed_amount, 0) > 0
  into v_base_modality, v_has_dealer_additional
  from public.sale_orders o
  left join public.dealer_financial_entities fe
    on fe.id = o.financing_institution_id and fe.dealer_id = o.dealer_id
  where o.id = p_order_id and o.dealer_id = p_dealer_id;

  if not found then
    return jsonb_build_object('allowed', false, 'message', 'La orden no existe para este dealer.', 'missing_codes', array[]::text[]);
  end if;

  if exists (
    select 1 from public.sale_order_financing_legs l
    where l.dealer_id = p_dealer_id and l.sale_order_id = p_order_id
  ) then
    select
      case
        when l.creditor_kind = 'external' and lower(btrim(l.entity_name)) = 'alfa global' then 'alfa_global'
        else 'bank'
      end
    into v_base_modality
    from public.sale_order_financing_legs l
    where l.dealer_id = p_dealer_id and l.sale_order_id = p_order_id
    order by l.position
    limit 1;

    select exists (
      select 1 from public.sale_order_financing_legs l
      where l.dealer_id = p_dealer_id and l.sale_order_id = p_order_id
        and (l.creditor_kind = 'dealer' or l.position > 1)
    ) into v_has_dealer_additional;
  end if;

  v_modalities := array[v_base_modality];
  if v_has_dealer_additional then
    v_modalities := array_append(v_modalities, 'bank_additional');
  end if;

  foreach v_modality in array v_modalities loop
    select p.id into v_policy_id
    from public.sale_document_policies p
    where p.dealer_id = p_dealer_id and p.modality = v_modality and p.status = 'active';

    if not found then
      v_missing_modalities := array_append(v_missing_modalities, v_modality);
      continue;
    end if;

    select coalesce(array_agg(r.document_code order by r.document_code), array[]::text[])
      into v_policy_missing_codes
    from public.sale_document_policy_requirements r
    where r.dealer_id = p_dealer_id
      and r.policy_id = v_policy_id
      and r.stage = p_stage
      and not exists (
        select 1
        from public.documents d
        where d.dealer_id = p_dealer_id
          and d.sale_order_id = p_order_id
          and d.sale_document_code = r.document_code
      );

    v_missing_codes := v_missing_codes || v_policy_missing_codes;
  end loop;

  select coalesce(array_agg(distinct code order by code), array[]::text[])
    into v_missing_codes
  from unnest(v_missing_codes) as missing(code);

  if cardinality(v_missing_modalities) > 0 then
    return jsonb_build_object(
      'allowed', false,
      'message', format(
        'No existe una política documental activa para modalidad %s en etapa %s; crea y aprueba la configuración antes de continuar.',
        array_to_string(v_missing_modalities, ', '), p_stage
      ),
      'missing_codes', to_jsonb(v_missing_codes)
    );
  end if;

  if cardinality(v_missing_codes) > 0 then
    return jsonb_build_object(
      'allowed', false,
      'message', format('Faltan documentos requeridos para etapa %s.', p_stage),
      'missing_codes', to_jsonb(v_missing_codes)
    );
  end if;

  return jsonb_build_object('allowed', true, 'message', null, 'missing_codes', array[]::text[]);
end;
$function$;
