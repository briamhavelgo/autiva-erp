create or replace function public.guard_sale_order_vehicle_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_vehicle_status text;
begin
  if new.status::text = 'cancelled' then
    if tg_op = 'UPDATE' and (
      old.status::text in ('invoiced', 'delivered')
      or exists (
        select 1 from public.invoices i
        where i.order_id = old.id and i.dealer_id = old.dealer_id
      )
    ) then
      raise exception 'Una venta con factura emitida no se puede cancelar cambiando su estado.' using errcode = '23514';
    end if;
    return new;
  end if;
  if new.status::text in ('invoiced', 'delivered') and not exists (
    select 1 from public.invoices i
    where i.order_id = new.id and i.dealer_id = new.dealer_id
  ) then
    raise exception 'La orden no puede facturarse sin una factura persistida.' using errcode = '23514';
  end if;
  if new.vehicle_id is null then
    return new;
  end if;

  -- Serialize every active order/invoice attempt for the same vehicle.
  select v.status::text into v_vehicle_status
  from public.vehicles v
  where v.id = new.vehicle_id
    and v.dealer_id = new.dealer_id
  for update;

  if not found then
    raise exception 'El vehículo no existe para este concesionario.' using errcode = '23503';
  end if;
  if v_vehicle_status = 'sold' and new.status::text not in ('invoiced', 'delivered') then
    raise exception 'El vehículo ya fue vendido; requiere una reversión autorizada.' using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.sale_orders o
    where o.dealer_id = new.dealer_id
      and o.vehicle_id = new.vehicle_id
      and o.id <> new.id
      and o.status::text <> 'cancelled'
  ) then
    raise exception 'El vehículo ya tiene una orden de venta activa.' using errcode = '23514';
  end if;

  if new.status::text in ('invoiced', 'delivered') and exists (
    select 1
    from public.invoices i
    join public.sale_orders o on o.id = i.order_id and o.dealer_id = i.dealer_id
    where o.dealer_id = new.dealer_id
      and o.vehicle_id = new.vehicle_id
      and o.id <> new.id
  ) then
    raise exception 'El vehículo ya tiene una factura emitida.' using errcode = '23514';
  end if;

  return new;
end;
$function$;

drop trigger if exists sale_orders_vehicle_integrity on public.sale_orders;
create trigger sale_orders_vehicle_integrity
before insert or update of dealer_id, vehicle_id, status on public.sale_orders
for each row execute function public.guard_sale_order_vehicle_integrity();

revoke all on function public.guard_sale_order_vehicle_integrity() from public, anon, authenticated;
