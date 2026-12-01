# Manual de uso DGII / e-CF — ERP Autiva

Guía operativa del módulo fiscal del ERP (`apps/erp`): comprobantes electrónicos
(e-CF), notas E33/E34, comprobantes B17 de pagos al exterior, reportes DGII
606/607/608/609, declaraciones IT-1/IR-17, constancias de retención y recuperación
ante fallos. Las secciones de operación describen el comportamiento implementado; los criterios normativos deben contrastarse con la documentación vigente de DGII y el asesor fiscal del dealer.

## 1. Panorama: qué emite el ERP

El ERP emite dos familias de comprobantes fiscales:

| Familia | Tipos | Cuándo se usa |
|---|---|---|
| Tradicionales (impresos) | `B01` Factura de Crédito Fiscal, `B02` Factura de Consumo, `B14` Comprobante de Regímenes Especiales, `B15` Comprobante Gubernamental (`lib/fiscal-document.ts`) | Mientras el dealer **no** está obligado a e-CF y tiene `ecf_enabled = false` |
| Electrónicos (e-CF) | `E31` (crédito fiscal, equivalente a B01), `E32` (consumo, equivalente a B02), `E33` **Nota de Débito**, `E34` **Nota de Crédito** (`lib/ecf-lifecycle.ts`, `lib/ecf-transmission.ts`) | Dealer con facturación electrónica habilitada en `/settings` |

- El e-NCF electrónico se compone como `E` + tipo + 10 dígitos (p. ej. `E31000000000123`);
  los tipos `E*` viven en el campo `invoices.ncf`, fuera del enum `ncf_type` (que
  conserva el tipo B mapeado para la contabilidad).
- Cada dealer usa **su propio certificado DigiFirma (`.p12`)**; Autiva no tiene
  certificado global.
- **Corte obligatorio por clasificación**: `dealers.ecf_mandatory_at` guarda la
  fecha desde la que el dealer debe emitir solo e-CF (Grandes Locales/Medianos
  desde el 1-nov-2026, Pequeños/Micro/No clasificados desde el 15-nov-2026 — Ley
  32-23, Reglamento 587-24). El trigger `enforce_ecf_mandatory_cutover` (migraciones
  `20261016182137` y `20261016185742`) **bloquea cualquier factura con NCF serie B**
  cuya fecha efectiva (fecha de emisión o fecha local RD, la mayor) sea igual o
  posterior a esa fecha, salvo que exista una **contingencia DGII vigente y
  documentada**. El bloqueo está en dos capas: `emitInvoiceAction` (mensaje claro
  en la UI) y el trigger de base de datos (doble seguro).
- Las ventas emitidas como e-CF (`E*`) **no se reportan en el 607**: la DGII ya
  las recibió en línea (`lib/dgii-607.ts` las omite y las lista como `excluded_ecf`).

## 2. Configuración inicial (`/settings`)

### 2.1 Certificado e-CF (`EcfForm`)

1. Sube el archivo `.p12` de DigiFirma (máximo 1 MB) y su passphrase.
2. El sistema valida la lectura, la clave privada y la vigencia: un certificado
   **vencido se rechaza** con la fecha de vencimiento.
3. Guarda el `.p12` y la passphrase **cifrados** (AES-256-GCM, server-side nunca
   se exponen al cliente) y muestra subject/issuer/serial en `ecf_cert_meta`.
4. Marca el interruptor **"habilitar facturación electrónica"** (`dealers.ecf_enabled`).
   No se puede habilitar sin un certificado guardado.

Entorno DGII controlado por la variable `ECF_ENV` del servidor: `test` (default,
TesteCF), `cert` o `prod`. Ningún cambio de UI lo altera; cambiar de entorno es
una operación de infraestructura.

### 2.2 Política e-CF (`EcfPolicyForm`, sección "Rangos autorizados y entrada en obligatoriedad")

- **Fecha de obligatoriedad** (`ecf_mandatory_at`): desde esa fecha se bloquea la
  emisión B (ver §1). Déjala vacía solo si tu clasificación aún no te obliga.
