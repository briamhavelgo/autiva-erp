# QA local de flujos del ERP — 2026-12-16

> QA funcional exploratorio sobre una instancia local (`localhost:3002` + Supabase local). No se transmitió nada a DGII ni a ningún servicio remoto; todo el tráfico y las mutaciones fueron locales. No se modificó código de producto; los datos de prueba quedaron en la base demo local.

## Entorno y método

- ERP Next dev en `http://localhost:3002`; Supabase local en `127.0.0.1:54321`.
- Navegador: `playwright-cli` con `--browser=msedge` (el Chromium por defecto no está instalado y falla con "Session closed").
- Datos: dealer `demo`; base reiniciada al estado de seed antes de empezar. Usuarios usados: `gerente@demo.do`, `viewer@demo.do`, `ventas@demo.do`, `finanzas@demo.do`, `taller@demo.do` (contraseña `Demo123!`) y `owner@autiva.io` (se le reseteó la contraseña localmente vía RPC superadmin para poder probar sus rutas, porque el seed no la sobrescribe si el usuario ya existe).
- Evidencia: snapshots de Playwright, saldos/estados consultados en Postgres local, descargas de TXT generadas y valores antes/después de cada mutación.
- **Ruling de preparación:** `pnpm --filter @autiva/erp db:seed-demo -- --reset` falló (ver H-03). Para poder ejecutar el QA se limpió manualmente, solo en la base local, la data operativa del dealer demo y se corrió `db:seed-demo` sin `--reset`. La línea base fue: Caja Principal RD$1,170,000; Caja Taller RD$10,000; Banco Popular RD$5,105,000; Banreservas USD 26,000; 16 vehículos; 11 clientes; 7 órdenes; 5 facturas; 13 transacciones; 5 órdenes de taller; 4 conduces; 21 asientos; 44 documentos; 3 comprobantes 606; 0 solicitudes de pago.

## Resultado general

| Fase | Resultado |
|---|---|
| 1. Smoke de rutas (~76 rutas, 16 módulos) | PASS — todas renderizan sin 500 ni errores de consola (con las aclaraciones abajo) |
| 2. Flujos críticos (8) | 6 completos; factura de gasto bloqueada por H-01; ciclo comercial completado con excepciones documentales (H-02) |
| 3. Roles y permisos | PASS — matriz coherente con `lib/permissions.ts` |

## Fase 1 — Smoke de rutas

Se recorrieron como gerente las ~76 rutas de los 16 módulos del ERP. Todas respondieron 200 y renderizaron su contenido esperado; sin errores de consola salvo un timeout transitorio de compilación en `/customers/[id]/kyc` que no se reprodujo al reintentar.

| Módulo | Rutas probadas | Resultado |
|---|---|---|
| Auth | `/login`, `/unauthorized`, `/suspended` | PASS (`/login` con sesión redirige a `/`) |
| Panel | `/` | PASS |
| Inventario | `/inventory`, `/new`, `/[id]`, `/[id]/edit` | PASS |
| Conduces | `/conduces`, `/[id]` | PASS |
| Compras | `/purchases` | PASS |
| Ventas | `/sales`, `/new`, `/[id]`, `/reservations`, `/referrals`, `/contracts/[orderId]` | PASS |
| Clientes | `/customers`, `/new`, `/[id]`, `/[id]/edit`, `/[id]/kyc` | PASS (KYC reintentado) |
| Facturación | `/facturacion`, `/invoices/[id]` | PASS |
| Finanzas | `/finance`, caja, gastos (`/expenses`, `/new`, `/[id]`), proveedores, CxC, CxP (pago), cargos, documentos, movimientos, solicitudes | PASS |
| Contabilidad | catálogo, diario, mayor, conceptos, períodos, conciliaciones (contable/banco/eventos), caja chica, importaciones, reportes, tipos de costo, configuración | PASS |
| Impuestos | `/impuestos`, 606, 606/new, 607, 608, 609, declaraciones, serie fiscal | PASS |
| Cumplimiento | `/compliance`, `/compliance/ros` | PASS como gerente `/ros` da 404 por diseño (confidencial); PASS 200 con owner |
| Reclamaciones | `/claims`, `/claims/followups` | PASS |
| Taller / Almacén | `/workshop`, `/warehouse` | PASS |
| Reportes | `/reports`, `/sales`, `/profitability` | PASS |
| Admin | `/users`, `/branches`, `/audit`, `/notifications`, `/settings`, `/settings/documents`, editor de plantilla, `/settings/compliance` | Gerente: `/settings*` y `/notifications` → `/unauthorized` por diseño; owner: las 6 rutas 200 PASS |

