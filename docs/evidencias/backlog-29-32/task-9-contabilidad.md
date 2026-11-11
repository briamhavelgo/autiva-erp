# Task 9 — Evidencia de cierre/reapertura de períodos

**Fecha:** 2026-11-10  
**Estado:** cierre/reapertura, balance de comprobación, resultados, situación financiera y conciliación de auxiliares implementados; apertura real, cierre anual y aceptación contable siguen pendientes de C.
**Alcance:** cierre de un período abierto sin borradores, reapertura con motivo, permisos de finanzas y auditoría. No se definen saldos de apertura, reglas de reconocimiento ni formatos de reportes.

## Cambios implementados

- `supabase/migrations/20261110181813_accounting_period_close.sql`:
  - `accounting_periods.close_reason` y `reopen_reason`.
  - Trigger de período cerrado que solo permite la transición controlada a abierto.
  - RPCs `close_accounting_period(uuid, text)` y `reopen_accounting_period(uuid, text)` con validación de dealer/rol, motivo obligatorio, rechazo de cierre con asientos en borrador y auditoría en `audit_logs`.
- `apps/erp/src/app/(dashboard)/accounting/actions.ts` y `accounting-client.tsx`: cierre/reapertura con motivo desde la UI, usando el permiso `finance` existente.

## Reportes y conciliación

- `apps/erp/src/lib/accounting-reports.ts`: resultados por cuenta, resultado neto, activos, pasivos, patrimonio con resultado incorporado y detección de descuadre en centavos.
- `/accounting/reports`: filtros fecha/origen/cuenta, balance de comprobación, resultados, situación financiera y mayor reciente. Los filtros se aplican antes de limitar asientos.
- `/api/accounting/reports/export`: exporta el balance de comprobación en CSV con los mismos filtros; `toTrialBalanceCsv` se prueba en `accounting-reports.test.ts` 3/3.
- `/accounting/reconciliation`: compara CxC, CxP, caja, bancos e inventario propio contra cuentas de control; muestra diferencias y no ajusta automáticamente. El inventario USD queda marcado como no verificable sin costo/tasa histórica.
- Flujo de efectivo, importación de extractos y conciliación bancaria automática quedan excluidos de #30 por decisión de Producto; tarea de backlog: https://trello.com/c/u4SC9Paz.
- Capturas UI: [`capturas-ui/accounting-reports.png`](./capturas-ui/accounting-reports.png), [`contabilidad.png`](./capturas-ui/contabilidad.png) y [`conciliacion.png`](./capturas-ui/conciliacion.png). Muestran el estado del dealer demo, sin asientos; no son aceptación contable.
- `apps/erp/tests/accounting-reports.test.ts` → 2/2 y `accounting-reconciliation.test.ts` → 37/37.
- `supabase/tests/accounting_opening.test.sql` → 4/4: apertura sintética caja/capital, balance base y una sola entrada. No es apertura real.
- `20261111190000_accounting_opening_import.sql` + `accounting_opening_import.test.sql` → 8/8: importación idempotente por clave, balance, moneda/tasa, cuentas del dealer, una sola apertura y rechazo a `authenticated`. Es un servicio de borrador; no se activó ni cargó una apertura real.
- `20261111172023_accounting_year_close.sql` + `accounting_year_close.test.sql` → 5/5: traspaso único del resultado a patrimonio, cierre de períodos e idempotencia por año. Es cierre sintético, no una política C aprobada.
- `20261111173500_accounting_posting_locks.sql` + `accounting_close_concurrency.test.sql` → 15/15 con dos conexiones reales: el posting espera el lock del cierre y falla al encontrar el período cerrado; el cierre produce una sola entrada de resultado.

## Pruebas y resultados

- RED: `accounting_period_close.test.sql` falló porque las columnas/RPCs no existían.
- `supabase/tests/accounting_period_close.test.sql` → 10/10: columnas, privilegios, cierre, estado, reapertura, limpieza de `closed_at`, rechazo con borradores y rechazo de rol Ventas.
- `apps/erp/tests/accounting-actions.test.ts` → 11/11: motivo obligatorio, cierre y reapertura llaman a las RPCs.
- `supabase test db` → 46 archivos, 820 pruebas aprobadas.
- `pnpm --filter @autiva/erp test` → 49 archivos, 290 pruebas; `typecheck` y `lint` aprobados.

## Límites y pendientes

- No se probó cierre contra contabilización simultánea ni cierre/apertura anual; no hay RPC de cierre masivo.
- No se implementó importación de saldos de apertura reales; los datos sintéticos se pueden cargar como asiento de apertura, pero la fecha/corte y saldos requieren contador.
- La conciliación muestra diferencias; no las corrige ni bloquea el cierre automáticamente. El inventario USD queda pendiente de costo/tasa histórica.
- Los estados se presentan en DOP y no tienen exportación formal; la aceptación de columnas/formato depende de C-11.
- El cierre usa el permiso `finance` existente; la segregación prepara/contabiliza/cierra de C-08 sigue pendiente.
- No se modificó Trello, no hubo commit/push y la migración solo se aplicó al stack local.

