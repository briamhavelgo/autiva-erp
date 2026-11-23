---
code: cuadre_operacion
name: Cuadre y Cierre de Operación
family: cuadre_cierre
version: v1
effective_from: 2026-11-16
custodian: Operaciones / Finanzas
modality: all
required_phase: before_confirm
formula_cuadre: sale_price + authorized_additional_fees_total
signers:
  - Preparado por (Ventas)
  - Revisado por (Coordinación / Operaciones)
  - Autorizado por (Finanzas / Gerencia)
annexes:
  - Soportes de cargos adicionales autorizados
  - Comprobantes de inicial
---

# CUADRE Y CIERRE DE OPERACIÓN

**{{dealer_legal_name}}** · RNC: {{dealer_rnc}}  
**Orden:** {{order_no}} · **Fecha:** {{sale_date}} · **Vendedor:** {{salesperson_name}}

**Cliente:** {{customer_name}} · **Cédula/RNC:** {{customer_document}}  
**Vehículo:** {{vehicle_make}} {{vehicle_model}} ({{vehicle_year}}) · **Chasis/VIN:** {{vehicle_vin}} · **Stock:** {{vehicle_stock_no}}

---

| Concepto | Moneda | Monto |
|---|---|---:|
| Precio de venta del vehículo | {{sale_currency}} | {{sale_price}} |
| Cargos adicionales autorizados (`additional`) | {{sale_currency}} | {{authorized_additional_fees_total}} |
| **Total operación (`precio + cargos adicionales autorizados`)** | **{{sale_currency}}** | **{{total_amount}}** |
| Inicial / Avance recibido | {{sale_currency}} | {{initial_payment}} |
| Financiamiento banco ({{lender_name}}) | {{sale_currency}} | {{bank_financed_amount}} |
| Financiamiento dealer | {{sale_currency}} | {{dealer_financed_amount}} |
| Valor vehículo recibido en permuta | {{sale_currency}} | {{trade_in_amount}} |

**Notas de cargos incluidos / informativos (no se suman dos veces):** {{non_chargeable_fees_note}}

---

**Firmas de control:**
- Preparado por: _______________________ ({{prepared_by}})
- Revisado por: _______________________ ({{reviewed_by}})
- Autorizado por: _______________________ ({{authorized_by}})