Notas del smoke:
- `/compliance/ros` exige dueño/administrador u oficial de cumplimiento designado; con gerente devuelve el 404 de "Registro no encontrado" (comportamiento esperado del layout de confidencialidad). Con `owner@autiva.io` carga "Operaciones sospechosas (ROS)".
- Un primer acceso a KYC falló con `ERR_CONNECTION_RESET`/chunk de Next dev durante compilación; el reintento cargó normal y no volvió a ocurrir.

## Fase 2 — Flujos críticos

### 2.1 Clientes, alta rápida y KYC

- Alta de **Cliente QA Dic16** (cédula `001-0000000-9`, correo `qa.cliente1612@example.com`): creado por UI, redirigió a su ficha, clientes **11 → 12**.
- **KYC**: se guardó nacionalidad, país `DO`, ocupación, origen de fondos, propósito y fecha de verificación en listas; la ficha pasó a "Riesgo bajo / Debida diligencia simplificada / Ficha incompleta". Se adjuntó un PDF como "Comprobante de domicilio (recibo de servicio)" (`customer_attachments.kind = address_proof`); tras recargar, la ficha quedó **"Ficha completa"** (ver H-04 sobre el refresco).
- **Alta rápida**: no existe alta rápida de cliente; el patrón (`docs/alta-rapida.md`) cubre proveedor, concepto, financiera, cuenta contable y motivo. Se probó en el flujo 2.4: desde `/finance/expenses/new`, "¿No está en la lista? Crear un proveedor" creó **Proveedor QA Dic16 SRL** (RNC `135900004`), cerró el diálogo, lo dejó seleccionado en el formulario y mostró toast "Proveedor creado". PASS.

### 2.2 Inventario

- **Alta**: `/inventory/new`, modalidad Importación, estado Disponible, VIN `QA1612VIN0000001`, Toyota Corolla QA 2024, color Blanco, precio de lista RD$1,500,000 → creado **STK-2026-0001** (vehículos 16 → 17) y redirigió a su detalle.
- **Edición**: `/inventory/[id]/edit`, color Blanco → Negro QA; cambio persistido en base. PASS.

### 2.3 Ciclo comercial (OV → factura → contrato/conduce)

- `/sales/new`: cliente **Cliente QA Dic16**, vehículo **STK-2026-0001**, tipo de facturación **B02 — Consumo** (autoseleccionado), tipo de venta **Contado**, forma de cobro **Efectivo**, caja **Caja Principal**. Total de la orden RD$1,497,000 (base RD$1,268,644.07 + ITBIS RD$228,355.93 + marbete informativo RD$3,000).
- Se creó **OV-00008** en borrador; el cobro de la cuota inicial quedó registrado por RD$1,497,000 en Caja Principal y la caja subió exactamente de **RD$1,170,000 → RD$2,667,000**. Orden —, reserva, pago y movimiento ligados.
- Se concedió la excepción documental que faltaba (ver H-02 para el detalle y el workaround) y se confirmó la orden ("Orden confirmada", estado `confirmed`).
- **Factura**: `Emitir factura NCF (B02)` emitió **INV-00008 / NCF B0200000005**, status `emitted`, total RD$1,497,000; la orden pasó a **Facturada** (`invoiced`) y el vehículo a **vendido** (`sold`). Facturas 5 → 6; transacciones 13 → 14; asientos 21 → 22. `/facturacion` lista INV-00008.
- **Contrato**: `/contracts/[orderId]` de la orden renderiza "Contrato de compraventa" con datos del dealer.
- **Conduce (2.8)**: desde el panel de la orden facturada, `Crear conduce de entrega` generó **CD-2026-0013** (tipo `delivery`, toast "Conduce CD-2026-0013 creado"); `/conduces/[id]` muestra el detalle con vehículo, VIN, marca/modelo y estado. PASS.
- No se registró la entrega del vehículo en el panel "Entrega del vehículo" (la autoriza el administrador; queda fuera de este alcance).

