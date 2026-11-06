drop policy if exists tenant_select on public.sale_orders;
create policy tenant_select on public.sale_orders for select to authenticated
  using (
    (dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'sales', 'finance'])))
    or (select public.is_superadmin())
  );

drop policy if exists tenant_select on public.invoices;
create policy tenant_select on public.invoices for select to authenticated
  using (
    (dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'sales', 'finance'])))
    or (select public.is_superadmin())
  );

create or replace function public.get_service_customer_sales_history(p_customer_id uuid)
returns table (
  order_id uuid,
  order_no text,
  order_status public.order_status,
  sale_price numeric,
  sale_currency public.currency,
  vehicle_make text,
  vehicle_model text,
  vehicle_year integer,
  vehicle_vin text,
  invoice_id uuid,
  invoice_ncf text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    so.id,
    so.order_no,
    so.status,
    so.sale_price,
    so.sale_currency,
    v.make,
    v.model,
    v.year,
    v.vin,
    i.id,
    i.ncf
  from public.sale_orders so
  join public.customers c
    on c.id = so.customer_id
   and c.dealer_id = so.dealer_id
  left join public.vehicles v
    on v.id = so.vehicle_id
   and v.dealer_id = so.dealer_id
  left join lateral (
    select
      inv.id,
      inv.ncf
    from public.invoices inv
    where inv.order_id = so.id
      and inv.dealer_id = so.dealer_id
      and inv.customer_id = c.id
    order by inv.created_at asc
    limit 1
  ) i on true
  where (select auth.uid()) is not null
    and (select public.has_role(array['service']))
    and so.dealer_id = (select public.current_dealer_id())
    and so.customer_id = p_customer_id
  order by so.created_at desc;
$$;

revoke all on function public.get_service_customer_sales_history(uuid) from public, anon, authenticated, service_role;
grant execute on function public.get_service_customer_sales_history(uuid) to authenticated;

create or replace function public.get_service_claim_orders(
  p_customer_id uuid default null,
  p_claim_order_ids uuid[] default null
)
returns table (
  id uuid,
  order_no text,
  customer_id uuid,
  vehicle_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select so.id, so.order_no, so.customer_id, so.vehicle_id
  from public.sale_orders so
  where (select auth.uid()) is not null
    and (select public.has_role(array['service']))
    and so.dealer_id = (select public.current_dealer_id())
    and exists (
      select 1
      from public.customers c
      where c.id = so.customer_id
        and c.dealer_id = so.dealer_id
    )
    and (
      so.vehicle_id is null
      or exists (
        select 1
        from public.vehicles v
        where v.id = so.vehicle_id
          and v.dealer_id = so.dealer_id
      )
    )
    and (
      so.customer_id = p_customer_id
      or so.id = any(coalesce(p_claim_order_ids, array[]::uuid[]))
      or (
        p_customer_id is null
        and so.id in (
          select recent.id
          from public.sale_orders recent
          where recent.dealer_id = so.dealer_id
          order by recent.created_at desc
          limit 200
        )
      )
    )
  order by so.created_at desc;
$$;

revoke all on function public.get_service_claim_orders(uuid, uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.get_service_claim_orders(uuid, uuid[]) to authenticated;
