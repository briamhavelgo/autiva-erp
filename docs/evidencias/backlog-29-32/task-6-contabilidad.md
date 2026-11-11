# Task 6 — Evidencia del núcleo contable

**Fecha:** 2026-11-10  
**Estado:** mecánica de diario, períodos, inmutabilidad y RPCs implementada y verificada; catálogo/reglas de negocio siguen bloqueados por C.  
**Alcance:** cuentas jerárquicas, períodos sin solapamiento, asientos balanceados e inmutables y reverso único. No se definieron cuentas por defecto, reglas de negocio ni asientos automáticos.

## Cambios implementados

- `supabase/migrations/20261110171813_accounting_core.sql`:
  - `accounting_accounts` jerárquicas con FK compuesta por dealer, unicidad de código y trigger de ciclos.
  - `accounting_periods` con trigger de solapamiento (bloqueo asesor por dealer) y protección de períodos cerrados.
  - `journal_entries` / `journal_lines` con importes `numeric(18,2)`, base y tasa histórica, referencias de origen, unicidad por origen y reverso único.
  - Triggers que impiden editar/borrar asientos contabilizados, mutar o agregar líneas a asientos no borrador.
  - RPCs `create_journal_entry`, `post_journal_entry` y `reverse_journal_entry`; el dealer/actor se valida contra la sesión para usuarios autenticados y las RPCs solo las ejecutan roles de finanzas o `service_role`.
  - RLS de lectura por dealer; DML directo revocado a `authenticated`/`anon`.
- `apps/erp/src/app/(dashboard)/accounting/`: página, cliente y acciones con `withPermission("finance")` para cuentas, períodos, borradores, contabilización y reverso. El cliente permite DOP y USD con tasa explícita; no crea cuentas ni reglas automáticas.
- `apps/erp/src/components/sidebar.tsx`: enlace Contabilidad con el módulo `finance` existente.
- `packages/database/src/database.types.ts`: tablas, enum y RPCs contables.

## Pruebas y resultados

- RED: `accounting_core.test.sql` falló porque las tablas no existían; después fallaron 2 expectativas propias (Infinity por overflow `22003` y FK cross-dealer enmascarada por un check de base), corregidas en el fixture.
- `supabase/tests/accounting_core.test.sql` → 30/30: balance 100/100, descuadre 100/99.99, negativos/NaN/Infinity/cero, cuenta inactiva, padre con hijos, cuenta ajena, ciclo, período solapado/cerrado, inmutabilidad de asiento/líneas, origen duplicado, reverso único y rol ajeno.
- `apps/erp/tests/accounting-actions.test.ts` → 8/8: validaciones de cuenta/período, USD sin tasa, asiento balanceado con base 6050, contabilización y motivo de reverso.
- `supabase test db` → 46 archivos, 820 pruebas aprobadas (incluye cierre/reapertura de períodos de Task 9).
- Verificación runtime del embed PostgREST `journal_lines → accounting_accounts!journal_lines_account_fkey` contra el stack local con datos sintéticos: devolvió código, nombre e importes; los datos de prueba se retiraron después.
- `pnpm --filter @autiva/erp typecheck` y `pnpm --filter @autiva/erp lint` → aprobados.

## Límites y pendientes

- No se definió catálogo, naturaleza de cuentas por operación, momento de reconocimiento, reglas de negocio, apertura ni cierre: dependen de C. La UI queda vacía hasta que finanzas cree cuentas y períodos.
- No se automatizó una prueba de dos sesiones; la unicidad por origen y los bloqueos de fila/asesor son la protección de concurrencia, pero falta la prueba explícita de dos conexiones.
- No hay RPC/UI de cierre o reapertura de períodos (Task 9), ni asientos automáticos de factura/cobro (Task 7).
- No se modificó Trello, no hubo commit/push y la migración solo se aplicó al stack local.