### 2.4 Finanzas

- **Factura de gasto bloqueada (H-01, bloqueante)**: no se pudo guardar ninguna factura desde `/finance/expenses/new`. El formulario envía la cuenta de gasto correctamente (verificado capturando `formdata` del submit y `new FormData(form)`), pero la acción responde siempre "Elige la cuenta de gasto". Causa: `z.string().uuid()` (Zod) rechaza el UUID de la única cuenta de gasto activa/imputable del seed (`d0000000-0000-0000-0001-000000005101`); probado con `z.string().uuid().safeParse(...) → false "Invalid UUID"`.
- **Pago a proveedor con retenciones**: en `/finance` pestaña "Por pagar", sobre **Pintura PO-00003** (Taller y Pintura Oriental SRL, pendiente RD$44,840), se registró pago parcial en efectivo caja Caja Principal: monto RD$10,000 + ITBIS retenido RD$500 + ISR retenido RD$250 (tipo 09 · Otra retención), vinculado a la factura 606 B0200000456.
  - La fila quedó: **Aplicado RD$10,750 · Pendiente RD$34,090 · Pago parcial**.
  - Caja Principal **RD$2,667,000 → RD$2,657,000** (delta exacto -RD$10,000); asientos 22 → 23.
- **Cobro de cuota CxC**: en pestaña "Por cobrar", fila de **OV-00005** con pendiente RD$250,000 (financiamiento directo del dealer), cuota 1 de **RD$20,833.33** en efectivo a Caja Principal, nota "Cobro QA cuota 1 en efectivo".
  - La fila quedó: **Pagado RD$20,833 · Pendiente RD$229,167 · Vencida**; cuota 1 marcada `paid`; 1 pago y 1 asiento nuevo.
  - Caja Principal **RD$2,657,000 → RD$2,677,833.33** (delta exacto +RD$20,833.33).
- **Arqueo**: "Cerrar y arquear" Caja Principal con efectivo contado RD$2,677,833.33 = esperado → toast **"Caja cerrada sin diferencia"**, estado Cerrada. Se reabrió desde "Abrir" → "Abrir caja": toast "Caja abierta", saldo inicial RD$2,677,833.33, abierta.
- **Alta rápida de proveedor**: PASS (descrita en 2.1).
- Nota técnica: el pago con retenciones queda reflejado en UI y en el TXT 606; la columna `payments.itbis_retained` de esa fila quedó en 0 (las retenciones se registran en el evento fiscal correspondiente). No se observó impacto funcional.

### 2.5 Contabilidad

