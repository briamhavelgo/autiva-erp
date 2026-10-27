# Diseño propuesto: contabilidad general

## Objetivo y límite

El alcance confirmado por negocio es una contabilidad integrada y lo más completa posible. El ERP actual registra movimientos de caja/banco, CxC, CxP, comisiones, costos de vehículos y reportes fiscales, pero no produce un libro de doble partida ni estados financieros.

Este documento convierte esa necesidad en una propuesta funcional para revisión del contador responsable. No fija políticas contables, tratamientos tributarios ni el catálogo oficial de una entidad; esos puntos requieren aprobación antes de generar asientos productivos.

## Resultado funcional propuesto

El módulo debe permitir que cada dealer lleve una contabilidad de acumulación (devengo) con:

- Catálogo de cuentas configurable, jerárquico y con cuentas de control para bancos/caja, clientes, proveedores, inventario, impuestos, ingresos, costos, gastos, activos y patrimonio.
- Asientos manuales y automáticos con débitos/créditos balanceados, referencias a documentos origen, fecha contable, período, sucursal, centro de costo y moneda.
- Mayor general, diario, balance de comprobación, balance general, estado de resultados y flujo de efectivo indirecto, con filtros por período, cuenta y dimensiones.
- Cierres mensuales y anuales, bloqueo de períodos, asientos de ajuste, reversos trazables y apertura del siguiente período.
- Conciliación bancaria desde CSV/XLSX, prevención de duplicados, coincidencia uno-a-uno y agrupada, partidas pendientes, ajustes aprobados y cierre auditable.
- Saldos iniciales y carga controlada de balance de apertura, más una conciliación contra auxiliares de CxC, CxP, caja/bancos e inventario.
- Operación DOP/USD: moneda original, tasa por fecha y valores equivalentes en DOP; ganancias/pérdidas cambiarias realizadas en cobros/pagos y revaluación según política aprobada.
- Auditoría de creación, aprobación, contabilización, reverso, cierre, reapertura y exportación; los asientos contabilizados son inmutables y se corrigen con reverso y asiento nuevo.

El catálogo y las reglas de contabilización deben ser editables por dealer y con plantillas iniciales para concesionarios. No se debe codificar como universal un plan de cuentas o tratamiento fiscal sin validarlo con el contador de cada entidad.

## Integración con operaciones existentes

