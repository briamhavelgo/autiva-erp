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
| Financiamiento ({{lender_name}}) | {{sale_currency}} | {{financed_amount}} |
| Financiamiento dealer | {{sale_currency}} | {{dealer_financed_amount}} |
| Tasa y plazo registrados | — | {{interest_rate}} / {{term_months}} meses |

**Resumen del cuadre:** {{settlement_summary}}

**Pagos verificados:** {{verified_payments_summary}}

**Desembolsos pendientes:** {{pending_disbursements_summary}}

**Vehículo recibido en parte de pago:** {{trade_in_settlement_summary}}

---

**Firmas de control:**
- Preparado por: _______________________ ({{prepared_by}})
- Revisado por: _______________________
- Autorizado por: _______________________
