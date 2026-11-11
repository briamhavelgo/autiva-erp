# Task 10 — Evidencia de rentabilidad histórica

**Fecha:** 2026-11-10  
**Estado:** mecánica de costo por VIN, margen congelado, ajustes y reporte implementada con la política C-05 **borrador**; no es margen contable definitivo.  
**Alcance:** componentes de costo por VIN con validación, snapshot al emitir factura, separación de consignación y reporte/exportación. No se aprobó la composición de costo ni se contabilizó el costo.

## Cambios implementados

- `supabase/migrations/20261110183518_sale_profitability.sql`:
  - `vehicle_cost_components` con concepto, importe/moneda, importe base DOP, tasa, capitalización (`capitalize`/`expense`/`exclude`), estado (`pending`/`validated`), documento, versión de política y auditoría de validación.
  - `sale_profitability` congelado al insertar la factura: ingreso propio, costo, margen, monto del propietario, comisión, estado del costo y versión de política.
  - `sale_profitability_adjustments` para ajustes posteriores referenciados, sin reescribir el snapshot.
  - Trigger que crea el snapshot desde la venta/factura; un vehículo propio sin componente `purchase` validado queda `pending` y sin margen definitivo. Consignación usa la comisión y separa el monto del propietario.
  - Los componentes validados son inmutables; las correcciones se registran como componentes/ajustes nuevos.
- `apps/erp/src/app/(dashboard)/inventory/[id]/cost-actions.ts` y `cost-components-card.tsx`: captura de componentes y validación por Finanzas.
- `apps/erp/src/app/(dashboard)/reports/profitability/page.tsx` y `apps/erp/src/app/api/reports/profitability/route.ts`: reporte por VIN con filtros de fecha, tipo, estado del costo, VIN, vendedor, origen y moneda, más exportación CSV. `apps/erp/src/lib/profitability-report.ts` comparte consulta, filtros y CSV; el CSV incluye vendedor y origen.

## Pruebas y resultados

- RED: `sale_profitability.test.sql` falló porque las tablas/columnas no existían; `cost-components-actions.test.ts` y `profitability-csv.test.ts` fallaron antes de la implementación.
- `supabase/tests/sale_profitability.test.sql` → 16/16: margen 200,000; ajuste 10,000 → 190,000; ajuste negativo -5,000 → 195,000; cambio posterior de lista/costo no altera el original; costo pendiente sin margen; consignación 50,000/950,000; USD sin tasa queda pendiente y no inventa ingreso; inmutabilidad de componentes validados.
- `apps/erp/tests/cost-components-actions.test.ts` → 4/4; `profitability-csv.test.ts` → 4/4 (incluye vendedor/origen y asiento); `profitability-report.test.ts` → 4/4 (vendedor, fecha/estado/moneda, orden estable y enlace al asiento); `report-volume.test.ts` → 3/3.
- El reporte enlaza cada fila con el `entry_no` del asiento `invoice_revenue` de su factura; la columna “Asiento” se muestra en pantalla y CSV.
- Captura UI: [`capturas-ui/profitability.png`](./capturas-ui/profitability.png). El dealer demo no tiene snapshots de rentabilidad, por lo que muestra el estado vacío con filtros y columnas.
- `supabase test db` → 55 archivos / 1,062 pruebas; `pnpm test` → ERP 64 / 439, CRM 9/43, Landing 1/3; `typecheck`, `lint` y `build` 3/3.
- Runtime: se creó una venta sintética con costo validado y se consultó el embed `sale_profitability → sale_orders/invoices/vehicles` vía PostgREST; devolvió margen 200,000 y los datos de VIN/factura. Los datos de prueba se retiraron.

## Límites y pendientes

- C-05 sigue sin aprobación: la composición es provisional. No se calcula un margen definitivo si falta el componente `purchase` validado o hay componentes pendientes.
- No se implementó apertura histórica, costo por asiento contable ni enlace al diario (Tasks 7/9); el reporte enlaza factura, snapshot y ajustes, no un asiento.
- Filtros implementados: fecha, tipo, estado del costo, VIN, vendedor, origen y moneda. El vendedor se resuelve a `sale_order_id` antes de consultar y limitar; el orden de paginación es estable con `recognized_at` + `id` y el volumen de 2,500 filas está probado.
- Ajustes negativos y tasa USD ausente en el snapshot están probados. El acceso de un rol sin finanzas se bloquea en la página con `canViewModule("finance")`; falta prueba de sesión real y conciliación con el mayor.
- No se modificó Trello, no hubo commit/push y la migración solo se aplicó al stack local.
