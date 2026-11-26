---
code: autorizacion_saldar_prestamo
name: Autorización de Saldar Préstamo de Vehículo
family: comision_desembolso
version: v1
effective_from: 2026-11-16
custodian: Finanzas / Legal
modality: banco_adicional
required_phase: before_invoice
signers:
  - Cliente
annexes:
  - Cédula del cliente
  - Contrato de préstamo con garantía mobiliaria
---

# AUTORIZACIÓN DE SALDAR PRÉSTAMO DE VEHÍCULO

{{city}}  
{{issue_date}}

Señores:  
**{{creditor_legal_name}}**

Distinguidos señores:

Por medio de la presente yo, **{{customer_name}}**, de nacionalidad **{{customer_nationality}}**, mayor de edad, estado civil **{{customer_civil_status}}**, portador(a) de cédula de identidad número **{{customer_document}}**, domiciliado(a) y residente en **{{customer_address}}**, en caso de atrasarme con los pagos estipulados en el CONTRATO DE PRÉSTAMO CON GARANTÍA MOBILIARIA SIN POSESIÓN, de fecha **{{loan_contract_date}}**, suscrito por quien suscribe y la compañía **{{creditor_legal_name}}**, portadora de RNC **{{creditor_rnc}}**, con domicilio social en **{{creditor_address}}**, debidamente representada por su Gerente **{{creditor_manager_name}}**, portador de la cédula de identidad número **{{creditor_manager_document}}**, autorizo a la compañía **{{creditor_legal_name}}** a saldar la cuenta que tengo pendiente en **{{primary_bank_name}}**, con RNC no. **{{primary_bank_rnc}}**, del vehículo:

- **MARCA:** {{vehicle_make}}
- **TIPO:** {{vehicle_type}}
- **MODELO:** {{vehicle_model}}
- **AÑO:** {{vehicle_year}}
- **COLOR:** {{vehicle_color}}
- **CHASIS / VIN:** {{vehicle_vin}}
- **PLACA:** {{vehicle_plate}}

y a la vez solicitar la documentación original de dicho vehículo.

Sin otro en particular por el momento, se despide,

Atentamente,

_______________________________  
**{{customer_name}}**  
Cédula: {{customer_document}}