Los registros fiscales y contables son complementarios. La DGII describe el 606 como reporte de compras que sustenta costos/gastos, créditos de ITBIS y retenciones; el 607 informa ventas; el 608, comprobantes anulados; y el 609, pagos al exterior. El mayor debe poder conciliarse con esos expedientes, sin tratar el archivo fiscal como sustituto del asiento contable. [DGII: Formatos de envío](https://dgii.gov.do/cicloContribuyente/obligacionesTributarias/remisionInformacion/Paginas/formatoEnvioDatos.aspx)

| Evento origen | Asiento conceptual que debe generar | Política pendiente de aprobación |
| --- | --- | --- |
| Factura de venta emitida | CxC/efectivo contra ingresos, ITBIS por pagar y otras cuentas de liquidación; registrar costo de venta e inventario según el momento de reconocimiento | Momento de reconocimiento, presentación de tasas DGII, descuentos y cuentas exactas |
| Cobro de cliente | Caja/banco contra CxC; separar retenciones de ITBIS y otros créditos fiscales según corresponda | Clasificación de retenciones y tratamiento de diferencias de cambio |
| Compra/factura de proveedor | Inventario/activo/gasto e ITBIS acreditable elegible contra CxP; relacionar costo del vehículo y documento 606 | Capitalización de CIF, flete, aduanas, tasas y elegibilidad fiscal |
| Pago a proveedor | CxP contra caja/banco y pasivos por retenciones | Cuentas de retenciones y fecha de devengo |
| Nota E33/E34 aceptada | Ajuste de ingreso, CxC/impuesto y/o costo relacionado | Mapeo por tipo/código de modificación y consistencia con ledger actual |
| Anulación aceptada / cancelación local autorizada | Reversión compensatoria vinculada al asiento y comprobante original | Período abierto/cerrado, fecha efectiva y regla de reverso |
| Comisión devengada y pagada | Gasto/comisión por pagar; luego cancelación con caja/banco | Base imponible, fecha de devengo y cuentas |
| Movimiento manual de caja/banco | Cuenta seleccionada contra contrapartida; solicitar cuenta cuando la categoría no permita inferencia segura | Catálogo, aprobaciones y categorías válidas |
| Compra/consumo de piezas de taller | Inventario de repuestos, costo de reparación o gasto, y cuenta por pagar/caja | Requiere primero definir catálogo y control de existencias del taller |

Cada evento de negocio debe producir cero o un grupo idempotente de asientos por origen. Los RPCs actuales que crean facturas, cobros, pagos y ajustes son puntos naturales de integración; el cliente no escribe directamente al ledger.

## Modelo técnico de alto nivel

- `accounting_accounts`: cuenta por dealer, código, nombre, tipo/naturaleza, cuenta padre, estado, uso permitido y si acepta contabilización directa.
- `accounting_periods`: dealer, fecha inicial/final, estado abierto/cerrado/bloqueado, actor y marca de cierre/reapertura.
- `journal_entries`: cabecera, número interno, fecha contable, período, origen único, estado borrador/contabilizado/reversado, moneda, tasa, creador/aprobador, asiento reversado y descripción sin PII.
- `journal_lines`: cuenta, débito/crédito DOP, importe/moneda de origen, tasa, sucursal, centro de costo y referencias a cliente/proveedor/vehículo cuando aplique.
- `accounting_posting_rules`: asignación configurable por tipo de operación, impuesto, moneda, NCF, categoría fiscal y dealer.
- `bank_statement_imports` y `bank_statement_lines`: archivo privado, hash, cuenta y período; filas normalizadas, clave de deduplicación, estado y relaciones de conciliación.
- RPCs `post_journal_entry`, `reverse_journal_entry`, `close_accounting_period` y `reopen_accounting_period`: validan balance, acceso por dealer, período, permisos, idempotencia y auditoría. Separar funciones de servicio para contabilizaciones automáticas de acciones manuales aprobadas.
- RLS por `dealer_id`; configuración solo owner/admin/finance; contabilización y reversos con permiso de finanzas y segregación de aprobación configurable. Ejecución de funciones revocada a `PUBLIC`/`anon` y concedida explícitamente.

Montos y tasas deben usar `numeric`, no punto flotante. Los reportes se derivan de asientos contabilizados y conservan los filtros que permitan reconciliar cada total con sus líneas y documentos fuente.

## Secuencia de implementación

1. Aprobar base de devengo, catálogo de cuentas, dimensiones, moneda base, política de redondeo, períodos y tratamiento de impuestos con el contador.
2. Diseñar esquema, privilegios/RLS y RPCs inmutables; migrar sin reset y probar balance, idempotencia, reversos, cierre y aislamiento entre dealers.
3. Implementar catálogo, períodos, diario manual y mayor con experiencia owner/admin/finance; cargar saldos iniciales en un sandbox y cuadrar con auxiliares.
4. Automatizar en orden: ventas/costo de inventario, compras/606, cobros y retenciones, pagos/609, notas/anulaciones, comisiones y tesorería.
5. Añadir balance de comprobación, mayor, balance general, resultados y flujo de efectivo; contrastar cada reporte con asientos controlados y el contador.
6. Añadir importación y conciliación bancaria con flujo de revisión, aprobación de ajustes y cierre.
7. Definir soporte posterior para depreciación de activos fijos, presupuestos, consolidación u otras necesidades solo si el negocio las confirma.

La salida a producción requiere balance de apertura firmado, validación de ejemplos reales anonimizados, coincidencia de auxiliares y estados, prueba de cierre/reapertura, restauración verificada y aprobación del contador. El histórico previo no debe convertirse automáticamente sin una estrategia de migración y conciliación aceptada.

## Retención y referencias

El Código Tributario dominicano requiere conservar ordenadamente durante diez años los libros de contabilidad y documentos relacionados con las operaciones. El ledger y sus evidencias deben seguir la misma política de retención/inmutabilidad que el expediente fiscal del ERP. [Ley 11-92, artículo 50(h)](https://dgii.gov.do/transparencia/marcoLegal/Documents/Leyes/11-92.pdf)

La Fundación IFRS publica una edición 2025 de la Norma para las PYMES, efectiva para períodos que comiencen desde el 1 de enero de 2027, con opción de adopción anticipada. Esto no determina por sí solo qué marco aplica a cada dealer dominicano; el contador debe seleccionar el marco y documentar la política elegida. [IFRS: IFRS for SMEs](https://www.ifrs.org/issued-standards/ifrs-for-smes/)

## Decisiones que debe confirmar el contador responsable

- Base de registro y marco contable aplicable; período fiscal y calendario de cierre.
- Catálogo de cuentas a importar o plantilla inicial que debe usar cada dealer.
- Política de inventario de vehículos: costos capitalizables, moneda, costo de venta y punto de reconocimiento.
- Mapeo de ITBIS, anticipos/retenciones, tasas, notas, B17 y cuentas relacionadas a 606/607/608/609.
- Tratamiento de financiamiento, retenciones en cobros, comisiones, diferencias de cambio y ajustes retroactivos.
- Saldos iniciales y fecha de corte; niveles de aprobación y quién puede reabrir un período.
- Formato y banco(s) a soportar primero en la conciliación.
- Reportes obligatorios, agrupaciones por sucursal/centro de costo y exportaciones necesarias.
