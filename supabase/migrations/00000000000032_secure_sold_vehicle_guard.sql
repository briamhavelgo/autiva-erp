create or replace function public.prevent_sold_vehicle_release()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status <> 'sold' and exists (
    select 1
    from public.sale_orders
    where vehicle_id = old.id
      and dealer_id = old.dealer_id
      and status in ('invoiced', 'delivered')
  ) then
    raise exception 'El vehículo tiene una venta facturada: su estado no puede cambiar.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