- **Asiento manual**: en `/accounting` (sección "Asientos", formulario de nueva entrada) se creó el **asiento 508** del 2026-12-16 "Asiento manual QA Dic16", débito `1101 · Caja General` RD$100.00 / crédito `1102 · Bancos DOP` RD$100.00 (diferencia RD$0). Se guardó como borrador y luego "Contabilizar" → toast **"Asiento contabilizado"**, estado `posted`. `/accounting/journal` muestra el asiento y líneas verificadas en base.
- **Conciliación bancaria**: en `/accounting/bank-reconciliation` se importó un extracto CSV CSV mínimo generado para QA (`fecha,descripcion,referencia,debito,credito`; línea 2026-12-11 "Ana Lucía Martínez Transferencia" crédito RD$350,000) para Banco Popular · Operaciones. La importación quedó listada como **Importada** (1 línea; importaciones 1 → 2; líneas 4 → 5).
  - **Emparejamiento manual**: se seleccionó la línea pendiente de RD$350,000 y el movimiento sin conciliar "2026-12-11 · Ana Lucía Martínez" RD$350,000; el resumen mostró Líneas RD$350,000 · Movimientos RD$350,000 · Diferencia RD$0 y "Conciliar selección" los emparejó. Pendientes: líneas 2 → 1, movimientos 2 → 1.
  - **Nota de método:** el CSV `conciliacion-banco-popular-operaciones-2026-12.csv` que estaba en `.playwright-cli` es un export del reporte de conciliación (columna "Sección"), no un extracto importable con el formato que pide el importador (`fecha, descripcion, referencia, debito, credito`); por eso se usó el CSV mínimo generado en temporal. No se cerró la conciliación mensual ni se usó "Descartar"/"Registrar cargo".

### 2.6 Impuestos

- **607**: vista previa del período `202612` y descarga local de **`DGII_F_607_131500005_202612.TXT`** (5 registros, 741 bytes, encabezado `607|131500005|202612|5`). Incluye la factura nueva: `00100000009|2|B0200000005|…|1268644.07|228355.93|…|1497000.00`. Quedó "Prevalidación: Pendiente · OFV: No presentado".
- **606**: vista previa y descarga local de **`DGII_F_606_131500005_202612.TXT`** (1 registro del período: `B0200000456`, RD$38,000, ITBIS RD$6,840). El archivo incluye las retenciones del pago del 2.4: ITBIS retenido 500.00 e ISR tipo 09 por 250.00. Quedó "Prevalidación: Pendiente · OFV: No presentado".
- **Registrar compra por `/impuestos/606/new`**: PASS. Se registró el comprobante **B0100000997** de Repuestos del Caribe SRL, bienes RD$1,000 + ITBIS RD$180, fecha 2026-12-16; redirigió a `/impuestos/606` y el comprobante quedó en base. El total de comprobantes 606 pasó de 3 → 4. (La vía que falla es solo la factura de gasto de Finanzas, H-01.)
- **Serie fiscal** (`/impuestos/serie-fiscal`): B01 siguiente `B0100000002`, B02 siguiente `B0200000006` (coherente con el NCF emitido), B14 `B1400000001`, B15 `B1500000001`; todas vigentes, sin rango autorizado configurado en el seed ("Sin rango"). Ninguna transmisión a DGII.

### 2.7 Taller

- Se creó **RO-00006** para A-0007 · Hyundai Elantra 2020 (VIN `KMHD84LF2JU345678`), descripción "Revisión QA Dic16: cambio de aceite y frenos", estado inicial **Recibida** (órdenes de taller 5 → 6).
- Se avanzó por la UI **Recibida → En curso → Lista → Entregada**, cada transición con toast **"Estado actualizado"**; estado final en base `delivered`. PASS.

### 2.8 Conduces

- Cubierto en 2.3: **CD-2026-0013** generado desde la orden OV-00008 facturada; `/conduces/[id]` lo muestra correctamente (entrega, abierto, sin firma, datos de vehículo y VIN). PASS.

## Fase 3 — Roles y permisos (spot-check)

