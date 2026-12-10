-- Pagos a proveedor con factura 606 contabilizados dos veces.
--
-- SOLO LECTURA: no modifica nada. Es para que el contador vea qué casos hay y decida
-- cómo corregirlos. No se corrigen solos ni se ejecuta nada a mano contra producción.
--
-- Contexto: antes de la migración 20261201160000, un pago registrado con factura 606
-- dejaba dos asientos (origen `payment_supplier` y origen `supplier_tax_payment`), así que
-- cuentas por pagar y caja o banco se movían dos veces. Un caso está duplicado cuando el
-- débito a cuentas por pagar de sus asientos vigentes supera el pago más las retenciones.
--
-- Las columnas en moneda original: `exceso_cxp` es lo que cuentas por pagar quedó
-- debitado de más. Los pagos anulados no aparecen (sus asientos se revirtieron).
with pagos as (
  select
    p.id as payment_id,
    p.dealer_id,
    p.payable_id,
    p.date as fecha,
    p.method as forma_de_pago,
    p.currency as moneda,
    p.amount as monto_pagado,
    e.id as event_id,
    coalesce(e.itbis_retained, 0) + coalesce(e.isr_retained, 0) as retenciones
  from public.payments p
  join public.supplier_tax_document_payments e
    on e.payment_id = p.id and e.dealer_id = p.dealer_id
  where p.record_status = 'active'
    and e.record_status = 'active'
    and p.payable_id is not null
),
cuenta_por_pagar as (
  select r.dealer_id, r.account_id
  from public.accounting_posting_rules r
  where r.event_type = 'supplier_payment_withholding'
    and r.role = 'accounts_payable'
),
asientos as (
  select
    pg.payment_id,
    je.id as entry_id,
    je.entry_no,
    je.source_type,
    coalesce(sum(l.debit) filter (where l.account_id = c.account_id), 0) as debito_cxp,
    coalesce(sum(l.credit) filter (where l.account_id <> c.account_id), 0) as credito_otras
  from pagos pg
  join public.journal_entries je
    on je.dealer_id = pg.dealer_id
   and je.status = 'posted'
   and je.reversal_of is null
   and (
     (je.source_type = 'payment_supplier' and je.source_id = pg.payment_id)
     or (je.source_type = 'supplier_tax_payment' and je.source_id = pg.event_id)
   )
  join public.journal_lines l on l.entry_id = je.id and l.dealer_id = je.dealer_id
  left join cuenta_por_pagar c on c.dealer_id = je.dealer_id
  group by pg.payment_id, je.id, je.entry_no, je.source_type
)
select
  pg.dealer_id,
  pg.payment_id,
  pg.payable_id,
  pg.fecha,
  pg.forma_de_pago,
  pg.moneda,
  pg.monto_pagado,
  pg.retenciones,
  count(a.entry_id) as asientos_vigentes,
  array_agg(a.entry_no order by a.entry_no) as numeros_de_asiento,
  sum(a.debito_cxp) as debito_cxp,
  pg.monto_pagado + pg.retenciones as esperado_cxp,
  sum(a.debito_cxp) - (pg.monto_pagado + pg.retenciones) as exceso_cxp
from pagos pg
join asientos a on a.payment_id = pg.payment_id
group by pg.dealer_id, pg.payment_id, pg.payable_id, pg.fecha, pg.forma_de_pago,
         pg.moneda, pg.monto_pagado, pg.retenciones
having sum(a.debito_cxp) - (pg.monto_pagado + pg.retenciones) > 0.005
order by pg.fecha, pg.payment_id;
