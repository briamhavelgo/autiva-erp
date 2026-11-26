-- -----------------------------------------------------------------------------
-- Permutas (Trade-In): valoración, vínculo compra–permuta–venta, aplicación como
-- medio de pago en contado y financiado (banco + dealer + permuta), reversa y
-- actualización de emit_invoice_transaction / cancel_sale_order_with_initial_payment.
-- Tarjetas #9, #15, #13, #14.
-- -----------------------------------------------------------------------------

create unique index if not exists purchase_orders_dealer_id_id_idx
  on public.purchase_orders (dealer_id, id);

alter table public.sale_orders
  add column if not exists trade_in_amount numeric(14, 2) not null default 0;

alter table public.sale_orders
  drop constraint if exists sale_orders_trade_in_amount_check;

alter table public.sale_orders
  add constraint sale_orders_trade_in_amount_check
  check (
    trade_in_amount >= 0
    and (trade_in_amount = 0 or trade_in_amount <= total)
  );

drop trigger if exists invoices_trade_in_guard on public.invoices;
drop trigger if exists sale_trade_in_cancellation_guard on public.sale_orders;
drop trigger if exists sale_distinct_trade_in_vehicle on public.sale_orders;
drop trigger if exists sale_trade_ins_not_invoiced on public.sale_trade_ins;
drop trigger if exists trade_in_distinct_vehicle on public.sale_trade_ins;
drop function if exists public.guard_invoice_with_trade_in();
drop function if exists public.guard_trade_in_invoiced_sale();
drop function if exists public.guard_sale_trade_in_cancellation();
drop function if exists public.guard_sale_trade_in_vehicle();
drop function if exists public.guard_trade_in_vehicle();
drop function if exists public.register_sale_trade_in(uuid, uuid, uuid, uuid, numeric, public.currency, timestamptz);
drop table if exists public.sale_trade_ins cascade;

create table public.sale_trade_ins (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  sale_order_id uuid not null,
  vehicle_id uuid not null,
  owner_id uuid not null,
  owner_authorization_ref text check (
    owner_authorization_ref is null
    or (char_length(btrim(owner_authorization_ref)) between 3 and 120)
  ),
  purchase_order_id uuid not null,
  acquisition_doc_ref text not null check (
    char_length(btrim(acquisition_doc_ref)) between 2 and 120
  ),
  agreed_value numeric(14, 2) not null check (agreed_value > 0),
  currency public.currency not null,
  exchange_rate numeric(12, 4) check (exchange_rate is null or exchange_rate > 0),
  applied_amount numeric(14, 2) not null check (applied_amount > 0),
  received_at date not null default current_date,
  notes text check (notes is null or char_length(notes) <= 500),
  status text not null default 'active' check (status in ('active', 'void')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references public.profiles (id) on delete set null,
  void_reason text,
  constraint sale_trade_ins_same_dealer_order_fkey
    foreign key (dealer_id, sale_order_id)
    references public.sale_orders (dealer_id, id) on delete restrict,
  constraint sale_trade_ins_same_dealer_vehicle_fkey
    foreign key (dealer_id, vehicle_id)
    references public.vehicles (dealer_id, id) on delete restrict,
  constraint sale_trade_ins_same_dealer_owner_fkey
    foreign key (dealer_id, owner_id)
    references public.customers (dealer_id, id) on delete restrict,
  constraint sale_trade_ins_same_dealer_po_fkey
    foreign key (dealer_id, purchase_order_id)
    references public.purchase_orders (dealer_id, id) on delete restrict,
  constraint sale_trade_ins_void_check check (
    (status = 'void') = (voided_at is not null and nullif(btrim(void_reason), '') is not null)
  )
);

create unique index sale_trade_ins_order_active_idx
  on public.sale_trade_ins (dealer_id, sale_order_id)
  where status = 'active';

create unique index sale_trade_ins_vehicle_active_idx
  on public.sale_trade_ins (dealer_id, vehicle_id)
  where status = 'active';

create index sale_trade_ins_dealer_received_idx
  on public.sale_trade_ins (dealer_id, received_at desc, created_at desc);

create index sale_trade_ins_owner_idx
  on public.sale_trade_ins (dealer_id, owner_id);

create index sale_trade_ins_po_idx
  on public.sale_trade_ins (dealer_id, purchase_order_id);

alter table public.sale_trade_ins enable row level security;
revoke all on table public.sale_trade_ins from public, anon, authenticated, service_role;
grant select on table public.sale_trade_ins to authenticated, service_role;
grant insert, update, delete on table public.sale_trade_ins to service_role;

create policy sale_trade_ins_read
  on public.sale_trade_ins for select to authenticated
  using (
    (
      dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'sales', 'finance', 'viewer']))
    )
    or (select public.is_superadmin())
  );