- **Rangos autorizados E31–E34**: para cada tipo registra inicio, final
  (enteros entre 1 y 9,999,999,999), **vencimiento de la autorización** (obligatorio
  para guardar) y el checkbox "Permitir emitir comprobantes de este tipo".
  - El panel muestra el estado (Habilitado/Deshabilitado) y el **último e-NCF
    asignado** (`E31000000000005`).
  - **No se puede rebobinar**: el trigger `prevent_fiscal_sequence_rewind` impide
    bajar el contador de una secuencia; los números ya usados no se repiten.
  - Validaciones (`validateEcfSequence`): rango inválido, **agotado** ("solicita un
    nuevo rango autorizado antes de emitir") o **vencido** ("la fecha de
    vencimiento debe ser válida y no haber vencido") impiden habilitar el tipo.
  - La reserva de cada e-NCF es atómica (`next_encf` con `FOR UPDATE`) y también
    falla si el rango quedó agotado o venció entre la apertura del formulario y el
    guardado.
- **Contingencias autorizadas** (solo para emitir B tras la fecha de obligatoriedad):
  - Campos: referencia DGII/OFV (1–120 caracteres), motivo (5–1,000), vigencia
    `desde`/`hasta` y **PDF real de la autorización** (máx. 10 MB, se valida la
    firma `%PDF-`); se archiva en el bucket privado `tax-documents` en
    `<dealer_id>/ecf-contingencies/<uuid>.pdf`.
  - La evidencia se verifica **en base de datos** antes de cada emisión B: sin PDF
    real en el bucket, la contingencia no cuenta.
  - Una contingencia registrada es **inmutable** (solo puede revocarse, una única
    vez, con actor registrado y auditado). La revocación deja de permitir B
    desde su fecha.

## 3. Emisión y transmisión de e-CF

Flujo al emitir una factura con `ecf_enabled` (`emitInvoiceAction` → RPC
`emit_invoice_transaction` → `lib/ecf-transmission.ts`):

1. Se reserva atómicamente el e-NCF del rango correspondiente (`E31` si la orden
   es B01, `E32` si es B02) y se crea la transmisión en estado `pending`.
2. `transmitEcfInvoice` construye el XML, lo **firma** con el `.p12` del dealer,
   extrae el **código de seguridad de 6 dígitos** y genera el **código QR** DGII.
3. XML firmado, QR y su SHA-256 se archivan en `fiscal_artifacts` (retención 10 años).
4. Se elige la ruta de envío (§3.2): RFCE para E32 de consumo menor de RD$250,000;
   envío completo (e-CF) para el resto.

### 3.1 Estados (panel e-CF en `/invoices/[id]`)

| Estado | Significado | Accion disponible |
|---|---|---|
| `pending` | Transmision pendiente (e-NCF reservado) | Transmitir e-CF |
| `signed` | e-CF firmado y archivado, sin enviar | Transmitir e-CF |
| `not_sent` | No se envio; no hay intento confirmado | Transmitir e-CF |
| `sent` | Enviado; DGII devolvio trackId, respuesta final pendiente | Consultar estado |
| `accepted` / `accepted_conditional` | Aceptado (o aceptado condicional) por DGII | — (terminal) |
| `rejected` | Rechazado por DGII | Leer mensajes; corregir el comprobante origen |
| `unknown` | Resultado incierto | Consultar DGII/OFV por e-NCF antes de actuar |
| `error` | Error de preparacion o firma | Transmitir e-CF si es seguro |
| `annulment_pending` | Se prepara o envia una solicitud ANECF | No transmitir el e-CF |
| `annulment_unknown` | DGII no confirmo un resultado ANECF completo | No reenviar; conciliar con DGII/OFV |
| `annulled` | La secuencia fue anulada por ANECF | Sin mas acciones |

- El boton de transmision solo aparece en estados seguros (`pending`, `signed`, `not_sent` o ciertos `error`). Si existe trackId, usa **Consultar estado**.
- Un XML firmado nunca se vuelve a firmar. Si el hash o el certificado no coincide, se detiene y requiere revision.
- `accepted`, `accepted_conditional` y `rejected` son terminales para el envio original.
- **ANECF desde la factura**: el ERP permite solicitar la anulacion de un solo e-NCF E31/E32 cuando no hay intento de transmision a DGII, respuesta, trackId, nota activa ni cobros. El usuario debe confirmar que el comprobante no fue enviado a DGII ni entregado al receptor e indicar un motivo. La solicitud XML se firma con el certificado del dealer y se guardan solicitud, respuesta y hashes con retencion de diez anos.
- La operacion ANECF conserva su estado propio: `prepared` significa que puede reintentarse porque el envio no comenzo; `sending` o `unknown` bloquean el reenvio y requieren verificar el e-NCF en DGII/OFV. Si DGII acepto pero fallo la actualizacion local, repetir la accion completa solo la termina localmente; no vuelve a enviar la solicitud.
- El alcance actual es una factura y una secuencia por solicitud. La cancelacion masiva de rangos no asignados a facturas aun no esta en el ERP. ANECF no genera un registro 608; no uses 608 para una secuencia E.
- La DGII admite ANECF para secuencias no usadas o e-CF firmados que aun no se enviaron ni a DGII ni al receptor. Si una transmision esta `sent`, `unknown` o tiene cualquier intento, consulta el e-NCF antes de actuar. Un documento aceptado que requiere correccion se ajusta mediante E34 (credito) o E33 (debito), segun corresponda. Nunca borres ni edites la factura original.
- Referencias: [Formato ANECF v1.0](https://dgii.gov.do/cicloContribuyente/facturacion/comprobantesFiscalesElectronicosE-CF/Documentacin%20sobre%20eCF/Formatos%20XML/Formato%20Anulaci%C3%B3n%20de%20e-NCF%20v1.0.pdf) y [servicios tecnicos DGII](https://dgii.gov.do/cicloContribuyente/facturacion/comprobantesFiscalesElectronicosE-CF/Documentacin%20sobre%20eCF/Informe%20y%20Descripci%C3%B3n%20T%C3%A9cnica/Descripcion%20Tecnica%20Servicios%20DGII.pdf).

### 3.2 Ruta RFCE para E32 de consumo < RD$250,000

- Si el e-CF es `E32` y su monto total en DOP es **menor a RD$250,000**
  (`submitEcfThroughExclusiveRoute`), el sistema genera el **RFCE** desde el E32
  firmado (`convertECF32ToRFCE` en `lib/rfce-transmission.ts`), lo firma y lo
  envía por Recepción de Resumen Factura de Consumo. La respuesta es **inmediata**:
  `accepted` / `accepted_conditional` / `rejected`.
- El E32 **no se envía nunca por la ruta completa** de e-CF; el trigger
  `validate_ecf_rfce_origin` lo exige (XML firmado y archivado sin trackId).
- En USD se convierte a DOP con `sale_orders.exchange_rate`; sin tasa válida el
  RFCE se rechaza. Un E32 ≥ RD$250,000 va por e-CF completo.
- El panel muestra el ciclo RFCE con su propio estado y el botón
  "Enviar o reintentar RFCE".

## 4. Notas de débito (E33) y crédito (E34)

**Estado:** el panel de ajustes en `/invoices/[id]` permite crear notas para
facturas E31/E32 aceptadas, sujeto a los permisos y validaciones aplicables.
La aceptación real en TesteCF queda pendiente de evidencia. Lo que ya rige (`lib/ecf-lifecycle.ts`,
RPCs `reserve_ecf_adjustment` / `apply_accepted_ecf_adjustment`):

- Solo se ajusta una factura **E31/E32 aceptada por DGII** (con respuesta
  verificada: cuerpo, fecha y SHA-256 de la respuesta archivados). Para E32 vía
  RFCE cuenta la aceptación del RFCE.
- Códigos de modificación: `1` = devolución total, `2` = corrección de texto,
  `3` = modificación de monto.
- Para E34, `IndicadorNotaCredito` expresa el plazo tributario, no el motivo de
  modificación: `0` hasta 30 días calendario y `1` después de 30 días cuando no
  existe derecho a rebajar ITBIS. El sistema calcula el indicador desde la fecha
  de la factura original y la nota; rechaza incluir ITBIS si transcurrieron más
  de 30 días. E33 no lleva ese campo. Ver el formato e-CF oficial y su tabla de
  campos para `<IndicadorNotaCredito>`.
- Reglas de `validateEcfAdjustment`:
  - **E33 (débito) no puede usar el código 1** ("devolución") — `DEBIT_CANNOT_CANCEL`.
  - E33 con código 3 debe tener monto > 0.
  - Código 1 (devolución total) debe igualar exactamente el **saldo impago**
    disponible; código 2 (corrección de texto) debe ser monto 0.
  - **E34 (crédito) no puede exceder el saldo impago** de la CxC de la factura
    original (descontando créditos E34 en vuelo, que reservan saldo).
- La reserva es idempotente (clave SHA-256 por factura+tipo+código+monto+motivo)
  e inmutable: asigna e-NCF de los rangos E33/E34 configurados en `/settings`.
- Al ser aceptada por DGII, `apply_accepted_ecf_adjustment` aplica el efecto
  contable **una sola vez** en un libro inmutable (`ecf_adjustment_ledger`): el
  débito suma a la CxC (o la crea) y agrega una cuota; el crédito reduce cuotas
  pendientes y la CxB, con verificación de balance antes/después. Los recibidos de
  caja no pueden cobrar el saldo reservado por un E34 pendiente.
- Estados del ciclo: `draft → pending → sent → accepted | accepted_conditional |
  rejected | error | cancelled`; un documento sin emitir (sin trackId ni XML)
  puede cancelarse.

## 5. B17 — comprobante de pago al exterior (`/impuestos/609`)

El B17 es el comprobante de pago a proveedor no residente; entra al 606 y su
retención ISR se reporta en el 609.

1. **Configurar B17** (solo owner/admin, diálogo en `/impuestos/609`): un rango por
   dealer `B17` + 8 dígitos, con:
   - **Referencia de aprobación DGII/OFV** (obligatoria),
   - **PDF de la autorización** (obligatorio para habilitar; se archiva en
     `tax-documents <dealer_id>/b17/<uuid>.pdf` y se verifica su existencia en el
     bucket privado),
   - Vigencia (`valid_until`), que no puede estar vencida al habilitar.
   - `enabled` nace en `false`; sin evidencia el rango queda deshabilitado y la
     emisión permanece apagada.
2. **Emitir B17** (permiso `ncf`): botón por cada pago al exterior registrado en
   `/impuestos/609`. El RPC `issue_b17_from_foreign_payment` (solo server, atómico e
   idempotente por pago) exige:
   - CxP marcada como **servicio sujeto a reporte 609** (`payables.is_609_reportable`),
   - Proveedor **no residente** (`suppliers.is_foreign`),
   - Registro **609 previo** enlazado al pago (si hubo ISR retenido, con su tipo),
   - Rango habilitado, vigente (respecto a la fecha del pago y a hoy, hora RD) y
     sin agotar.
3. Crea el comprobante `supplier_tax_documents` (sin archivo soporte: el propio
   B17 es el soporte) y su pago con el ISR retenido → aparece en el 606 y la
   retención en el 609.
4. **Inmutabilidad**: emitido el B17, el registro 609 enlazado y el vínculo de
   pago quedan fijos (triggers); no se pueden editar ni borrar.

## 6. Reportes DGII (`/impuestos`)

| Reporte | Ruta | Reglas verificadas |
|---|---|---|
| 606 Compras | `/impuestos/606`, `/impuestos/606/new`, `/api/ncf/export606` | TXT oficial (23 campos, `DGII-606-2026-02`), máx. 10,000 registros; período = pagos con `paid_at` en el período; multi-fecha de pago permitida solo si **no** hay retenciones en el período (sino debe reportarse una fecha); consumo de retenciones por fecha; puente: compras de vehículos sin comprobante aparecen como pendientes y `/impuestos/606/new?purchase_order=<id>` precarga; B17 usa el documento del emisor y su propio comprobante como soporte |
| 607 Ventas | `/impuestos/607`, `/api/ncf/export607` | 23 campos, máx. 65,000; tipo de ingreso 01; pagos = total con impuestos; **facturas de consumo B02/E32 solo desde RD$250,000** (NG 10-18; menores se omiten y la vista previa lo indica; consumo ≥ 250,000 sin identificación del comprador bloquea); **NCF `E*` excluidos** (`excluded_ecf`) |
| 608 Anulados | `/impuestos/608`, `/api/ncf/export608` | 3 campos, max. 4,999; exige motivo 1-10; excluye E*; solo incluye facturas B anuladas; las solicitudes ANECF se conservan en el expediente e-CF y no se reportan en 608 |
| 609 Pagos al exterior | `/impuestos/609`, `/api/ncf/export609` | 13 campos, máx. 5,000; período = **fecha de retención ISR**, con fallback a fecha de documento; catálogos oficiales de tipo/detalle y 246 países; proveedores extranjeros se marcan en `/purchases` y sus pagos sin 609 aparecen como pendientes (`?payment=<id>` precarga) |
| IT-1 / IR-17 | `/impuestos/declaraciones` | IT-1 (ITBIS ventas/compras/adelantar/proporcionalidad/percepciones + ITBIS retenido por clientes) e IR-17 (retenciones ITBIS/ISR por tipo, incluye ISR de pagos al exterior **por fecha de retención**, sin duplicar); **saldo anterior configurable** ("Configurar saldo anterior", persistido por período); **USD→DOP con la tasa persistida** del documento — sin tasa válida se muestra error `It1ExchangeRateError` en vez de un monto inventado; export CSV (no es TXT oficial) |

Fechas de vencimiento de los formatos (marco regulatorio; el sistema no las
bloquea): 606/607/608 día 15, IT-1 día 20 del mes siguiente; en cero obligatorio
vía OFV.

## 7. Constancias de retención PDF

- En `/impuestos/606`, cada pago fiscal con retención (ITBIS o ISR > 0) tiene el enlace
  **"Constancia PDF"** → `/api/ncf/606/retentions/[id]` (Node, `no-store`).
- Requiere sesión activa y permiso del módulo `ncf`; genera un PDF determinista
  (`RET-<id>`), lo **archiva** en `tax-documents` con su SHA-256 en
  `fiscal_artifacts` y las descargas siguientes re-sirven el archivado verificando
  el hash. Todo intento (descarga y denegación con motivo) queda auditado.
- **Bloqueo de soporte**: `/api/ncf/606/source/[id]` rechaza la descarga del
  archivo soporte cuando el comprobante no tiene `source_file_path` (los B17 no
  tienen: su soporte es el propio comprobante).

## 8. Retención y respaldo de 10 años

- `ecf_transmissions`, `ecf_adjustments`, `ecf_rfce_transmissions`,
  `ecf_adjustment_ledger` y `fiscal_artifacts` tienen `retain_until ≥ created_at +
  10 años`, con triggers que **impiden borrar antes del plazo, acortar la
  retención o alterar el contenido** (XML firmado, e-NCF, código de seguridad y
  datos QR son inmutables; una respuesta DGII final exige cuerpo+fecha+hash
  archivados).
- XML firmado, payload QR, respuestas DGII, RFCE y constancias se archivan con
  SHA-256 independiente y auditoría de descarga.
- **Retención de copias**: el workflow hace exportaciones cifradas diarias al
  bucket `fiscal-backups`, pero el destino Supabase actual no aplica Object Lock
  ni garantiza que cada copia se conserve diez años. `retain_until` y la
  inmutabilidad de tablas no protegen por sí solos los objetos del backup. La
  retención legal aplicable depende del documento; confirma el plazo con el asesor
  fiscal. La restauración integral con objetos sigue pendiente de evidencia en un
  proyecto aislado. Ver [`backup-retention.md`](backup-retention.md).

## 9. Pasos de recuperación ante fallos

| Situación | Qué hacer |
|---|---|
| Error de transmisión sin envío (`error` sin XML, `not_sent`) | En `/invoices/[id]`, botón **"Transmitir e-CF"** (o "Enviar o reintentar RFCE"). Es seguro: no hay envío confirmado |
| Estado `unknown` / "Resultado incierto" | **No reenvíes.** Consulta el e-NCF en DGII/OFV; si hay trackId usa **"Consultar estado"**. El sistema marca `unknown` para evitar duplicados (cada envío se reclama con candado) |
| ANECF en `prepared` | Corrige autenticacion o certificado y vuelve a ejecutar la accion; el envio DGII aun no comenzo |
| ANECF en `sending` o `unknown` | No reenvies. Verifica el e-NCF en DGII/OFV y contacta soporte para conciliarlo; manten el bloqueo hasta entonces |
| DGII acepto ANECF pero la factura sigue activa | Repite la accion de anulacion para completar el cambio local; no se genera otro envio DGII |
| RFCE desconocido o "otro proceso inició el envío" | Consulta DGII/OFV por el e-NCF antes de reintentar; el RFCE archivado se reutiliza (mismo XML firmado y hash) |
| Rechazo DGII (`rejected`) | Lee los mensajes de la respuesta archivada en el panel; corrige el dato origen (cliente, montos, secuencia) y emite el comprobante correcto. Un `rejected` es terminal, no se reenvía |
| Error de firma o certificado (passphrase, cert vencido, XML no coincide) | Sube el `.p12` vigente con su passphrase en `/settings`; el XML firmado archivado nunca se re-firma: si su hash/certificado no coincide, escala a revisión |
| Rango E31–E34 **agotado** | Solicita un nuevo rango autorizado a la DGII y actualízalo en `/settings` (no se puede rebobinar; el contador continúa) |
| Rango **vencido** | Mismo flujo: nuevo rango/autorización con vigencia futura; mientras tanto ese tipo no puede emitirse |
| Emisión B **bloqueada** desde la fecha de obligatoriedad | Opción correcta: habilita e-CF (certificado + rangos). Excepción: registra una **contingencia DGII vigente con su PDF** en `/settings`. Corregir la fecha mal configurada también es válido si fue un error |
| B17: rango vencido/agotado o sin evidencia | Actualiza el rango en el diálogo "Configurar B17" de `/impuestos/609` con la autorización y el PDF vigentes |
| Fallo tras enviar (DGII recibió pero no se guardó) | Los mensajes lo indican explícitamente: consulta DGII/OFV antes de reintentar; nunca asumas que no llegó |
| Soporte | Contacta al equipo de Autiva soportando con el e-NCF, trackId (si existe) y captura del estado del panel |

## 10. Requisitos previos por operación

| Operación | Ruta | Rol mínimo (permiso) | Otros requisitos |
|---|---|---|---|
| Certificado e-CF, política, rangos E31–E34, contingencias | `/settings` | `owner` / `admin` (`settings`) | `.p12` vigente (≤ 1 MB); PDF real para contingencias |
| Emitir factura (B o e-CF) | `/sales`, factura | `owner`/`admin`/`manager`/`sales` (`sales`) | Emisor con documento fiscal válido; e-CF: `ecf_enabled` + rango habilitado y vigente; B tras corte: contingencia vigente |
| Transmitir / reintentar / consultar estado e-CF o RFCE | `/invoices/[id]` | `owner`/`admin`/`manager`/`sales` (`sales`) | Transmisión existente; certificado configurado |
| Anular e-NCF por ANECF | `/invoices/[id]` | `owner`/`admin`/`manager`/`finance` (`ncf`) | E31/E32 activo sin intentos de envio ni notas/cobros; certificado vigente; confirmar que no llego a DGII ni al receptor; motivo interno |
| Anular NCF (608) | `/invoices/[id]` | `owner`/`admin`/`manager`/`finance` (`ncf`) | NCF `B*` sin cobros en la CxC; motivo 1–10 |
| 606/607/608/609: vista previa, descarga, expediente | `/impuestos/*`, `/api/ncf/export*` | `owner`/`admin`/`manager`/`finance` (`ncf`) | Soporte (`source_file_path`) salvo B17 |
| Configurar rango B17 | `/impuestos/609` | `owner` / `admin` (`settings`) | Referencia DGII/OFV + PDF de evidencia real en `tax-documents` |
| Emitir B17 | `/impuestos/609` | `owner`/`admin`/`manager`/`finance` (`ncf`) | Pago de CxP `is_609_reportable`, proveedor `is_foreign`, 609 previo, rango vigente |
| Registro 609 y proveedores extranjeros | `/impuestos/609`, `/purchases` | `ncf` / `purchases` | País ISO numérico; tipo/detalle del catálogo oficial |
| Constancia de retención PDF | `/api/ncf/606/retentions/[id]` | `owner`/`admin`/`manager`/`finance` (`ncf`) | Pago activo con ITBIS o ISR > 0; documento fiscal válido del emisor; tasa USD válida |
| IT-1/IR-17 y saldo anterior | `/impuestos/declaraciones` | `owner`/`admin`/`manager`/`finance` (`ncf`) | Tasa de cambio persistida para montos USD |
| Notas E33/E34 | UI en `/invoices/[id]` (panel de ajustes) | `owner`/`admin`/`manager`/`finance` (RPC server-only) | Factura E31/E32 aceptada por DGII; rangos E33/E34 configurados |
