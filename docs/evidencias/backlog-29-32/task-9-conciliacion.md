# Task 9 — Evidencia de conciliación pura

**Fecha:** 2026-11-10  
**Estado:** helpers de conciliación implementados; no hay integración con el mayor, tolerancias ni cierre productivo.  
**Alcance:** balance de comprobación, detección de duplicados/faltantes y comparación factura→neto+ITBIS contabilizado, sin DB ni UI.

## Implementación

`apps/erp/src/lib/accounting-reconciliation.ts`:

- `trialBalance(lines)`: agrupa por cuenta, suma débitos/créditos y saldo en centavos; devuelve totales y `balanced`.
- `isBalanced(debits, credits)`: comparación exacta en centavos.
- `detectDuplicateSources(entries)`: clave `(dealerId, sourceType, sourceId, postingRole)`; mismo origen con otro rol/dealer no es duplicado.
- `missingRequiredEvents(expected, existing)`: conserva el orden esperado y reporta faltantes.
- `reconcileInvoiceTotals(invoices, postedLines)`: compara total de factura contra créditos menos débitos de `sales_revenue` + `tax_payable`; reporta diferencias positivas/negativas y no las ajusta.
- Rechaza `null`, negativos, `NaN`, `Infinity`, vacíos y formato inválido; aritmética `BigInt`.

## Resultado

- `apps/erp/tests/accounting-reconciliation.test.ts` → 37/37.
- `pnpm --filter @autiva/erp typecheck` y `lint` → aprobados por el agente.
- No se tocaron DB, migraciones, UI ni tipos.

## Límites

- No hay dimensión ni conversión de moneda; el llamador debe entregar una sola moneda.
- Solo reconoce `sales_revenue` + `tax_payable` como neto + ITBIS; consignación u otros impuestos producen diferencias visibles, no clasificación automática.
- Devuelve una fila por factura; líneas contabilizadas sin factura no se reportan.
- Redondeo técnico mitad hacia arriba por línea; sin tolerancias.
- No se integró con `journal_lines`, cierre de período ni reportes; C-09/C-10 siguen pendientes.
- No se modificó Trello, no hubo commit/push.
