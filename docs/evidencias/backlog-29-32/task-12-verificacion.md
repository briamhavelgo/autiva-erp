# Task 12 — Verificación técnica y estado de aceptación

**Fecha:** 2026-11-11  
**Estado:** build y suites técnicos aprobados en verificaciones previas; reejecución de Tasks 3–5 aprobada. Aceptación Trello/QA y aprobaciones D/F/C pendientes.

## Verificación integral previa al gate de cargos — 2026-11-11

- `pnpm build` → 3/3 paquetes (`landing`, `crm`, `erp`) compilados y generados correctamente tras la corrección del reporte.
- `pnpm test` → ERP 56 archivos / 407 pruebas; CRM 9 / 43; Landing 1 / 3.
- `pnpm typecheck` → 3/3 paquetes.
- `pnpm lint` → 3/3 paquetes.
- `supabase test db` → 49 archivos / 971 pruebas.
- `git diff --check` → sin errores; solo avisos preexistentes de LF/CRLF.
- Rutas nuevas incluidas en el build: `/accounting`, `/accounting/catalog`, `/reports/[report]`, `/reports/profitability`, `/settings/documents`, `/api/reports/[report]`, `/api/reports/profitability`.
- Regresión de inventario propio: exportación por rol/dealer y lectura privilegiada de `purchase_price`/`purchase_currency` verificada en `operational-reports-route.test.ts`, `operational-reports-inventory.test.ts` y `security_read_rbac_rls.test.sql` (61/61 aserciones en esta prueba enfocada).

## Advertencias no bloqueantes

- Next.js advierte por múltiples lockfiles y raíz inferida del workspace; el build termina correctamente.
- ESLint no detecta el plugin de Next.js; es una advertencia preexistente.
- Los tests muestran warnings de configuración Vite y diagnósticos esperados de XML malformado.

## Reejecución tras gate de cargos — 2026-11-11

- `pnpm test` → ERP 56 archivos / 411 pruebas ejecutadas; CRM 9 / 43 y Landing 1 / 3 reproducidas desde caché de Turbo.
- `pnpm typecheck` y `pnpm lint` → 3/3 paquetes aprobados.
- `sale-fee-policy.test.ts` focal → 7/7.
- `document-download-permissions.test.ts` → 6/6; verifica path ausente y fallo de firma Storage sin registrar descarga exitosa.
- No se reejecutaron build ni pgTAP en esta ronda; los cambios fueron de acción/UI y pruebas, sin migraciones nuevas.

## Reejecución tras artefactos documentales — 2026-11-11

- `pnpm test` → ERP 63 archivos / 434 pruebas; CRM 9 / 43; Landing 1 / 3; todas ejecutadas.
- `pnpm typecheck` y `pnpm lint` → 3/3 paquetes.
- `pnpm build` → 3/3 paquetes tras limpiar `apps/erp/.next`; incluye `/accounting/reports`, `/accounting/reconciliation`, `/api/accounting/reports/export` y `/api/sales/[orderId]/documents/[code]/pdf`.
- `supabase test db` → 56 archivos / 1,073 pruebas.
- `accounting_posting_engine.test.sql` 48/48; `accounting_close_concurrency.test.sql` 15/15; `sale_profitability.test.sql` 16/16; `accounting-reports.test.ts` 3/3; `accounting-report-query.test.ts` 2/2; `profitability-report.test.ts` 3/3; `report-volume.test.ts` 3/3; `sale-document-generation.test.ts` 5/5; `synthetic-documents.test.tsx` 3/3.
- Migraciones nuevas (`sale_document_artifacts`, `sale_fee_legacy_compat`, `accounting_posting_engine`, `accounting_event_triggers`, `accounting_adjustment_events`, `accounting_source_reversals`, `accounting_year_close`, `accounting_posting_locks`, `accounting_cash_sale_events`, `accounting_usd_withholding_events`, `accounting_tax_receivable_side`, `accounting_optional_settlement`) aplicadas solo al stack local. No hubo migración remota.
- Capturas UI en `capturas-ui/`: los 10 reportes, contabilidad, conciliación, expediente incompleto/con documento y contrato bloqueado. La captura detectó y corrigió `vehicles(*)` y la lectura de `vehicle_costs` sin grant.
- Matriz de compatibilidad y secuencia de despliegue: [`task-12-compatibilidad-migracion.md`](./task-12-compatibilidad-migracion.md).

## Git y CI

- Commits: `006b4ad`, `30f38e3`, `ab6963a`, `695ecc0`, `8abff24`, `bb86b8e`, `f4e7874`, `981fdf8`, `82944f0`, `90f9414`, `9e4f6a1`, `e9665b6`, `e2085c4`, `9966af2`, `03c2e36`, `c707635`, `caef02b`, `b7a4d8d`, `db8bcf4`, `19f300d`, `c242b4c`, `70e1c09`, `f5898e9`, `cc24485`, `f0a72f6`, `1a3d3aa`, `ec555dd`, `90b8cd0`, `454517f`, `2be5ef7`, `02c345d`, `70f8dbe`.
- Push: `origin/feature/backlog-autiva-29-32`.
- CI no se ejecutó: el workflow solo corre en PR o push a `develop`/`main`; no se creó PR ni se hizo merge.
- Los archivos fuente de `docs/expedientes/` y las transcripciones no se commitearon para no publicar PII.
- Comentarios técnicos publicados: #29 `6af497ad462afb835682fa26`; #30 `6af4a1ed7a2c5d882fe42bf8`; #31 `6af4a1ee43eeb5f409be02f1`; #32 `6af4a1ee46bf3a8da54a4c01`. No se movieron tarjetas ni se marcaron checks.

## Pendiente para cerrar Task 12

- La matriz técnica por criterio está en `task-12-estado-criterios.md`; falta registrar aprobador/fecha humanos en las filas D/F/C.
- Se publicaron comentarios técnicos en #29, #30, #31, #32 y #18/#19/#20. Mover tarjetas solo con QA/Producto y aprobación D/F/C; no se cambiaron estado ni checks.
- Resolver las decisiones D/F/C pendientes y registrar firmas/evidencia humana.
- Revisión visual de las pantallas nuevas y pruebas con datos autorizados.
- No se hizo commit, push, migración remota ni cambio de estado/checklist de Trello.
