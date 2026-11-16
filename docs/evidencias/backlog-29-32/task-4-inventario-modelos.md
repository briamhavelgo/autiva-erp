# Inventario documental real — Backlog #29

**Fecha:** 2026-11-11  
**Fuente:** `docs/expedientes/` (76 archivos, 74 con bytes únicos, 39 nombres de modelo).  
**Estado:** inventario técnico de modelos existentes. Ningún modelo se declara aprobado, vigente ni listo para emisión legal.

## Cómo se levantó

- Se convirtieron los formatos legibles con MarkItDown; los `.doc` antiguos se leyeron con su tabla de piezas de Word.
- Se agruparon archivos idénticos por SHA-256. Las carpetas repiten modelos entre modalidades; no son 76 plantillas distintas.
- Los datos personales de los ejemplos no se copiaron a fixtures ni se subieron a Storage.

## Familias de modelos

| Familia | Archivos representativos | Variables observadas | Firmantes / fe | Estado |
|---|---|---|---|---|
| Contrato de venta | `venta.doc`, `VENTA VENDEDOR ALFONSO TORRES.doc`, `VENTA VENDEDOR MARIA ANGELICA.doc` | dealer, comprador, vehículo, VIN, precio, inicial, financiamiento, banco, vendedor | Vendedor y comprador; notario certifica firmas | Borrador de inventario; hay variantes con datos de otra operación |
| Poder y transferencia | `poder.docx`, `AUTORIZACIONTRANSFERENCIA.docx`, `CARTA A DGII registro de clientes MIGUEL ANTONIO.docx` | poderdante, apoderado, vehículo, matrícula, comprador | Cliente y notario según el acto | Borrador; falta propósito y vigencia por modelo |
| Recepción y entrega | `RECEPCION VEH. A REC..docx`, `RECEPCION3 MANUEL ALEJANDRO.docx`, `CONDUCE (5).docx` | cliente, vehículo, VIN, fecha, receptor, observaciones | Cliente, dealer y receptor | Borrador; `RECEPCION3` es una autorización de venta ante incumplimiento, no una recepción ordinaria |
| Pagaré notarial | `PAGARE NOTARIAL (8) (13).docx`, `PAGARE NOTARIAL CON DATOS DEL VEHICULO.docx`, `PAGARE NOTARIAL SIN VEH..docx`, `PAGARE NOTARIALSIN EL VEHICULO.docx` | deudor, acreedor, monto, moneda, cuotas, tasa, vencimientos, vehículo | Deudor, acreedor, testigos, notario | Borrador; las variantes con y sin vehículo son modelos distintos y no deben fusionarse |
| Garantía mobiliaria | `CONTRATO GARANTÍAS MOBILIARIAS ACTUALIZADO 01 (17) (11).docx` | acreedor, deudor, vehículo, obligación garantizada, registro SEGM | Deudor, acreedor y notario | Borrador; falta aprobación legal de la versión |
| Declaración financiera | `DECLARACIÓN JURADA SOBRE TÉRMINOS DE ADQUISICIÓN FINANCIERA...docx` | cliente, dealer, acreedor, precio, inicial, GPS, cierre, cuotas, tasa, seguro | Cliente; notario certifica | Borrador; contiene dos tasas alternativas y cifras que no cuadran con el contrato |
| Autorizaciones de crédito | `CARTA APROVACION PRESTAMO.docx`, `autorizacion suministrar informacion de prestamo.docx`, `AUTORIZACION SALDAR PRESTAMO.docx`, `AUTORIZACION INCAUTAR VEHICULO.docx`, `COMPROMISO ANULAR PAGARE.docx` | cliente, acreedor, monto, vehículo, cuenta, autorizado | Cliente y acreedor según el acto | Borrador; `AUTORIZACION INCAUTAR VEHICULO` pertenece a recuperación, fuera del alcance #27/#28 |
| Depósitos y responsabilidad | `DECLARACION DEPOSITOS.docx`, `DECLARACION DE RESPONSABILIDAD.docx`, `reconocimeinto operacion01.docx`, `RECONOCIMIENTO DESCUENTO HECHO.docx` | cliente, banco, cuenta, fechas, montos, vehículo, descuento | Cliente | Borrador; montos y cuentas deben venir del snapshot de la operación |
| Comisión y desembolso | `carta solicitud de comision.doc`, `carta solicitud de comision_1.doc`, `autorizacion entrega cheque.doc`, `autorizacion entrega cheque caribe.doc`, `CARTA autorizacion depositos en ALFA GLOBAL.docx` | cliente, autorizado, financiera, monto, cheque, cuenta, vehículo | Dealer y cliente/autorizado | Borrador; el permiso de retiro y la solicitud de comisión son actos separados |
| Garantía del vehículo | `MODELO DE GARANTIA VEHICULO.docx`, `Garantía Tanque Motors 2026.docx` | cliente, vehículo, plazo, kilometraje, mantenimiento, exclusiones | Cliente, dealer y notario en la variante corta | Dos versiones incompatibles: 3 meses con revisiones cada 30 días frente a 90 días u 8,000 km con mantenimiento cada 5,000 km |
| Cuadre y cierre | `CUADRE DE OPERACIONJ.xlsx`, `NUEVO CIERRE.xlsx` | cliente, vehículo, precio, inicial, adicional, banco, GPS, cierre, cuotas, preparado/revisado/autorizado | Ventas prepara; coordinación revisa; autorización pendiente de nombrar | Borrador operativo; base más cercana al snapshot de importes |
| Placas | `OFV - Impresión-Reimpresion placa provisional...pdf`, `Placas - Impresión Autorización de Pago.pdf` | placa, cliente, vehículo, autorización, monto | Dealer/OFV | Comprobantes operativos, no plantillas contractuales |

