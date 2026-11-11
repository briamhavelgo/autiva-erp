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

- `pnpm test` → ERP 59 archivos / 422 pruebas; CRM 9 / 43; Landing 1 / 3; todas ejecutadas.
- `pnpm typecheck` y `pnpm lint` → 3/3 paquetes.
- `pnpm build` → 3/3 paquetes, incluida la ruta `/api/sales/[orderId]/documents/[code]/pdf`.
- `supabase test db` → 51 archivos / 990 pruebas.
- `sale-document-generation.test.ts` 5/5; `sale-fee-presentation.test.ts` 3/3; `synthetic-documents.test.tsx` 3/3; `sale_document_artifacts.test.sql` 13/13; `sale_fee_legacy_compat.test.sql` 6/6.
- Migraciones `20261111153959_sale_document_artifacts.sql` y `20261111162020_sale_fee_legacy_compat.sql` aplicadas solo al stack local. No hubo migración remota.
- Matriz de compatibilidad y secuencia de despliegue: [`task-12-compatibilidad-migracion.md`](./task-12-compatibilidad-migracion.md).

## Git y CI

- Commits: `006b4ad` (esquema), `30f38e3` (ERP), `ab6963a` (evidencia).
- Push: `origin/feature/backlog-autiva-29-32`.
- CI no se ejecutó: el workflow solo corre en PR o push a `develop`/`main`; no se creó PR ni se hizo merge.
- Los archivos fuente de `docs/expedientes/` y las transcripciones no se commitearon para no publicar PII.

## Pendiente para cerrar Task 12

- Completar la matriz de evidencia por cada criterio de #29/#30/#31/#32 con aprobador y fecha.
- Publicar comentarios de evidencia en Trello y mover tarjetas solo con QA/Producto y aprobación D/F/C. Se publicó solo un comentario técnico en #29; no se cambiaron estado ni checks.
- Resolver las decisiones D/F/C pendientes y registrar firmas/evidencia humana.
- Revisión visual de las pantallas nuevas y pruebas con datos autorizados.
- No se hizo commit, push, migración remota ni cambio de estado/checklist de Trello.
