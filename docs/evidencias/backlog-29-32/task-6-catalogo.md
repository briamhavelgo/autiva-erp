# Task 6 — Evidencia de catálogo contable importable

**Fecha:** 2026-11-10  
**Estado:** clasificación jerárquica e importación validada implementadas; el catálogo real y su aprobación C-03 siguen pendientes.  
**Alcance:** columnas de nivel/categoría/grupo, importación CSV estilo Citrus y RPC atómica; no se copiaron cuentas reales ni se creó catálogo por defecto.

## Implementación

- `supabase/migrations/20261110204729_accounting_catalog_import.sql`:
  - `accounting_accounts.level`, `category` (`control`/`auxiliar`) y `group_key` (`asset`/`liability`/`equity`/`income`/`expense`/`order`).
  - Backfill de nivel/categoría desde la jerarquía existente y grupo desde `type`.
  - Trigger para altas manuales que completa la clasificación.
  - RPC `import_accounting_accounts(p_dealer_id, p_rows)` security definer, service_role-only, atómica y sin borrar cuentas: valida identificador/nombre/grupo/nivel/tipo/categoría, padre del mismo dealer, nivel coherente, duplicados y ciclos.
  - Cuentas de orden usan `type='asset'` como valor técnico y `group_key='order'` como clasificación real.
- `apps/erp/src/lib/accounting-catalog-import.ts`: parser CSV puro con encabezados en cualquier orden, BOM/CRLF, comillas escapadas y validación de jerarquía.
- `apps/erp/src/app/(dashboard)/accounting/catalog/page.tsx` y acciones en `settings/accounting/`: carga CSV bajo permiso `finance`, errores por línea, auditoría y catálogo actual. La ruta quedó fuera del layout de `settings` para que manager/finance puedan abrirla.
- `packages/database/src/database.types.ts`: columnas y RPC.

## Pruebas y resultados

- `supabase/tests/accounting_catalog_import.test.sql` → 38/38.
- `apps/erp/tests/accounting-catalog-import.test.ts` → 9/9.
- `supabase test db` completo → 47 archivos, 858 pruebas.
- Regresiones de contabilidad/concurrencia ejecutadas por el agente: 58 + 51 pruebas PASS.
- Un typecheck global quedó pendiente por cambios concurrentes en reportes; se repite al integrar.

## Límites

- No se copió el catálogo de El Tanque Motors ni se aprobó un catálogo Autiva; C-03 sigue pendiente.
- CSV UTF-8 separado por comas, máximo 2 MB y 5,000 cuentas; no soporta punto y coma ni Windows-1252.
- Cambiar `parent_id` fuera de la RPC no recalcula el nivel; no hay flujo de edición de cuentas que lo haga.
- La categoría de una cuenta manual se deriva de `is_postable`; una cuenta con hijos debería revisarse como control.
- No se ejecutó `next build` ni se revisó visualmente.
- No se modificó Trello, no hubo commit/push.
