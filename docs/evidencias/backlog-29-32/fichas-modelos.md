# Fichas de modelos documentales — Backlog #29

**Fecha:** 2026-11-16  
**Fuente:** `docs/expedientes/`, `docs/plantillas-limpias/` y `task-4-inventario-modelos.md`.  
**Estado:** plantillas limpias aprobadas sin PII; duplicados en `retired`; documentos externos de financiera/DGII en `external_attachment`; recuperados en `deferred_recuperados`.

| Código | Modelo | Familia | Emisor | Fase | Estado | Custodio / Destino |
|---|---|---|---|---|---|---|
| `autorizacion_incautar_vehiculo` | AUTORIZACION INCAUTAR VEHICULO.docx | autorizacion | Cliente/dealer | before_confirm | deferred_recuperados | Pertenece a recuperaciones (#27/#28, aplazado). No activar como plantilla ordinaria. |
| `autorizacion_saldar_prestamo` | AUTORIZACION SALDAR PRESTAMO.docx | comision_desembolso | Financiador/dealer | before_invoice | approved | docs/plantillas-limpias/comision-desembolso/autorizacion_saldar_prestamo.md |
| `autorizaciontransferencia` | AUTORIZACIONTRANSFERENCIA.docx | autorizacion | Cliente/dealer | before_confirm | approved | docs/plantillas-limpias/autorizaciones/autorizacion_transferencia.md |
| `carta_a_dgii_registro_de_clientes_miguel_antonio` | CARTA A DGII registro de clientes MIGUEL ANTONIO.docx | autorizacion | Cliente/dealer | before_confirm | approved | docs/plantillas-limpias/autorizaciones/carta_dgii_registro_cliente.md |
| `carta_aprovacion_prestamo` | CARTA APROVACION PRESTAMO.docx | comision_desembolso | Financiera (externo) | before_invoice | external_attachment | Documento emitido por la financiera; se adjunta al expediente, no se genera como plantilla. |
| `carta_autorizacion_depositos_en_alfa_global` | CARTA autorizacion depositos en ALFA GLOBAL.docx | comision_desembolso | Financiador/dealer | before_invoice | approved | docs/plantillas-limpias/comision-desembolso/carta_autorizacion_depositos_en_alfa_global.md |
| `compromiso_anular_pagare` | COMPROMISO ANULAR PAGARE.docx | pagare | Acreedor/financiador | before_confirm | approved | docs/plantillas-limpias/pagare/compromiso_anular_pagare.md |
| `conduce_5` | CONDUCE (5).docx | recepcion_entrega | Dealer/operaciones | before_delivery | approved | docs/plantillas-limpias/recepcion-entrega/conduce_entrega.md |
| `conduce_5_1` | CONDUCE (5)_1.docx | recepcion_entrega | Dealer/operaciones | before_delivery | retired | Duplicado retirado; sustituido por conduce_5 (#44). |
| `contrato_garantias_mobiliarias_actualizado_01_17_11` | CONTRATO GARANTÍAS MOBILIARIAS ACTUALIZADO 01 (17) (11).docx | garantia_mobiliaria | Acreedor/financiador | before_confirm | approved | docs/plantillas-limpias/garantia-mobiliaria/contrato_garantia_mobiliaria.md |
| `cuadre_de_operacionj` | CUADRE DE OPERACIONJ.xlsx | cuadre_cierre | Dealer/operaciones | before_confirm | approved | docs/plantillas-limpias/cuadre-cierre/cuadre_operacion.md |
| `declaracion_de_responsabilidad` | DECLARACION DE RESPONSABILIDAD.docx | declaracion | Cliente/dealer | before_confirm | approved | docs/plantillas-limpias/declaraciones/declaracion_de_responsabilidad.md |
| `declaracion_depositos` | DECLARACION DEPOSITOS.docx | comision_desembolso | Financiador/dealer | before_invoice | approved | docs/plantillas-limpias/comision-desembolso/declaracion_depositos.md |
| `declaracion_jurada_sobre_terminos_de_adquisicion_financiera_copia_3_1_1_1_12` | DECLARACIÓN JURADA SOBRE TÉRMINOS DE ADQUISICIÓN FINANCIERA - copia (3) (1) (1) (1) (12).docx | declaracion | Cliente/dealer | before_confirm | approved | docs/plantillas-limpias/declaraciones/declaracion_jurada_adquisicion_financiera.md |
| `garantia_tanque_motors_2026_1` | Garantía Tanque Motors 2026 (1).docx | garantia_vehiculo | Dealer | before_delivery | retired | Duplicado retirado; sustituido por garantia_tanque_motors_2026 (#43). |
| `garantia_tanque_motors_2026` | Garantía Tanque Motors 2026.docx | garantia_vehiculo | Dealer | before_delivery | approved | docs/plantillas-limpias/garantia-vehiculo/garantia_vehiculo.md |
| `modelo_de_garantia_vehiculo` | MODELO DE GARANTIA VEHICULO.docx | garantia_vehiculo | Dealer | before_delivery | retired | Modelo anterior retirado; sustituido por garantia_tanque_motors_2026 (#43). |
| `nuevo_cierre` | NUEVO CIERRE.xlsx | cuadre_cierre | Dealer/operaciones | before_confirm | retired | Unificado en cuadre_de_operacionj / cuadre_operacion (#45). |
| `ofv_impresion_reimpresion_placa_provisional_placa_pp146114` | OFV - Impresión-Reimpresion placa provisional (Placa_ PP146114).pdf | placa | DGII/OFV | before_delivery | external_attachment | Comprobante operativo externo (DGII/OFV): se adjunta al expediente, no se genera como plantilla. |
| `ofv_impresion_reimpresion_placa_provisional_placa_pp444684` | OFV - Impresión-Reimpresion placa provisional (Placa_ PP444684).pdf | placa | DGII/OFV | before_delivery | external_attachment | Comprobante operativo externo (DGII/OFV): se adjunta al expediente, no se genera como plantilla. |
| `pagare_notarial_8_13` | PAGARE NOTARIAL (8) (13).docx | pagare | Acreedor/financiador | before_confirm | retired | Duplicado retirado; sustituido por pagare_notarial_con_datos_del_vehiculo / sin_veh (#41). |
| `pagare_notarial_con_datos_del_vehiculo` | PAGARE NOTARIAL CON DATOS DEL VEHICULO.docx | pagare | Acreedor/financiador | before_confirm | approved | docs/plantillas-limpias/pagare/pagare_notarial_con_vehiculo.md |
| `pagare_notarial_sin_veh` | PAGARE NOTARIAL SIN VEH..docx | pagare | Acreedor/financiador | before_confirm | approved | docs/plantillas-limpias/pagare/pagare_notarial_sin_vehiculo.md |
| `pagare_notarialsin_el_vehiculo` | PAGARE NOTARIALSIN EL VEHICULO.docx | pagare | Acreedor/financiador | before_confirm | retired | Duplicado retirado; sustituido por pagare_notarial_sin_veh (#41). |
| `placas_impresion_autorizacion_de_pago` | Placas - Impresión Autorización de Pago.pdf | placa | DGII/OFV | before_delivery | external_attachment | Comprobante operativo externo (DGII/OFV): se adjunta al expediente, no se genera como plantilla. |
| `recepcion_veh_a_rec` | RECEPCION VEH. A REC..docx | recepcion_entrega | Dealer/operaciones | before_delivery | approved | docs/plantillas-limpias/recepcion-entrega/recepcion_vehiculo_autorizacion_venta.md |
| `recepcion3_manuel_alejandro` | RECEPCION3 MANUEL ALEJANDRO.docx | recepcion_entrega | Dealer/operaciones | before_delivery | deferred_recuperados | Es autorización de venta ante incumplimiento (recuperaciones #27/#28, aplazado), no recepción ordinaria. |
| `reconocimiento_descuento_hecho` | RECONOCIMIENTO DESCUENTO HECHO.docx | declaracion | Cliente/dealer | before_confirm | approved | docs/plantillas-limpias/declaraciones/reconocimiento_descuento_hecho.md |
| `venta_vendedor_alfonso_torres` | VENTA VENDEDOR ALFONSO TORRES.doc | contrato | Dealer/emisor | before_confirm | approved | docs/plantillas-limpias/contrato_venta_vehiculo.md |
| `venta_vendedor_maria_angelica` | VENTA VENDEDOR MARIA ANGELICA.doc | contrato | Dealer/emisor | before_confirm | retired | Sustituido por venta_vendedor_alfonso_torres (decisión 2026-11-16). |
| `autorizacion_entrega_cheque_caribe` | autorizacion entrega cheque caribe.doc | comision_desembolso | Financiador/dealer | before_invoice | retired | Sustituido por autorizacion_entrega_cheque (decisión 2026-11-16). |
| `autorizacion_entrega_cheque` | autorizacion entrega cheque.doc | comision_desembolso | Financiador/dealer | before_invoice | approved | docs/plantillas-limpias/comision-desembolso/autorizacion_entrega_cheque.md |
| `autorizacion_suministrar_informacion_de_prestamo` | autorizacion suministrar informacion de prestamo.docx | comision_desembolso | Financiador/dealer | before_invoice | approved | docs/plantillas-limpias/comision-desembolso/autorizacion_suministrar_informacion_de_prestamo.md |
| `carta_solicitud_de_comision` | carta solicitud de comision.doc | comision_desembolso | Financiador/dealer | before_invoice | approved | docs/plantillas-limpias/comision-desembolso/carta_solicitud_de_comision.md |
| `carta_solicitud_de_comision_1` | carta solicitud de comision_1.doc | comision_desembolso | Financiador/dealer | before_invoice | retired | Sustituido por carta_solicitud_de_comision (decisión 2026-11-16). |
| `https` | https.docx | no_modelo | N/A | N/A | retired | Captura de búsqueda web; no es un modelo documental. |
| `poder` | poder.docx | autorizacion | Cliente/dealer | before_confirm | approved | docs/plantillas-limpias/autorizaciones/poder_especial.md |
| `reconocimeinto_operacion01` | reconocimeinto operacion01.docx | declaracion | Cliente/dealer | before_confirm | approved | docs/plantillas-limpias/declaraciones/reconocimiento_operacion.md |
| `venta` | venta.doc | contrato | Dealer/emisor | before_confirm | retired | Sustituido por venta_vendedor_alfonso_torres (decisión 2026-11-16). |
