---
code: carta_autorizacion_depositos_en_alfa_global
name: Carta Autorización de Depósitos en Financiera
family: comision_desembolso
version: v1
effective_from: 2026-11-16
custodian: Finanzas / Operaciones
modality: banco_adicional
required_phase: before_invoice
signers:
  - Cliente (acuse de conocimiento)
annexes:
  - Comprobante de pago (cuando aplique)
---

# CARTA AUTORIZACIÓN DE DEPÓSITOS

{{city}}  
{{issue_date}}

Señor(a):  
**{{customer_name}}**

Distinguido(a) señor(a):

Por este medio le informamos que debe realizar los pagos del financiamiento que posee con la compañía **{{creditor_legal_name}}**, exclusivamente en la moneda pactada (**{{payment_currency}}**) y solo en la cuenta bancaria que se describe a continuación:

- **Banco:** {{creditor_bank_name}}
- **Cuenta:** {{creditor_bank_account}}
- **A nombre de:** {{creditor_legal_name}}
- **RNC:** {{creditor_rnc}}

Favor colocar como comentario su nombre completo.

Para asistencia favor comunicarse al departamento de cobros al teléfono **{{creditor_collections_phone}}**. Una vez realizado el pago, para poder aplicarlo a su cuenta, agradeceremos notificarlo enviando el comprobante por **{{creditor_notification_channel}}** al número **{{creditor_collections_whatsapp}}**.

Sin más por el momento,  
Departamento de Atención al Cliente.

Favor firmar más abajo como acuse, en aceptación y conocimiento de lo aquí expuesto.

____________________________  
**{{customer_name}}**