| Ruta | viewer | ventas | finanzas | taller (service) | owner |
|---|---|---|---|---|---|
| `/finance` | 200 solo lectura (sin acciones de escritura) | `/unauthorized` | 200 | `/unauthorized` | (no probado) |
| `/sales` | 200 solo lectura, sin botones de escritura | 200 | `/unauthorized` | `/unauthorized` | — |
| `/sales/new` | — | 200 | `/unauthorized` | — | — |
| `/customers/new` | — | 200 | 200 | — | — |
| `/accounting` | 200 solo lectura (sin botones) | `/unauthorized` | 200 | `/unauthorized` | — |
| `/impuestos` | — | `/unauthorized` | 200 | — | — |
| `/workshop` | 200 sin formularios de mecánico/partida/estado | `/unauthorized` | `/unauthorized` | 200 con "Nueva orden" y "Aplicar" | — |
| `/inventory/new` | — | — | — | `/unauthorized` | — |
| `/settings` | `/unauthorized` | — | — | — | 200 |
| `/notifications` | — | — | — | — | 200 |
| `/settings/documents` + editor | — | — | — | — | 200 |
| `/settings/compliance` | — | — | — | — | 200 |
| `/compliance/ros` | — | — | — | — | 200 ("Operaciones sospechosas (ROS)") |

- Viewer: todas las pantallas revisadas renderizan listas sin acciones de escritura (finanzas, ventas, contabilidad, taller, inventario, clientes). `/settings` redirige a `/unauthorized`.
- Ventas: puede abrir `/sales/new` y `/customers/new`; finanzas, contabilidad, impuestos y taller redirigen a `/unauthorized`.
- Finanzas: ve finanzas, contabilidad e impuestos; ventas y taller redirigen a `/unauthorized`. (La lectura de `/accounting` para finanzas es coherente con `canViewModule(role, "finance")` en la página de contabilidad.)
- Taller: solo taller con acciones; el resto de módulos probados redirige a `/unauthorized`.
- Owner: carga las rutas administrativas y de cumplimiento que el gerente no ve. `notifications` mostró, entre otras, la novedad "Factura B0200000005 emitida" generada por la factura del ciclo comercial.

## Hallazgos

