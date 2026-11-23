-- 1. Grant SELECT on plate and vehicle_type columns added in 20261117170000_document_compliance_and_rules.sql
-- since public.vehicles uses column-level SELECT grants for authenticated.
grant select (plate, vehicle_type) on public.vehicles to authenticated;

-- 2. Reconcile resolve_sale_operation_context with multi-leg financing (20261117120000_sale_financing_legs.sql).
create or replace function public.resolve_sale_operation_context(
  p_order_id uuid,
  p_dealer_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_order public.sale_orders%rowtype;
  v_vehicle_source text := 'purchase';
  v_trade_in record;
  v_has_trade_in boolean := false;
  v_trade_in_mode text := 'none';
  v_trade_in_loan boolean := false;
  v_has_active_payments boolean := false;
  v_has_deposits boolean := false;
  v_bank_portion numeric := 0;
  v_dealer_financed numeric := 0;
  v_financed numeric := 0;
  v_external_legs integer := 0;
  v_single_leg_entity text := null;
  v_payment_mode text := 'bank';
  v_has_internal_additional boolean := false;
  v_ctx jsonb;
  v_process text := 'sale';
  v_has_discount boolean := false;
  v_has_bank_check boolean := false;
  v_has_pending_reg boolean := false;
  v_credit_approved boolean := false;
begin
  select * into v_order
  from public.sale_orders o
  where o.id = p_order_id and o.dealer_id = p_dealer_id;

  if not found then
    return '{}'::jsonb;
  end if;

  if v_order.vehicle_id is not null then
    select coalesce(v.source::text, 'purchase') into v_vehicle_source
    from public.vehicles v
    where v.id = v_order.vehicle_id and v.dealer_id = p_dealer_id;
    if not found then
      v_vehicle_source := 'purchase';
    end if;
  end if;

  select t.settlement_mode, t.has_pending_loan
    into v_trade_in
  from public.sale_trade_ins t
  where t.dealer_id = p_dealer_id and t.sale_order_id = p_order_id
  limit 1;

  if found then
    v_has_trade_in := true;
    v_trade_in_mode := case
      when v_trade_in.settlement_mode = 'consignment_for_initial' then 'consignment_for_initial'
      else 'agreed_value'
    end;
    v_trade_in_loan := coalesce(v_trade_in.has_pending_loan, false);
  end if;

  select exists (
    select 1
    from public.payments p
    left join public.receivables r
      on r.id = p.receivable_id and r.dealer_id = p.dealer_id
    where p.dealer_id = p_dealer_id
      and p.record_status = 'active'
      and (p.sale_order_id = p_order_id or r.sale_order_id = p_order_id)
  ) into v_has_active_payments;

  v_has_deposits := coalesce(v_order.down_payment, 0) > 0 or v_has_active_payments;

  v_financed := coalesce(v_order.financed_amount, 0);
  v_dealer_financed := coalesce(v_order.dealer_financed_amount, 0);
  v_bank_portion := greatest(0, v_financed - v_dealer_financed);

  select count(*)::integer into v_external_legs
  from public.sale_order_financing_legs l
  where l.dealer_id = p_dealer_id
    and l.sale_order_id = p_order_id
    and l.creditor_kind = 'external';

  if v_external_legs = 1 then
    select l.entity_name into v_single_leg_entity
    from public.sale_order_financing_legs l
    where l.dealer_id = p_dealer_id
      and l.sale_order_id = p_order_id
      and l.creditor_kind = 'external'
    limit 1;
  end if;

  v_payment_mode := case
    when v_order.sale_type::text = 'cash' then 'cash'
    when lower(btrim(coalesce(v_order.financing_institution, v_single_leg_entity, ''))) like '%financiamiento propio%'
      or (v_external_legs <= 1 and lower(btrim(coalesce(v_order.financing_institution, v_single_leg_entity, ''))) like '%alfa global%')
      or (v_dealer_financed > 0 and v_bank_portion <= 0 and v_external_legs = 0)
      then 'internal_financing'
    else 'bank'
  end;

  v_has_internal_additional := (v_dealer_financed > 0 and v_bank_portion > 0) or (v_external_legs > 1);

  v_ctx := coalesce(v_order.operation_context, '{}'::jsonb);
  v_process := case when v_ctx->>'process' = 'recovery' then 'recovery' else 'sale' end;
  v_has_discount := coalesce((v_ctx->>'has_discount')::boolean, false);
  v_has_bank_check := case
    when jsonb_typeof(v_ctx->'has_bank_check_or_commission') = 'boolean'
      then (v_ctx->>'has_bank_check_or_commission')::boolean
    else (v_payment_mode = 'bank')
  end;
  v_has_pending_reg := case
    when jsonb_typeof(v_ctx->'has_pending_registration') = 'boolean'
      then (v_ctx->>'has_pending_registration')::boolean
    else (v_vehicle_source = 'import')
  end;
  v_credit_approved := coalesce((v_ctx->>'credit_approved')::boolean, false);

  return jsonb_build_object(
    'process', v_process,
    'vehicle_source', v_vehicle_source,
    'payment_mode', v_payment_mode,
    'has_internal_additional', v_has_internal_additional,
    'trade_in_mode', v_trade_in_mode,
    'has_trade_in', v_has_trade_in,
    'has_trade_in_loan_payoff', v_trade_in_loan,
    'has_discount', v_has_discount,
    'has_deposits', v_has_deposits,
    'has_bank_check_or_commission', v_has_bank_check,
    'has_pending_registration', v_has_pending_reg,
    'credit_approved', v_credit_approved
  );
end;
$function$;
