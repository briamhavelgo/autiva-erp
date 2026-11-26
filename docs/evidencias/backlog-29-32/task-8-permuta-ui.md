# Task 8 — Formulario y panel de permuta en la venta

**Fecha:** 2026-11-11  
**Estado:** formulario y panel implementados y probados en local; la permuta queda registrada y bloquea la cancelación. No se habilitó contabilización, reventa ni aplicación del valor.

## Implementación

- `apps/erp/src/app/(dashboard)/sales/[id]/trade-in-panel.tsx`: formulario con vehículo recibido, titular, comprobante del expediente, valor, moneda y fecha; bloquea el alta si no hay documentos, vehículos, titulares o permiso.
- `apps/erp/src/app/(dashboard)/sales/[id]/page.tsx`: consulta la permuta y las opciones del dealer, muestra el panel y pasa `hasTradeIn`.
- `apps/erp/src/app/(dashboard)/sales/[id]/order-actions.tsx`: oculta “Cancelar” y “Emitir factura” cuando existe permuta; muestra ambos bloqueos.
- `supabase/migrations/20261111203712_sale_trade_in_invoice_guard.sql`: impide facturar una venta con permuta y registrar una permuta después de facturar.
- `apps/erp/src/app/(dashboard)/sales/[id]/trade-in-actions.ts`: la fecha de recepción se normaliza a mediodía de República Dominicana (UTC-4) antes de llamar al RPC.
- `supabase/migrations/20261111202839_sale_trade_ins_read.sql`: lectura same-dealer para usuarios autenticados; INSERT/UPDATE directo siguen revocados.

## Caso QA

| Dato | Valor |
|---|---|
| Orden | `QA-TRADE-20261111` (`a7100000-0000-4000-8000-000000000204`) |
| Vehículo vendido | `QA1TRADESOLD0001` |
| Vehículo recibido | `QA1TRADERECV0001` (`a7100000-0000-4000-8000-000000000202`) |
| Titular | `Titular QA Permuta` |
| Comprobante | `Comprobante de compra sintético` |
| Valor | 150,000.00 DOP |
| Recepción | 2026-11-11 |
| Registro | `52700729-d9fd-4d8e-bb63-d0c6a58b970e` |

## Evidencia

- Formulario: [`capturas-ui/permuta-formulario-qa.png`](./capturas-ui/permuta-formulario-qa.png).
- Permuta registrada y cancelación bloqueada: [`capturas-ui/permuta-registrada-qa.png`](./capturas-ui/permuta-registrada-qa.png).
- Bloqueos de emisión y cancelación: [`capturas-ui/permuta-bloqueos-qa.png`](./capturas-ui/permuta-bloqueos-qa.png).
- Auditoría en `audit_logs`: `action=create`, `entity=sale_trade_in`, entidad y dealer del registro, actor de la sesión y referencias de venta/vehículo/documento.
- La orden permaneció en estado `confirmed`; no se emitió factura ni se contabilizó la permuta.

## Comprobaciones

- `pnpm --filter @autiva/erp test -- tests/sale-trade-in-actions.test.ts` → **3/3**.
- `supabase test db tests/sale_trade_ins.test.sql` → **26/26**, incluidos aislamiento same-dealer, venta cancelada, vehículo vendido como propia permuta, lectura autenticada, DML directo revocado, factura con permuta y permuta después de facturar.
- `pnpm --filter @autiva/erp typecheck` y `lint` → PASS.
- La migración se aplicó **solo al stack local** (`supabase migration up`); no se ejecutó SQL ni migración remota.

## Límites y pendientes

- La cancelación real sigue bloqueada por diseño: faltan decisiones de Producto/Operaciones y contadoras sobre devolución de la unidad, documento de devolución, estado de adquisición/reventa y ajuste de inicial/saldos.
- La emisión de factura también queda bloqueada mientras el valor de la permuta no se aplique a la venta.
- No se implementó la reventa de la unidad recibida ni la aplicación contable del valor; el vínculo existe, pero no se declara conciliado el asiento de permuta.
- El formulario y la configuración son provisionales; no hay activación productiva. El residuo sintético queda documentado en este archivo.
- La captura no sustituye QA, aceptación de Producto ni aprobación contable.
