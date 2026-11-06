# Revisión QA local del ERP — 2026-10-27

> Evidencia de una instancia de QA aislada en octubre de 2026. No acredita el estado actual de producción, aceptación DGII/TesteCF ni restauración de backups.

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

## Continuación del recorrido — 2026-10-27 (tarde)

Entorno: Supabase local (`54321/54322`, sin `db reset`) con las migraciones del worktree aplicadas por `supabase migration up`, seed demo y ERP en `127.0.0.1:3003`. Los datos de esta sección son de la base local de desarrollo; no se envió nada a DGII.

### Ciclo comercial completo

`OV-00008` se creó desde la UI para Pedro Antonio Jiménez con el vehículo A-0006 (Nissan Sentra 2019), venta financiada:

| Concepto | Valor |
|---|---|
| Precio público (con ITBIS) | RD$985,000.00 |
| Precio del vehículo | RD$925,180.00 |
| Primera placa / marbete / CO2 | RD$55,080.00 / RD$1,500.00 / RD$3,240.00 |
| Subtotal / ITBIS de la orden | RD$843,870.85 / RD$141,129.15 |
| Inicial | RD$100,000.00 en efectivo, Caja Principal |
| Banco | RD$585,000.00 a 36 meses @ 12% |
| Dealer | RD$300,000.00 a 24 meses @ 0% |
| Vendedor | Violeta Ventas |

Comprobaciones:

- La creación dejó orden, reserva, `payments`, movimiento `income` y saldo de Caja Principal en RD$1,270,000 (antes RD$1,170,000), en una sola operación.
- La factura `INV-00008` / `B0200000005` guarda líneas separadas: vehículo por RD$784,050.85 + ITBIS RD$141,129.15, placa, marbete y CO2 exentos. Total RD$985,000.
- Se crearon dos CxC: banco RD$585,000 + interés RD$114,493.32 (36 cuotas) y dealer RD$300,000 (24 cuotas), 60 amortizaciones en total.
- Comisión de Violeta Ventas: 2% de RD$925,180 = RD$18,503.60, estado `pending`.
- PDF de factura y contrato respondieron `200 application/pdf` (4,351 y 5,031 bytes).
- `Registrar entrega` dejó la orden `delivered` con fecha 2026-10-27 y el vehículo `sold`; A-0006 ya no aparece en el selector de vehículos de una orden nueva.
- Un intento de anular `INV-00008` después de registrar un cobro fue bloqueado con "La venta tiene cobros registrados; emite una nota de crédito en vez de anular"; la factura siguió `emitted` y sin fecha de anulación.

### Cobro de cuota

- Se cobró la primera cuota del CxC bancario por RD$19,430 en efectivo a Caja Principal. El historial muestra método, nota y actor; el pendiente quedó en RD$680,063.32.
- La cuota 1 es de RD$19,430.37; el cobro manual de RD$19,430 dejó RD$0.37 pendientes. La tabla de cuotas ahora muestra centavos y el diálogo usa el saldo exacto por defecto (QA-09).
- Un intento de cobrar RD$20,000 fue bloqueado por el máximo del formulario; un intento de RD$10,000 + RD$10,000 de ITBIS retenido fue rechazado por el servidor ("Receipt exceeds the pending installment balance") sin crear pago. El formulario conservó monto, ITBIS, caja y nota tras el error (QA-01 corregido).

### Conciliación fiscal 606/607/608/609 e IT-1/IR-17

Se generaron vistas previas y se descargaron los cuatro TXT con `expected_sha256`, quedando archivados en `tax-documents` y en sus tablas de expediente. La descarga se registró en `audit_logs` como `export_606/607/608/609`.

| Reporte | Registros | Cifras | Hash SHA-256 (inicio) |
|---|---|---|---|
| 606 | 1 | total RD$38,000.00 · ITBIS RD$6,840.00 | `75b57d3c…` |
| 607 | 6 | facturado RD$7,084,898.30 · ITBIS RD$1,275,281.69 · otros impuestos RD$577,912.00 · total RD$8,938,091.99 | `cd636747…` |
| 608 | 1 | anulada `B0200000004`, motivo 2 | `4e19ab37…` |
| 609 | 1 | RD$45,375.00 · ISR RD$2,268.75 | `49c11684…` |

