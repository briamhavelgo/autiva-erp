# Task 9 — Evidencia de conciliación contable

**Fecha:** 2026-11-13

**Estado:** helpers puros y conciliación integrada de snapshots auxiliares contra el mayor implementados; solo hay fixtures sintéticos y la aceptación contable sigue pendiente.

**Alcance:** balance de comprobación, detección de duplicados/faltantes, comparación factura→neto+ITBIS y conciliación por dealer al corte.

## Implementación

`apps/erp/src/lib/accounting-reconciliation.ts`:

- `trialBalance(lines)`: agrupa por cuenta, suma débitos/créditos y saldo en centavos; devuelve totales y `balanced`.
- `isBalanced(debits, credits)`: comparación exacta en centavos.
- `detectDuplicateSources(entries)`: clave `(dealerId, sourceType, sourceId, postingRole)`; mismo origen con otro rol/dealer no es duplicado.
- `missingRequiredEvents(expected, existing)`: conserva el orden esperado y reporta faltantes.
- `reconcileInvoiceTotals(invoices, postedLines)`: compara total de factura contra créditos menos débitos de `sales_revenue` + `tax_payable`; reporta diferencias positivas/negativas y no las ajusta.
- `reconcileAuxiliaryControls(input)`: compara CxC, CxP, caja, bancos e inventario propio en centavos exactos; exige snapshot y mapeo de control por rol y separa dealers.
- Rechaza `null`, negativos, `NaN`, `Infinity`, vacíos y formato inválido; aritmética `BigInt`.

## Resultado

- `apps/erp/tests/accounting-reconciliation.test.ts` → 38/38 en la suite integral del 2026-11-13; demás resultados en [`task-12-verificacion.md`](./task-12-verificacion.md).
- `pnpm --filter @autiva/erp typecheck` y `lint` → aprobados por el agente.
- La implementación inicial de helpers fue pura; la integración posterior en DB/UI se documenta en [`task-9-contabilidad.md`](./task-9-contabilidad.md).

## Límites

- Los auxiliares guardan moneda original, tasa y monto convertido a DOP al corte; el helper recibe ese monto base almacenado. La conversión a base USD no está implementada.
- Solo reconoce `sales_revenue` + `tax_payable` como neto + ITBIS; consignación u otros impuestos producen diferencias visibles, no clasificación automática.
- Devuelve una fila por factura; líneas contabilizadas sin factura no se reportan.
- Redondeo técnico mitad hacia arriba por línea; sin tolerancias.
- La página `/accounting/reconciliation` usa el snapshot versionado más reciente del período y compara con `journal_lines` hasta `ends_on`; el RPC de cierre exige coincidencia exacta, snapshot de cinco roles y reglas válidas. Se probó con datos sintéticos en DOP, no con conciliación real aprobada. Base USD queda pendiente de definir.
- No incluye terceros/consignación por separado; las reglas contables correspondientes siguen pendientes de C (C-10/C-14).
- No se modificó Trello, no hubo commit/push.
