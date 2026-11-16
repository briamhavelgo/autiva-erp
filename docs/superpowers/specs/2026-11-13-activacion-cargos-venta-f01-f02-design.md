# Diseño: activación segura de cargos de venta F-01/F-02

**Fecha:** 2026-11-13  
**Estado:** propuesta para revisión; no activa la política ni autoriza un despliegue.

## Intención

Preparar una activación versionada por dealer para que F-01/F-02 gobierne únicamente órdenes de venta nuevas desde el instante efectivo. No se deben reescribir órdenes, facturas, cargos ni snapshots existentes. El flujo debe derivar las reglas en el servidor desde el vehículo y la versión de política persistidos, no desde campos enviados por el navegador.

La decisión de Producto aprobó estos modos: importado `informational`; local sin cargos automáticos; compra a dealer `included` solo con soporte y precio pactado; y `additional` solo con motivo y aprobación de Finanzas. Esto no aprueba tasas, bases, ITBIS, XML ni redondeo fiscal. Los documentos D1/D2 disponibles no identifican a un profesional ni contienen fecha o firma; la afirmación de aprobación de la contadora no permite completar esos datos por inferencia.

## Estado actual investigado

- `dealer_sale_fee_policy_versions` y Configuración solo crean/listan `draft`; el RPC de ventas no consulta esa tabla.
- `createSaleOrderAction` carga el vehículo desde la base de datos, calcula los cargos en el servidor, bloquea `additional` e `included` y, sin selección, usa `informational`.
- Las dos RPC de creación —venta normal y handoff de prospecto/cotización— persisten `sale_order_fees` en la misma transacción. La factura copia esos cargos a `invoices.fee_breakdown`; las filas quedan protegidas al facturar.
- `vehicles.source` es texto libre. El formulario actual usa `purchase`, `import`, `auction_copart`, `auction_manheim`, `dealer_purchase`, `trade_in` y `consignment`. La UI/tracking respalda los cuatro primeros como importación y `dealer_purchase` como compra a dealer. No hay un origen local de compra inequívoco en el formulario; `trade_in` es una modalidad separada y no se debe mapear automáticamente. `consignment` está separado del inventario propio y el flujo normal de venta ya rechaza su estado.
- `dealer_purchase` conserva precio, moneda, proveedor, factura y orden de compra. Hay documentos fiscales privados vinculables a una orden de compra, pero su NCF tiene formato fiscal obligatorio; eso no cubre cualquier factura/soporte no fiscal.

## Propuesta

### 1. Borrador completo y mapeo explícito

Mantener versiones inmutables por dealer y ampliar la configuración del borrador para guardar un mapa explícito de cada valor `vehicles.source` a `imported`, `local`, `dealer_purchase` o `excluded`. Los valores mostrados en Configuración deben provenir de ese dealer; valores desconocidos que aparezcan posteriormente no heredan una clasificación por defecto.

Como preselección revisable, el código actual respalda `purchase`, `import`, `auction_copart` y `auction_manheim` → `imported`, y `dealer_purchase` → `dealer_purchase`. `trade_in` queda sin seleccionar hasta revisión humana. `consignment` queda excluido del flujo de vehículos propios. Un origen que siga sin mapear bloquea la activación si corresponde a inventario vendible; después de activar, una venta de origen no mapeado falla cerrada hasta que una nueva versión lo clasifique.

Al cambiar el formato de reglas, crear borradores con `schema_version: 2`. Borradores v1 existentes siguen siendo borradores y no se reinterpretan ni se activan.

### 2. Evidencia y acción de activación

Agregar a Configuración una acción separada de “Activar versión”. Solo owner/admin activos del mismo dealer pueden usarla. La acción requiere:

- nombre y función del profesional que aprobó la matriz;
- fecha de aprobación y referencia;
- copia PDF del soporte de aprobación en almacenamiento privado, validada por tamaño y cabecera `%PDF-` (esto no valida una firma digital);
- mapa de orígenes completo para el inventario vendible del dealer;
- que la regla de cargos adicionales siga explícitamente bloqueada.

La aplicación registra la evidencia declarada y la identidad del actor que activa; no certifica la autoridad profesional ni valida una firma externa. Si no se suministran los datos y el soporte reales, la activación debe seguir bloqueada.

El RPC de activación valida nuevamente actor/dealer/rol, versión draft y prerrequisitos; serializa activaciones con un lock corto sobre la fila del dealer; marca la versión anterior como superseded y activa la nueva en una transacción. La hora efectiva la genera la base de datos al confirmar la activación, se muestra en `America/Santo_Domingo` y no admite retroactividad. La fecha de venta enviada por el usuario no determina qué política aplica. No se incluye programación futura en esta primera versión.

La tabla conserva la evidencia, el aprobador declarado, actor y hora de activación; no permite editar las reglas de una versión activa. Mantener RLS por `dealer_id`, sin DML directo para authenticated, y conceder `EXECUTE` solo al rol de servidor. La escritura continúa vía RPC con validación explícita de actor, siguiendo el patrón de los borradores actuales.

### 3. Evidencia de compra a dealer

Para `dealer_purchase`, usar el precio/moneda de compra y la orden/partida vinculadas al VIN. Validar la partida del mismo dealer/VIN con aritmética decimal exacta: `purchase_order_items.amount + purchase_order_items.itbis = vehicles.purchase_price`, y que moneda de partida, orden y vehículo coincidan. No convertir monedas ni comparar contra el precio de lista. El total de la orden completa no sustituye la partida por vehículo.

