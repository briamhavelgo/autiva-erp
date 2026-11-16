create table public.sale_order_fees (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  sale_order_id uuid not null,
  concept text not null,
  amount numeric(14, 2) not null,
  currency public.currency not null default 'DOP',
  mode text not null,
  base_amount numeric(14, 2) not null,
  exchange_rate numeric(18, 6),
  policy_version text not null default 'd1-manual-v1',
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  unique (sale_order_id, concept),
  constraint sale_order_fees_order_fkey foreign key (dealer_id, sale_order_id)
    references public.sale_orders (dealer_id, id) on delete cascade,
  constraint sale_order_fees_concept_check check (concept in ('placa', 'co2', 'marbete')),
  constraint sale_order_fees_mode_check check (mode in ('included', 'informational', 'additional')),
  constraint sale_order_fees_amount_check check (amount >= 0 and amount < 'Infinity'::numeric),
  constraint sale_order_fees_base_amount_check check (base_amount >= 0 and base_amount < 'Infinity'::numeric),
  constraint sale_order_fees_rate_check check (exchange_rate is null or exchange_rate > 0)
);

create index sale_order_fees_order_idx on public.sale_order_fees (dealer_id, sale_order_id);

alter table public.invoices
  add column fee_breakdown jsonb not null default '[]'::jsonb;

create or replace function public.guard_sale_order_fee_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order_id uuid;
  v_dealer_id uuid;
  v_status text;
begin
  if tg_op = 'DELETE' then
    v_order_id := old.sale_order_id;
    v_dealer_id := old.dealer_id;
  else
    v_order_id := new.sale_order_id;
    v_dealer_id := new.dealer_id;
  end if;

  select o.status::text into v_status
  from public.sale_orders o
  where o.id = v_order_id and o.dealer_id = v_dealer_id;

  if v_status in ('invoiced', 'delivered')
    or exists (
      select 1 from public.invoices i
      where i.order_id = v_order_id and i.dealer_id = v_dealer_id
    )
  then
    raise exception 'Los cargos de una venta facturada son inmutables.' using errcode = '23514';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

create trigger sale_order_fees_immutable
before insert or update or delete on public.sale_order_fees
for each row execute function public.guard_sale_order_fee_mutation();

create or replace function public.snapshot_invoice_fee_breakdown()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.order_id is not null then
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'concept', f.concept,
          'amount', f.amount,
          'currency', f.currency,
          'mode', f.mode,
          'base_amount', f.base_amount,
          'exchange_rate', f.exchange_rate,
          'policy_version', f.policy_version
        ) order by f.sort_order, f.concept
      ),
      '[]'::jsonb
    )
    into new.fee_breakdown
    from public.sale_order_fees f
    where f.sale_order_id = new.order_id and f.dealer_id = new.dealer_id;
  end if;
  return new;
end;
$function$;

create trigger invoices_snapshot_fee_breakdown
before insert on public.invoices
for each row execute function public.snapshot_invoice_fee_breakdown();

alter table public.sale_order_fees enable row level security;
revoke all on public.sale_order_fees from public, anon, authenticated;
grant select on public.sale_order_fees to authenticated;
grant all on public.sale_order_fees to service_role;

create policy sale_order_fees_select on public.sale_order_fees
  for select to authenticated using (dealer_id = public.current_dealer_id() or public.is_superadmin());

revoke all on function public.guard_sale_order_fee_mutation() from public, anon, authenticated;
revoke all on function public.snapshot_invoice_fee_breakdown() from public, anon, authenticated;

