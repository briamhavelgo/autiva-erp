-- Conciliación operativa: las facturas canceladas ya no aparecen como «missing».
--
-- La función comparaba contra `i.status <> 'annulled'`, un valor que invoices.status
-- nunca toma (el estado real es 'cancelled'; 'annulled' es de ecf_transmissions).
-- Resultado: una factura cancelada, cuyos asientos de ingreso y costo ya se reversaron,
-- seguía en la lista y salía «missing» en sus dos líneas (Factura y Costo de venta).
--
-- Ahora una factura cancelada solo se lista si algún asiento original sigue vigente
-- (por ejemplo, el reverso falló por período cerrado). En ese caso el monto esperado es 0,
-- así que sale como «amount_mismatch» (Diferencia) en vez de pasar como conciliada.
--
-- Además, un mismo documento puede tener varios eventos en la bandeja (el original y su
-- source_reversal): el join los multiplicaba en filas duplicadas. Ahora se toma un solo
-- evento por documento, priorizando el fallido y luego el pendiente (así se ve el error).

create or replace function public.get_accounting_event_reconciliation(
  p_from date default null,
  p_to date default null
)
returns table (
  event_scope text,
  source_type text,
  source_id uuid,
  document_no text,
  event_date date,
  currency public.currency,
  expected_amount numeric,
  posted_amount numeric,
  outbox_status text,
  last_error text,
  journal_entry_id uuid,
  entry_no bigint,
  vehicle_id uuid,
  customer_id uuid,
  invoice_id uuid,
  reconciliation_status text
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_dealer uuid := public.current_dealer_id();
begin
  if auth.role() <> 'service_role' then
    if v_dealer is null or not public.has_role(array['owner', 'admin', 'manager', 'finance']) then
      raise exception 'No tienes permisos para consultar la conciliación contable.' using errcode = '42501';
    end if;
  end if;

  return query
  with ops as (
    select
      'Factura'::text as event_scope,
      'invoice_revenue'::text as source_type,
      i.id as source_id,
      i.invoice_no as document_no,
      i.issue_date as event_date,
      i.currency,
      case when i.status = 'cancelled' then 0::numeric else i.total end as expected_amount,
      o.vehicle_id,
      coalesce(i.customer_id, o.customer_id) as customer_id,
      i.id as invoice_id
    from public.invoices i
    left join public.sale_orders o
      on o.id = i.order_id and o.dealer_id = i.dealer_id
    where i.dealer_id = v_dealer
      and (
        i.status <> 'cancelled'
        or exists (
          select 1
          from public.journal_entries live
          where live.dealer_id = i.dealer_id
            and live.source_type = 'invoice_revenue'
            and live.source_id = i.id
            and live.reversal_of is null
            and live.status = 'posted'
        )
      )
      and (p_from is null or i.issue_date >= p_from)
      and (p_to is null or i.issue_date <= p_to)

    union all

    select
      'Costo de venta'::text as event_scope,
      'invoice_cost'::text as source_type,
      sp.invoice_id as source_id,
      coalesce(i.invoice_no, sp.invoice_id::text) as document_no,
      sp.recognized_at as event_date,
      sp.sale_currency as currency,
      case when i.status = 'cancelled' then 0::numeric else sp.cost_amount end as expected_amount,
      sp.vehicle_id,
      coalesce(i.customer_id, o.customer_id) as customer_id,
      sp.invoice_id
    from public.sale_profitability sp
    left join public.invoices i
      on i.id = sp.invoice_id and i.dealer_id = sp.dealer_id
    left join public.sale_orders o
      on o.id = sp.sale_order_id and o.dealer_id = sp.dealer_id
    where sp.dealer_id = v_dealer
      and sp.sale_kind = 'own'
      and coalesce(sp.cost_amount, 0) > 0
      and (
        i.status is distinct from 'cancelled'
        or exists (
          select 1
          from public.journal_entries live
          where live.dealer_id = sp.dealer_id
            and live.source_type = 'invoice_cost'
            and live.source_id = sp.invoice_id
            and live.reversal_of is null
            and live.status = 'posted'
        )
      )
      and (p_from is null or sp.recognized_at >= p_from)
      and (p_to is null or sp.recognized_at <= p_to)

    union all

    select
      'Cobro'::text as event_scope,
      'payment_collection'::text as source_type,
      p.id as source_id,
      coalesce(nullif(btrim(p.note), ''), p.method || ' · ' || left(p.id::text, 8)) as document_no,
      p.date as event_date,
      p.currency,
      (p.amount + coalesce(p.itbis_retained, 0)) as expected_amount,
      o.vehicle_id,
      coalesce(r.customer_id, o.customer_id) as customer_id,
      inv.id as invoice_id
    from public.payments p
    left join public.receivables r
      on r.id = p.receivable_id and r.dealer_id = p.dealer_id
    left join public.sale_orders o
      on o.id = coalesce(p.sale_order_id, r.sale_order_id) and o.dealer_id = p.dealer_id
    left join lateral (
      select i.id
      from public.invoices i
      where i.dealer_id = p.dealer_id and i.order_id = o.id
      order by i.created_at desc
      limit 1
    ) inv on true
    where p.dealer_id = v_dealer
      and p.record_status = 'active'
      and p.payable_id is null
      and (
        p.receivable_id is not null
        or (p.sale_order_id is not null and coalesce(o.sale_type::text, 'financed') = 'financed')
      )
      and (p_from is null or p.date >= p_from)
      and (p_to is null or p.date <= p_to)
  ),
  matched as (
    select
      ops.*,
      ob.status as outbox_status,
      ob.last_error,
      je.id as journal_entry_id,
      je.entry_no,
      coalesce(sum(jl.debit), 0) as posted_amount
    from ops
    left join lateral (
      select o.status, o.last_error
      from public.accounting_event_outbox o
      where o.dealer_id = v_dealer
        and o.source_type = ops.source_type
        and o.source_id = ops.source_id
      order by
        case o.status when 'failed' then 0 when 'pending' then 1 else 2 end,
        o.created_at desc
      limit 1
    ) ob on true
    left join public.journal_entries je
      on je.dealer_id = v_dealer
     and je.source_type = ops.source_type
     and je.source_id = ops.source_id
     and je.reversal_of is null
     and je.status = 'posted'
    left join public.journal_lines jl
      on jl.dealer_id = je.dealer_id
     and jl.entry_id = je.id
    group by
      ops.event_scope, ops.source_type, ops.source_id, ops.document_no,
      ops.event_date, ops.currency, ops.expected_amount, ops.vehicle_id,
      ops.customer_id, ops.invoice_id, ob.status, ob.last_error, je.id, je.entry_no
  )
  select
    m.event_scope,
    m.source_type,
    m.source_id,
    m.document_no,
    m.event_date,
    m.currency,
    m.expected_amount,
    m.posted_amount,
    m.outbox_status,
    m.last_error,
    m.journal_entry_id,
    m.entry_no,
    m.vehicle_id,
    m.customer_id,
    m.invoice_id,
    case
      when m.journal_entry_id is not null and round(m.posted_amount, 2) = round(m.expected_amount, 2) then 'reconciled'
      when m.journal_entry_id is not null then 'amount_mismatch'
      when m.outbox_status = 'failed' then 'failed'
      when m.outbox_status = 'pending' then 'pending'
      else 'missing'
    end as reconciliation_status
  from matched m
  order by m.event_date desc, m.event_scope, m.document_no;
end;
$function$;

revoke all on function public.get_accounting_event_reconciliation(date, date) from public, anon;
grant execute on function public.get_accounting_event_reconciliation(date, date) to authenticated, service_role;
