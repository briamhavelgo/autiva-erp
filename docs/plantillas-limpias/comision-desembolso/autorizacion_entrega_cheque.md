---
code: autorizacion_entrega_cheque
name: Autorización Entrega de Cheque
family: comision_desembolso
version: v1
effective_from: 2026-11-16
custodian: Finanzas / Operaciones
modality: banco
required_phase: before_invoice
signers:
  - Gerente / Representante del Dealer
annexes:
  - Cédula de la persona autorizada
  - Matrícula original del vehículo
---

# AUTORIZACIÓN ENTREGA DE CHEQUE

**{{dealer_legal_name}}**  
RNC: {{dealer_rnc}}

{{city}}  
{{issue_date}}

Señores:  
**{{lender_name}}**

**Asunto: Autorización entrega de cheque**

Distinguidos Señores:

Luego de saludarles, mediante la presente les autorizamos entregar a **{{authorized_person_name}}**, portador(a) de cédula de identidad no. **{{authorized_person_document}}**, cheque a nombre de **{{dealer_legal_name}}**, por la suma de **{{check_amount_words}} ({{sale_currency}} {{check_amount}})**, correspondiente al financiamiento otorgado por ustedes a **{{customer_name}}**, portador(a) de cédula de identidad no. **{{customer_document}}**, contra entrega de matrícula original del vehículo:

- **MARCA:** {{vehicle_make}}
- **TIPO:** {{vehicle_type}}
- **MODELO:** {{vehicle_model}}
- **AÑO:** {{vehicle_year}}
- **COLOR:** {{vehicle_color}}
- **CHASIS / VIN:** {{vehicle_vin}}

a nombre de **{{customer_name}}**.

Dándole las gracias anticipadas,

Muy atentamente,

________________________________  
**{{dealer_manager_name}}**  
Gerente