create function public.enforce_sale_trade_in_immutability()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if tg_op = 'DELETE' then
    if coalesce(auth.role(), '') = 'service_role' then
      return old;
    end if;
    raise exception 'Las permutas no se eliminan; se anulan' using errcode = '42501';
  end if;

  if new.id is distinct from old.id
    or new.dealer_id is distinct from old.dealer_id
    or new.sale_order_id is distinct from old.sale_order_id
    or new.vehicle_id is distinct from old.vehicle_id
    or new.owner_id is distinct from old.owner_id
    or new.owner_authorization_ref is distinct from old.owner_authorization_ref
    or new.purchase_order_id is distinct from old.purchase_order_id
    or new.acquisition_doc_ref is distinct from old.acquisition_doc_ref
    or new.agreed_value is distinct from old.agreed_value
    or new.currency is distinct from old.currency
    or new.exchange_rate is distinct from old.exchange_rate
    or new.applied_amount is distinct from old.applied_amount
    or new.received_at is distinct from old.received_at
    or new.notes is distinct from old.notes
    or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at
  then
    raise exception 'Los datos de la permuta no se pueden modificar' using errcode = '42501';
  end if;

  if old.status = 'void' or (new.status is distinct from old.status and new.status <> 'void') then
    raise exception 'Transición de estado de permuta inválida' using errcode = '42501';
  end if;

  return new;
end;
$function$;

revoke all on function public.enforce_sale_trade_in_immutability() from public, anon, authenticated, service_role;

create trigger sale_trade_ins_enforce_immutability
  before update or delete on public.sale_trade_ins
  for each row execute function public.enforce_sale_trade_in_immutability();

create function public.guard_sale_order_trade_in_vehicle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.vehicle_id is distinct from old.vehicle_id
    and new.vehicle_id is not null
    and exists (
      select 1
      from public.sale_trade_ins sti
      where sti.dealer_id = new.dealer_id
        and sti.sale_order_id = new.id
        and sti.status = 'active'
        and sti.vehicle_id = new.vehicle_id
    )
  then
    raise exception 'El vehículo recibido en permuta no puede ser el mismo vehículo vendido' using errcode = '23514';
  end if;
  return new;
end;
$function$;

revoke all on function public.guard_sale_order_trade_in_vehicle() from public, anon, authenticated, service_role;

drop trigger if exists sale_distinct_trade_in_vehicle on public.sale_orders;
create trigger sale_distinct_trade_in_vehicle
  before update of vehicle_id on public.sale_orders
  for each row execute function public.guard_sale_order_trade_in_vehicle();