| ID | Severidad | Área | Hallazgo | Evidencia / pasos |
|---|---|---|---|---|
| H-01 | **Bloqueante (demo)** | Finanzas / Facturas de gasto | `/finance/expenses/new` no puede guardar ninguna factura con la cuenta de gasto sembrada: la acción responde "Elige la cuenta de gasto" aunque el seleccionador tenga la cuenta 5101 elegida. `FormData` sí incluye `expense_account_id`, pero `z.string().uuid()` (Zod) rechaza el UUID determinístico del seed `d0000000-0000-0000-0001-000000005101` (no cumple bits de versión/variante RFC 4122). Es la única cuenta de gasto activa/imputable del seed. | 1) `/finance/expenses/new` → seleccionar Proveedor QA Dic16 SRL, cuenta "5101 · Costo de Venta de Vehículos", NCF `B0100000998`, fecha 2026-12-16, PDF soporte, servicios 50,000, ITBIS 9,000 → Guardar → alerta "Elige la cuenta de gasto". 2) Captura del evento `formdata` muestra `expense_account_id` = uuid; `tsx -e "z.string().uuid().safeParse('d0000000-0000-0000-0001-000000005101')"` → `false "Invalid UUID"`. 3) `/impuestos/606/new` sin cuenta de gasto guarda correctamente (B0100000997). Sugerencia: validar UUID con formato laxo o almacenar UUID v4 en seed; y mensaje de error distinto si el UUID no pasa la validación de versión. |
| H-02 | **Mayor** | Ventas / Expediente documental | El checklist documental asigna las excepciones de la política a todos los ítems: tras "Autorizar excepción" para "Formulario conozca su cliente" (etapa antes de confirmar), la misma "Excepción vigente para Antes de confirmar la venta" se muestra debajo de los 4 documentos (incluidos Contrato, Cuadre y Conduce, de otras etapas) y el formulario "Autorizar excepción" desaparece para los requisitos restantes (incluido Cuadre). El servidor sigue rechazando la facturación por `cuadre_operacion` faltante y la UI no ofrece cómo resolverlo. | 1) OV-00008 → textarea "Motivo de excepción para antes de confirmar la venta" + "Autorizar excepción". 2) `sale_document_exceptions` tiene 1 fila (before_confirm/conozca_cliente), pero la UI repite la excepción en los 4 docs y ya no muestra más formularios de excepción. 3) `Emitir factura NCF (B02)` → toast "Faltan documentos obligatorios para avanzar la etapa (before_invoice): cuadre_operacion, evidencia_comprobante_deposito". Workaround de QA: se concedió `cuadre_operacion` por RPC `grant_sale_document_exception` con service_role (misma operación que haría la UI server action), y se adjuntó/aceptó la evidencia de depósito por la UI; luego la factura se emitió. Revisar cómo se agrupan las excepciones por `document_code`/`stage` en el checklist y la condición que oculta el formulario. |
| H-03 | **Mayor (tooling QA)** | Script de seed demo | `pnpm --filter @autiva/erp db:seed-demo -- --reset` no es re-ejecutable sobre una base ya usada (con actividad contable/documental): falla en `reset invoices: Un asiento contabilizado no se puede editar` (al borrar facturas, la FK `journal_entries.invoice_id ON DELETE SET NULL` dispara el trigger de inmutabilidad de asientos), y al continuar manualmente falla en `reset documents: Un documento de venta no se puede eliminar` (el trigger `guard_sale_document_deletion` no exime a service_role). Tras limpiar a mano las tablas contables y operativas, el seed sin `--reset` volvió a fallar en `emit_invoice_transaction: Faltan documentos obligatorios… conozca_cliente` porque las plantillas globales de la corrida anterior siguen activas y los placeholders del seed no son copias firmadas; hubo que borrar también las plantillas globales para dejarlo equivalente a base limpia. | Salida de `pnpm --filter @autiva/erp db:seed-demo -- --reset` y de la limpieza en transacción local documentada en la conversación. Consecuencia: en local el reset "oficial" no completa sin intervención manual; conviene que el script borre tablas contables/outbox, documentos y plantillas globales o use un mecanismo que desactive los triggers de inmutabilidad solo para esas tablas. |
| H-04 | Menor | Clientes / KYC | Tras adjuntar el documento de sustento (Tipo "Comprobante de domicilio (recibo de servicio)") en la ficha KYC, el panel muestra el archivo pero el estado de la ficha sigue diciendo "Ficha incompleta" y "Falta Documento que sustente los datos…" hasta recargar la página manualmente. | Cliente QA Dic16: subir PDF con `#customer-attachment-file` → "Adjuntar documento" guarda `customer_attachments.kind=address_proof`, pero el texto de estado no cambia; `location.reload()` → "Ficha completa". El panel de adjuntos no llama a `router.refresh()`/revalidation tras subir. |
| H-05 | Menor | Finanzas / Factura de gasto (UX validación) | Cuando la factura de gasto falla una validación, el formulario pierde selecciones y montos controlados: el selector de proveedor vuelve a "Elige el proveedor", la cuenta queda vacía y los montos de servicios/ITBIS vuelven a 0; solo conserva algunos inputs no controlados (nombre, RNC, NCF). Reaparece el patrón QA-01 de octubre en este formulario. | En el intento de guardar (H-01), tras la respuesta "Elige la cuenta de gasto", `combos[0]` pasó de "Proveedor QA Dic16 SRL" a "Elige el proveedor" y `amount_services` de 50000 a 0. |
| — | Nota de método | Reconciliación bancaria | El archivo `conciliacion-banco-popular-operaciones-2026-12.csv` en `.playwright-cli` es un export del reporte (formato "Sección"), no un extracto importable; el importador espera `fecha,descripcion,referencia,debito,credito`. Se usó un CSV mínimo generado en temporal para probar la importación y el emparejamiento. | Ver 2.5. |

