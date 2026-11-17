---
code: reconocimiento_descuento_hecho
name: Reconocimiento de Descuento en Precio de Venta
family: declaracion
version: v1
effective_from: 2026-11-16
custodian: Operaciones / Finanzas
modality: banco
required_phase: before_confirm
signers:
  - Comprador (Cliente)
  - Notario Público
annexes:
  - Cédula del comprador
  - Cotización / contrato bancario
---

# RECONOCIMIENTO DESCUENTO EN PRECIO DE VENTA DE VEHÍCULO

Quien suscribe, **{{customer_name}}**, de nacionalidad **{{customer_nationality}}**, mayor de edad, estado civil **{{customer_civil_status}}**, portador(a) de cédula de identidad número **{{customer_document}}**, domiciliado(a) y residente en **{{customer_address}}**, por medio del presente acto hago constar lo siguiente:

**PRIMERO:** Que en fecha **{{sale_date}}**, adquirí de la compañía **{{dealer_legal_name}}** (RNC **{{dealer_rnc}}**) el vehículo **{{vehicle_make}} {{vehicle_model}} ({{vehicle_year}})**, Tipo: **{{vehicle_type}}**, Color: **{{vehicle_color}}**, Chasis/VIN: **{{vehicle_vin}}**, Placa: **{{vehicle_plate}}**, el cual he recibido a entera satisfacción.

**SEGUNDO:** Que el vehículo adquirido fue financiado por **{{lender_name}}**, cuya cotización inicial fue enviada por **{{dealer_legal_name}}** por el monto de **{{quoted_price_words}} ({{sale_currency}} {{quoted_price}})**.

**TERCERO:** Que posteriormente, a solicitud de quien suscribe, **{{dealer_legal_name}}** aplicó un descuento, quedando el precio final del vehículo en **{{final_price_words}} ({{sale_currency}} {{final_price}})**, monto real por el cual se emitió la documentación de venta.

**CUARTO:** Que descargo de manera definitiva a la compañía **{{dealer_legal_name}}**, ya que este descuento fue realizado a solicitud de quien suscribe.

En **{{city}}**, a los **{{issue_day}}** días del mes de **{{issue_month}}** del año **{{issue_year}}**.

____________________________________________  
**{{customer_name}}** — COMPRADOR

Yo, **{{notary_name}}**, Abogado Notario Público, Matrícula No. **{{notary_license}}**, **CERTIFICO Y DOY FE** que la firma que aparece en el presente documento fue puesta libre y voluntariamente por **{{customer_name}}**. Dado en **{{city}}**, en fecha **{{issue_date}}**.

_______________________________________________  
**{{notary_name}}** — Notario Público
