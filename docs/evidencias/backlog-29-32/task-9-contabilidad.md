# Task 9 — Evidencia de cierre/reapertura de períodos

**Fecha:** 2026-11-13

**Estado:** importaciones contables, snapshots auxiliares versionados, conciliación al corte y gate técnico de cierre implementados en el stack local; apertura con saldos reales, conciliación real y aceptación contable siguen pendientes de C.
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
- `scripts/verify-restore-synthetic.mjs` → PASS (run `20261111200944`): dos contenedores `postgres:17` aislados, respaldo custom, restauración y verificación de conteos, saldos, secuencia, referencias, hashes y tamaños de documentos sintéticos. Ver [`task-9-restauracion-sintetica.md`](./task-9-restauracion-sintetica.md). No ejecuta S3, `age`, Storage real ni PITR.
- `20261111190000_accounting_opening_import.sql` + `accounting_opening_import.test.sql` → 11/11: importación idempotente por clave, balance en moneda base, apertura mixta DOP/USD, cuentas del dealer, una sola apertura y rechazo a `authenticated`. Es un servicio de borrador; no se activó ni cargó una apertura real.
- `20261111172023_accounting_year_close.sql` + `accounting_year_close.test.sql` → 5/5: traspaso único del resultado a patrimonio, cierre de períodos e idempotencia por año. Es cierre sintético, no una política C aprobada.
- `20261111173500_accounting_posting_locks.sql` + `accounting_close_concurrency.test.sql` → 15/15 con dos conexiones reales: el posting espera el lock del cierre y falla al encontrar el período cerrado; el cierre produce una sola entrada de resultado.
- `20261111211123_accounting_profiles.sql` + `20261111211538_accounting_profile_gate.sql` + `20261111212920_accounting_profile_effective_date.sql`: perfil contable 1:1 por dealer, versionado, con activación auditada, vigencia no futura y gate de posteo/períodos. UI `/accounting/settings`; `accounting_profiles.test.sql` → 17/17; acciones `accounting-profile-actions.test.ts` → 7/7. Detalle: [`task-9-configuracion-contable.md`](./task-9-configuracion-contable.md).
- `20261113124220_accounting_auxiliary_reconciliation.sql`: importaciones auxiliares inmutables y versionadas por dealer/período, con clave idempotente; conciliación al corte en DOP y cierre con tolerancia cero. El gate exige snapshot de los cinco roles, cuentas de control válidas, ausencia de borradores/eventos pendientes y saldos coincidentes. UI `/accounting/imports` y `/accounting/reconciliation`.
- `20261113150000_accounting_opening_unique.sql`: índice único parcial para garantizar como invariante de base de datos una sola apertura por dealer, incluso ante imports concurrentes con claves distintas.
- `20261113160000_accounting_dop_base_currency_mixed_opening.sql` y `20261113170000_accounting_opening_base_posting.sql`: moneda base restringida a DOP en UI, servidor y DB; aperturas mixtas se balancean solo por importes convertidos a DOP. El posteo conserva su lock por dealer y las demás fuentes siguen exigiendo igualdad nominal.
- `/accounting/imports`: plantillas CSV de cabeceras, vista previa y validación repetida en el servidor para catálogo, apertura y auxiliares. Cada corrección de auxiliares conserva el snapshot anterior y crea una nueva versión.
- `/accounting/reports`: estados desde `base_debit/base_credit`; el filtro de cuenta solo afecta el balance de comprobación. Exportación CSV/PDF y consultas paginadas. El motor actual guarda estos montos en DOP.

## Pruebas y resultados

- RED: `accounting_period_close.test.sql` falló porque las columnas/RPCs no existían.
- `supabase/tests/accounting_period_close.test.sql` → 10/10: columnas, privilegios, cierre, estado, reapertura, limpieza de `closed_at`, rechazo con borradores y rechazo de rol Ventas.
- `apps/erp/tests/accounting-actions.test.ts` → 11/11: motivo obligatorio, cierre y reapertura llaman a las RPCs.
- `supabase test db` → 46 archivos, 820 pruebas aprobadas.
- `pnpm --filter @autiva/erp test` → 49 archivos, 290 pruebas; `typecheck` y `lint` aprobados.

## Límites y pendientes

- Cierre contra contabilización simultánea y cierre anual sintético probados (`accounting_close_concurrency.test.sql` 15/15, `accounting_year_close.test.sql` 5/5); no hay RPC de cierre masivo.
- No se implementó importación de saldos de apertura reales; los datos sintéticos se pueden cargar como asiento de apertura, pero la fecha/corte y saldos requieren contador.
- La conciliación compara snapshots sintéticos importados con el mayor al corte; no corrige diferencias. El inventario USD requiere costo/tasa histórica verificable. No hay saldos reales aprobados.
- La base USD no está soportada: los importes base y auxiliares se guardan en DOP. La UI, acción y restricción DB bloquean nuevos perfiles base USD; presentación USD sigue siendo un campo separado.
- La migración de moneda base no transforma filas existentes. Antes de aplicarla en otro entorno, confirmar que no tenga perfiles USD; el `CHECK` validado detendrá el despliegue si encuentra alguno.
- El ensayo de restauración es limitado a base sintética y archivos locales; el pipeline fiscal real (S3, `age`, Storage, retención y PITR) no se ejecutó y sigue sin validación.
- Los estados tienen exportación CSV/PDF; la aceptación de columnas/formato depende de C-11.
- El cierre usa el permiso `finance` existente; la segregación prepara/contabiliza/cierra de C-08 sigue pendiente.
- El perfil contable QA del dealer demo usa un aprobador sintético; no es una aprobación real. Debe reemplazarse por la contadora designada.
- El gate técnico de conciliación al corte y tolerancia cero está implementado y probado solo en el stack local; no equivale a conciliación real ni aprobación contable.
- No se modificó Trello, no hubo commit/push ni migración remota. Todas las cifras/fixtures de cierre son sintéticos; las aprobaciones C y aceptación de QA/Producto siguen pendientes.

## Reejecución técnica — 2026-11-13

- `supabase test db` → 60 archivos / 1,148 pruebas PASS; `accounting_opening_import.test.sql` → 9/9, incluida la unicidad por dealer.
- `pnpm test` → ERP 68 archivos / 458 pruebas; CRM 9 / 43; Landing 1 / 3. `pnpm typecheck`, `pnpm lint` y `pnpm build` → 3/3 paquetes.
- `git diff --check` → PASS; solo avisos LF/CRLF, sin errores de whitespace.
- Las migraciones de auxiliares y apertura única se aplicaron solo al stack local.

## Ajustes de moneda — 2026-11-13

- RED/GREEN: parser y RPC aceptan una apertura 4,000 DOP débito / 100 USD crédito a tasa 40; el saldo convertido queda en 4,000 DOP por lado.
- `accounting_profiles.test.sql` → 17/17; `accounting_opening_import.test.sql` → 11/11. El test de cierre concurrente confirma que se conserva el lock del posteo.
- `supabase test db` → 60 archivos / 1,151 pruebas PASS; `pnpm test` → ERP 68/460, CRM 9/43, Landing 1/3. `typecheck`, `lint` y `build` → 3/3 paquetes.
- Se aplicaron ambas migraciones solo al stack local; no hubo migración remota ni conversión de datos. Los fixtures son sintéticos y no constituyen aprobación contable ni aceptación de QA/Producto.

