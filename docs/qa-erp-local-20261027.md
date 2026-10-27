# Revisión QA local del ERP — 2026-10-27

## Entorno y límites

- Rama: `feature/brechas-y-preparacion-operativa-del-erp`, worktree dedicado.
- Aplicación: servidor Next.js del worktree en `127.0.0.1:3003`.
- Datos: instancia Supabase temporal y desechable (API `127.0.0.1:55321`, Postgres `127.0.0.1:55322`) con usuarios demo manager y viewer según el recorrido. No se conectó a producción ni al Supabase local habitual.
- Se recorrieron vistas de solo lectura y se hicieron escrituras de prueba dentro de esa instancia aislada.

## Recorrido de lectura

Las páginas `/inventory`, `/purchases`, `/sales`, `/finance`, `/workshop`, `/claims` y `/ncf` respondieron y renderizaron sus listas/estados. También se abrió un detalle de CxC y se comprobó que muestra cuotas e historial de cobros. En Finanzas, la cuenta de ventas financiadas aparece separada de la otra cuenta asociada a la misma orden, de acuerdo con el flujo de financiamiento dividido.

En el alta de reclamación se verificó que seleccionar un cliente muestra sus órdenes de venta; al seleccionar una orden, el formulario vincula el vehículo de esa orden y lo deja bloqueado para edición. No se guardó una reclamación porque faltan por acordar con negocio la cobertura, vigencia y documentación de garantía.

Los reportes `/ncf/606`, `/ncf/607`, `/ncf/608`, `/ncf/609` y `/ncf/declaraciones` cargaron con el dealer demo. Se revisaron período, resumen e historial. El 608 explica las condiciones de anulación y el 609 muestra pagos extranjeros pendientes y deshabilita la emisión B17 al no existir un rango aprobado. No se generaron TXT ni se transmitió información a DGII.

## Corrección encontrada

Al seleccionar el cliente, el componente Radix `Select` cambiaba de no controlado a controlado porque recibía `undefined` antes de la selección y una cadena después. Se cambió a un valor controlado desde el primer render. La repetición del recorrido en una pestaña nueva no produjo warnings ni errores de consola.

## Recorridos mutantes en la instancia temporal

### Cobro de inicial de venta

- `OV-00010`, vehículo A-0006/Nissan: se creó con inicial de RD$100,000 en efectivo en Caja Principal. La orden, reserva, pago y movimiento de ingreso quedaron ligados; la caja subió de RD$1,170,000 a RD$1,270,000.
- Se canceló la orden desde la UI: el pago y movimiento quedaron anulados, el vehículo volvió a disponible y la caja regresó exactamente a RD$1,170,000.
- `OV-00011`, vehículo A-0009/Kia: se creó con inicial de RD$50,000 por transferencia a Banco Popular · Operaciones. Pago y movimiento quedaron ligados a la cuenta; el saldo subió de RD$5,105,000 a RD$5,155,000.
- Se canceló desde la UI: pago y movimiento anulados, vehículo disponible y saldo bancario restaurado a RD$5,105,000.
- Ninguna de estas órdenes se facturó. Un tercer recorrido seleccionó “Contado” antes del vehículo y verificó que la inicial se completara al total; no se envió esa orden.

### Taller

La orden `RO-00006` se avanzó por `Recibida → En curso → Lista → Entregada`; cada cambio se reflejó en la vista. Los registros pertenecen exclusivamente a la base desechable de QA.

### CxC, CxP, retenciones, caja y permisos de viewer

- Como gerente, se cobró la primera cuota de `OV-00005` por RD$20,833.33 en efectivo desde Caja Principal. El historial muestra método, actor y nota; el saldo de CxC quedó en RD$229,166.67.
- Se pagaron RD$10,000 a `Pintura PO-00003` en efectivo con RD$500 de ITBIS retenido y RD$250 de ISR retenido. La cuenta refleja RD$10,750 aplicados y RD$34,090 pendientes. En el 606 se ven las retenciones; no se generó TXT ni se envió información a DGII.
- Caja Principal pasó de RD$1,170,000 a RD$1,180,833.33 por esos dos movimientos. Se hizo el arqueo con el mismo monto y la diferencia fue RD$0.
- La cuenta viewer podía consultar CxP, pero mostraba RD$10,000 aplicados porque no podía leer el evento fiscal con retenciones. Se preservó esa política y se añadió `get_payable_settlement_totals()`, sin argumentos y limitado al dealer de la sesión, que devuelve únicamente el total por CxP para roles con lectura de Finanzas. Tras la corrección la UI muestra RD$10,750 y no ofrece acciones de pago; el viewer continúa sin leer eventos fiscales.

## Pendiente para cerrar el plan

La prueba temporal demuestra el cobro y reverso de la inicial, un cobro de cuota, un pago parcial con retenciones, arqueo exacto de caja y lectura agregada de viewer, además de transiciones básicas del taller; no cubre un ciclo íntegro inventario → compra → venta → factura → contrato → entrega ni conciliación bancaria/de auxiliares. Los reportes fiscales se revisaron visualmente, pero sus cifras no se conciliaron contra cada transacción ni pasaron prevalidación oficial. Para cerrar QA faltan recorridos adicionales de compras y pagos/retenciones, auditoría de permisos/aislamiento más amplia, requisitos de garantía acordados con negocio, aceptación DGII/TesteCF y restauración de un backup con objetos. Ninguna prueba de esta instancia sustituye la aceptación fiscal externa.

## Verificación de código

- `pnpm --filter @autiva/erp typecheck`: PASS.
- `pnpm --filter @autiva/erp lint`: PASS, 12 warnings preexistentes (uso de `<img>` y un import sin uso en `workshop/actions.ts`).
- `pnpm --filter @autiva/erp exec vitest run tests/sale-financing.test.ts tests/ecf-adjustment-transmission.test.ts tests/ecf.test.ts tests/ecf-annulment-core.test.ts`: PASS, 34/34.
- `supabase/tests/sale_order_initial_payment.test.sql` ejecutada en la base temporal: PASS, 10/10 aserciones.
- `supabase/tests/payable_settlement_totals.test.sql` ejecutada en la base temporal: PASS, 10/10 aserciones sobre agregación, retenciones activas/anuladas, tenant y roles; `supabase/tests/function_privileges.test.sql`: PASS, 17/17.
- Suite completa `supabase test db` en la base temporal: PASS, 25 archivos y 366 pruebas.
- UI de Finanzas como `viewer@demo.do`: CxP refleja RD$10,750 aplicados; los botones de escritura no aparecen y la lectura directa de eventos fiscales sigue vacía por RLS.
- `bash -n scripts/backup-fiscal.sh scripts/restore-fiscal-backup.sh` con Git Bash: PASS.
- `pnpm --filter @autiva/erp build`: PASS; Next avisó porque hay lockfiles tanto en el repo principal como en el worktree, y porque el plugin ESLint no está detectado en su configuración.