## Hallazgos que bloquean convertirlos en plantillas activas

- `expediente banco con pago adicional/venta.doc` describe un Mitsubishi Mirage de RD$595,000, mientras el cuadre de esa carpeta describe un Hyundai Kona de RD$1,000,000.
- `expediente por banco/venta.doc` repite el Mirage de RD$595,000, pero el cuadre y los documentos de cliente corresponden a otro vehículo.
- En Alfa Global, el contrato consigna una inicial de RD$120,000 y un financiamiento de RD$362,890; la declaración jurada usa precio RD$330,000, inicial RD$120,000, GPS RD$17,000 y cierre RD$15,890, con un total a financiar de RD$242,890. Las cifras no son intercambiables.
- La garantía corta y la garantía 2026 tienen plazos, kilometrajes y condiciones de mantenimiento distintos.
- `RECEPCION3 MANUEL ALEJANDRO.docx` no es una recepción: autoriza al dealer a vender el vehículo y quedarse con el diferencial si el cliente incumple. No debe activarse con la política de recuperaciones aplazada.
- `https.docx` es una captura de búsqueda web, no un modelo documental.

## Matriz de aprobación propuesta

| Elemento | Prepara | Revisa / aprueba | Evidencia requerida |
|---|---|---|---|
| Contrato de venta | Ventas | Operaciones y Legal/emisor | Versión fechada, propósito, variables y firmantes |
| Pagaré y garantía mobiliaria | Ventas/Finanzas | Legal/emisor y acreedor | Modelo vigente y tratamiento de moneda/tasa |
| Cuadre de operación | Ventas | Operaciones y Finanzas | Fórmula, moneda, redondeo y quién autoriza excepciones |
| Recepción, conduce y entrega | Operaciones | Operaciones | Condición de entrega y responsable de custodia |
| Garantía del vehículo | Operaciones | Legal y Operaciones | Vigencia, kilometraje, mantenimiento y exclusiones |
| Autorizaciones de crédito/desembolso | Finanzas | Finanzas y acreedor | Acto separado, monto, cuenta y autorizado |
| Plantilla técnica en el ERP | Responsable documental | Responsable documental y Legal | Archivo, SHA-256, variables y vigencia registrados |

La aprobación de esta matriz no existe todavía. Hasta que se designen responsables y se elija una versión por modelo, el registro en `document_templates` debe permanecer en `draft`.
