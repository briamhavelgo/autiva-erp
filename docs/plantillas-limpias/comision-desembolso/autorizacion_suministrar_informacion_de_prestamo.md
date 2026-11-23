---
code: autorizacion_suministrar_informacion_de_prestamo
name: Autorización Suministrar Información de Préstamo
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
---

# AUTORIZACIÓN SUMINISTRAR INFORMACIÓN DE PRÉSTAMO

{{city}}  
{{issue_date}}

Señores:  
**{{primary_bank_name}}**

**Asunto: Autorización suministrar información de préstamo.**

Distinguidos Señores:

Luego de saludarles, mediante la presente quien suscribe, **{{customer_name}}**, de nacionalidad **{{customer_nationality}}**, mayor de edad, estado civil **{{customer_civil_status}}**, portador(a) de cédula de identidad número **{{customer_document}}**, domiciliado(a) y residente en **{{customer_address}}**, les autorizo a suministrar a la compañía **{{creditor_legal_name}}**, provista del RNC **{{creditor_rnc}}**, con asiento social en **{{creditor_address}}**, representada por su Gerente **{{creditor_manager_name}}**, portador de la cédula de identidad número **{{creditor_manager_document}}**, cualquier tipo de información del préstamo que poseo con ustedes avalado con el vehículo:

- **MARCA:** {{vehicle_make}}
- **TIPO:** {{vehicle_type}}
- **MODELO:** {{vehicle_model}}
- **AÑO:** {{vehicle_year}}
- **COLOR:** {{vehicle_color}}
- **CHASIS / VIN:** {{vehicle_vin}}
- **PLACA:** {{vehicle_plate}}

Dándole las gracias anticipadas,

Muy atentamente,

_____________________________________  
**{{customer_name}}**  
Cédula no. {{customer_document}}
