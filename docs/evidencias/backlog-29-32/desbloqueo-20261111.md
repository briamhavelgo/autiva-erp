# Resolución de bloqueos y revisión de las contadoras

**Fecha de revisión** 11 de noviembre de 2026, America/Santo_Domingo.

**Instrucción del negocio** Las contadoras realizarán las aprobaciones fiscales y contables. Producto delega investigar los criterios y avanzar el trabajo independiente. Nombres, entidad representada y constancias de aprobación siguen por registrar. La revisión del contenido jurídico requiere al responsable documental/legal del emisor.

## Estado comprobado

El plan 20261110-5e77 registra 66 de 76 criterios completados. Se revisaron sus documentos de evidencia y el inventario real de plantillas. Los resultados publicados en ellos corresponden a verificaciones anteriores. Esta revisión no volvió a ejecutar esas pruebas ni alteró su estado.

| Bloqueo | Resolución o decisión de trabajo | Evidencia que todavía debe obtenerse |
|---|---|---|
| 1 · Matriz fiscal | Las contadoras revisan la matriz investigada por origen, modalidad, concepto, indicador fiscal y vigencia. La configuración comercial de cargos permanece separada de la clasificación tributaria. | Matriz aprobada con responsable, entidad, versión y ejemplos factura/XML. |
| 2 · Plantillas | Usar el inventario existente y priorizar contrato, cuadre y recepción. Ya hay archivos reales, por lo que se pide elegir y revisar la versión correcta, en lugar de solicitar nuevamente todos los originales. | Ficha y archivo elegido con hash, vigencia, custodio, firmas y aprobación documental. Las contadoras revisan importes y cuadre. |
| 3 · Interés, activo/gasto y permuta | Separar categorías y reglas configurables por entidad y concepto. Las contadoras definen cuentas y costo conforme al marco aplicable. Hay una propuesta de clasificación abajo. | Matriz evento/cuenta y política de costo aprobadas, más prueba de cada evento. |
| 4 · Permuta operativa | Es trabajo de implementación coordinado con #9/#13/#15. Construir vínculo venta–unidad recibida–propietario–comprobante–valor–moneda–recepción y soporte de descargo. Conservar reversos y relación con la reventa. | Flujo de usuario completo, persistencia, permisos y pruebas. Este registro no acredita que el vínculo ya exista. |
| 5 · Apertura real | Las contadoras entregan fecha de corte y saldos por cuenta y auxiliar. El servicio idempotente existente se contrasta con ese paquete. | Apertura firmada y conciliada a la fecha elegida. |
| 6 · Conciliación real | Comparar documentos y mayor al mismo corte y moneda. Hasta definir tolerancias, toda diferencia se revisa y documenta. | Cartera, proveedores, caja, bancos, inventario propio y terceros con soportes y diferencias resueltas. |
| 7 · Restauración aislada | Separar ensayo técnico con apertura sintética de validación de apertura real. El ensayo puede ejecutarse en un destino local nuevo, confirmado como aislado. Debe cubrir DB y archivos necesarios para el recorrido. | Logs de respaldo/restauración y cotejo de filas, hashes, saldos y acceso. No requiere esperar a datos reales para probar el mecanismo. |
| 8 · Captura de rentabilidad | Para QA usar snapshots sintéticos persistidos mediante el flujo normal, con identificación de prueba. El caso realizado y la proyección deben tener cifras distintas y verificables. | Captura, CSV y referencia al diario. La aceptación del margen real continúa ligada a C-05. |
| 9 · Trello y cierre | Las tarjetas con desarrollo y pruebas completas pueden pasar a QA según sus criterios. Las tarjetas de aceptación/activación conservan sus aprobaciones pendientes. | Resultado QA y aceptación de Producto, más D/F/C cuando sea criterio de la tarjeta. |

## Investigación fiscal para revisión

### Marbete e ICV por período

