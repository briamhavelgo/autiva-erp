# Matriz evento → regla/cuenta — Tasks 7–8

**Fecha:** 2026-11-11  
**Estado:** matriz técnica para el motor de posting. No es una política contable aprobada; las cuentas concretas las configura el dealer y la activación requiere C.

| Evento | Origen | Roles/cuentas | Débito | Crédito | Idempotencia |
|---|---|---|---|---|---|
| Factura crédito | `invoices` | CxC, ingresos, ITBIS por pagar | CxC total | Ingreso + ITBIS | `invoice_revenue` |
| Factura contado | `invoices` + cobro | CxC/ingresos/ITBIS; luego caja/banco | CxC o banco | Ingreso + ITBIS | `invoice_revenue` + `payment_collection` |
| Costo propio | `sale_profitability` | Costo de venta, inventario | Costo | Inventario | `invoice_cost` |
| Cobro CxC | `payments.receivable_id` | Caja/banco, CxC | Caja/banco | CxC | `payment_collection` |
| Compra | `supplier_tax_documents` sin purchase order | Inventario, ITBIS adelantado, CxP | Inventario + ITBIS | CxP | `supplier_tax_document` |
| Pago proveedor | `payments.payable_id` | CxP, caja/banco, retenciones | CxP | Caja/banco + retención | `payment_supplier` |
| Pago/retención 606 | `supplier_tax_document_payments` | CxP, banco, retenciones | CxP | Banco + retención | `supplier_tax_payment` |
| Comisión devengada | `commissions` pending | Gasto comisión, comisión por pagar | Gasto | Pasivo | `commission_accrued` |
| Comisión pagada | `commissions` paid | Comisión por pagar, caja | Pasivo | Caja | `commission_paid` |
| Transferencia | evento directo | Banco, caja | Banco | Caja | `manual_transfer` |
| Nota crédito E34 | `ecf_adjustments` aceptada | Ingresos, ITBIS, CxC | Ingreso + ITBIS | CxC | `credit_note` |
| Nota débito E33 | `ecf_adjustments` aceptada | CxC, ingresos, ITBIS | CxC | Ingreso + ITBIS | `debit_note` |
| Período cerrado | cualquier evento | — | — | — | Queda `failed` visible |

## Reglas de seguridad

- Cada evento exige `dealer_id`, origen, fecha, moneda y período abierto.
- Una sola entrada por `(dealer, source_type, source_id)`; el outbox evita duplicados por reintento.
- Si faltan reglas o cuentas activas, el evento queda `failed` con `last_error`; no se contabiliza con cuentas comodín.
- La UI permite guardar reglas y reintentar; no activa cuentas ni política productiva.
- Un comprobante fiscal ligado a `purchase_order_id` no genera compra duplicada.

## Evidencia

- `supabase/tests/accounting_posting_engine.test.sql` → 29/29.
- Cubre factura crédito/contado, costo, cobro, pago inicial financiado, compra, pago con retención, comisión devengada/pagada, transferencia, consignación sin costo, reverso por anulación, evento sin reglas, recuperación y evento fuera de período.
