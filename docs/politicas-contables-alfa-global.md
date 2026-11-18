# Políticas contables y relación con Alfa Global

**Estado:** borrador de preguntas y propuestas para el contador y el negocio (tarjeta #5). Nada de este documento está aprobado. Las cuentas, impuestos y asientos son **requisitos preliminares**: solo el contador responsable puede aprobarlos.
**Fecha:** 2026-11-12.
**Fuentes:** D1 «Desarrollo del Sistema de Gestión de Vehículos» (D1), D2 «Reporte proceso de ventas de vehículos» (D2), notas del negocio registradas en las tarjetas #27 y #28, y `docs/diseno-contabilidad-general.md` (propuesta técnica, no política).

Cada punto separa lo que dicen las fuentes, las opciones y lo que decide el contador. Las opciones son propuestas para elegir; no se recomienda ninguna como correcta.

---

## 1. Relación con Alfa Global

**Lo que dicen las fuentes**
- D2 usa Alfa Global como financiador interno: financiamiento del total del precio, o como completivo del inicial cuando hay banco, con variantes de interés y gastos de cierre.
- D2 incluye en esos expedientes documentos propios de Alfa Global: solicitud de crédito, carta de aprobación, carta de autorización de depósito, contrato de garantía mobiliaria y pagaré notarial.
- Nota del negocio (tarjeta #27): el banco incauta créditos bancarios; Alfa Global u otra financiera recibe y gestiona sus unidades y puede entregarlas en consignación al dealer; si el dealer dio la facilidad, la unidad regresa al dealer. Esa nota no determina titularidad legal ni efecto sobre la deuda.
- Ninguna fuente dice si Alfa Global es una persona jurídica distinta del dealer.

**Preguntas para el negocio y el contador** (cada respuesta con fecha y firmante)

| # | Pregunta | Respuesta |
|---|---|---|
| 1 | ¿Alfa Global es una entidad separada del dealer? Si lo es, ¿tiene relación de propiedad con él? | |
| 2 | En un financiamiento interno, ¿quién emite la factura de venta al cliente? | |
| 3 | ¿Quién concede el crédito y es dueño de la cuenta por cobrar y del pagaré? | |
| 4 | ¿Quién cobra las cuotas y a qué cuenta bancaria entran? | |
| 5 | ¿Quién cobra los gastos de cierre y los intereses, y quién los reconoce como ingreso? | |
| 6 | ¿El dealer recibe el precio completo al vender, o solo cuando Alfa Global desembolsa? ¿En qué plazo? | |
| 7 | ¿Cada entidad lleva su contabilidad y sus comprobantes fiscales por separado? | |
| 8 | ¿Qué pasa con el vehículo y con la deuda si el cliente no paga y la unidad se recupera? | |

**Opciones de estructura** (para elegir una con el contador)

| Opción | Descripción | Efecto en el sistema |
|---|---|---|
| A | Alfa Global es parte del mismo dealer | Un solo libro; el financiamiento interno es una cuenta por cobrar del dealer |
| B | Alfa Global es una entidad relacionada y separada | Dos libros; operaciones entre entidades con cuentas de relacionadas |
| C | Alfa Global es un financiador independiente | El dealer cobra de Alfa Global como cliente o tercero financiador |

La propuesta técnica ya prevé «libros por dealer con entidades separadas cuando corresponda». Hoy el sistema modela una entidad por dealer; la opción B exigiría decidir cómo se representa la segunda entidad.

---

## 2. Políticas a aprobar

| # | Tema | Lo que dicen las fuentes | Qué decide el contador |
|---|---|---|---|
| 1 | Base y marco contable | D1 no lo define. La propuesta técnica supone base de devengo. | Base, marco aplicable, período fiscal y calendario de cierre |
| 2 | Catálogo de cuentas | D1 nombra cuentas de forma conceptual (Inventario de vehículos, Costo de venta, Ingresos por venta, Cuentas por cobrar, Caja/Banco, Vehículos recibidos en consignación y su contrapartida). No hay plan de cuentas. | Catálogo oficial o plantilla inicial, y códigos |
| 3 | Moneda y tasa | Producto definió (2026-11-18) DOP base con tasa Banco Central por propósito: fecha de adquisición/CIF para costo histórico y fecha de factura para ingreso; redondeo a 2 decimales (mitad hacia arriba). | Confirmación formal del contador sobre fuente, fecha de tasa, redondeo y diferencias de cambio |
| 4 | Reconocimiento del ingreso | D1: al confirmar la factura se reconoce el ingreso. | Momento exacto (factura, entrega, cobro) para contado, crédito y financiamiento |
| 5 | Costo de venta e inventario | D1: el costo sale del valor contable registrado de la unidad al confirmar la factura. Producto definió (2026-11-18) capitalizar adquisición + flete/aduana/impuestos de importación y reparaciones previas a la venta, y llevar gastos administrativos o posteriores a la venta como gasto del período. | Confirmación formal del contador sobre la matriz de capitalización y gastos posteriores |
| 6 | ITBIS y otros impuestos | D1: los asientos incorporan impuestos cuando aplique. | Mapeo de ITBIS, retenciones y anticipos; tratamiento de placa, CO₂ y marbete |
| 7 | Reversos y anulaciones | D1: no vender uno ya vendido salvo reversión autorizada; no modificar asientos contabilizados sin procedimiento autorizado. | Quién autoriza, con qué soporte y en qué período se registra el reverso |
| 8 | Cierre y apertura | La propuesta técnica pide cierres mensuales, bloqueo y reapertura controlada. | Quién cierra y quién puede reabrir; fecha de corte y saldos iniciales |
| 9 | Consignación | Ver sección 3 | Ver sección 3 |
| 10 | Permuta | D1: comprobante de compra al dueño del vehículo recibido. | Valoración, tipo de comprobante y retenciones |
| 11 | Financiamiento y gastos de cierre | D2 menciona variantes con y sin interés y con y sin gastos de cierre, sin importes. | Reconocimiento de intereses y de gastos de cierre; quién los cobra |

---

## 3. Consignación: la decisión que hoy bloquea el sistema

La factura de una unidad consignada está bloqueada en el sistema hasta que se decida esto.

**Lo que dicen las fuentes**
- D1: el vehículo de un tercero no entra al inventario propio; se controla con cuentas de orden o registros auxiliares.
- D1, ejemplo: venta RD$1,000,000.00; comisión del dealer RD$50,000.00; propietario RD$950,000.00.
- D1 no define el asiento de la comisión, el pago al propietario ni el ITBIS sobre la comisión.

**Opciones** (los nombres de cuenta son conceptuales; el contador fija las reales)

| Opción | Quién factura al comprador | Asiento al cobrar (importes del ejemplo) | Asiento al liquidar |
|---|---|---|---|
| 1. El dealer factura el total | El dealer, por RD$1,000,000.00 | Débito Caja/Banco 1,000,000 · Crédito Ingreso por venta 1,000,000 | Débito Costo de la consignación 950,000 · Crédito Por pagar al propietario 950,000; la comisión queda como la diferencia |
| 2. El dealer actúa como agente | El propietario o el dealer a su nombre; el dealer registra solo la comisión | Débito Caja/Banco 1,000,000 · Crédito Por pagar al propietario 950,000 · Crédito Ingreso por comisión 50,000 | Pago al propietario: Débito Por pagar 950,000 · Crédito Caja/Banco 950,000 |

El contador debe decir cuál aplica, cómo se trata el ITBIS de la comisión o de la venta, y qué comprobante recibe el propietario. Mientras tanto, la factura de unidades consignadas sigue bloqueada, como pide la tarjeta: no se inicia una regla que dependa de una decisión pendiente.

Pregunta de negocio asociada: si la comisión es porcentaje, monto fijo o la diferencia entre precio y valor acordado. El ejemplo de D1 admite las tres lecturas.

---

## 4. Ejemplos contables balanceados para aprobar

El contador debe aprobar, corregir o rechazar cada ejemplo. Los importes son ilustrativos. Cada uno debe quedar con débitos iguales a créditos, la operación de origen y la unidad.

| # | Ejemplo | Base en D1 | Estado |
|---|---|---|---|
| E1 | Venta al contado de un vehículo propio | Sí: costo de venta contra inventario; caja o banco contra ingreso | Pendiente |
| E2 | Venta a crédito de un vehículo propio | Sí: cuentas por cobrar contra ingreso | Pendiente |
| E3 | Consignación: venta, comisión y pago al propietario (sección 3) | Parcial: solo los importes | Pendiente |
| E4 | Permuta: compra del vehículo recibido y venta del vehículo entregado | Parcial: solo el comprobante de compra | Pendiente |
| E5 | Financiamiento interno por Alfa Global (según la estructura de la sección 1) | No | Pendiente |
| E6 | Reverso de una venta | Parcial: «reversión autorizada» | Pendiente |

---

## 5. Efecto en las tarjetas

| Tarjeta | Qué desbloquea esta decisión |
|---|---|
| #7 | Quitar el bloqueo de facturación de unidades consignadas |
| #11, #12 | Liquidación al propietario y pago |
| #14, #16 | Reparto banco, dealer y permuta; gastos de cierre |
| #21, #22, #23 | Cuentas, diario e integración de factura, costo y cobro |
| #30, #31, #32 | Cobertura contable, rentabilidad histórica y política de cargos |

Briam tiene en su rama el motor de asientos y las reglas en borrador, con la activación pendiente de esta aprobación. No se habilita contabilidad productiva sin reglas, apertura y saldos aprobados y sin conciliación demostrada.

## 6. Registro de aprobación

| Elemento | Aprobado por | Fecha | Evidencia |
|---|---|---|---|
| Contador designado (nombre y entidad que cubre) | | | |
| Estructura con Alfa Global (sección 1) | | | |
| Políticas 1 a 11 (sección 2) | | | |
| Consignación (sección 3) | | | |
| Ejemplos E1 a E6 (sección 4) | | | |

**Revisor:** _pendiente_ · **Fecha de revisión:** _pendiente_