Contraste contra SQL: la suma de líneas "Vehículo" de las 6 facturas emitidas coincide con el monto facturado del 607; la suma de líneas exentas coincide con otros impuestos; el total y el ITBIS coinciden al centavo. El 606 coincide con el único comprobante de octubre; el 608 con la factura anulada; el 609 con el pago extranjero. IT-1 muestra ITBIS ventas RD$1,275,282, compras RD$6,840, llevado al costo RD$6,840, retenido por terceros RD$500 y estimado a pagar RD$1,274,782; IR-17 muestra ISR retenido RD$2,269 (tipo 3, 1 pago). Los cuatro archivos existen en el bucket privado.

Observación contable: `invoices.subtotal` incluye las tasas (RD$843,870.85) mientras la línea del vehículo guarda la base sin ITBIS (RD$784,050.85). El 607 usa las líneas, así que el TXT es correcto; conviene que el contador confirme si el campo `subtotal` debe excluir tasas.

### Compras, caja y permisos

- Se creó A-0101 desde `/inventory/new` como compra a dealer (Autos del Este, NCF B0100000999, factura RD$800,000). Se generó `PO-00005` con el vehículo enlazado, `vehicle_costs` con compra RD$758,500 + placa RD$38,000 + marbete RD$1,500 + CO2 RD$2,000 y el evento de trazabilidad `acquisition` del 2026-10-20. El PO quedó `placed` pese a que el vehículo ya estaba en inventario; se corrigió para que una compra a dealer nazca `received` (QA-07).
- A-0101 se vendió de contado por transferencia: `OV-00009` → `INV-00009` / `B0200000006` por RD$1,291,500, comisión de RD$25,000 y entrega; el vehículo quedó `sold`. Se creó A-0102 como segunda compra a dealer; su `PO-00006` nació `received` con `received_at`, confirmando la corrección.
- Caja: se creó y anuló un egreso de RD$500 (saldo restaurado), se transfirieron RD$10,000 de Banco Popular a Caja Principal (dos movimientos, saldos 6,386,500 y 1,299,430) y se cerró Caja Principal con esperado RD$1,299,430, contado RD$1,299,000 y diferencia -RD$430; el arqueo quedó registrado y la caja se reabrió.
- Permisos: el viewer no ve acciones de escritura en Finanzas ni Inventario; en Taller veía los formularios de mecánico, partida y estado, aunque el servidor los rechazaba. Se ocultaron por fila con `canEditModule` (QA-08). `/settings` redirige al panel para viewer; `/users` queda en solo lectura.
- `FormDialog` ahora cierra al guardar con éxito y conserva los valores si la acción falla; se probó con un movimiento de RD$1 y con el cobro rechazado.

### Taller

- Se corrigió el formulario de partidas: ahora acepta cantidad, tipo (mano de obra, repuesto, general) y recalcula `labor_cost`, `parts_cost` y `total` de la orden después de insertar. En `RO-00005` una partida de 3 × RD$1,000 quedó como repuesto por RD$3,000 y el total subió a RD$18,800 (4,500 mano de obra + 14,300 repuestos); `vehicle_costs` del A-0012 coincide (QA-03/QA-04).
- Se creó `RO-00006` para A-0007 con diagnóstico, se asignó a Miguel Mecánico, se agregaron 2 × RD$2,500 de mano de obra y 1 × RD$3,000 de repuesto, y se cerró como `Entregada`; total RD$8,000 y `vehicle_costs` del vehículo RD$8,000.
- No existe checklist estructurado de inspección de entrada ni facturación de servicios externos en el módulo; la especificación M05 los menciona y la matriz los registra como brecha P1.

### Alertas por SMTP local

