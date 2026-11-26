---
code: carta_solicitud_de_comision
name: Carta Solicitud de Comisión
family: comision_desembolso
version: v1
effective_from: 2026-11-16
custodian: Finanzas / Operaciones
modality: banco
required_phase: before_invoice
signers:
  - Gerente / Representante del Dealer
annexes:
  - Carta de aprobación del préstamo (financiera)
  - Comprobante de desembolso
---

# CARTA SOLICITUD DE COMISIÓN

**{{dealer_legal_name}}**  
RNC: {{dealer_rnc}}  
Teléfono: {{dealer_phone}}

{{city}}  
{{issue_date}}

Señores:  
**{{lender_name}}**  
Ciudad.

**Asunto: Autorización para solicitud de comisión.**

Por medio de la presente les solicitamos proceder con el pago de comisión del cliente **{{customer_name}}**, portador(a) de cédula de identidad no. **{{customer_document}}**. El cheque o transferencia correspondiente al desembolso del préstamo fue recibido en fecha **{{loan_disbursement_date}}**, en la oficina de **{{lender_name}}**.

Nuestra cuenta bancaria es:
- **Banco:** {{dealer_bank_name}}
- **Cuenta:** {{dealer_bank_account}}
- **A nombre de:** {{dealer_legal_name}}
- **RNC:** {{dealer_rnc}}

**Especificaciones del vehículo:**
- **TIPO:** {{vehicle_type}}
- **MARCA:** {{vehicle_make}}
- **MODELO:** {{vehicle_model}}
- **AÑO:** {{vehicle_year}}
- **COLOR:** {{vehicle_color}}
- **CHASIS / VIN:** {{vehicle_vin}}

**Monto del financiamiento:** {{financed_amount_words}} ({{sale_currency}} {{financed_amount}}).

Muy atentamente,

_______________________________  
**{{dealer_manager_name}}**  
Gerente
