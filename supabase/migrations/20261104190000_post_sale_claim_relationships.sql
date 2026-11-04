create or replace function public.enforce_post_sale_claim_relationships()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_customer_id uuid;
  v_order_vehicle_id uuid;
  v_order_unlinked boolean := false;
begin
  v_order_unlinked := tg_op = 'UPDATE'
    and old.sale_order_id is not null
    and new.sale_order_id is null;

  if not exists (
    select 1
    from public.customers c
    where c.id = new.customer_id
      and c.dealer_id = new.dealer_id
  ) then
    raise exception 'Post-sale claim references must belong to the same dealer'
      using errcode = '23514', constraint = 'post_sale_claims_same_dealer_refs';
  end if;

  if new.vehicle_id is not null then
    if not exists (
      select 1
      from public.vehicles v
      where v.id = new.vehicle_id
        and v.dealer_id = new.dealer_id
    ) or (not v_order_unlinked and not exists (
      select 1
      from public.sale_orders so
      where so.dealer_id = new.dealer_id
        and so.customer_id = new.customer_id
        and so.vehicle_id = new.vehicle_id
    )) then
      raise exception 'Post-sale claim references must belong to the same dealer'
        using errcode = '23514', constraint = 'post_sale_claims_same_dealer_refs';
    end if;
  end if;

  if new.sale_order_id is not null then
    select so.customer_id, so.vehicle_id
      into v_order_customer_id, v_order_vehicle_id
    from public.sale_orders so
    where so.id = new.sale_order_id
      and so.dealer_id = new.dealer_id;

    if not found
      or v_order_customer_id is distinct from new.customer_id
      or (v_order_vehicle_id is not null and v_order_vehicle_id is distinct from new.vehicle_id)
      or (v_order_vehicle_id is not null and not exists (
        select 1
        from public.vehicles v
        where v.id = v_order_vehicle_id
          and v.dealer_id = new.dealer_id
      )) then
      raise exception 'Post-sale claim references must belong to the same dealer'
        using errcode = '23514', constraint = 'post_sale_claims_same_dealer_refs';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_post_sale_claim_relationships() from public, anon, authenticated, service_role;

create trigger enforce_post_sale_claim_relationships
  before insert or update of dealer_id, customer_id, vehicle_id, sale_order_id
  on public.post_sale_claims
  for each row execute function public.enforce_post_sale_claim_relationships();

create or replace function public.enforce_claimed_sale_order_relationships()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.post_sale_claims c
    where c.sale_order_id = old.id
      and (
        c.dealer_id is distinct from new.dealer_id
        or c.customer_id is distinct from new.customer_id
        or (new.vehicle_id is not null and (
          c.vehicle_id is distinct from new.vehicle_id
          or not exists (
            select 1
            from public.vehicles v
            where v.id = new.vehicle_id
              and v.dealer_id = new.dealer_id
          )
        ))
      )
  ) then
    raise exception 'Sale order changes cannot invalidate a linked post-sale claim'
      using errcode = '23514', constraint = 'post_sale_claims_same_dealer_refs';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_claimed_sale_order_relationships() from public, anon, authenticated, service_role;

create trigger enforce_claimed_sale_order_relationships
  before update of dealer_id, customer_id, vehicle_id
  on public.sale_orders
  for each row execute function public.enforce_claimed_sale_order_relationships();