create or replace function public.create_sale_order_with_initial_payment_and_fees(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_order jsonb,
  p_payment_id uuid,
  p_payment_method text,
  p_cash_box_id uuid,
  p_bank_account_id uuid,
  p_fees jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server sales flow may create sale orders with fees' using errcode = '42501';
  end if;

  v_order_id := public.create_sale_order_with_initial_payment(
    p_dealer_id, p_actor_id, p_order, p_payment_id, p_payment_method, p_cash_box_id, p_bank_account_id
  );

  insert into public.sale_order_fees (
    dealer_id, sale_order_id, concept, amount, currency, mode,
    base_amount, exchange_rate, policy_version, sort_order
  )
  select
    p_dealer_id, v_order_id, f.concept, f.amount,
    coalesce(f.currency, 'DOP')::public.currency, f.mode, f.base_amount,
    f.exchange_rate, coalesce(f.policy_version, 'd1-manual-v1'), coalesce(f.sort_order, 0)
  from jsonb_to_recordset(coalesce(p_fees, '[]'::jsonb)) as f(
    concept text, amount numeric, currency text, mode text,
    base_amount numeric, exchange_rate numeric, policy_version text, sort_order smallint
  );

  if coalesce(jsonb_array_length(p_fees), 0) > 0 then
    update public.sale_orders o
    set
      placa_amount = coalesce((select f.amount from public.sale_order_fees f where f.sale_order_id = v_order_id and f.dealer_id = p_dealer_id and f.concept = 'placa' and f.mode = 'additional'), 0),
      marbete_amount = coalesce((select f.amount from public.sale_order_fees f where f.sale_order_id = v_order_id and f.dealer_id = p_dealer_id and f.concept = 'marbete' and f.mode = 'additional'), 0),
      co2_amount = coalesce((select f.amount from public.sale_order_fees f where f.sale_order_id = v_order_id and f.dealer_id = p_dealer_id and f.concept = 'co2' and f.mode = 'additional'), 0)
    where o.id = v_order_id and o.dealer_id = p_dealer_id;
  end if;

  return v_order_id;
end;
$function$;

create or replace function public.create_sale_order_with_initial_payment_from_lead_with_quote_and_fees(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_order jsonb,
  p_payment_id uuid,
  p_payment_method text,
  p_cash_box_id uuid,
  p_bank_account_id uuid,
  p_lead_id uuid,
  p_quote_id uuid,
  p_fees jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server sales flow may create sale orders with fees' using errcode = '42501';
  end if;

  v_order_id := public.create_sale_order_with_initial_payment_from_lead_with_quote(
    p_dealer_id, p_actor_id, p_order, p_payment_id, p_payment_method, p_cash_box_id, p_bank_account_id, p_lead_id, p_quote_id
  );

  insert into public.sale_order_fees (
    dealer_id, sale_order_id, concept, amount, currency, mode,
    base_amount, exchange_rate, policy_version, sort_order
  )
  select
    p_dealer_id, v_order_id, f.concept, f.amount,
    coalesce(f.currency, 'DOP')::public.currency, f.mode, f.base_amount,
    f.exchange_rate, coalesce(f.policy_version, 'd1-manual-v1'), coalesce(f.sort_order, 0)
  from jsonb_to_recordset(coalesce(p_fees, '[]'::jsonb)) as f(
    concept text, amount numeric, currency text, mode text,
    base_amount numeric, exchange_rate numeric, policy_version text, sort_order smallint
  );

  if coalesce(jsonb_array_length(p_fees), 0) > 0 then
    update public.sale_orders o
    set
      placa_amount = coalesce((select f.amount from public.sale_order_fees f where f.sale_order_id = v_order_id and f.dealer_id = p_dealer_id and f.concept = 'placa' and f.mode = 'additional'), 0),
      marbete_amount = coalesce((select f.amount from public.sale_order_fees f where f.sale_order_id = v_order_id and f.dealer_id = p_dealer_id and f.concept = 'marbete' and f.mode = 'additional'), 0),
      co2_amount = coalesce((select f.amount from public.sale_order_fees f where f.sale_order_id = v_order_id and f.dealer_id = p_dealer_id and f.concept = 'co2' and f.mode = 'additional'), 0)
    where o.id = v_order_id and o.dealer_id = p_dealer_id;
  end if;

  return v_order_id;
end;
$function$;

revoke all on function public.create_sale_order_with_initial_payment_and_fees(uuid, uuid, jsonb, uuid, text, uuid, uuid, jsonb)
  from public, anon, authenticated;
revoke all on function public.create_sale_order_with_initial_payment_from_lead_with_quote_and_fees(uuid, uuid, jsonb, uuid, text, uuid, uuid, uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_sale_order_with_initial_payment_and_fees(uuid, uuid, jsonb, uuid, text, uuid, uuid, jsonb)
  to service_role;
grant execute on function public.create_sale_order_with_initial_payment_from_lead_with_quote_and_fees(uuid, uuid, jsonb, uuid, text, uuid, uuid, uuid, uuid, jsonb)
  to service_role;
