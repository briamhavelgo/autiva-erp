# **Desarrollo del Sistema de Gestión de Vehículos** 

# **1. OBJETIVO** 

Establecer los requerimientos funcionales y contables necesarios para el desarrollo del sistema de gestión de vehículos de la empresa. 

El sistema deberá permitir administrar los diferentes tipos de operaciones comerciales, mantener un control individualizado de los vehículos, organizar la documentación y generar automáticamente los registros contables correspondientes. 

Se contemplan las siguientes modalidades: 

1. Vehículos importados. 

2. Vehículos adquiridos en el mercado local. 

3. Vehículos recibidos en consignación. 

4. Vehículos recibidos como permuta. 

5. Vehículos incautados o recuperados. 

# **MÓDULO DE VENTA DE VEHÍCULOS PROPIOS** 

Este módulo aplicará a vehículos importados y adquiridos localmente que sean propiedad de la empresa. 

# **Generación de factura** 

El sistema deberá permitir generar facturas de venta, seleccionando previamente el vehículo y el cliente. 

Al confirmar la factura, deberá ejecutar automáticamente los procesos contables correspondientes. 

# **Afectación del inventario** 

Cuando una factura sea confirmada, el sistema deberá disminuir la unidad del inventario disponible y reconocer el costo de venta. 

**Asiento contable automático:** 

|**Cuenta**|**Débito**|**Crédito**|
|---|---|---|
|Costo de venta de vehículos|XXX||
|Inventario de vehículos||XXX| 

El costo deberá obtenerse automáticamente del valor contable registrado para la unidad vendida. 

# **Facturación a crédito** 

Cuando se seleccione la modalidad de venta a crédito, el sistema deberá generar el siguiente asiento: 

|**Cuenta**|**Débito**|**Crédito**| 
|---|---|---|
|Cuentas por cobrar a clientes|XXX||
|Ingresos por venta de vehículos||XXX| 

La factura deberá quedar vinculada al módulo de cuentas por cobrar. 

# **Facturación al contado** 

Cuando se seleccione la modalidad de venta al contado, el sistema deberá generar: 

|**Cuenta**|**Débito**|**Crédito**|
|---|---|---|
|Caja/Banco|XXX| 
|Ingresos por venta de vehículos||XXX| 

Cuando el pago sea mediante transferencia, tarjeta u otro medio, deberá utilizarse la cuenta contable correspondiente. 

Los asientos deberán incorporar los impuestos aplicables, cuando corresponda. 

# **Conceptos adicionales de facturación** 

Para vehículos importados, el sistema deberá contemplar campos específicos para: 

- CO₂. 

- Marbete. 

- Primera placa. 

Estos conceptos deberán poder configurarse como cargos adicionales o conceptos informativos, según corresponda. 

Para vehículos adquiridos localmente, estos campos no deberán aparecer como cargos automáticos, salvo que la operación requiera incluirlos. 

# **MÓDULO DE VEHÍCULOS EN CONSIGNACIÓN** 

# **Registro inicial** 

El sistema deberá permitir registrar vehículos recibidos de terceros para su comercialización, sin incorporarlos automáticamente al inventario contable propiedad de la empresa. 

Deberá existir un apartado independiente denominado **Inventario en consignación** . 

# **Información requerida** 

- Datos del propietario. 

- Identificación del vehículo. 

- Fecha de recepción. 

- Valor acordado con el propietario. 

- Precio de venta. 

- Comisión pactada. 

- Estado de la operación. 

- Contrato de consignación. 

# **Tratamiento contable** 

Los vehículos recibidos en consignación deberán mantenerse separados del inventario propio. 

Para su control, el sistema deberá permitir utilizar cuentas de orden o registros auxiliares. 

# **Cuentas de control propuestas:** 

- Vehículos recibidos en consignación. 

- Contrapartida de vehículos recibidos en consignación. 

El valor registrado no deberá incrementar los activos propios de la empresa. 

# **Ejemplo:** 

Precio de venta: RD$1,000,000.00 Comisión del dealer: RD$50,000.00 Monto correspondiente al propietario: RD$950,000.00 

# **MÓDULO DE VEHÍCULOS RECIBIDOS COMO PERMUTA** 

# **Registro de la operación** 

Para este apartado se hace un comprobante de compra al dueño del vehículo y cuando se vaya a vender se hace una facturación normal. 

# **MÓDULO DE VEHÍCULOS INCAUTADOS O RECUPERADOS** 

Para este módulo, sería el proceso de los vehículos a consignación. 

# **8. INTEGRACIÓN AUTOMÁTICA CON CONTABILIDAD** 

Todos los módulos deberán integrarse con el sistema contable. 

Se requiere que las operaciones confirmadas generen automáticamente los asientos correspondientes, de acuerdo con su naturaleza. 

# **Funcionalidades principales** 

- Generación automática de asientos de diario. 

- Actualización del inventario contable. 

- Registro de ingresos por ventas. 

- Reconocimiento de costos de ventas. 

- Registro de cuentas por cobrar. 

- Registro de cobros. 

- Registro de ingresos por comisiones. 

- Control de vehículos de terceros. 

- Consulta de asientos generados por cada vehículo. 

Cada asiento deberá conservar una referencia a la operación que lo originó. 

El sistema deberá impedir la duplicación de registros contables cuando una operación sea procesada más de una vez. 

# **9. REPORTES REQUERIDOS** 

El sistema deberá permitir generar, como mínimo, los siguientes reportes: 

|**Reporte**|**Información requerida**| 
|---|---|
|Inventario general|Vehículos propios disponibles y su costo|
|Inventario en consignación|Vehículos de terceros y propietarios|
|Vehículos recuperados|Unidades recuperadas y préstamos relacionados
|Ventas de vehículos|Facturas, clientes, fechas e importes| 
|Costo de venta|Costo contable de cada vehículo vendido| 
|Rentabilidad por vehículo|Precio de venta, costo y margen|
|Cuentas por cobrar|Facturas pendientes de cobro|
|Historial por vehículo|Movimientos comerciales y contables de cada unidad|

Los reportes deberán contar con filtros por fechas, tipo de operación, estado del vehículo y usuario responsable. 

# **10. CONTROLES Y VALIDACIONES DEL SISTEMA** 

Para garantizar la confiabilidad de la información, se deberán implementar los siguientes controles: 

1. No permitir facturar dos veces el mismo vehículo como una venta nueva. 

2. No permitir vender un vehículo que ya figuré como vendido, salvo mediante un proceso autorizado de reversión. 

3. Mantener separados los vehículos propios de los recibidos en consignación. 

4. Validar los documentos obligatorios antes de confirmar operaciones. 

5. Impedir la modificación de asientos contabilizados sin un procedimiento autorizado. 

6. Registrar el usuario, fecha y hora de cada operación. 

7. Permitir consultar el historial de modificaciones. 

8. Establecer permisos diferenciados para los departamentos involucrados. 

9. Generar alertas cuando existan datos incompletos. 

10. Mantener trazabilidad entre vehículo, factura, cobro y asiento contable. 

