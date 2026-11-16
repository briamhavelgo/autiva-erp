# QA · Reglas de venta y escenarios concurrentes (tarjeta #10)

Fecha: 2026-11-12 · Entorno: Supabase local (CLI 3.0.0), rama `feature/consignacion-venta-estado` (PR #82).
Alcance: disponibilidad del vehículo, doble venta y doble facturación (incluidos intentos simultáneos), acceso por rol y aislamiento por dealer.
Método: llamadas directas a las RPC como `service_role`, sesiones `psql` paralelas con bloqueo real y llamadas a PostgREST con usuarios autenticados de dos dealers de prueba. Los datos de prueba se crearon y se borraron al terminar.

## 1. Estado del vehículo al crear una orden de venta

| Caso | Resultado |
|---|---|
| Disponible | Aceptada |
| Consignado con consignación vigente | Aceptada |
| Reservado con orden abierta | Rechazada: "El vehículo ya tiene una orden de venta abierta" |
| Vendido | Rechazada: "El vehículo no está disponible para venta" |
| En taller | Rechazada: "El vehículo no está disponible para venta" |
| Devuelto | Rechazada: "El vehículo no está disponible para venta" |
| Vehículo inexistente | Rechazada |
| Vehículo de otro dealer | Rechazada |
| Dealer ajeno con actor de otro dealer | Rechazada (42501) |
| Cliente de otro dealer | Rechazada (P0002) |

## 2. Doble venta y doble facturación simultáneas

La sesión 1 abre la transacción y retiene el bloqueo; la sesión 2 entra 1,2 s después.

| Escenario | Resultado |
|---|---|
| Dos órdenes a la vez sobre el mismo vehículo propio | Una aceptada, otra rechazada ("ya tiene una orden abierta"); 1 orden abierta |
| Dos órdenes a la vez sobre una unidad consignada | Una aceptada, otra rechazada; 1 orden abierta; consignación sigue `in` |
| Dos facturas a la vez de la misma orden | Una con NCF B0200000001; la otra rechazada ("Orden inválida o ya facturada") |
| Reintento posterior de facturar | Rechazado; 1 factura, secuencia B02 en 1, sin huecos |

## 3. Acceso por rol y aislamiento por dealer (PostgREST con usuarios reales)

Sin hallazgos en lectura: el usuario del dealer B no ve órdenes, vehículos, consignaciones ni facturas del dealer A. El rol de solo lectura no inserta órdenes ni cambia vehículos o consignaciones. Ningún usuario autenticado ejecuta `emit_invoice_transaction` (permiso denegado) y `create_sale_order_with_initial_payment` no es accesible por la API pública.

## 4. Defecto encontrado

### D1 · Un usuario de ventas puede saltarse las reglas de venta insertando la orden directo en la tabla (severidad alta)

- Un usuario con rol `sales` inserta filas en `sale_orders` por PostgREST (política RLS de escritura), sin pasar por `create_sale_order_with_initial_payment`.
- Las reglas de "vehículo disponible" y "sin orden abierta" viven solo en la RPC. No hay índice único de órdenes abiertas por vehículo.
- Reproducido como `qa10-a-sales` (rol `sales`, dealer A), `POST /rest/v1/sale_orders` con estado `confirmed`:
  - 2.ª orden abierta sobre un vehículo que ya tenía una por la RPC → HTTP 201.
  - Orden sobre una unidad `sold` → HTTP 201.
  - Orden sobre una unidad `in_repair` → HTTP 201.
- Consecuencia comprobada: `emit_invoice_transaction` sobre la orden de la unidad vendida fue **aceptada** (NCF B0200000002). La emisión solo valida el estado de la orden y marca el vehículo como vendido; no revisa su estado previo. Resultado: dos facturas para la misma unidad.
- La emisión real pasa por una Server Action con permisos, pero la protección de datos no debe depender de la interfaz.
- Este defecto ya existía antes del PR #82 (la RPC original tenía el mismo hueco por la tabla); el PR no lo introduce ni lo empeora.

Corrección aplicada (migración `20261112140000_sale_order_vehicle_guard.sql`):
- Trigger `sale_orders_guard_vehicle` (`BEFORE INSERT OR UPDATE OF status, vehicle_id`). Al abrir o confirmar una orden bloquea la fila del vehículo, exige que esté `available`, `in_stock`, `reserved` o `consigned` y que no exista otra orden abierta para la misma unidad. Al pasar una orden a `invoiced` rechaza si el vehículo ya está `sold`, así `emit_invoice_transaction` queda protegida sin modificarla.
- Se eligió un trigger y no un índice único para que la migración no falle ni bloquee el despliegue si ya hubiera órdenes abiertas duplicadas en producción.
- No se quitó la política de inserción de `sales`: la aplicación nunca inserta órdenes directo, pero la regla ya no depende de ello.
- Un vehículo de otro dealer lo sigue rechazando la llave foránea compuesta.

Verificación de la corrección:
- Nueva prueba pgTAP `sale_order_vehicle_guard` con 10 pruebas; suite completa en verde (41 archivos, 716 pruebas).
- Repetido el ataque original como `ventas@demo.do` por la API: la segunda orden abierta, la orden sobre unidad vendida y la orden sobre unidad en taller dan HTTP 400; una unidad disponible y libre sigue dando 201.
- Base local reconstruida desde cero con `supabase db reset` y sembrada con `db:seed-demo --reset` sin errores.

## 5. Observaciones menores

- Un vehículo `reserved` sin orden abierta (por ejemplo, reservado a mano) sí se puede vender. Es el comportamiento original y parece intencional.
- La facturación de unidades consignadas sigue bloqueada en la Server Action hasta definir la política contable (#5).