## Estado final de la base demo local (después del QA)

- Clientes 12 (+1); vehículos 17 (+1: STK-2026-0001); órdenes de venta 8 (+1: OV-00008); facturas 6 (+1: INV-00008/B0200000005); comprobantes 606 4 (+1: B0100000997); órdenes de taller 6 (+1: RO-00006 `delivered`); conduces 5 (+1: CD-2026-0013); asientos 26; transacciones 16; importaciones de extracto 2 (+1); líneas de extracto 5 (+1).
- Saldos: Caja Principal **RD$2,677,833.33** (abierta, saldo inicial de la sesión RD$2,677,833.33 tras el arqueo); Caja Taller RD$10,000; Banco Popular RD$5,105,000; Banreservas USD 26,000.
- Documentos de evidencia: PDFs de los TXT enlazados en sus expedientes locales; archivos temporales de QA: `qa-607-2026-12.txt`, `qa-606-2026-12.txt`, `extracto-qa-2026-12.csv` (carpeta temporal del entorno, no del repo).

## Pendiente / no cubierto

- Corregir H-01 y H-02 (requieren cambio de código; este QA no modificó producto).
- Cierre mensual de conciliación bancaria, "Descartar" línea y "Registrar cargo" desde el extracto; registrar entrega del vehículo (autorización de administrador); anulaciones de factura/notas de crédito; solicitudes de pago/anticipos; reclamaciones; almacén; pruebas de RLS directas contra API (solo se verificó la UI por rol).
- Ninguna prueba de esta instancia transmite a DGII ni sustituye la prevalidación/aceptación oficial; los TXT se generaron y descargaron localmente con prevalidación pendiente y OFV "No presentado".
- Reporte generado sin commit; el archivo del reporte queda en `docs/qa-erp-local-20261216.md` para revisión.

## Corrección posterior — rama `bugfix/erp-hallazgos-qa-20261216`

| Hallazgo | Estado | Detalle |
|---|---|---|
| H-01 | Corregido y verificado E2E | La acción de factura de gasto valida la forma del UUID sin exigir versión/variante RFC (`lib/loose-uuid.ts`); la cuenta 5101 del seed guarda correctamente. Probado en vivo: B0100000997 (50,000 + ITBIS 9,000) y B0100000994 (1,000 + ITBIS 180) creados desde `/finance/expenses/new`, con CxP generada. Queda anotado un H-01 latente fuera de alcance: `accounting/settings/actions.ts` (cuenta de resultado del cierre anual) aún usa `z.string().uuid()`. |
| H-02 | Corregido y verificado E2E | `toItems` filtra las excepciones por documento. OV-00009: la excepción de Conozca su Cliente solo aparece bajo ese documento, tras confirmar siguen disponibles los formularios de Contrato y Cuadre (2), se conceden por UI, se adjunta/acepta la evidencia de depósito y se emite INV-00009 / NCF B0200000006 sin usar RPC. Cubierto por `tests/sale-document-checklist.test.ts`. |
| H-03 | Pendiente (PR aparte) | Script `db:seed-demo -- --reset` en base usada; queda fuera de esta corrección. |
| H-04 | No reproducible / retirado | La ficha KYC ya llamaba `router.refresh()` en el panel y `revalidatePath('/customers/[id]/kyc')` en la acción. En dos clientes nuevos el estado pasó a "Ficha completa" en 2-3 s sin recargar (en el primer reintento faltaban Dirección/Teléfono, no era el refresco). La observación original no se reprodujo; sin cambio de código. |
| H-05 | Corregido y verificado E2E | El formulario de gasto se envía con `onSubmit` + `startTransition` (patrón de `delivery-panel.tsx`), no con `<form action>`. Tras un error de validación conserva proveedor, cuenta, fecha, NCF y montos, y el reenvío corregido guarda. Cubierto por `tests/form-submit.test.ts`. |