create function public.internal_record_sale_trade_in(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_order_id uuid,
  p_trade_in jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.sale_orders%rowtype;
  v_vehicle public.vehicles%rowtype;
  v_mode text;
  v_vehicle_id uuid;
  v_new_veh jsonb;
  v_stock_no text;
  v_vin text;
  v_make text;
  v_model text;
  v_year integer;
  v_color text;
  v_mileage integer;
  v_owner_id uuid;
  v_owner_auth_ref text;
  v_acq_doc_ref text;
  v_raw_agreed numeric;
  v_agreed_value numeric(14, 2);
  v_currency public.currency;
  v_exchange_rate numeric(12, 4);
  v_applied_amount numeric(14, 2);
  v_received_at date;
  v_notes text;
  v_supplier_id uuid;
  v_next_po_seq integer;
  v_po_no text;
  v_purchase_order_id uuid;
  v_trade_in_id uuid;
  v_item_desc text;
begin
  if jsonb_typeof(p_trade_in) <> 'object' then
    raise exception 'Datos de permuta inválidos' using errcode = '22023';
  end if;

  select * into v_order
  from public.sale_orders o
  where o.id = p_order_id and o.dealer_id = p_dealer_id
  for update;

  if not found then
    raise exception 'La orden no existe para este concesionario' using errcode = 'P0002';
  end if;

  if v_order.status::text not in ('draft', 'confirmed') then
    raise exception 'Solo puedes vincular permutas a órdenes en borrador o confirmadas' using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.sale_trade_ins sti
    where sti.dealer_id = p_dealer_id
      and sti.sale_order_id = p_order_id
      and sti.status = 'active'
  ) then
    raise exception 'La orden ya tiene una permuta activa' using errcode = '23505';
  end if;

  v_mode := coalesce(
    nullif(p_trade_in->>'mode', ''),
    case when nullif(p_trade_in->>'vehicle_id', '') is not null then 'existing' else 'new' end
  );
  if v_mode not in ('existing', 'new') then
    raise exception 'Modo de registro de permuta inválido' using errcode = '22023';
  end if;

  v_owner_id := coalesce(nullif(p_trade_in->>'owner_id', '')::uuid, v_order.customer_id);
  v_owner_auth_ref := nullif(btrim(coalesce(p_trade_in->>'owner_authorization_ref', '')), '');
  v_acq_doc_ref := nullif(btrim(coalesce(p_trade_in->>'acquisition_doc_ref', '')), '');
  v_raw_agreed := nullif(p_trade_in->>'agreed_value', '')::numeric;
  v_currency := nullif(p_trade_in->>'currency', '')::public.currency;
  v_exchange_rate := nullif(p_trade_in->>'exchange_rate', '')::numeric;
  v_received_at := coalesce(nullif(p_trade_in->>'received_at', '')::date, v_order.sale_date, current_date);
  v_notes := nullif(btrim(coalesce(p_trade_in->>'notes', '')), '');

  if v_acq_doc_ref is null or char_length(v_acq_doc_ref) < 2 or char_length(v_acq_doc_ref) > 120 then
    raise exception 'Indica la referencia del comprobante o acto de permuta (2 a 120 caracteres)' using errcode = '22023';
  end if;

  if v_raw_agreed is null or v_raw_agreed <= 0 or round(v_raw_agreed, 2) <> v_raw_agreed then
    raise exception 'El valor acordado de la permuta debe ser mayor que cero y tener hasta dos decimales' using errcode = '22023';
  end if;
  v_agreed_value := round(v_raw_agreed, 2);

  if v_currency is null then
    raise exception 'Selecciona la moneda de valoración de la permuta' using errcode = '22023';
  end if;

  if v_received_at > current_date then
    raise exception 'La fecha de recepción de la permuta no puede ser futura' using errcode = '22023';
  end if;

  if v_notes is not null and char_length(v_notes) > 500 then
    raise exception 'Las notas de permuta no pueden superar 500 caracteres' using errcode = '22023';
  end if;

  perform 1
  from public.customers c
  where c.id = v_owner_id and c.dealer_id = p_dealer_id
  for share;
  if not found then
    raise exception 'El titular del vehículo recibido no pertenece a este concesionario' using errcode = 'P0002';
  end if;

  if v_owner_id is distinct from v_order.customer_id then
    if v_owner_auth_ref is null or char_length(v_owner_auth_ref) < 3 or char_length(v_owner_auth_ref) > 120 then
      raise exception 'Si el titular difiere del comprador, indica la referencia de autorización de venta (3 a 120 caracteres)' using errcode = '23514';
    end if;
  elsif v_owner_auth_ref is not null and (char_length(v_owner_auth_ref) < 3 or char_length(v_owner_auth_ref) > 120) then
    raise exception 'La referencia de autorización debe tener entre 3 y 120 caracteres' using errcode = '22023';
  end if;

  if v_currency = v_order.sale_currency then
    if v_exchange_rate is not null and v_exchange_rate <= 0 then
      raise exception 'La tasa de cambio debe ser mayor que cero' using errcode = '22023';
    end if;
    v_applied_amount := v_agreed_value;
  else
    if v_exchange_rate is null or v_exchange_rate <= 0 then
      raise exception 'Indica una tasa de cambio válida para convertir la permuta a la moneda de la venta' using errcode = '22023';
    end if;
    if v_currency = 'USD'::public.currency and v_order.sale_currency = 'DOP'::public.currency then
      v_applied_amount := round(v_agreed_value * v_exchange_rate, 2);
    else
      v_applied_amount := round(v_agreed_value / v_exchange_rate, 2);
    end if;
    if v_applied_amount <= 0 then
      raise exception 'El monto convertido de la permuta debe ser mayor que cero' using errcode = '22023';
    end if;
  end if;

  if (p_trade_in ? 'applied_amount') and nullif(p_trade_in->>'applied_amount', '') is not null then
    if abs(round((p_trade_in->>'applied_amount')::numeric, 2) - v_applied_amount) > 0.01 then
      raise exception 'El monto aplicado de la permuta no coincide con su conversión' using errcode = '22023';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtext(p_dealer_id::text || ':trade_in_supplier'));
  select s.id into v_supplier_id
  from public.suppliers s
  where s.dealer_id = p_dealer_id
    and lower(btrim(s.name)) = 'trade-in clientes'
  order by s.created_at asc
  limit 1;

  if v_supplier_id is null then
    insert into public.suppliers (dealer_id, name, is_auction, is_dealer, is_foreign)
    values (p_dealer_id, 'Trade-in Clientes', false, false, false)
    returning id into v_supplier_id;
  end if;

  if v_mode = 'existing' then
    v_vehicle_id := nullif(p_trade_in->>'vehicle_id', '')::uuid;
    if v_vehicle_id is null then
      raise exception 'Selecciona el vehículo existente recibido en permuta' using errcode = '22023';
    end if;
    if v_vehicle_id = v_order.vehicle_id then
      raise exception 'El vehículo recibido en permuta no puede ser el mismo vehículo vendido' using errcode = '23514';
    end if;

    select * into v_vehicle
    from public.vehicles v
    where v.id = v_vehicle_id and v.dealer_id = p_dealer_id
    for update;
    if not found then
      raise exception 'El vehículo recibido no existe para este concesionario' using errcode = 'P0002';
    end if;

    if v_vehicle.source <> 'trade_in' then
      raise exception 'Solo puedes vincular unidades existentes con origen permuta (trade_in)' using errcode = '23514';
    end if;

    if v_vehicle.status::text not in ('in_stock', 'available') then
      raise exception 'La unidad seleccionada no está disponible para vincularse en permuta' using errcode = '23514';
    end if;

    if exists (
      select 1
      from public.sale_trade_ins sti
      where sti.dealer_id = p_dealer_id
        and sti.vehicle_id = v_vehicle_id
        and sti.status = 'active'
    ) then
      raise exception 'La unidad recibida ya está vinculada a otra permuta activa' using errcode = '23505';
    end if;

    if exists (
      select 1
      from public.sale_orders so
      where so.dealer_id = p_dealer_id
        and so.vehicle_id = v_vehicle_id
        and so.status::text <> 'cancelled'
    ) then
      raise exception 'La unidad recibida ya tiene una orden de venta asociada' using errcode = '23514';
    end if;

    if exists (
      select 1
      from public.consignments c
      where c.dealer_id = p_dealer_id
        and c.vehicle_id = v_vehicle_id
        and c.status::text in ('in', 'sold')
    ) then
      raise exception 'Una unidad en consignación no puede vincularse como permuta' using errcode = '23514';
    end if;

    update public.vehicles
    set status = 'in_stock'::public.vehicle_status,
        source = 'trade_in',
        purchase_price = v_agreed_value,
        purchase_currency = v_currency,
        acquired_at = v_received_at,
        supplier_id = v_supplier_id,
        dealer_invoice_no = v_acq_doc_ref
    where id = v_vehicle_id and dealer_id = p_dealer_id;

    v_item_desc := btrim(concat_ws(' ', coalesce(v_vehicle.year::text, ''), v_vehicle.make, v_vehicle.model)) || ' (VIN ' || v_vehicle.vin || ')';
  else
    v_new_veh := p_trade_in->'new_vehicle';
    if jsonb_typeof(v_new_veh) <> 'object' then
      raise exception 'Indica los datos del vehículo recibido en permuta' using errcode = '22023';
    end if;

    v_stock_no := nullif(btrim(coalesce(v_new_veh->>'stock_no', '')), '');
    v_vin := upper(nullif(btrim(coalesce(v_new_veh->>'vin', '')), ''));
    v_make := nullif(btrim(coalesce(v_new_veh->>'make', '')), '');
    v_model := nullif(btrim(coalesce(v_new_veh->>'model', '')), '');
    v_year := nullif(btrim(coalesce(v_new_veh->>'year', '')), '')::integer;
    v_color := nullif(btrim(coalesce(v_new_veh->>'color', '')), '');
    v_mileage := coalesce(nullif(btrim(coalesce(v_new_veh->>'mileage', '')), '')::integer, 0);

    if v_stock_no is null or char_length(v_stock_no) > 60 then
      raise exception 'Indica el número de stock del vehículo recibido (máximo 60 caracteres)' using errcode = '22023';
    end if;
    if v_vin is null or v_vin !~ '^[A-Z0-9]{5,17}$' then
      raise exception 'El VIN del vehículo recibido debe tener entre 5 y 17 caracteres alfanuméricos' using errcode = '22023';
    end if;
    if v_make is null or v_model is null then
      raise exception 'Indica la marca y el modelo del vehículo recibido' using errcode = '22023';
    end if;
    if v_year is not null and (v_year < 1900 or v_year > 2100) then
      raise exception 'El año del vehículo recibido debe estar entre 1900 y 2100' using errcode = '22023';
    end if;
    if v_mileage < 0 then
      raise exception 'El millaje del vehículo recibido no puede ser negativo' using errcode = '22023';
    end if;

    if exists (
      select 1 from public.vehicles v
      where v.dealer_id = p_dealer_id and v.vin = v_vin
    ) then
      raise exception 'Ya existe un vehículo con ese VIN en el inventario; selecciónalo como unidad existente si corresponde' using errcode = '23505';
    end if;

    if exists (
      select 1 from public.vehicles v
      where v.dealer_id = p_dealer_id and v.stock_no = v_stock_no
    ) then
      raise exception 'Ya existe un vehículo con ese número de stock en el inventario' using errcode = '23505';
    end if;

    insert into public.vehicles (
      dealer_id, branch_id, stock_no, vin, make, model, year, color, mileage,
      status, source, purchase_price, purchase_currency, acquired_at,
      supplier_id, dealer_invoice_no
    ) values (
      p_dealer_id, v_order.branch_id, v_stock_no, v_vin, v_make, v_model, v_year, v_color, v_mileage,
      'in_stock'::public.vehicle_status, 'trade_in', v_agreed_value, v_currency, v_received_at,
      v_supplier_id, v_acq_doc_ref
    ) returning id into v_vehicle_id;

    v_item_desc := btrim(concat_ws(' ', coalesce(v_year::text, ''), v_make, v_model)) || ' (VIN ' || v_vin || ')';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_dealer_id::text || ':purchase_orders_po_no'));
  select coalesce(max((substring(po_no from '^PO-([0-9]+)$'))::integer), 0) + 1
  into v_next_po_seq
  from public.purchase_orders
  where dealer_id = p_dealer_id
    and po_no ~ '^PO-[0-9]+$';

  v_po_no := 'PO-' || lpad(v_next_po_seq::text, 5, '0');

  insert into public.purchase_orders (
    dealer_id, po_no, supplier_id, status, subtotal, itbis, total, currency,
    placed_at, received_at, dealer_invoice_no, notes
  ) values (
    p_dealer_id, v_po_no, v_supplier_id, 'received'::public.purchase_status,
    v_agreed_value, 0, v_agreed_value, v_currency,
    v_received_at::timestamptz, v_received_at::timestamptz, v_acq_doc_ref,
    coalesce(v_notes, 'Recepción por permuta aplicada a orden ' || v_order.order_no)
  ) returning id into v_purchase_order_id;

  insert into public.purchase_order_items (
    dealer_id, purchase_order_id, vehicle_id, description, amount, currency, itbis
  ) values (
    p_dealer_id, v_purchase_order_id, v_vehicle_id,
    'Permuta (' || v_order.order_no || ') — ' || v_item_desc,
    v_agreed_value, v_currency, 0
  );

  delete from public.vehicle_costs
  where dealer_id = p_dealer_id
    and vehicle_id = v_vehicle_id
    and source_type = 'vehicle_purchase'
    and source_id = v_vehicle_id;

  insert into public.vehicle_costs (
    dealer_id, vehicle_id, type, amount, currency, date, note, source_type, source_id
  ) values (
    p_dealer_id, v_vehicle_id, 'Compra', v_agreed_value, v_currency, v_received_at,
    'Costo de adquisición por permuta en orden ' || v_order.order_no || ' (' || v_po_no || ')',
    'vehicle_purchase', v_vehicle_id
  );

  insert into public.sale_trade_ins (
    dealer_id, sale_order_id, vehicle_id, owner_id, owner_authorization_ref,
    purchase_order_id, acquisition_doc_ref, agreed_value, currency, exchange_rate,
    applied_amount, received_at, notes, status, created_by
  ) values (
    p_dealer_id, p_order_id, v_vehicle_id, v_owner_id, v_owner_auth_ref,
    v_purchase_order_id, v_acq_doc_ref, v_agreed_value, v_currency, v_exchange_rate,
    v_applied_amount, v_received_at, v_notes, 'active', p_actor_id
  ) returning id into v_trade_in_id;

  insert into public.audit_logs (
    dealer_id, actor_id, action, entity, entity_id, meta
  ) values (
    p_dealer_id, p_actor_id, 'trade_in_recorded', 'sale_trade_ins', v_trade_in_id::text,
    jsonb_build_object(
      'sale_order_id', p_order_id,
      'order_no', v_order.order_no,
      'vehicle_id', v_vehicle_id,
      'purchase_order_id', v_purchase_order_id,
      'po_no', v_po_no,
      'owner_id', v_owner_id,
      'agreed_value', v_agreed_value,
      'currency', v_currency,
      'applied_amount', v_applied_amount
    )
  );

  return jsonb_build_object(
    'trade_in_id', v_trade_in_id,
    'vehicle_id', v_vehicle_id,
    'purchase_order_id', v_purchase_order_id,
    'po_no', v_po_no,
    'applied_amount', v_applied_amount
  );
