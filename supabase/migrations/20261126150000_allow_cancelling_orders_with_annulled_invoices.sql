-- Anular un NCF desde la factura (cancel_invoice_transaction) cancela la factura y, enseguida, la orden de
-- venta. La guarda de integridad de 20261110163850 bloqueaba ese segundo paso porque exigía que la orden no
-- tuviera ninguna factura, aunque ya estuviera anulada, y el flujo terminaba con
-- "Una venta con factura emitida no se puede cancelar cambiando su estado.".
--
-- La regla sigue siendo la misma para quien intente cancelar una venta facturada cambiando el estado a mano:
-- se bloquea mientras exista una factura que no esté anulada, y una orden facturada o entregada sin ninguna
-- factura tampoco se puede cancelar. Solo se permite cuando todas sus facturas ya están anuladas, que es el
-- estado en que la deja cancel_invoice_transaction antes de tocar la orden.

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
      exists (
        select 1 from public.invoices i
        where i.order_id = old.id and i.dealer_id = old.dealer_id
          and i.status is distinct from 'cancelled'
      )
      or (
        old.status::text in ('invoiced', 'delivered')
        and not exists (
          select 1 from public.invoices i
          where i.order_id = old.id and i.dealer_id = old.dealer_id
        )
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

revoke all on function public.guard_sale_order_vehicle_integrity() from public, anon, authenticated;
