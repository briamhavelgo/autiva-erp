-- Compatibilidad legacy de cargos. No reinterpreta importes históricos:
-- conserva el importe cobrable ya persistido y lo marca pendiente de clasificación.
alter table public.sale_order_fees
  drop constraint sale_order_fees_mode_check;
alter table public.sale_order_fees
  add constraint sale_order_fees_mode_check
  check (mode in ('included', 'informational', 'additional', 'legacy'));

alter table public.sale_order_fees
  add column classification_status text not null default 'classified',
  add column legacy_source boolean not null default false;
alter table public.sale_order_fees
  add constraint sale_order_fees_classification_check
  check (classification_status in ('classified', 'pending_classification'));

alter table public.sale_order_fees disable trigger sale_order_fees_immutable;

insert into public.sale_order_fees (
  dealer_id, sale_order_id, concept, amount, currency, mode,
  base_amount, exchange_rate, policy_version, sort_order,
  classification_status, legacy_source
)
select
  o.dealer_id, o.id, v.concept, v.amount, o.sale_currency, 'legacy',
  v.amount, o.exchange_rate, 'legacy-manual-v1', v.sort_order,
  'pending_classification', true
from public.sale_orders o
cross join lateral (
  values
    ('placa', o.placa_amount, 1),
    ('marbete', o.marbete_amount, 2),
    ('co2', o.co2_amount, 3)
) as v(concept, amount, sort_order)
where v.amount > 0
  and not exists (
    select 1 from public.sale_order_fees f
    where f.sale_order_id = o.id
      and f.dealer_id = o.dealer_id
      and f.concept = v.concept
  );

alter table public.sale_order_fees enable trigger sale_order_fees_immutable;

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
  if exists (
    select 1 from jsonb_array_elements(coalesce(p_fees, '[]'::jsonb)) as fee
    where fee->>'mode' = 'legacy'
  ) then
    raise exception 'Los cargos legacy no se crean desde una venta nueva.' using errcode = '23514';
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
  if exists (
    select 1 from jsonb_array_elements(coalesce(p_fees, '[]'::jsonb)) as fee
    where fee->>'mode' = 'legacy'
  ) then
    raise exception 'Los cargos legacy no se crean desde una venta nueva.' using errcode = '23514';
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
