# Objetivo y alcance — noviembre 2026

**Estado:** borrador para aprobación (tarjeta #4). Nada de este documento está aprobado.
**Fecha de esta versión:** 2026-11-12 (sustituye a la del 2026-11-10) · **Vencimiento del sprint:** el de cada tarjeta (se conserva).
**Fuentes:** D1 «Desarrollo del Sistema de Gestión de Vehículos», D2 «Reporte proceso de ventas de vehículos», el tablero de Trello y el código a 2026-11-12.

Cada caso separa tres cosas: lo que dicen las fuentes, lo que hace hoy el sistema y lo que falta decidir. Los importes de los ejemplos de contado y permuta son ilustrativos; solo el de consignación viene de D1. Lo contable es preliminar hasta que lo apruebe el contador (ver `docs/politicas-contables-alfa-global.md`, tarjeta #5).

---

## 1. Responsables

| Función | Persona | Qué aprueba |
|---|---|---|
| Dueño del producto | _pendiente_ | Alcance, prioridades y lo aplazado |
| Desarrollo | Starlin Paulino y Briam Gonzalez (asignados en el tablero) | Estimaciones y viabilidad |
| QA | _pendiente_ (hoy desarrolla y prueba la misma gente en #10, #17 y #26) | Evidencia de cada caso: esperado frente a obtenido |
| Negocio (ventas / operaciones) | _pendiente_ | Reglas de proceso y documentos del expediente |
| Contabilidad | _pendiente_ (el contador aún no está designado) | Cuentas, impuestos y asientos |

Reparto actual por tarjeta (el tablero lo muestra como recomendación por afinidad, no como aprobación):

| Persona | Tarjetas |
|---|---|
| Starlin | #7, #8 (consignación) · #11, #12 (liquidación y pago) · #16 (gastos de cierre) · #18, #19, #20 (expediente y plantillas) · #25 (diario y mayor) · #33, #35, #36 (CRM) |
| Briam | #6 (modelos) · #9, #13, #15 (permuta) · #14 (financiación) · #21, #22, #23 (contabilidad) · #24 (reportes) · #34, #37 (CRM) y el backlog fiscal y contable |
| Ambos | #4, #5 (decisiones) · #10, #17, #26 (QA) |

## 2. Capacidad

Del 12 al 30 de noviembre quedan 13 días laborables de calendario, sin descontar feriados: 2 (jueves y viernes de esta semana), 5 (sprint 2), 5 (sprint 3) y el 30. Falta que el equipo declare:

- Días reales de cada persona de desarrollo, descontando soporte y otras tareas.
- Disponibilidad del contador y del negocio para aprobar reglas, y en qué fecha.
- Quién hace QA, y si es alguien distinto de quien desarrolla.

Sin estos tres datos el alcance de la sección 4 es solo una propuesta ordenada por prioridad.

---

## 3. Casos

### Caso A — Venta al contado de un vehículo propio

**Lo que dicen las fuentes**
- D1: se factura eligiendo vehículo y cliente. Al confirmar, la unidad sale del inventario disponible y se reconoce el costo.
- D1, asientos: Costo de venta contra Inventario de vehículos; Caja/Banco contra Ingresos por venta de vehículos, con los impuestos que apliquen.
- D1: en importados existen CO₂, marbete y primera placa como cargo adicional o concepto informativo; en compras locales no son cargos automáticos.
- D1, controles: no facturar dos veces el mismo vehículo; no vender uno ya vendido salvo reversión autorizada.
- D2, expediente: conozca su cliente, conduce, cuadre de operación, cierre de operación, declaración de depósitos del cliente, declaración de responsabilidad del comprador y constancia de recepción, reconocimiento de garantía, contrato de venta y reconocimiento de operación.

**Lo que hace hoy el sistema**
- Crea la orden, cobra en caja o banco, reserva el vehículo y emite la factura con NCF o e-CF. Genera el contrato de venta y la factura en PDF, y registra conduces de salida.
- Control de doble venta y doble facturación: la QA de la tarjeta #10 (`docs/qa-10-reglas-de-venta.md`) encontró que un usuario de ventas podía saltárselo insertando la orden directo en la tabla. La corrección está en el PR #83, pendiente de revisión y fusión. Con ella, una unidad con orden abierta o vendida ya no admite otra orden ni otra factura.
- Los otros dos defectos de la auditoría del 2026-11-10 (re-facturar una orden ya facturada y rechazo de precios por un centavo de redondeo) no se volvieron a revisar en esta versión.
- Hay trabajo de contabilidad (motor de asientos, reglas en borrador) en la rama de Briam, sin cuentas ni reglas aprobadas: no se activa.
- No genera ni exige los demás documentos del expediente de forma definitiva: hay trabajo del expediente por orden y de requisitos por modalidad en revisión (#18, #19).
- No tiene campo de descuento.

**Ejemplo propuesto para QA**

| Dato | Valor |
|---|---|
| Vehículo | Propio, compra local, disponible, costo registrado RD$900,000.00 |
| Precio al cliente (ITBIS incluido) | RD$1,180,000.00 |
| Cobro | Transferencia a una cuenta bancaria |

| Resultado esperado | Estado |
|---|---|
| Orden creada, cobro de RD$1,180,000.00 registrado en el banco elegido | Se cumple |
| Factura con base RD$1,000,000.00 e ITBIS RD$180,000.00 | Se cumple |
| Vehículo pasa a vendido y deja de ofrecerse | Se cumple |
| Un segundo intento de vender o facturar el mismo vehículo se rechaza | Se cumple por la RPC; por la vía directa, solo con el PR #83 |
| Rentabilidad del vehículo: venta RD$1,000,000.00, costo RD$900,000.00 | Por verificar en QA (#17) |
| Asientos de costo e ingreso | Sin cuentas ni reglas aprobadas |

**Decisiones pendientes**
- Contabilidad: si en noviembre basta el registro operativo o se exige el asiento.
- Negocio: qué documentos del expediente bloquean el cierre de la venta y cuáles solo se archivan.
- Negocio: quién puede autorizar una reversión de venta.

### Caso B — Consignación

**Lo que dicen las fuentes**
- D1: el vehículo de un tercero se registra sin entrar al inventario contable propio, en un apartado «Inventario en consignación».
- D1, datos: propietario, identificación del vehículo, fecha de recepción, valor acordado con el propietario, precio de venta, comisión pactada, estado de la operación y contrato de consignación.
- D1, contabilidad: cuentas de orden «Vehículos recibidos en consignación» y su contrapartida; no aumenta los activos propios.
- D1, ejemplo: precio de venta RD$1,000,000.00, comisión del dealer RD$50,000.00, propietario RD$950,000.00.
- D1: los vehículos incautados o recuperados siguen este mismo proceso.
- D2 lista la consignación como procedencia, pero no define un expediente propio.

**Lo que hace hoy el sistema** (con los PR #82 y #83, pendientes de revisión)
- Registra propietario y teléfono, fecha de recepción, monto acordado, moneda, precio de venta, comisión en porcentaje (10 % por defecto), referencia del contrato, fecha límite y notas. Las condiciones solo se editan mientras la consignación está vigente (#8).
- El vehículo consignado se puede vender: la orden lo reserva, cancelarla lo devuelve a consignado y facturarla marca la consignación como vendida (#7).
- La emisión de la factura de una unidad consignada está bloqueada hasta que el contador defina la política (#5).
- El valor en inventario del panel excluye las unidades con consignación vigente.
- No calcula la comisión ni lo que se debe al propietario, ni registra ese pago (tarjetas #11 y #12, sprint 2).
- No tiene reporte de inventario en consignación separado (#24, sprint 3).

**Ejemplo para QA (el de D1)**

| Paso | Resultado esperado | Estado |
|---|---|---|
| Recibir el vehículo con valor acordado RD$950,000.00, precio RD$1,000,000.00 y comisión RD$50,000.00 | Aparece en consignación y no suma al inventario propio | Se cumple, con la comisión en porcentaje |
| Vender al contado en RD$1,000,000.00 | Venta ligada a la consignación; cobro registrado | Se cumple hasta el cobro; la factura sigue bloqueada |
| Liquidar | Comisión RD$50,000.00 como ingreso del dealer; RD$950,000.00 por pagar al propietario | No existe (#11) |
| Pagar al propietario | Pago registrado; consignación cerrada | No existe (#12) |
| Devolver sin vender | Vehículo sale de consignación sin efecto en ingresos | Se cumple; se bloquea si hay una orden abierta |

**Decisiones pendientes**
- Contabilidad: quién factura al comprador y por cuánto (el total o solo la comisión), y qué comprobante recibe el propietario. Es lo que desbloquea la factura de unidades consignadas.
- Contabilidad: tratamiento del ITBIS sobre la comisión.
- Negocio: si la comisión es un porcentaje, un monto fijo o la diferencia entre precio y valor acordado; el ejemplo de D1 admite las tres lecturas.
- Negocio: si el vehículo consignado se puede vender financiado.
- Negocio: plazo y forma de pago al propietario.

### Caso C — Permuta

**Lo que dicen las fuentes**
- D1: se hace un comprobante de compra al dueño del vehículo recibido; cuando ese vehículo se vende, es una facturación normal.
- D2, modalidades con permuta: contado con vehículo recibido para completar el pago; financiamiento con vehículo recibido para completar el inicial; banco con vehículo recibido y adicional por Alfa Global.
- D2, expediente de banco con vehículo recibido como parte del inicial: además del expediente de banco, autorización de venta del vehículo recibido, venta firmada del vehículo recibido, conduce del vehículo recibido y pagaré notarial por el monto del vehículo recibido.
- D2 no define expediente para contado con permuta.

**Lo que hace hoy el sistema**
- El inventario admite la procedencia «Canje (trade-in)» y el reporte 607 tiene la columna de permuta.
- La orden de venta no permite recibir un vehículo como parte del pago: no hay vínculo entre la venta y el vehículo recibido, ni valor de permuta que reduzca lo que paga el cliente. Briam lo trabaja en #9, #13 y #15.
- No se genera el comprobante de compra al dueño desde la venta. Una nota de Briam en #30 indica que el flujo no vincula la orden con la unidad recibida ni con su comprobante, y que no se contabiliza con cuentas comodín.

**Ejemplo propuesto para QA (contado con permuta)**

| Dato | Valor |
|---|---|
| Vehículo vendido (ITBIS incluido) | RD$1,180,000.00 |
| Vehículo recibido, valor acordado | RD$400,000.00 |
| Diferencia que paga el cliente | RD$780,000.00 |

| Resultado esperado | Estado |
|---|---|
| La venta registra RD$400,000.00 como permuta y RD$780,000.00 como cobro | No existe |
| El vehículo recibido entra al inventario propio con costo RD$400,000.00 y procedencia permuta | Solo a mano, sin vínculo con la venta |
| Comprobante de compra al dueño por RD$400,000.00 | No existe desde la venta |
| El reporte 607 muestra RD$400,000.00 en permuta | Por verificar |
| Al revender el vehículo recibido, venta normal (Caso A) | Se cumple con las salvedades del Caso A |

**Decisiones pendientes**
- Contabilidad: tipo de comprobante de compra según el dueño sea persona física o empresa, y si lleva retenciones.
- Negocio: quién fija y quién aprueba el valor del vehículo recibido.
- Negocio: expediente de contado con permuta, que D2 no define.
- Negocio: si el vehículo recibido puede revenderse antes de completar su traspaso.

---

## 4. Alcance propuesto para fin de mes

Es una recomendación en orden de prioridad; el corte lo fija la capacidad de la sección 2.

| # | Entrega | Tarjetas | Estado a 2026-11-12 | Depende de |
|---|---|---|---|---|
| 1 | Caso A sin doble venta ni doble factura | #7, #10 | PR #82 y #83 en revisión | Nada |
| 2 | Reglas aprobadas de consignación, permuta y políticas contables | #4, #5 | Borradores | Negocio y contador |
| 3 | Consignación: datos de D1 e inventario separado | #8, #24 | #8 en revisión; reporte pendiente | Entrega 2, parte de negocio |
| 4 | Permuta en la venta al contado | #9, #13, #15 | Briam, sprint 1 y 2 | Entrega 2 |
| 5 | Venta y liquidación de consignación | #11, #12 | Sprint 2 | Entrega 2, parte contable |
| 6 | Expediente por orden, checklist por modalidad y plantillas | #18, #19, #20 | Sprint 3; hay avance en la rama de Briam | Modelos oficiales aprobados |
| 7 | Contabilidad inicial: cuentas, períodos, diario e integración | #21, #22, #23, #25 | Sprint 3; motor en la rama de Briam sin activar | Entrega 2, contador designado |
| 8 | Acuerdos, calendario, checklist y recordatorios del CRM | #33, #35, #36, #37, #34 | Sin fecha prometida | Estimación pendiente |
| 9 | QA integral y decisión de entrega | #17, #26 | Sprint 2 y 30 de noviembre | Todo lo anterior |

## 5. Aplazado

| Tema | Motivo | Fecha de decisión |
|---|---|---|
| Recuperaciones (#27 y #28) | Se retoman después de completar todo el alcance ERP/CRM actual | _pendiente_ |
| Flujo de efectivo, extractos y conciliación bancaria automática (#48) | Excluido de #30 por decisión de Producto del 2026-11-11 | _pendiente_ |
| Activación de contabilidad productiva | Requiere reglas, apertura y saldos aprobados por el contador | _pendiente_ |
| Modelos de documentos más allá de los priorizados | Faltan los originales aprobados, custodio y variables | _pendiente_ |
| Financiamiento interno Alfa Global y sus variantes de interés y gastos de cierre | D2 no da tasas, importes ni reglas; depende de #5 | _pendiente_ |
| Permuta combinada con financiamiento | Depende de la permuta al contado y de las reglas de financiamiento | _pendiente_ |
| Captación de marketing (calculadora de cuotas, citas) | Fuera de D1 y D2 | _pendiente_ |

## 6. Dependencias

- Las decisiones operativas y contables (#5) se aprueban antes de implementar cada flujo que afectan. La entrega 1 no depende de ninguna.
- Cambios de proceso requieren confirmación del negocio; políticas contables, del contador.
- Cualquier cambio de fecha obliga a revisar capacidad y dependencias.

## 7. Registro de aprobación

| Elemento | Aprobado por | Fecha | Evidencia |
|---|---|---|---|
| Responsables (sección 1) | | | |
| Capacidad (sección 2) | | | |
| Caso A | | | |
| Caso B | | | |
| Caso C | | | |
| Alcance (sección 4) | | | |
| Aplazado (sección 5) | | | |

**Revisor:** _pendiente_ · **Fecha de revisión:** _pendiente_
