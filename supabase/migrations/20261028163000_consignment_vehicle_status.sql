-- Keep the linked vehicle status aligned with the consignment lifecycle.

alter type public.vehicle_status add value if not exists 'returned';

create or replace function public.sync_consignment_vehicle_status()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  next_status public.vehicle_status;
begin
  next_status := case new.status::text
    when 'in' then 'consigned'::public.vehicle_status
    when 'sold' then 'sold'::public.vehicle_status
    when 'returned' then 'returned'::public.vehicle_status
  end;

  update public.vehicles
  set status = next_status
  where id = new.vehicle_id
    and dealer_id = new.dealer_id;

  if not found then
    raise exception 'El vehículo de la consignación no pertenece al concesionario.'
      using errcode = 'foreign_key_violation';
  end if;

  return new;
end;
$$;

drop trigger if exists consignments_sync_vehicle_status on public.consignments;
create trigger consignments_sync_vehicle_status
after insert or update of status, vehicle_id, dealer_id on public.consignments
for each row execute function public.sync_consignment_vehicle_status();

revoke all on function public.sync_consignment_vehicle_status() from public, anon, authenticated;
