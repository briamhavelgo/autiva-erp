begin;

lock table public.customers, public.vehicles, public.sale_orders, public.post_sale_claims
  in share row exclusive mode;

do $$
begin
  if exists (
    select 1 from public.sale_orders so
    where (so.customer_id is not null and not exists (
      select 1 from public.customers c where c.id = so.customer_id and c.dealer_id = so.dealer_id
    )) or (so.vehicle_id is not null and not exists (
      select 1 from public.vehicles v where v.id = so.vehicle_id and v.dealer_id = so.dealer_id
    ))
  ) or exists (
    select 1 from public.post_sale_claims c
    where not exists (
      select 1 from public.customers customer where customer.id = c.customer_id and customer.dealer_id = c.dealer_id
    ) or (c.vehicle_id is not null and not exists (
      select 1 from public.vehicles v where v.id = c.vehicle_id and v.dealer_id = c.dealer_id
    )) or (c.sale_order_id is not null and not exists (
      select 1 from public.sale_orders so where so.id = c.sale_order_id and so.dealer_id = c.dealer_id
    ))
  ) then
    raise exception 'Repair existing cross-dealer sale/claim references before applying this migration'
      using errcode = '23514';
  end if;
end;
$$;

create unique index customers_dealer_id_id_idx on public.customers (dealer_id, id);
create unique index vehicles_dealer_id_id_idx on public.vehicles (dealer_id, id);
create unique index sale_orders_dealer_id_id_idx on public.sale_orders (dealer_id, id);

alter table public.sale_orders
  -- Install composite constraints before removing their single-column predecessors.
  add constraint sale_orders_same_dealer_customer_fkey
    foreign key (dealer_id, customer_id)
    references public.customers (dealer_id, id)
    on delete set null (customer_id) not valid,
  add constraint sale_orders_same_dealer_vehicle_fkey
    foreign key (dealer_id, vehicle_id)
    references public.vehicles (dealer_id, id)
    on delete set null (vehicle_id) not valid;

alter table public.post_sale_claims
  add constraint post_sale_claims_same_dealer_customer_fkey
    foreign key (dealer_id, customer_id)
    references public.customers (dealer_id, id)
    on delete restrict not valid,
  add constraint post_sale_claims_same_dealer_vehicle_fkey
    foreign key (dealer_id, vehicle_id)
    references public.vehicles (dealer_id, id)
    on delete set null (vehicle_id) not valid,
  add constraint post_sale_claims_same_dealer_order_fkey
    foreign key (dealer_id, sale_order_id)
    references public.sale_orders (dealer_id, id)
    on delete set null (sale_order_id) not valid;

alter table public.sale_orders
  drop constraint sale_orders_customer_id_fkey,
  drop constraint sale_orders_vehicle_id_fkey;

alter table public.post_sale_claims
  drop constraint post_sale_claims_customer_id_fkey,
  drop constraint post_sale_claims_vehicle_id_fkey,
  drop constraint post_sale_claims_sale_order_id_fkey;

revoke update on public.post_sale_claims from authenticated;
grant update (status, resolution, closed_at) on public.post_sale_claims to authenticated;

commit;