Reutilizar `supplier_tax_documents` cuando exista un documento fiscal `active`, con archivo almacenado, NCF coincidente y vínculo a la misma orden. Para facturas u otro soporte no fiscal, agregar un adjunto privado enlazado a `purchase_orders`, con referencia y tipo de soporte (`dealer_invoice`, `purchase_agreement` u `other`), en los formatos que ya valida el flujo 606 (PDF/XML/JPEG/PNG, máximo 10 MB y contenido verificado). El adjunto empieza `active`; solo una acción con `withPermission("purchases")` puede marcarlo `voided` con motivo, actor y fecha, y el archivo no se borra. No se añade una aprobación de Finanzas por adjunto: la presencia y vigencia del archivo satisfacen el control técnico, pero la aplicación no juzga su contenido ni validez legal. No relajar las restricciones fiscales de `supplier_tax_documents`.

Si falta precio, partida, moneda coincidente o soporte activo, rechazar la creación de la orden de venta; no transformar el cargo a informativo ni cobrarlo como adicional.

### 4. Aplicación en ventas nuevas

En `createSaleOrderAction`, resolver la versión efectiva y el mapeo en el servidor usando el vehículo persistido. Ignorar los modos enviados por cliente una vez que exista política activa:

| Clase resuelta | Resultado comercial |
|---|---|
| `imported` | Los conceptos calculados se guardan como `informational`; no aumentan el total. |
| `local` | No generar cargos automáticos ni aumentar el total. |
| `dealer_purchase` | Guardar los conceptos aplicables como `included` solo después de validar precio y soporte. |
| `excluded` o sin mapeo | No crear la orden por el flujo normal de venta de vehículo propio. |

Los cargos `additional` se mantienen bloqueados incluso con política activa: el flujo de motivo y aprobación de Finanzas no existe todavía. No añadir una ruta alternativa que permita saltar el bloqueo.

Pasar una referencia estable de versión en el `policy_version` ya persistido en cada cargo; el snapshot de factura existente seguirá congelando esa referencia. Las dos RPC de creación toman el lock del dealer antes de resolver la versión vigente, igual que el RPC de activación, y vuelven a validar en su transacción el mapeo y el modo. Para `dealer_purchase`, validan la partida única del VIN, moneda/importe y soporte activo enlazado al PO. El payload no es autoridad para decidir el modo. La Server Action hace la misma validación antes de llamar para dar errores claros. El RPC también compara `vehicles.updated_at` con el valor leído por la acción; si el vehículo cambió entre cálculo y persistencia, revierte y pide reintentar. Si la activación cambió en esa frontera, la RPC rechaza la operación para reintentar con la nueva versión. Así, ni las carreras ni los campos manipulados desde cliente generan una orden con política obsoleta.

## Límites

- No cambiar `calcularImpuestosVehiculo`, tasas DGII/CO₂, base imponible, ITBIS, XML, moneda ni redondeo.
- No recalcular ventas/facturas históricas ni usar `sale_date` para retrotraer una política.
- No habilitar cargos adicionales, aprobaciones financieras por venta, e-CF ni emisión fiscal.
- No desplegar ni aplicar migraciones remotas, ni modificar Trello.
- No afirmar que la política está aprobada profesionalmente hasta guardar los datos y soporte reales.

## Verificación de aceptación

1. Un borrador v1 o con mapeo incompleto no puede activarse; otro dealer no puede leerlo, editarlo ni activarlo.
2. Solo un owner/admin activo puede activar; una activación concurrente deja una sola versión vigente y conserva el historial.
3. Sin versión activa, las ventas conservan exactamente el comportamiento actual.
4. Con versión activa, probar importado, local, compra a dealer con soporte, compra sin soporte, `trade_in`, `consignment`, origen desconocido y campos de modo manipulados desde el cliente.
5. `additional` sigue rechazado y ninguna de las rutas de venta evita el rechazo.
6. La venta normal y el handoff de prospecto usan la misma versión; las órdenes nuevas guardan la referencia en cargos y la factura congela el snapshot.
7. Una venta creada antes de activar y una factura histórica conservan bytes/valores; una orden fechada antes pero creada después no evade la política.
8. Una activación concurrente con creación de orden produce una versión coherente o un error reintentable, nunca una mezcla.
9. Tests Vitest cubren resolución, validación y Server Action; pgTAP cubre aislamiento, permisos, estados, concurrencia, snapshots y ausencia de mutaciones históricas. Ejecutar las verificaciones focales del ERP y Supabase local; nunca contra remoto para esta preparación.

## Decisiones recomendadas para aprobación

- La activación es inmediata y su vigencia empieza en el timestamp confirmado por la base de datos; no se permite backdate ni programación futura.
- El mapa es explícito por valor de `vehicles.source`; `trade_in` requiere clasificación humana antes de poder venderse bajo esta política.
- Un soporte no fiscal se acepta como evidencia técnica cuando el archivo validado está activo y enlazado a la orden; no hay revisión humana dentro de este flujo.
- Un soporte no fiscal usa los formatos y límites del flujo 606; la carga/anulación usa el permiso existente `purchases`, y el archivo no se elimina al anular su referencia.
- El precio pactado se verifica contra la única partida del VIN: subtotal más ITBIS debe ser exactamente igual al total bruto del vehículo y ambas monedas deben coincidir; no se convierte.
- La validación de Server Action es temprana para UX; la RPC de creación vuelve a validar las reglas críticas con las filas bloqueadas o comparadas dentro de la transacción.
- El gate profesional requiere datos identificables y evidencia real; lo que la persona que activa escriba no se presenta como verificación independiente.

El siguiente paso, solo después de aprobar este diseño, es escribir el plan técnico detallado; después de aprobar el plan se implementa con pruebas primero. Hasta entonces, el sistema sigue en borrador.
