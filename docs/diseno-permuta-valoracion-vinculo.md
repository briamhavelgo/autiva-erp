# Diseño funcional y técnico: Valoración, vínculo operativo y aplicación de permuta

**Tarjetas relacionadas:** #9 (Diseño valoración y vínculo), #15 (Recibir vehículo y relacionar compra), #13 (Aplicar valor como parte de pago), #14 (Reparto banco + dealer + permuta).  
**Fuentes de producto:** `docs/Desarrollo del Sistema de Gestión de Vehículos.md` (D1), `docs/REPORTE PROCESO DE VENTAS DE VEHICULOS (1).md` (D2), `docs/alcance-noviembre-2026.md`.  
**Estado:** Implementación operativa aprobada en flujo comercial (sin habilitar asientos automáticos de contabilidad hasta aprobación de políticas contables en #5).

---

## 1. Titular y valoración de la unidad recibida

### 1.1 Titularidad y autorización
- La unidad recibida se vincula siempre a un titular registrado en `customers` dentro del mismo `dealer_id` (`sale_trade_ins.owner_id`).
- **Regla por defecto:** El titular es el mismo comprador de la orden (`sale_orders.customer_id`).
- **Titular distinto del comprador:** Se permite seleccionar otro cliente/titular registrado del mismo concesionario **únicamente** cuando se registra la referencia documental de autorización (`owner_authorization_ref`, de 3 a 120 caracteres), en correspondencia con el requisito *Autorización de venta de vehículo recibido* de D2. Si `owner_id <> sale_orders.customer_id` y falta `owner_authorization_ref`, la base de datos rechaza la operación (`23514`).

### 1.2 Unidad recibida y valoración
- La unidad recibida (`sale_trade_ins.vehicle_id`) puede registrarse en el mismo acto de la venta (`mode = "new"`) o seleccionarse de un vehículo `in_stock`/`available` con `source = 'trade_in'` no vinculado a otra permuta ni consignación (`mode = "existing"`).
- No puede coincidir con el vehículo vendido en la misma orden (`sale_trade_ins.vehicle_id <> sale_orders.vehicle_id`).
- Se conserva único por dealer un vínculo activo por unidad recibida (`sale_trade_ins_vehicle_active_idx`) y por orden de venta (`sale_trade_ins_order_active_idx`).
- **Valoración acordada:**
  - `agreed_value > 0` (hasta 2 decimales) en `currency` (`DOP` o `USD`).
  - Ese mismo valor se fija como `vehicles.purchase_price`, `vehicles.purchase_currency`, el total de la orden de compra (`purchase_orders`) y el costo base automático en `vehicle_costs` (`source_type = 'vehicle_purchase'`, `type = 'Compra'`).
- **Conversión a moneda de la venta (`applied_amount`):**
  - Si `sale_trade_ins.currency = sale_orders.sale_currency`, entonces `applied_amount = agreed_value`.
  - Si difieren (`DOP ↔ USD`), se exige `exchange_rate > 0` (`DOP` por `USD`):
    - `USD → DOP`: `round(agreed_value * exchange_rate, 2)`
    - `DOP → USD`: `round(agreed_value / exchange_rate, 2)`
  - El valor aplicado en la orden (`sale_orders.trade_in_amount`) siempre coincide con `sale_trade_ins.applied_amount` en la moneda de la venta.
- **Estados de la unidad recibida:**
  - Al vincularse en una orden `draft` o `confirmed`, la unidad recibida entra en estado `in_stock` (no disponible para reventa mientras la operación de origen no esté facturada).
  - Al facturar la orden de origen (`emit_invoice_transaction`), la unidad recibida pasa automáticamente a `available` (si permanecía en `in_stock`), habilitando su posterior venta normal (D1).

### 1.3 Permisos por rol y aislamiento multi-tenant
- **Aislamiento:** Todas las tablas (`sale_trade_ins`, `purchase_orders`, `purchase_order_items`, `vehicles`, `vehicle_costs`, `sale_orders`) tienen foreign keys compuestas con `dealer_id` y RLS habilitado.
- **Escritura controlada por servidor:** `authenticated` no tiene permisos `INSERT`/`UPDATE`/`DELETE` sobre `sale_trade_ins`; todas las mutaciones ocurren vía RPCs `SECURITY DEFINER` ejecutables únicamente por `service_role`, validando actor activo del mismo dealer con rol en `('owner', 'admin', 'manager', 'sales')`.
- **Lectura:** `owner`, `admin`, `manager`, `sales`, `finance` y `viewer` del mismo `dealer_id` (y `superadmin`). Roles de taller (`service`, `mechanic`) no leen registros comerciales de `sale_trade_ins`.

---

## 2. Enlace `compra – permuta – venta` y diferencias

```
[Cliente / Titular (customers)]
       │
       ├──► [Orden de venta origen (sale_orders)] ──► [Factura NCF / e-CF + 607 (permuta)]
       │          │            ▲
       │   (trade_in_amount)   │ (vehicle_id vendido)
       │          ▼            │
       └──► [Vínculo permuta (sale_trade_ins)]
                  ├──► [Vehículo recibido (vehicles, source='trade_in')] ──► [Reventa futura (sale_orders)]
                  └──► [Comprobante / Compra (purchase_orders + purchase_order_items)]
                                   └──► [Costo base por VIN (vehicle_costs, source_type='vehicle_purchase')]
```

### 2.1 Comprobante de compra relacionado (D1)
Al registrar una permuta se crea de forma atómica dentro de la misma transacción:
1. El vehículo recibido con `source = 'trade_in'`, `purchase_price = agreed_value`, `purchase_currency = currency`, `acquired_at = received_at`, `dealer_invoice_no = acquisition_doc_ref`.
2. Un registro en `purchase_orders` (`status = 'received'`, proveedor `"Trade-in Clientes"`, `subtotal = agreed_value`, `itbis = 0`, `total = agreed_value`, `currency`, `dealer_invoice_no = acquisition_doc_ref`) y su línea en `purchase_order_items` asociada a `vehicle_id`.
3. El registro de costo base en `vehicle_costs` (`source_type = 'vehicle_purchase'`, `source_id = vehicle_id`, `type = 'Compra'`, `amount = agreed_value`, `currency`).
4. El vínculo en `sale_trade_ins` con referencia a `sale_order_id`, `vehicle_id`, `owner_id`, `owner_authorization_ref`, `purchase_order_id`, `acquisition_doc_ref`, `agreed_value`, `currency`, `exchange_rate`, `applied_amount` y `received_at`.

### 2.2 Ecuación de cuadre y reparto de pagos
La factura fiscal del vehículo vendido conserva siempre su precio de venta e impuestos íntegros (`total` de la orden). La permuta actúa como **medio de pago** y nunca entra a caja ni banco como efectivo:

- **Venta al contado con permuta (D2 Modalidad 7):**
  $$\text{total} = \text{down\_payment} + \text{trade\_in\_amount}, \quad \text{financed\_amount} = 0$$
  - Solo `down_payment > 0` registra un cobro en `payments` y un ingreso en `transactions` (caja o cuenta bancaria).
  - Si `trade_in_amount = total`, `down_payment = 0` y no se crea ningún registro en `payments` ni `transactions`.
- **Venta financiada con permuta (D2 Modalidades 5 y 8):**
  $$\text{total} = \text{down\_payment} + \text{trade\_in\_amount} + \text{bank\_amount} + \text{dealer\_amount}$$
  donde $\text{financed\_amount} = \text{bank\_amount} + \text{dealer\_amount}$.
  - El inicial efectivo ante el financiado es $\text{down\_payment} + \text{trade\_in\_amount}$.
  - Si la permuta cubre la totalidad del inicial (`down_payment = 0`), no se exige caja ni banco y no se crea registro monetario.
  - Al facturar (`emit_invoice_transaction`), `bank_amount` y `dealer_amount` generan cuentas por cobrar (`receivables`) y tablas de amortización (`amortizations`) independientes con sus respectivas tasas y plazos.

### 2.3 Regla de excedente y sobreasignación
- Se **rechaza** cualquier operación donde `trade_in_amount > total` (no se admite saldo a favor del cliente ni cuenta por pagar automática por excedente de permuta).
- Se **rechaza** cualquier operación donde `down_payment + trade_in_amount + dealer_financed_amount > total`.

### 2.4 Formato 607 DGII
En `GET /api/ncf/export607`, el desglose de formas de pago de cada factura emitida cumple exactamente:
- `permuta = sale_orders.trade_in_amount`
- `credito = sale_orders.sale_type = 'financed' ? sale_orders.financed_amount : 0`
- `monto_monetario = total - credito - permuta` (asignado al medio monetario correspondiente: efectivo, transferencia, tarjeta, etc., evitando asignar `monto_monetario > 0` a la columna `permuta`).

---

## 3. Cancelación y efecto sobre inicial y saldos

| Escenario | Acción permitida | Efecto sobre inicial, permuta, compra y vehículos |
|---|---|---|
| Orden `draft`/`confirmed` financiada — **Anular solo la permuta** (`void_sale_trade_in`) | Sí, con motivo ($\ge 5$ caracteres) | Bloquea si la unidad recibida ya está `sold` o tiene otra orden de venta o taller activa. Marca `sale_trade_ins.status = 'void'`, cancela `purchase_orders.status = 'cancelled'`, elimina el costo automático `vehicle_purchase` de `vehicle_costs`, pasa el vehículo recibido a `returned`, deja `sale_orders.trade_in_amount = 0` y recalcula `sale_orders.financed_amount = total - down_payment`. El cobro monetario `down_payment` (si hubo) se mantiene intacto. |
| Orden `draft`/`confirmed` de contado — **Anular solo la permuta** | No (exige cancelar orden) | Al ser venta de contado ya cuadrada, debe cancelarse la orden completa para no dejar un saldo pendiente sin cobro ni financiamiento. |
| Orden `draft`/`confirmed` — **Cancelar orden completa** (`cancel_sale_order_with_initial_payment`) | Sí | Bloquea si la unidad recibida tiene orden de venta o taller posterior activa. Anula la permuta (`void`), cancela su `purchase_order`, elimina `vehicle_purchase` de `vehicle_costs`, pasa la unidad recibida a `returned`, anula el cobro monetario `payments`/`transactions` (si `down_payment > 0`), deja `sale_orders` en `cancelled` con `trade_in_amount = 0` y libera el vehículo vendido (`available` o `consigned`). |
| Orden `invoiced` o `delivered` | Bloqueada | Una factura emitida con permuta no admite cancelación directa de orden ni desvinculación; requiere procedimiento autorizado de anulación/nota fiscal y que la unidad recibida no haya sido vendida. |

---

## 4. Ejemplos numéricos cuadrados al centavo

### Ejemplo 1 — Venta al contado con permuta (D2 Modalidad 7)
- **Vehículo vendido:** Propio, compra local. Precio con ITBIS: `RD$1,180,000.00` (Base `RD$1,000,000.00` + ITBIS `RD$180,000.00`).
- **Vehículo recibido (permuta):** Valor acordado `RD$400,000.00` (comprobante `ACT-PERM-001`, titular = comprador).
- **Diferencia pagada por el cliente:** `RD$780,000.00` por transferencia bancaria.
- **Resultado en base de datos y 607:**
  - `sale_orders`: `total = 1,180,000.00`, `trade_in_amount = 400,000.00`, `down_payment = 780,000.00`, `financed_amount = 0.00`.
  - `payments` / `transactions`: 1 ingreso bancario por `RD$780,000.00` (nunca `1,180,000.00` ni `400,000.00`).
  - `purchase_orders`: 1 orden recibida por `RD$400,000.00` vinculada al vehículo recibido (`vehicle_costs = 400,000.00`).
  - **607 DGII:** `transferencia = 780,000.00`, `permuta = 400,000.00`, `credito = 0.00`, suma = `1,180,000.00`.

### Ejemplo 2 — Financiamiento vía banco + permuta como parte del inicial (D2 Modalidad 5)
- **Vehículo vendido:** Precio total `RD$1,180,000.00`.
- **Permuta aplicada:** `RD$300,000.00`.
- **Inicial en efectivo:** `RD$100,000.00` (cobrado en caja abierta; inicial efectivo total = `RD$400,000.00`).
- **Financiamiento bancario:** `RD$780,000.00` a 48 meses @ 12% anual (cuota mensual `RD$20,540.39`, total `RD$985,938.72`, interés `RD$205,938.72`).
- **Cuadre:** `100,000.00 + 300,000.00 + 780,000.00 + 0.00 = 1,180,000.00`.
- **607 DGII:** `efectivo = 100,000.00`, `permuta = 300,000.00`, `credito = 780,000.00`, suma = `1,180,000.00`.

### Ejemplo 3 — Banco + permuta cubriendo inicial + adicional dealer/Alfa Global (D2 Modalidad 8)
- **Vehículo vendido:** Precio total `RD$1,180,000.00`.
- **Permuta aplicada:** `RD$250,000.00` (titular distinto con autorización `AUT-PERM-008`).
- **Efectivo al inicio:** `RD$0.00` (no exige caja ni banco, 0 filas en `payments`/`transactions`).
- **Financiamiento bancario:** `RD$780,000.00` a 48 meses @ 12% anual.
- **Financiamiento directo dealer/Alfa Global:** `RD$150,000.00` a 12 meses:
  - **Variante A (0% interés):** Cuota mensual `RD$12,500.00`, interés `RD$0.00`, total CxC dealer `RD$150,000.00`.
  - **Variante B (18% interés anual):** Cuota mensual `RD$13,752.00`, interés `RD$15,024.00`, total CxC dealer `RD$165,024.00`.
- **Cuadre:** `0.00 + 250,000.00 + 780,000.00 + 150,000.00 = 1,180,000.00` (`financed_amount = 930,000.00`).
- **Facturación:** Crea 2 registros independientes en `receivables` (`780,000.00` banco y `150,000.00` dealer) con sus cronogramas en `amortizations`, y cambia el vehículo recibido de `in_stock` a `available`.

### Ejemplo 4 — Cancelación antes de facturar y reventa posterior
- **Caso A (anulación de permuta en Ejemplo 3 antes de facturar):**
  - `sale_trade_ins.status = 'void'`, `purchase_orders.status = 'cancelled'`, `vehicle_costs` elimina el costo base automático, vehículo recibido pasa a `returned`.
  - En la orden de venta: `trade_in_amount = 0.00`, `financed_amount` sube de `930,000.00` a `1,180,000.00` (el banco absorbe los `250,000.00` faltantes mientras siga en borrador/confirmada).
- **Caso B (reventa de la unidad recibida del Ejemplo 1):**
  - Tras facturar el Ejemplo 1, la unidad recibida (`RD$400,000.00` de costo) pasa a `available` y se revende en una venta normal (p. ej. `RD$590,000.00` con ITBIS), conservando en su ficha el enlace a la orden de origen y su orden de compra.
