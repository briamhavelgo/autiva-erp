# Task 3 — Evidencia de coherencia de venta y cargos

**Fecha:** 2026-11-11  
**Estado:** controles técnicos parciales implementados y verificados. Nuevas ventas usan cargos informativos por defecto; el servidor bloquea adicionales e incluidos sin su evidencia habilitante. La matriz fiscal completa por origen y la autorización financiera siguen pendientes; no activar ni desplegar la política; #32 no se cierra.  
**Alcance:** el servidor deriva las tasas del vehículo, el vehículo no admite dos órdenes activas y una orden no puede pasar a facturada/entregada sin factura persistida ni cancelarse después de emitida.

## Cambios implementados

- `apps/erp/src/app/(dashboard)/sales/actions.ts` calcula las tasas desde los datos persistidos del vehículo; no confía en importes enviados por el formulario. Los modos omitidos son `informational`; `additional` se rechaza antes de consultar/persistir la orden y `included` se rechaza sin soporte de compra/precio pactado.
- `apps/erp/src/app/(dashboard)/sales/new/order-form.tsx` elimina los campos ocultos de tasas y los selectores de modo; muestra los importes como informativos y explica el gate financiero.
- `supabase/migrations/20261110163850_sale_order_vehicle_integrity.sql` añade un trigger aditivo:
  - serializa los intentos activos por vehículo con `select ... for update`;
  - rechaza una segunda orden activa para el mismo vehículo;
  - rechaza iniciar una orden sobre un vehículo vendido;
  - exige una factura persistida antes de `invoiced`/`delivered`, incluso sin vehículo;
  - impide cancelar por cambio de estado una orden ya facturada/entregada;
  - conserva factura y NCF históricos; no borra ni reinterpreta filas existentes.

## Matriz fiscal investigada

- [`task-3-matriz-fiscal.md`](./task-3-matriz-fiscal.md) registra la Norma 06-12 (CO₂ adicional al 17% de primera placa, tasas 0/1/2/3%, 3% si no hay referencia), la Norma 03-25 (traspaso/endoso/permuta) y los puntos que siguen requiriendo contador/asesor fiscal. No es una regla activa.

## Pruebas y resultados

- `apps/erp/tests/sale-fee-policy.test.ts` → 7/7 en la ejecución focal actual: recálculo servidor frente a importes manipulados, modo informativo por defecto y explícito, rechazo de adicional e incluido antes del RPC, moneda no permitida, tasa ausente e inicial sin fuente de cobro.
- `supabase/tests/sale_fee_policy.test.sql` (16 pruebas): duplicado activo por vehículo, vehículo vendido, factura antes de estado facturado/entregado, cancelación posterior a emisión y orden sin vehículo.
- Fixtures actualizados para seguir la secuencia válida factura → `invoiced` → `sold` → `delivered` en `service_customer_sales_history.test.sql` y `dgii_608_609_rls.test.sql`.
- `supabase test db` → 39 archivos, 686 pruebas aprobadas.
- Reejecución 2026-11-11 16:59 (UTC-4): `pnpm test` → ERP 65 archivos / 442 pruebas; CRM 9 / 43 y Landing 1 / 3; `pnpm typecheck` y `pnpm lint` → 3/3 paquetes; `pnpm build` → 3/3; `supabase test db` → 57 archivos / 1,099 pruebas PASS, incluidas ventas, financiación, 607 y e-CF.
- Presentación separada: `sale-fee-presentation.test.ts` 3/3. La orden, el contrato y la factura muestran los conceptos `informational`/`included` fuera del total cobrable; los legacy pendientes se muestran aparte. No se generan líneas fiscales ni XML por esos conceptos.
- Compatibilidad legacy: `20261111162020_sale_fee_legacy_compat.sql` añade `classification_status` y `legacy_source`, preserva los importes históricos como `mode = legacy` y `pending_classification`, y rechaza `legacy` en las RPC de ventas nuevas. `sale_fee_legacy_compat.test.sql` → 6/6.
- Evidencia sintética: [`task-3-capturas-sinteticas.md`](./task-3-capturas-sinteticas.md) y [`task-3-reconciliacion.md`](./task-3-reconciliacion.md); PDF 920,000, local 900,000 y recepción, todos con “BORRADOR DE PRUEBA”.

## Modos persistidos y congelados (D1)

