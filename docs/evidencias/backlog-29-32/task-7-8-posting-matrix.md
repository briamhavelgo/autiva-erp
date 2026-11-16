# Matriz evento → regla/cuenta — Tasks 7–8

**Fecha:** 2026-11-11  
**Estado:** matriz técnica para el motor de posting. No es una política contable aprobada; las cuentas concretas las configura el dealer y la activación requiere C.

## Eventos

| Evento | Origen | Roles/cuentas | Débito | Crédito | Idempotencia |
|---|---|---|---|---|---|
| Factura crédito | `invoices` de venta financiada | CxC, ingresos, ITBIS por pagar | CxC total | Ingreso + ITBIS | `invoice_revenue` |
| Factura contado | `invoices` de venta contado | Caja/banco, ingresos, ITBIS por pagar | Caja/banco total | Ingreso + ITBIS | `invoice_revenue` (`sale_cash`) |
| Pago inicial contado | `payments` con `sale_order_id` contado | — | — | — | No genera evento: evita doble caja/banco |
| Pago inicial financiado | `payments` con `sale_order_id` financiado | Caja/banco, CxC | Caja/banco | CxC | `payment_collection` |
| Costo propio | `sale_profitability` | Costo de venta, inventario | Costo | Inventario | `invoice_cost` |
| Cobro CxC | `payments.receivable_id` | Caja/banco, ITBIS adelantado, CxC | Caja/banco + retención | CxC total | `payment_collection` |
| Compra | `supplier_tax_documents` sin purchase order | Inventario, ITBIS adelantado, CxP | Inventario + ITBIS | CxP | `supplier_tax_document` |
| Pago proveedor | `payments.payable_id` | CxP, caja/banco, retenciones | CxP | Caja/banco + retención | `payment_supplier` |
| Pago/retención 606 | `supplier_tax_document_payments` | CxP, banco, retenciones | CxP | Banco + retención | `supplier_tax_payment` |
| Comisión devengada | `commissions` pending | Gasto comisión, comisión por pagar | Gasto | Pasivo | `commission_accrued` |
| Comisión pagada | `commissions` paid | Comisión por pagar, caja | Pasivo | Caja | `commission_paid` |
| Transferencia | evento directo | Banco, caja | Banco | Caja | `manual_transfer` |
| Nota crédito E34 | `ecf_adjustments` aceptada | Ingresos, ITBIS, CxC | Ingreso + ITBIS | CxC | `credit_note` |
| Nota débito E33 | `ecf_adjustments` aceptada | CxC, ingresos, ITBIS | CxC | Ingreso + ITBIS | `debit_note` |
| Consignación (costo) | `sale_profitability` consignment | Sin inventario/costo propio | — | — | `invoice_cost` omitido |
| Consignación (factura) | `invoices` | **Pendiente C-14**: hoy `sale_credit` reconoce el total de la factura como ingreso propio; falta separar comisión propia y obligación al tercero | — | — | Requiere decisión C |
| Reverso por anulación | pago/nota anulada | Inverso del original | Créditos | Débitos | `<origen>:reversal` |
| Período cerrado | cualquier evento | — | — | — | Queda `failed` visible |
| USD sin tasa | factura/cobro USD | — | — | — | Queda `failed` visible; no inventa base |
| Permuta | — | — | — | — | **Bloqueado**: falta vínculo operativo |

## Casos controlados (esperado/obtenido)

| Caso | Líneas esperadas | Resultado observado | Prueba |
|---|---|---|---|
| Factura crédito 1,000 + 180 | 3 (CxC, ingreso, ITBIS) | 3, posteada | `accounting_posting_engine` |
| Factura contado 1,180 efectivo | 3 (caja, ingreso, ITBIS) | 3, caja debitada una vez | `accounting_posting_engine` |
| Factura contado 1,180 transferencia | 3 (banco, ingreso, ITBIS) | 3, banco debitado, caja en cero | `accounting_posting_engine` |
| Pago inicial contado | 0 | 0 eventos `payment_collection` | `accounting_posting_engine` |
| Pago inicial financiado 200 | 2 (banco, CxC) | 2, banco 200 | `accounting_posting_engine` |
| Cobro parcial 200 + ITBIS 36 | 3 (banco, impuesto, CxC) | 3, CxC 236 | `accounting_posting_engine` |
| Factura USD 1,180 @ 58.50 | 3, base CxC 69,030 | posteada con tasa 58.50 | `accounting_posting_engine` |
| Factura USD sin tasa | 0 | `failed` visible, factura creada | `accounting_posting_engine` |
| Costo propio 800 | 2 (costo, inventario) | 2, sin duplicado factura/profitability | `accounting_posting_engine` |
| Consignación | 0 costo propio | 0 `invoice_cost` | `accounting_posting_engine` |
| Compra 1,000 + 180 | 3 (inventario, ITBIS, CxP) | 3, posteada | `accounting_posting_engine` |
| Compra ligada a purchase order | 0 | 0 eventos, sin duplicado | `accounting_posting_engine` |
| Evento fallido + retry | 1 recuperado | `retry_accounting_event` + proceso → `processed` | `accounting_posting_engine` |
| Pago proveedor 500 + retenciones | 3 (CxP, banco, retención) | 3, posteada | `accounting_posting_engine` |
| Comisión devengada/pagada | Gasto una vez + pasivo/caja | 1 línea de gasto | `accounting_posting_engine` |
| Transferencia 100 | 2 (banco, caja) | 2, sin ingreso/gasto | `accounting_posting_engine` |
| Nota crédito E34 100 + 18 | 3 (ingreso, ITBIS, CxC) | 3, CxC 118 | `accounting_posting_engine` |
| Pago anulado | Original `reversed` + compensatorio | 2 asientos | `accounting_posting_engine` |
| Evento fuera de período | 0 | `failed` visible | `accounting_posting_engine` |
| Cross-dealer autenticado | 0 | 42501 en posting/proceso/cierre | `accounting_posting_engine` |

## Reglas de seguridad

- Cada evento exige `dealer_id`, origen, fecha, moneda y período abierto.
- Una sola entrada por `(dealer, source_type, source_id)`; el outbox evita duplicados por reintento.
- Si faltan reglas, cuentas activas o tasa USD, el evento queda `failed` con `last_error`; no se contabiliza con cuentas comodín.
- La UI permite guardar reglas y reintentar; no activa cuentas ni política productiva.
- Un comprobante fiscal ligado a `purchase_order_id` no genera compra duplicada.
- La permuta permanece bloqueada: ver [`task-8-permuta-dependency.md`](./task-8-permuta-dependency.md).
- La factura de consignación aún no separa el ingreso propio de la obligación al tercero; el costo propio sí se omite. No se declara conciliada la cuenta de consignación hasta la decisión C-14.

## Evidencia

- `supabase/tests/accounting_posting_engine.test.sql` → 48/48.
- Cubre factura crédito/contado, costo, cobro parcial/total con retención, pago inicial, USD con/sin tasa, compra, pago con retención, comisión sin duplicar gasto, transferencia sin ingreso/gasto, nota E34, consignación sin costo, reverso por anulación, cross-dealer, evento sin reglas, recuperación y período cerrado.