La página de DGII y la resolución publicada para 2026–2027 fijan RD$2,000 para fabricación hasta 2021 inclusive y RD$4,000 desde 2022. El período de renovación va del 29/10/2026 al 31/01/2027. La ficha interna dgii-vehicle-tax-spec.md conserva RD$1,500/RD$3,000 y requiere revisión por vigencia. Separar renovación anual, primera placa y cualquier cargo pactado al comprador. [DGII ICV](https://dgii.gov.do/vehiculosMotor/Paginas/impuestoCirculacionVehiculos.aspx) · [Resolución publicada](https://dgii.gov.do/legislacion/resoluciones/Documents/DDG-AR1-2026-00009.pdf)

**Acción** Las contadoras deben confirmar la clasificación del pago, el período y su recuperación o inclusión en costo. La implementación futura debe seleccionar tabla por período, conservar soporte e importes históricos y evitar recalcular ventas emitidas. Verificar el contenido de la resolución, pues sus metadatos de título no coinciden con su texto sobre ICV.

### CO₂

La escala consultada en DGII usa menos de 120 g/km al 0%, más de 120 hasta 220 al 1%, más de 220 hasta 380 al 2% y más de 380 al 3%, sobre CIF. El texto omite 120 exactos. Este caso requiere criterio documentado o liquidación oficial aplicable a la unidad. El campo ausente no demuestra por sí mismo la condición de emisión desconocida de la norma. [DGII CA2759](https://ayuda.dgii.gov.do/conversations/vehculos-de-motor-informacin-general/ca2759-qu-tasa-debo-pagar-por-el-impuesto-a-la-emisin-de-co2/5f3c17618cd858ce879a7ca9)

**Acción** Implementar selección y evidencia de la liquidación para excepciones, pruebas en límites y reglas por versión. Dejar la aclaración del caso 120 exactos en la matriz fiscal de las contadoras.

### Permuta, representación y transferencia

La Norma 03-25 distingue traspasos, endosos y descargos. El artículo 16 permite acreditar la permuta mediante el acto o documento pertinente y exige descargo previo al endoso. El artículo 17 trata específicamente transferencia posterior en representación de venta, con ITBIS sobre comisión y transferencia del 2% bajo sus condiciones. Ese supuesto debe clasificarse antes de aplicar su tratamiento a una operación. [DGII Norma 03-25, arts. 16–17](https://dgii.gov.do/legislacion/normasGenerales/Documents/NG%20sobre%20Veh%C3%ADculos%20de%20Motor/Norma03-25.pdf)

**Acción** La recepción de la unidad, aplicación comercial al pago, adquisición contable y trámite registral deben conservar referencias separadas. Pedir a las contadoras que clasifiquen cada escenario y a Operaciones el soporte de recepción y descargo.

## Propuesta C para que revisen las contadoras

La IAS 2 incluye costos de adquisición y otros directamente necesarios para llevar el inventario a su ubicación y condición actuales. Excluye de los costos de compra los impuestos posteriormente recuperables. El marco aplicable a cada entidad sigue pendiente de confirmación. [IAS 2, resumen oficial](https://www.ifrs.org/issued-standards/list-of-standards/ias-2-inventories/) · [IAS 2, párrafo 11](https://www.ifrs.org/content/dam/ifrs/publications/pdf-standards/english/2021/issued/part-a/ias-2-inventories.pdf)

| Concepto | Clasificación candidata | Confirmación requerida |
|---|---|---|
| Adquisición de vehículo propio | Inventario por VIN neto de descuentos | Documento, valor de adquisición y marco aplicable. |
| Flete, seguro, aduana y transporte directo | Costo directo si corresponde y no se incluyó ya | Separar FOB, CIF aduanero y costo comercial, sin sumar componentes dos veces. |
| Reparación anterior a disponibilidad | Costo solo si es directamente atribuible bajo política aprobada | Momento, motivo y soporte. |
| ITBIS de compra | Recuperable separado del costo cuando exista derecho y soporte | Elegibilidad, comprobante y proporción recuperable. |
| Placa, CO₂, marbete y otros tributos | Costo, gasto o cuenta por cobrar por cuenta del cliente según hechos | Recuperabilidad, naturaleza, período y contrato. |
| Interés y financiación | Registrar separado del principal | Marco aplicable, devengo y posibles excepciones de capitalización. |
| Permuta | Adquisición documentada y aplicación al precio de otra venta | Valor aprobado, acto, moneda, comprobante y descargo. |
| Consignación | Comisión propia y obligación al propietario separadas | Contrato, gastos, momento del devengo y tributación aplicable. |

## Paquete concreto para las contadoras

1. Identificar entidad, RNC, marco, calendario, moneda base y quién conserva cada cartera, incluido el vínculo con Alfa Global.
2. Entregar catálogo o aprobar su carga configurable con cuentas de control y mapeo por evento.
3. Resolver clasificación por concepto y caso fiscal, con base, indicador, tasa, fuente, vigencia y ejemplo factura/XML.
4. Aprobar costo por origen, tasa histórica y tratamiento de ajustes e interés.
5. Fijar corte y entregar balance de apertura y auxiliares conciliados a esa fecha.
6. Aprobar reglas de cierre, reverso, reapertura y tolerancias.
7. Revisar los ejemplos sintéticos y registrar esperado, obtenido, excepción y aceptación.
8. Registrar identidad, función, entidad, fecha, versión y evidencia de cada aprobación en documento o registro autorizado, enlazado a su tarjeta.

## Trabajo independiente que sigue abierto

- Implementar la permuta completa en sus tarjetas operativas antes de integrar su asiento.
- Capturar proyección y realizado con un dataset sintético que recorra la funcionalidad real.
- Ejecutar restauración aislada con fixtures y verificar integridad.
- Reconciliar los documentos de evidencia que aún dicen “sin enlace al diario”, “sin cierre concurrente” o “sin generación” contra sus secciones posteriores. Conservar resultados por fecha, indicando cuál refleja el estado actual.
- Preparar la actualización del marbete por período y su revisión fiscal.
- Actualizar el estado de QA y aceptación solo con evidencia propia.

Este documento resuelve la asignación por función y la clasificación de los bloqueos. La aprobación profesional, la carga de apertura real y las tres tareas técnicas independientes conservan su estado pendiente hasta obtener su evidencia.

