# Task 7/8 — Evidencia de reglas puras de posting

**Fecha:** 2026-11-10  
**Estado:** reglas puras por rol y persistencia borrador del mapeo evento→rol→cuenta implementadas; cuentas reales, integración con eventos y activación siguen pendientes de C.

## Implementación

`apps/erp/src/lib/accounting-posting.ts`:

- Roles de cuenta estables (`inventory`, `accounts_payable`, `cash`, `bank`, `accounts_receivable`, `sales_revenue`, `tax_payable`, `tax_receivable`, `cost_of_sales`, `consignment_payable`, `commission_income`, `commission_expense`, `commission_payable`, `withholding_payable`, `interest_income`).
- `postingKey({dealerId, sourceType, sourceId, role})` devuelve una clave estable y rechaza componentes vacíos o con `:`.
- `buildPosting(event, amounts)` arma líneas por rol para venta crédito/contado, costo, compra, pago con retención, cobro, consignación, comisión, interés, transferencia, nota de crédito, reverso y ajuste.
- `validatePosting(lines)` rechaza asientos vacíos, roles duplicados, línea sin un único lado positivo, importes negativos/cero/NaN/Infinity, desbalance y desbalance base.
- Aritmética en centavos con `BigInt`, sin punto flotante.

## Persistencia borrador

`supabase/migrations/20261110213538_accounting_posting_rules.sql`:

- Tabla `accounting_posting_rules` (`dealer_id`, `event_type`, `role`, `account_id`, autor/fechas), única por `(dealer_id, event_type, role)`, con FK compuesta same-dealer a `accounting_accounts` y checks que replican las listas de `accounting-posting.ts`.
- Nace vacía: no crea cuentas, reglas ni activación por defecto.
- RPC `save_accounting_posting_rules(p_dealer_id, p_rows)` atómica: valida permiso de finanzas, dealer, evento/rol, cuenta existente/activa/imputable, duplicados y payload; hace upsert sin borrar filas ausentes.
- RLS de lectura por dealer/superadmin; sin DML directo para `authenticated`.
- Tipos manuales en `packages/database/src/database.types.ts`; sin UI ni Server Action todavía.

## Resultado

- `apps/erp/tests/accounting-posting.test.ts` → 31/31.
- `supabase/tests/accounting_posting_rules.test.sql` → 42/42.
- `pnpm --filter @autiva/erp typecheck` y `lint` → aprobados por el agente.
- No se tocaron migraciones remotas, Trello ni commit/push.

## Límites

- `baseAmount` repite el importe: no hay conversión FX ni moneda base aprobada (C-04).
- La transferencia solo modela caja→banco; falta una dimensión de cuenta para banco→banco.
- Un rol aparece una sola vez por asiento; no se representan dos cuentas del mismo rol.
- La nota de crédito no reversa costo/inventario; el reverso solo aplica a eventos estándar.
- La persistencia es solo un mapeo borrador evento→rol→cuenta: no hay UI, activación, contabilización automática, períodos ni idempotencia de asientos en DB. La contabilización productiva sigue bloqueada por C-01–C-14.
- Las listas SQL de `event_type`/`role` deben mantenerse sincronizadas a mano con `accounting-posting.ts`; los tipos `reversal`/`adjustment` no se persisten en esta tabla.
- `service_role` puede invocar la RPC para cualquier dealer válido; la autorización de aplicación queda en el caller.