- `supabase/migrations/20261110180538_sale_order_fee_modes.sql`: `sale_order_fees` guarda concepto, importe/moneda, modo (`included`/`informational`/`additional`), importe base, tasa, versión técnica y orden. Las RPC `create_sale_order_with_initial_payment[_from_lead_with_quote]_and_fees` crean la orden y sus cargos en la misma transacción, y recalculan los campos cobrables solo desde las líneas `additional`.
- Los cargos quedan inmutables al existir factura o al pasar la orden a `invoiced`/`delivered`; `invoices.fee_breakdown` congela el desglose completo al insertar la factura.
- La acción aplica el mismo resultado calculado en servidor al total y a `sale_order_fees`; no se envían modos desde la UI. El único modo operativo desde el formulario es informativo. La orden, el contrato y la factura separan los conceptos no cobrables; la ruta fiscal/e-CF con documentos reales sigue pendiente y no se transmitió nada.
- Verificación histórica: `sale_order_fees.test.sql` 13/13; `dgii-tax.test.ts` 12/12; `supabase test db` 46 archivos / 820 pruebas. Verificación actual de la acción: `sale-fee-policy.test.ts` 7/7 y suite ERP 59/422.

## Compatibilidad legacy

- La migración `20261111162020_sale_fee_legacy_compat.sql` no reinterpreta cargos: copia el importe ya persistido en `placa_amount`, `marbete_amount` y `co2_amount` a `sale_order_fees` con `mode = 'legacy'`, `policy_version = 'legacy-manual-v1'` y `classification_status = 'pending_classification'`.
- La copia se ejecuta una sola vez y omite conceptos que ya tengan fila; no recalcula totales ni modifica facturas emitidas.
- Las RPC de creación de ventas rechazan `legacy`; solo el backfill histórico puede producir ese modo.
- La UI muestra los legacy como “Legacy pendiente”, sin sumarlos al total cobrable ni ocultarlos.

## Límites y pendientes

- La prueba de concurrencia existente (`concurrency_guards.test.sql` 51/51) cubre dos conexiones sobre el mismo vehículo y el mismo origen contable; no se añadió una prueba nueva de reversión.
- Sí se persisten modos y versión técnica por cargo (`sale_order_fees`) y se congela su desglose al insertar la factura (`invoices.fee_breakdown`), según la migración `20261110180538_sale_order_fee_modes.sql`. Esto no constituye una política aprobada por origen: aún faltan soporte/motivo y autorización de Finanzas para cargos adicionales, y no hay una matriz productiva activada. La presentación separada en orden/contrato/factura ya está implementada; la prueba fiscal/e-CF con documentos reales sigue pendiente y no se transmitió nada.
- Gate implementado el 2026-11-11 por autorización explícita del usuario: toda nueva venta bloquea `additional` hasta autorización de Finanzas; `included` también queda bloqueado hasta registrar soporte/precio pactado. La UI muestra todo como informativo y la acción aplica ese default incluso si el cliente omite campos. No se reescriben ventas históricas.
- Sigue pendiente aplicar defaults diferenciados por origen en una política aprobada: importado `informational`, local sin automatismo y compra a dealer `included` solo con soporte/precio pactado. También siguen pendientes motivo/auditoría de excepciones y aprobación fiscal/e-CF; la ruta no es desplegable como política productiva.
- Las migraciones previas de integridad/modos/documentos se aplicaron solo al stack local (`supabase migration up`). No se creó ni aplicó una migración para este gate; no hubo migración remota ni cambio de estado/checklist Trello. El comentario técnico previo a #29 no implica aceptación. Sin commit ni push.
- El reset de `seed-demo` en este stack quedó bloqueado por `lead_activities`, que revoca `DELETE` incluso a `service_role`; es una limitación previa del entorno local y no se relajó la inmutabilidad. La secuencia de emisión/entrega del seed está cubierta por las pruebas pgTAP.

## Borradores versionados por dealer — 2026-11-13

- `supabase/migrations/20261113155205_dealer_sale_fee_policy_drafts.sql` agrega versiones tenant-scoped, con RLS de lectura para owner/admin del dealer y creación mediante RPC `service_role` que vuelve a comprobar el actor. La versión se asigna bajo lock del dealer; la tabla solo admite `draft` y no concede escritura directa.
- Configuración permite guardar versiones con fechas propuestas y registra auditoría. F-01/F-02 se almacenan como propuesta sin efecto, con revisión profesional pendiente y mapeo por concepto/origen incompleto. No hay acción de activación y el flujo de ventas no lee esta tabla.
- Verificación focal: `pnpm --filter @autiva/erp test -- tests/sale-fee-policy-draft.test.ts tests/sale-fee-policy.test.ts` → 2 archivos / 10 pruebas; `pnpm --filter @autiva/erp typecheck` y `pnpm --filter @autiva/erp lint` pasan. `supabase test db` → 61 archivos / 1,168 pruebas PASS, incluido el pgTAP de borradores (17). Migración aplicada solo al stack local.
- No se aplicó migración remota, no se modificó Trello y #32 permanece abierto hasta completar el mapeo y obtener aprobación fiscal-contable profesional.

