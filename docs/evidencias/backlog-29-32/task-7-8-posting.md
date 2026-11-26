# Task 7/8 — Evidencia de reglas puras de posting

**Fecha:** 2026-11-10  
**Estado:** reglas puras, persistencia borrador, motor idempotente, outbox durable y triggers de integración implementados y probados en sintético; activación productiva y cuentas reales siguen pendientes de C.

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

## Motor y outbox

`supabase/migrations/20261111164350_accounting_posting_engine.sql`:

- `accounting_posting_rules.side` (`debit`/`credit`) con derivación automática por evento/rol.
- `accounting_event_outbox` durable: evento, origen, fecha, importes, moneda/tasa, estado `pending`/`processed`/`failed`, intentos y último error.
- `post_accounting_event` arma líneas desde las reglas, exige período abierto, cuentas activas/imputables, balance y una sola entrada por `(dealer, source_type, source_id)`.
- `enqueue_accounting_event` es idempotente por evento/origen; `process_accounting_event` registra el fallo sin perderlo; `retry_accounting_event` lo reencola.

`supabase/migrations/20261111165000_accounting_event_triggers.sql` encola y procesa:

- factura (ingreso/CxC/ITBIS);
- costo histórico propio desde `sale_profitability` (sin inventario para consignación);
- cobro de CxC o pago a proveedor desde `payments`;
- compra desde `supplier_tax_documents` (omite compras ya ligadas a purchase order para no duplicar);
- pago/retenciones desde `supplier_tax_document_payments`;
- comisión devengada/pagada;
- transferencia por evento directo;
- notas E33/E34 aceptadas desde `ecf_adjustments`.

La UI `/accounting` permite guardar reglas borrador y reintentar eventos fallidos. No activa cuentas ni políticas productivas.

## Resultado

- `apps/erp/tests/accounting-posting.test.ts` → 31/31.
- `supabase/tests/accounting_posting_rules.test.sql` → 42/42.
- `supabase/tests/accounting_posting_engine.test.sql` → 48/48: factura crédito/contado (caja y transferencia), costo, cobro parcial/total con ITBIS retenido, pago inicial financiado, USD con tasa histórica y sin tasa (fallo visible), compra, compra con purchase order sin duplicar, pago con retención, comisión devengada/pagada sin duplicar gasto, transferencia sin ingreso/gasto, nota de crédito E34, consignación sin costo, reverso por anulación, retry, cross-dealer y evento fallido/recuperación.
- `pnpm typecheck`, `pnpm lint` y `pnpm build` → 3/3; suite ERP 64/439 y pgTAP 56/1,073.
- Migraciones nuevas: `20261111180000_accounting_usd_withholding_events.sql`, `20261111180100_accounting_tax_receivable_side.sql` y `20261111181000_accounting_optional_settlement.sql`, aplicadas solo al stack local.

## Límites

- `baseAmount` repite el importe: no hay conversión FX ni moneda base aprobada (C-04).
- La transferencia solo modela caja→banco; falta una dimensión de cuenta para banco→banco.
- Un rol aparece una sola vez por asiento; no se representan dos cuentas del mismo rol.
- La nota de crédito no reversa costo/inventario; el reverso solo aplica a eventos estándar.
- La UI y el motor existen, pero no hay cuentas, reglas ni período productivos configurados. La contabilización productiva sigue bloqueada por C-01–C-14.
- El motor usa una cuenta por rol; no representa dos cuentas del mismo rol ni banco→banco. La transferencia directa usa roles `bank`/`cash`.
- Las notas E33/E34 se contabilizan como evento separado; no reversan costo/inventario.
- La permuta no se contabiliza: falta el vínculo operativo venta↔unidad recibida↔comprobante. Dependencia formal en [`task-8-permuta-dependency.md`](./task-8-permuta-dependency.md), coordinada con #9/#13/#15.
- Los pagos/anulaciones voided no generan reverso automático todavía.
- Las listas SQL de `event_type`/`role` deben mantenerse sincronizadas a mano con `accounting-posting.ts`; los tipos `reversal`/`adjustment` no se persisten en esta tabla.
- `service_role` puede invocar las RPC para cualquier dealer válido; la autorización de aplicación queda en el caller.
