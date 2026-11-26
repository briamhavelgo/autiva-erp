# Task 3 — Reconciliación rojo/verde

**Fecha:** 2026-11-11  
**Estado:** mecánica y pruebas técnicas demostradas; matriz fiscal aprobada y #32 siguen abiertos.

| Criterio | Comando / escenario | Resultado | Evidencia |
|---|---|---|---|
| Total manipulado por el cliente | `pnpm --filter @autiva/erp test -- tests/sale-fee-policy.test.ts` | 7/7; el servidor recalcula y rechaza modos no habilitados antes del RPC | `task-3-cargos.md` |
| Moneda/tasa inválida | `sale-fee-policy.test.ts`, `vehicle-fee-policy.test.ts` | 13/13 del helper; rechazo sin tasa positiva | `task-3-cargos.md` |
| Compra local sin cargos automáticos | `sale-fee-presentation.test.ts`, `sale-fee-policy.test.ts` | 3/3 y 7/7; el default es informativo y no suma | `task-3-capturas-sinteticas.md` |
| Modos `informational` / `included` | `sale-fee-presentation.test.ts`, `vehicle-fee-policy.test.ts` | 3/3 y 13/13; no suman al total | `task-3-capturas-sinteticas.md` |
| Reintentos y concurrencia | `concurrency_guards.test.sql` | 51/51; dos conexiones mismo vehículo/origen | `task-6-concurrencia.md` |
| Permisos / dealer ajeno | `document-download-permissions.test.ts`; pgTAP de documentos | 6/6 y rechazo cross-dealer | `task-4-documentos.md` |
| Cotización aceptada consistente | `lead-quote-handoff.test.ts` | 7/7 | `task-3-cargos.md` |
| Legacy sin reinterpretación | `sale_fee_legacy_compat.test.sql` | 6/6; importe preservado y `pending_classification` | `task-3-cargos.md` |
| Casos 900,000 + 20,000 y local 900,000 | `synthetic-documents.test.tsx` | 3/3; PDF y cuadre con leyenda de borrador; PNG renderizados e inspeccionados | `task-3-capturas-sinteticas.md` |
| e-CF / XML fiscal | — | No ejecutado; bloqueado por matriz fiscal y autorización de transmisión | `task-3-matriz-fiscal.md` |
| Cierre #32 | — | Abierto; requiere matriz fiscal aprobada | `task-3-matriz-fiscal.md` |

## Comandos de la última ejecución

- `pnpm --filter @autiva/erp test -- tests/sale-fee-policy.test.ts tests/sale-fee-presentation.test.ts tests/synthetic-documents.test.tsx`
- `supabase test db tests/sale_fee_legacy_compat.test.sql`
- `pnpm typecheck`, `pnpm lint`
