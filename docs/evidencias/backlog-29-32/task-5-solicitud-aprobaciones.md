# Solicitud de modelos y aprobaciones — Task 5 (#29)

**Fecha:** 2026-11-11  
**Estado:** solicitud preparada; ninguna aprobación se presume. La generación de contrato, cuadre y recepción permanece bloqueada hasta registrar una versión `approved` y vigente.

## 1. Contrato de compraventa

| Campo | Valor |
|---|---|
| Código técnico | `contrato_venta_vehiculo` |
| Archivos disponibles | `venta.doc` (varias carpetas), `VENTA VENDEDOR ALFONSO TORRES.doc`, `VENTA VENDEDOR MARIA ANGELICA.doc` |
| Problema | Los ejemplos no son una versión única: hay contratos con datos de otra operación y cifras que no coinciden con el cuadre. |
| Versión requerida | Original Word/PDF vigente, con fecha y control de cambios. |
| Variables mínimas | dealer, comprador, documento, vehículo, VIN, stock, precio, moneda, inicial, financiamiento, plazo, tasa, vendedor y firmas. |
| Ejemplo de aceptación | Precio 900,000 + cargo adicional 20,000 = 920,000 antes de impuestos no desglosados; local 900,000 sin cargos automáticos. |
| Responsable | Legal/emisor y Operaciones (custodio del expediente). |
| Evidencia para activar | Archivo aprobado, versión, vigencia, SHA-256, variables, firmantes y aprobador registrado en `document_template_versions`. |

## 2. Cuadre de operación

| Campo | Valor |
|---|---|
| Código técnico | `cuadre_operacion` |
| Archivos disponibles | `CUADRE DE OPERACIONJ.xlsx`, `NUEVO CIERRE.xlsx` |
| Problema | Hay columnas de preparado/revisado/autorizado, pero no una fórmula aprobada de totales, impuestos, redondeo y moneda. |
| Versión requerida | Plantilla oficial con fórmulas y campos obligatorios. |
| Variables mínimas | cliente, vehículo, precio, inicial, financiamiento, banco, GPS, cierre, cargos por modo, cuotas y total. |
| Ejemplo de aceptación | 900,000 + 20,000 = 920,000; local 900,000; cargos informativos/incluidos no se suman dos veces. |
| Responsable | Operaciones y Finanzas; contador para impuestos/redondeo. |
| Evidencia para activar | Plantilla aprobada, ejemplo esperado/obtenido y aprobador. |

## 3. Constancia de recepción

| Campo | Valor |
|---|---|
| Código técnico | `declaracion_responsabilidad_recepcion` |
| Archivos disponibles | `RECEPCION VEH. A REC..docx`, `DECLARACION DE RESPONSABILIDAD.docx`, `CONDUCE (5).docx` |
| Problema | `RECEPCION3 MANUEL ALEJANDRO.docx` es una autorización de venta ante incumplimiento, no una recepción ordinaria; no debe reutilizarse. |
| Versión requerida | Modelo único de recepción/entrega con declaraciones y firmas. |
| Variables mínimas | cliente, documento, vehículo, VIN, stock, color, millaje, fecha, vendedor y observaciones. |
| Ejemplo de aceptación | Recepción sintética con VIN de prueba, firma de entrega y firma de cliente. |
| Responsable | Operaciones y Legal/emisor. |
| Evidencia para activar | Modelo aprobado, versión, firmantes y aprobador. |

## 4. Aprobaciones fiscales/contables que bloquean la activación

- Matriz de ITBIS/base por origen y modalidad.
- Marbete/ICV y su relación con primera placa.
- CO₂: confirmar el tratamiento de 120 g/km exactos; la ley y la Norma 06-12 no cubren literalmente ese valor.
- Regla de conversión DOP/USD y redondeo fiscal.
- Autorización de Finanzas para cargos adicionales, con motivo y soporte.
- Clasificación legacy pendiente: no reinterpretar ventas históricas.

## 5. Comportamiento actual del sistema

- Sin plantilla activa/aprobada/vigente, `/api/contracts/[orderId]/pdf` devuelve **409** con:
  `El contrato no está disponible: falta un modelo aprobado y vigente.`
- La vista `/contracts/[orderId]` muestra “Contrato no disponible” y no genera ni inserta el contrato legado.
- Las rutas de cuadre y recepción devuelven un 409 equivalente con el código del documento faltante.
- Los PDF sintéticos de QA están en [`pdf-sinteticos/`](./pdf-sinteticos/) y llevan “BORRADOR DE PRUEBA — NO VÁLIDO PARA EMISIÓN”.
