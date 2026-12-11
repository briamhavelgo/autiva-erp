-- Origen de cada movimiento de banco o caja.
--
-- Un movimiento automático no guarda de dónde salió: el enlace vive en el documento que lo creó
-- (el pago, el anticipo, el lote, el vale de caja chica…). Esta vista reúne esos enlaces para que
-- Finanzas muestre, en la lista y en el detalle de un movimiento, el documento de origen.
--
-- Es solo lectura y `security_invoker`: cada consulta pasa por la RLS de las tablas de origen, así
-- que un usuario solo ve los orígenes que ya podía leer. Un movimiento puede tener más de un origen
-- (por ejemplo, la solicitud de pago y el pago que ella produjo).

create view public.transaction_origins
with (security_invoker = true) as
  select
    p.dealer_id,
    p.transaction_id,
    case
      when p.payable_id is not null then 'supplier_payment'
      when p.receivable_id is not null then 'receivable_payment'
      else 'payment'
    end as origin_kind,
    p.id as origin_id,
    p.payable_id,
    p.receivable_id,
    p.sale_order_id,
    null::uuid as vehicle_id
  from public.payments p
  where p.transaction_id is not null

  union all
  select a.dealer_id, a.transaction_id, 'supplier_advance', a.id, null::uuid, null::uuid, null::uuid, null::uuid
  from public.supplier_advances a
  where a.transaction_id is not null

  union all
  select b.dealer_id, b.transaction_id, 'supplier_payment_batch', b.id, null::uuid, null::uuid, null::uuid, null::uuid
  from public.supplier_payment_batches b
  where b.transaction_id is not null

  union all
  select c.dealer_id, c.transaction_id, 'consignment_payment', c.id, null::uuid, null::uuid, null::uuid, null::uuid
  from public.consignment_settlement_payments c

  union all
  select c.dealer_id, c.reversal_transaction_id, 'consignment_payment_reversal', c.id, null::uuid, null::uuid, null::uuid, null::uuid
  from public.consignment_settlement_payments c
  where c.reversal_transaction_id is not null

  union all
  select r.dealer_id, r.bank_transaction_id, 'petty_cash_replenishment', r.id, null::uuid, null::uuid, null::uuid, null::uuid
  from public.petty_cash_replenishments r
  where r.bank_transaction_id is not null

  union all
  select r.dealer_id, r.cash_transaction_id, 'petty_cash_replenishment', r.id, null::uuid, null::uuid, null::uuid, null::uuid
  from public.petty_cash_replenishments r
  where r.cash_transaction_id is not null

  union all
  select d.dealer_id, d.transaction_id, 'petty_cash_disbursement', d.id, d.payable_id, null::uuid, null::uuid, null::uuid
  from public.petty_cash_disbursements d
  where d.transaction_id is not null

  union all
  select d.dealer_id, d.return_transaction_id, 'petty_cash_return', d.id, null::uuid, null::uuid, null::uuid, null::uuid
  from public.petty_cash_disbursements d
  where d.return_transaction_id is not null

  union all
  select q.dealer_id, q.transaction_id, 'payment_request', q.id, q.payable_id, null::uuid, null::uuid, null::uuid
  from public.payment_requests q
  where q.transaction_id is not null

  union all
  select m.dealer_id, m.transaction_id, 'commission_payment', m.id, null::uuid, null::uuid, m.sale_order_id, null::uuid
  from public.commissions m
  where m.transaction_id is not null

  union all
  -- El costo de un vehículo pagado por caja o banco deja su movimiento en los metadatos del evento contable.
  -- El CASE protege la conversión: un predicado empujado desde fuera no puede evaluarla sobre un valor mal formado.
  select
    o.dealer_id,
    case
      when (o.metadata ->> 'transaction_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then (o.metadata ->> 'transaction_id')::uuid
    end,
    'vehicle_cost', o.source_id, null::uuid, null::uuid, null::uuid, o.vehicle_id
  from public.accounting_event_outbox o
  where o.source_type = 'vehicle_cost_component'
    and o.event_type in ('vehicle_cost_capitalized', 'vehicle_cost_expensed')
    and (o.metadata ->> 'transaction_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

comment on view public.transaction_origins is
  'Documento que originó cada movimiento de banco o caja (pago, anticipo, lote, caja chica, comisión, consignación, costo de vehículo). Solo lectura; respeta la RLS de cada tabla de origen.';

revoke all on public.transaction_origins from public, anon;
grant select on public.transaction_origins to authenticated, service_role;