- `GET /api/cron/notifications` con `CRON_SECRET` respondió `{ date: "2026-10-27", period: "202609", dealers: 1, alerts: 4, emails: 1, skipped: 0 }`.
- Mailpit recibió un correo para `owner@autiva.io` con asunto `Concesionario Demo: 50 novedad(es) en Autiva`; 53 notificaciones en total, 50 marcadas con `email_sent_at` (límite del resumen).
- El cuerpo no contiene cédulas, RNC, teléfonos, correos ni valores con forma de secreto. Sí incluye nombres de clientes y leads y enlaces internos con UUID (ver QA-06).
- No se forzó el fallo SMTP: el camino deja las notificaciones pendientes si `sendMail` falla y está cubierto por pruebas unitarias, pero no se demostró con Mailpit detenido.

### Defectos y correcciones

| ID | Prioridad | Área | Hallazgo | Resolución y evidencia |
|---|---|---|---|---|
| QA-01 | P2 | Ventas/Finanzas | Los formularios perdían selecciones al fallar una validación | Corregido: cliente, vehículo y fecha límite controlados; los selects ignoran valores vacíos; `FormDialog` envía con `startTransition` y conserva los campos. Verificado con el error "Selecciona cómo se cobrará la cuota inicial" y con el rechazo de un cobro. |
| QA-02 | P2 | Ventas | La tasa de cambio se exigía solo al enviar | Corregido: la etiqueta muestra `*` y el campo es `required` cuando el vehículo tiene CIF, la venta es USD o hay monedas distintas; se añadió la pista "Requerida". Verificado con la validación nativa. |
| QA-03 | P1 | Taller | Cantidad fija 1 y tipo `general` | Corregido: la partida captura cantidad y tipo (mano de obra, repuesto, general). Verificado: 3 × RD$1,000 quedó como repuesto por RD$3,000. |
| QA-04 | P1 | Taller | `repair_orders.total` no se recalculaba | Corregido: tras insertar la partida se recalculan `labor_cost`, `parts_cost` y `total`. Verificado: RO-00005 RD$18,800 y RO-00006 RD$8,000, iguales a `vehicle_costs`. |
| QA-05 | P2 | Inventario | Margen +100% cuando faltan costos o tasa | Mitigado: se oculta el badge de margen y se muestra un aviso cuando el costo total es 0. El seed demo sigue sin `vehicle_costs`/tasa para A-0006, A-0007 y A-0008. |
| QA-06 | P2 | Alertas | El correo del owner incluye nombres de clientes/leads | Aceptado y documentado: el resumen va solo al correo del owner y no contiene cédula, RNC, teléfono, correo ni secretos; los nombres se consideran contexto operativo. Si la política exige redacción, queda pendiente. |
| QA-07 | P2 | Compras | Una compra a dealer creaba el PO en `placed` con el vehículo ya en inventario | Corregido: `syncVehiclePurchaseOrder` usa `received` + `received_at` para `dealer_purchase`. Verificado con PO-00006 y con la edición de A-0101 (PO-00005). |
| QA-08 | P2 | Permisos | El viewer veía los formularios de escritura del taller | Corregido: las columnas de mecánico, partida y estado usan `canEditModule`. Verificado con `viewer@demo.do`: solo muestra "—". |
| QA-09 | P3 | CxC | La tabla de cuotas redondeaba y ocultaba centavos pendientes | Corregido: el detalle usa `fmtMoneyDecimal`; ahora se ve RD$19,430.37 de cuota y RD$0.37 pendiente. |
| QA-10 | P2 | UX | Los modales quedaban abiertos tras guardar | Corregido: `FormDialog` controla `open` y cierra al recibir éxito. Verificado con un movimiento de RD$1 (luego anulado). |

Los defectos P1/P2 con cambio de código quedaron corregidos y verificados en local. QA-05 queda mitigado en la UI y QA-06 es una decisión documentada sujeta a la política de privacidad del negocio.

Verificación final: `pnpm --filter @autiva/erp typecheck` PASS; `lint` PASS con 0 errores y 12 warnings preexistentes; Vitest 37 archivos / 219 pruebas PASS; `pnpm --filter @autiva/erp build` PASS; `supabase test db` PASS (25 archivos, 366 pruebas). No se envió nada a DGII ni se ejecutó una restauración.