end;
$function$;

revoke all on function public.internal_record_sale_trade_in(uuid, uuid, uuid, jsonb) from public, anon, authenticated, service_role;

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

revoke all on function public.create_sale_order_with_initial_payment(uuid, uuid, jsonb, uuid, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.create_sale_order_with_initial_payment(uuid, uuid, jsonb, uuid, text, uuid, uuid) to service_role;

create function public.register_sale_trade_in(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_order_id uuid,
  p_trade_in jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.sale_orders%rowtype;
  v_result jsonb;
  v_applied numeric(14, 2);
  v_new_financed numeric(14, 2);
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server sales flow may register trade-ins' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_order_id is null then
    raise exception 'Parámetros inválidos para registrar permuta' using errcode = '22023';
  end if;
  if not exists (
    select 1
    from public.profiles p
    where p.id = p_actor_id
      and p.dealer_id = p_dealer_id
      and p.is_active
      and p.role::text in ('owner', 'admin', 'manager', 'sales')
  ) then
    raise exception 'El usuario no tiene permisos para registrar permutas en este concesionario' using errcode = '42501';
  end if;

  select * into v_order
  from public.sale_orders o
  where o.id = p_order_id and o.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'La orden no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_order.status::text not in ('draft', 'confirmed') then
    raise exception 'Solo puedes registrar permutas en órdenes sin factura' using errcode = '23514';
  end if;

  v_result := public.internal_record_sale_trade_in(p_dealer_id, p_actor_id, p_order_id, p_trade_in);
  v_applied := (v_result->>'applied_amount')::numeric;

  if v_applied > v_order.total then
    raise exception 'El valor aplicado de la permuta no puede superar el total de la venta' using errcode = '23514';
  end if;

  if v_order.sale_type = 'cash' then
    if abs(v_order.down_payment + v_applied - v_order.total) > 0.01 then
      raise exception 'En ventas de contado con cobro registrado, cancela la orden y créala con la permuta para ajustar el efectivo' using errcode = '23514';
    end if;
    v_new_financed := 0;
  else
    v_new_financed := round(v_order.total - v_order.down_payment - v_applied, 2);
    if v_new_financed < 0 then
      raise exception 'La cuota inicial más la permuta superan el total de la venta' using errcode = '23514';
    end if;
    if v_new_financed < coalesce(v_order.dealer_financed_amount, 0) then
      raise exception 'La suma de inicial, permuta y financiamiento directo supera el total de la venta' using errcode = '23514';
    end if;
  end if;

  update public.sale_orders
  set trade_in_amount = v_applied,
      financed_amount = v_new_financed
  where id = p_order_id and dealer_id = p_dealer_id;

  return v_result;
end;
$function$;

revoke all on function public.register_sale_trade_in(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.register_sale_trade_in(uuid, uuid, uuid, jsonb) to service_role;

create function public.void_sale_trade_in(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_order_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.sale_orders%rowtype;
  v_trade_in public.sale_trade_ins%rowtype;
  v_received_vehicle public.vehicles%rowtype;
  v_reason text;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server sales flow may void trade-ins' using errcode = '42501';
  end if;
  v_reason := nullif(btrim(coalesce(p_reason, '')), '');
  if v_reason is null or char_length(v_reason) < 5 or char_length(v_reason) > 300 then
    raise exception 'Indica un motivo de anulación entre 5 y 300 caracteres' using errcode = '22023';
  end if;
  if not exists (
    select 1
    from public.profiles p
    where p.id = p_actor_id
      and p.dealer_id = p_dealer_id
      and p.is_active
      and p.role::text in ('owner', 'admin', 'manager', 'sales')
  ) then
    raise exception 'El usuario no tiene permisos para anular permutas en este concesionario' using errcode = '42501';
  end if;

  select * into v_order
  from public.sale_orders o
  where o.id = p_order_id and o.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'La orden no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_order.status::text not in ('draft', 'confirmed') then
    raise exception 'Solo se puede anular la permuta en órdenes sin factura' using errcode = '23514';
  end if;
  if v_order.sale_type = 'cash' then
    raise exception 'En ventas de contado debes cancelar la orden completa para anular la permuta' using errcode = '23514';
  end if;

  select * into v_trade_in
  from public.sale_trade_ins sti
  where sti.dealer_id = p_dealer_id
    and sti.sale_order_id = p_order_id
    and sti.status = 'active'
  for update;
  if not found then
    raise exception 'La orden no tiene una permuta activa para anular' using errcode = 'P0002';
  end if;

  select * into v_received_vehicle
  from public.vehicles v
  where v.id = v_trade_in.vehicle_id and v.dealer_id = p_dealer_id
  for update;

  if v_received_vehicle.status::text = 'sold' then
    raise exception 'No puedes anular la permuta porque el vehículo recibido ya fue vendido' using errcode = '23514';
  end if;
  if exists (
    select 1
    from public.sale_orders so
    where so.dealer_id = p_dealer_id
      and so.vehicle_id = v_trade_in.vehicle_id
      and so.id <> p_order_id
      and so.status::text <> 'cancelled'
  ) then
    raise exception 'No puedes anular la permuta porque el vehículo recibido tiene otra orden de venta activa' using errcode = '23514';
  end if;
  if exists (
    select 1
    from public.repair_orders ro
    where ro.dealer_id = p_dealer_id
      and ro.vehicle_id = v_trade_in.vehicle_id
      and ro.status::text <> 'cancelled'
  ) then
    raise exception 'No puedes anular la permuta porque el vehículo recibido tiene una orden de taller activa' using errcode = '23514';
  end if;

  update public.sale_trade_ins
  set status = 'void',
      voided_at = now(),
      voided_by = p_actor_id,
      void_reason = v_reason
  where id = v_trade_in.id and dealer_id = p_dealer_id;

  update public.purchase_orders
  set status = 'cancelled'::public.purchase_status
  where id = v_trade_in.purchase_order_id and dealer_id = p_dealer_id;

  delete from public.vehicle_costs
  where dealer_id = p_dealer_id
    and vehicle_id = v_trade_in.vehicle_id
    and source_type = 'vehicle_purchase'
    and source_id = v_trade_in.vehicle_id;

  update public.vehicles
  set status = 'returned'::public.vehicle_status
  where id = v_trade_in.vehicle_id and dealer_id = p_dealer_id;

  update public.sale_orders
  set trade_in_amount = 0,
      financed_amount = round(v_order.total - v_order.down_payment, 2)
  where id = p_order_id and dealer_id = p_dealer_id;

  insert into public.audit_logs (
    dealer_id, actor_id, action, entity, entity_id, meta
  ) values (
    p_dealer_id, p_actor_id, 'trade_in_voided', 'sale_trade_ins', v_trade_in.id::text,
    jsonb_build_object(
      'sale_order_id', p_order_id,
      'order_no', v_order.order_no,
      'vehicle_id', v_trade_in.vehicle_id,
      'purchase_order_id', v_trade_in.purchase_order_id,
      'reason', v_reason
    )
  );
end;
$function$;

revoke all on function public.void_sale_trade_in(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_sale_trade_in(uuid, uuid, uuid, text) to service_role;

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
  v_trade_in public.sale_trade_ins%rowtype;
  v_received_vehicle public.vehicles%rowtype;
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

  select * into v_trade_in
  from public.sale_trade_ins sti
  where sti.dealer_id = p_dealer_id
    and sti.sale_order_id = p_order_id
    and sti.status = 'active'
  for update;
  if found then
    select * into v_received_vehicle
    from public.vehicles v
    where v.id = v_trade_in.vehicle_id and v.dealer_id = p_dealer_id
    for update;

    if v_received_vehicle.status::text = 'sold' then
      raise exception 'No puedes cancelar la orden porque la unidad recibida en permuta ya fue vendida' using errcode = '23514';
    end if;
    if exists (
      select 1
      from public.sale_orders so
      where so.dealer_id = p_dealer_id
        and so.vehicle_id = v_trade_in.vehicle_id
        and so.id <> p_order_id
        and so.status::text <> 'cancelled'
    ) then
      raise exception 'No puedes cancelar la orden porque la unidad recibida en permuta tiene otra orden de venta activa' using errcode = '23514';
    end if;
    if exists (
      select 1
      from public.repair_orders ro
      where ro.dealer_id = p_dealer_id
        and ro.vehicle_id = v_trade_in.vehicle_id
        and ro.status::text <> 'cancelled'
    ) then
      raise exception 'No puedes cancelar la orden porque la unidad recibida en permuta tiene una orden de taller activa' using errcode = '23514';
    end if;

    update public.sale_trade_ins
    set status = 'void',
        voided_at = now(),
        voided_by = p_actor_id,
        void_reason = 'Orden de venta cancelada antes de facturar'
    where id = v_trade_in.id and dealer_id = p_dealer_id;

    update public.purchase_orders
    set status = 'cancelled'::public.purchase_status
    where id = v_trade_in.purchase_order_id and dealer_id = p_dealer_id;

    delete from public.vehicle_costs
    where dealer_id = p_dealer_id
      and vehicle_id = v_trade_in.vehicle_id
      and source_type = 'vehicle_purchase'
      and source_id = v_trade_in.vehicle_id;

    update public.vehicles
    set status = 'returned'::public.vehicle_status
    where id = v_trade_in.vehicle_id and dealer_id = p_dealer_id;

    insert into public.audit_logs (
      dealer_id, actor_id, action, entity, entity_id, meta
    ) values (
      p_dealer_id, p_actor_id, 'trade_in_voided_on_order_cancel', 'sale_trade_ins', v_trade_in.id::text,
      jsonb_build_object(
        'sale_order_id', p_order_id,
        'order_no', v_order.order_no,
        'vehicle_id', v_trade_in.vehicle_id,
        'purchase_order_id', v_trade_in.purchase_order_id
      )
    );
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
  set status = 'cancelled'::public.order_status,
      trade_in_amount = 0
  where id = p_order_id and dealer_id = p_dealer_id;

  if v_order.vehicle_id is not null then
    update public.vehicles
    set status = 'available'
    where id = v_order.vehicle_id and dealer_id = p_dealer_id;
  end if;
end;
$function$;

revoke all on function public.cancel_sale_order_with_initial_payment(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.cancel_sale_order_with_initial_payment(uuid, uuid, uuid) to service_role;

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

  if (p_payload->>'has_financing')::boolean then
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

  if coalesce((p_payload->>'has_dealer_financing')::boolean, false) then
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

revoke execute on function public.emit_invoice_transaction(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.emit_invoice_transaction(uuid, uuid, jsonb) to service_role;
