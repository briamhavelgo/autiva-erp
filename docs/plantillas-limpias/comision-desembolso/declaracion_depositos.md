---
code: declaracion_depositos
name: Declaración Jurada de Depósitos
family: comision_desembolso
version: v1
effective_from: 2026-11-16
custodian: Finanzas / Operaciones
modality: all
required_phase: before_invoice
signers:
  - Cliente
annexes:
  - Comprobantes de depósito o transferencia
---

# DECLARACIÓN JURADA DE DEPÓSITOS

Yo, **{{customer_name}}**, de nacionalidad **{{customer_nationality}}**, mayor de edad, estado civil **{{customer_civil_status}}**, portador(a) de la cédula de identidad y electoral número **{{customer_document}}**, domiciliado(a) y residente en **{{customer_address}}**, **DECLARO Y HAGO CONSTAR BAJO LA FE DEL JURAMENTO** lo siguiente:

Que los depósitos detallados a continuación:
- {{deposit_currency}} {{deposit_amount_1}} *(referencia: {{deposit_reference_1}})*
- {{deposit_currency}} {{deposit_amount_2}} *(referencia: {{deposit_reference_2}})*

depositados en la cuenta **{{dealer_bank_account}}** del **{{dealer_bank_name}}**, a nombre de **{{dealer_legal_name}}**, corresponden al inicial del vehículo:

- **MARCA:** {{vehicle_make}}
- **TIPO:** {{vehicle_type}}
- **MODELO:** {{vehicle_model}}
- **AÑO:** {{vehicle_year}}
- **COLOR:** {{vehicle_color}}
- **CHASIS / VIN:** {{vehicle_vin}}
- **PLACA:** {{vehicle_plate}}

el cual adquirí en la compañía **{{dealer_legal_name}}**.

Hecho y firmado en **{{city}}**, a los **{{issue_day}}** días del mes de **{{issue_month}}** del año **{{issue_year}}**.

_______________________________________  
**{{customer_name}}**
