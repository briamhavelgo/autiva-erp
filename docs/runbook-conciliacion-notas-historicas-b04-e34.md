# Conciliación de notas históricas B04/E34 de proveedor

Guía de revisión manual. No clasifica ni corrige documentos automáticamente y no sustituye el criterio fiscal del contador.

## Detección y revisión

1. Prepara un inventario de documentos de proveedor cuyo NCF empiece por **B04** o **E34**. Identifica por separado cuáles fueron registrados antes de la clasificación por NCF. En esta versión, los documentos ya existentes conservan `invoice`; la migración no reescribe su historia contable.
2. Revisa cada candidato individualmente y cruza:
   - el comprobante original y la nota, su emisor, NCF relacionado, fecha, moneda, importes y soporte documental disponible;
   - el proveedor y la cuenta por pagar (CxP) vinculada, su saldo y las aplicaciones o pagos relacionados;
   - el evento y el asiento contable generado, incluyendo fecha, cuentas e importes, contra el tratamiento registrado para la compra original;
   - el registro y exportación del **606** del período pertinente, y los valores de compras/ITBIS en **IT-1** de ese período y los relacionados.
3. Usa el 606 como **punto de inicio para localizar compras reportadas**, no como evidencia suficiente de que la nota, la CxP, el asiento y el IT-1 estén conciliados. No se presume que exista un reporte integral que reúna esos registros: contrasta las fuentes disponibles y conserva referencias o copias de la evidencia consultada.
4. Documenta por candidato: NCF de la nota y del comprobante relacionado, proveedor, períodos revisados, hallazgos y diferencias, evidencia consultada, decisión propuesta, fecha de revisión, responsable y alcance de la revisión. Registra explícitamente lo que no pudo verificarse.
5. Somete la conciliación y el tratamiento propuesto al **contador responsable** y conserva su aprobación, con fecha y alcance. No cambies registros ni presentes una decisión fiscal como aprobada antes de obtenerla.

## Bloqueo preventivo del IT-1

En declaraciones, el mes afectado queda bloqueado para calcular o exportar el IT-1 cuando contiene documentos activos B04/E34 que aún figuran como `invoice`. El filtro usa el NCF, el tipo guardado, estado activo y período de emisión; los demás meses y el IR-17 siguen disponibles. El aviso solicita conciliación contable y aprobación. Este control no reclasifica ni modifica documentos.

## Pendiente de aprobación

La conciliación de los períodos afectados y la autorización del contador para cualquier uso o tratamiento fiscal permanecen pendientes hasta su revisión y aprobación expresa. Esta guía no define política fiscal ni ordena backfill o SQL remoto. El bloqueo preventivo del dashboard solo cubre el cálculo/exportación de IT-1 del mes afectado; no implica que la conciliación o el tratamiento fiscal estén aprobados.
