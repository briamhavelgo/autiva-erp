---
code: autorizacion_transferencia
name: Autorización de Cheque o Transferencia
family: autorizacion
version: v1
effective_from: 2026-11-16
custodian: Finanzas / Legal
modality: banco_adicional
required_phase: before_confirm
signers:
  - Cliente (Deudor)
  - Notario Público
annexes:
  - Cédula del cliente
---

# AUTORIZACIÓN CHEQUE O TRANSFERENCIA

{{city}}  
Fecha: {{issue_date}}

Quien suscribe, **{{customer_name}}**, de nacionalidad **{{customer_nationality}}**, mayor de edad, estado civil **{{customer_civil_status}}**, portador(a) de cédula de identidad no. **{{customer_document}}**, con domicilio y residencia en **{{customer_address}}**, autorizo a la compañía **{{creditor_legal_name}}** a emitir cheque o transferencia a favor de la compañía **{{dealer_legal_name}}** por el monto de **{{disbursement_amount_words}} ({{sale_currency}} {{disbursement_amount}})** o su equivalente de **{{foreign_currency}} {{foreign_amount}}**, correspondiente al préstamo otorgado avalado con el vehículo:

- **MARCA:** {{vehicle_make}}
- **TIPO:** {{vehicle_type}}
- **MODELO:** {{vehicle_model}}
- **AÑO:** {{vehicle_year}}
- **COLOR:** {{vehicle_color}}
- **CHASIS / VIN:** {{vehicle_vin}}
- **PLACA:** {{vehicle_plate}}

el cual adquirí de la compañía **{{dealer_legal_name}}**.

ATENTAMENTE,

__________________________________  
**{{customer_name}}**

Yo, **{{notary_name}}**, Abogado Notario Público, Matrícula No. **{{notary_license}}**, **CERTIFICO Y DOY FE** que la firma que aparece en el presente documento fue puesta libre y voluntariamente por **{{customer_name}}**.

__________________________________  
**{{notary_name}}** — Notario Público
