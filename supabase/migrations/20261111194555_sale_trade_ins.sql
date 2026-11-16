create unique index documents_dealer_id_id_sale_order_idx
  on public.documents (dealer_id, id, sale_order_id);

create table public.sale_trade_ins (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers(id),
  sale_order_id uuid not null,
  vehicle_id uuid not null,
  owner_id uuid not null,
  document_id uuid not null,
  agreed_value numeric(18,2) not null check (agreed_value > 0),
  currency public.currency not null,
  received_at timestamptz not null,
  unique (dealer_id, vehicle_id),
  foreign key (dealer_id, sale_order_id) references public.sale_orders (dealer_id, id),
  foreign key (dealer_id, vehicle_id) references public.vehicles (dealer_id, id),
  foreign key (dealer_id, owner_id) references public.customers (dealer_id, id),
  foreign key (dealer_id, document_id, sale_order_id)
    references public.documents (dealer_id, id, sale_order_id)
);

alter table public.sale_trade_ins enable row level security;
revoke all on public.sale_trade_ins from public, anon, authenticated, service_role;

create function public.guard_trade_in_vehicle() returns trigger
language plpgsql security definer set search_path = '' as $$
declare sold_vehicle uuid; sale_status public.order_status;
begin
  select vehicle_id, status into sold_vehicle, sale_status from public.sale_orders
  where dealer_id = new.dealer_id and id = new.sale_order_id for update;
  if sale_status = 'cancelled' then
    raise exception 'No se puede registrar una permuta en una venta cancelada.' using errcode = '23514';
  end if;
  if sold_vehicle = new.vehicle_id then
    raise exception 'El vehículo vendido no puede ser la permuta de la misma venta.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create function public.guard_sale_trade_in_vehicle() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.sale_trade_ins
             where dealer_id = new.dealer_id and sale_order_id = new.id and vehicle_id = new.vehicle_id) then
    raise exception 'El vehículo vendido no puede ser la permuta de la misma venta.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger trade_in_distinct_vehicle before insert or update of dealer_id, sale_order_id, vehicle_id
on public.sale_trade_ins for each row execute function public.guard_trade_in_vehicle();
create trigger sale_distinct_trade_in_vehicle before update of vehicle_id on public.sale_orders
for each row execute function public.guard_sale_trade_in_vehicle();

create function public.guard_sale_trade_in_cancellation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' and exists (
    select 1 from public.sale_trade_ins where dealer_id = new.dealer_id and sale_order_id = new.id
  ) then
    raise exception 'La venta tiene una permuta registrada; requiere resolución autorizada antes de cancelarla.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger sale_trade_in_cancellation_guard before update of status on public.sale_orders
for each row execute function public.guard_sale_trade_in_cancellation();

revoke all on function public.guard_trade_in_vehicle() from public, anon, authenticated;
revoke all on function public.guard_sale_trade_in_vehicle() from public, anon, authenticated;
revoke all on function public.guard_sale_trade_in_cancellation() from public, anon, authenticated;

create function public.register_sale_trade_in(
  p_sale_order_id uuid, p_vehicle_id uuid, p_owner_id uuid, p_document_id uuid,
  p_agreed_value numeric, p_currency public.currency, p_received_at timestamptz
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_dealer_id uuid;
  v_id uuid;
begin
  select p.dealer_id into v_dealer_id
  from public.profiles p join public.dealers d on d.id = p.dealer_id
  where p.id = auth.uid() and p.is_active and p.role::text in ('owner', 'admin', 'manager', 'sales')
    and d.status <> 'suspended' and d.setup_completed_at is not null;
  if v_dealer_id is null then
    raise exception 'No tienes permiso para registrar una permuta.' using errcode = '42501';
  end if;

  insert into public.sale_trade_ins (dealer_id, sale_order_id, vehicle_id, owner_id, document_id, agreed_value, currency, received_at)
  values (v_dealer_id, p_sale_order_id, p_vehicle_id, p_owner_id, p_document_id, p_agreed_value, p_currency, p_received_at)
  returning id into v_id;
  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (v_dealer_id, auth.uid(), 'create', 'sale_trade_in', v_id::text,
    jsonb_build_object('sale_order_id', p_sale_order_id, 'vehicle_id', p_vehicle_id, 'document_id', p_document_id));
  return v_id;
end;
$$;

revoke all on function public.register_sale_trade_in(uuid, uuid, uuid, uuid, numeric, public.currency, timestamptz) from public, anon, authenticated;
grant execute on function public.register_sale_trade_in(uuid, uuid, uuid, uuid, numeric, public.currency, timestamptz) to authenticated;
