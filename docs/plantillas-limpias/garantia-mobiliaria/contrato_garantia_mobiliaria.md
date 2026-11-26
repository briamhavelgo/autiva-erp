---
code: contrato_garantia_mobiliaria
name: Contrato de Préstamo con Garantía Mobiliaria Sin Posesión
family: garantia_mobiliaria
version: v1
effective_from: 2026-11-16
custodian: Legal / Finanzas
modality: banco_adicional
required_phase: before_confirm
signers:
  - Acreedor (Financiera)
  - Deudor (Cliente)
  - Notario Público
annexes:
  - Cédula del deudor
  - Contrato de venta del vehículo
  - Pagaré notarial anexo
  - Certificación de inscripción SEGM
---

# CONTRATO DE PRÉSTAMO CON GARANTÍA MOBILIARIA SIN POSESIÓN

**Entre:**

De una parte la sociedad comercial **{{creditor_legal_name}}**, compañía constituida de conformidad con las leyes de la República Dominicana, portadora de RNC **{{creditor_rnc}}**, con su domicilio y asiento social en **{{creditor_address}}**, debidamente representada por su Gerente **{{creditor_manager_name}}**, de nacionalidad **{{creditor_manager_nationality}}**, mayor de edad, estado civil **{{creditor_manager_civil_status}}**, portador(a) de la Cédula de Identidad y Electoral Número **{{creditor_manager_document}}**, quien para estos fines elige domicilio en el mismo de la compañía, quien en lo adelante se denominará **EL ACREEDOR**; y,

De otra parte, **{{debtor_name}}**, de nacionalidad **{{debtor_nationality}}**, mayor de edad, estado civil **{{debtor_civil_status}}**, portador(a) de cédula de identidad número **{{debtor_document}}**, domiciliado(a) y residente en **{{debtor_address}}**, quien en lo adelante se denominará **EL DEUDOR**.

Cuando en el presente contrato EL ACREEDOR y EL DEUDOR sean designados de manera conjunta se les denominará **“LAS PARTES”**.

**POR CUANTO (1º):** EL DEUDOR ha solicitado a EL ACREEDOR un préstamo por la suma de **{{loan_amount_words}} ({{loan_currency}} {{loan_amount}})**, con el propósito de adquirir el vehículo de motor descrito en el presente contrato; y EL ACREEDOR ha manifestado su disposición de otorgar el préstamo sujeto a los términos aquí contenidos.

**POR CUANTO (2º):** Para garantizar el préstamo otorgado, EL DEUDOR ha consentido una garantía mobiliaria sin desapoderamiento sobre el vehículo de motor descrito en el presente contrato, sujeto a la Ley 45-20 sobre Garantías Mobiliarias.

**POR TANTO**, LAS PARTES **HAN CONVENIDO Y PACTADO LO SIGUIENTE:**

**ARTÍCULO 1: OBJETO.** EL ACREEDOR otorga a EL DEUDOR, quien acepta, un préstamo por la suma de **{{loan_amount_words}} ({{loan_currency}} {{loan_amount}})**. EL ACREEDOR podrá ceder el crédito otorgado conforme a la legislación dominicana sin necesidad de notificación previa a EL DEUDOR.

**ARTÍCULO 2: FORMA DE PAGO Y TÉRMINO.** El préstamo tendrá una vigencia de **{{loan_term_months}}** meses, contados a partir de la fecha del presente documento, mediante **{{loan_term_months}}** cuotas de **{{installment_amount_words}} ({{loan_currency}} {{installment_amount}})** cada una, con vencimiento la primera el **{{first_installment_date}}** y la última el **{{last_installment_date}}**. Los pagos se efectuarán en la cuenta **{{creditor_bank_account}}** del **{{creditor_bank_name}}** a nombre de **{{creditor_legal_name}}** o donde EL ACREEDOR indique por escrito.

**ARTÍCULO 3: MORA.** En caso de atraso en una o más cuotas vencidas, EL DEUDOR pagará un **{{late_fee_rate}}%** adicional sobre las cuotas atrasadas, sin perjuicio del derecho de EL ACREEDOR a rescindir el contrato. Cualquier revisión de tasa pactada se notificará al WhatsApp **{{debtor_phone}}** o al correo **{{debtor_email}}** con treinta (30) días de antelación.

**ARTÍCULO 4: GARANTÍA.** Para seguridad y garantía de pago de la obligación garantizada, EL DEUDOR constituye garantía mobiliaria sin posesión conforme a la Ley 45-20 sobre el vehículo:
- **MARCA:** {{vehicle_make}}
- **TIPO:** {{vehicle_type}}
- **MODELO:** {{vehicle_model}}
- **AÑO:** {{vehicle_year}}
- **COLOR:** {{vehicle_color}}
- **CHASIS / VIN:** {{vehicle_vin}}
- **PLACA:** {{vehicle_plate}}

EL DEUDOR justifica la propiedad mediante contrato de venta suscrito con **{{dealer_legal_name}}** (RNC {{dealer_rnc}}) en fecha **{{sale_date}}**, suscribe pagaré notarial anexo, autoriza la inscripción en el Sistema Electrónico de Garantías Mobiliarias (SEGM) y la instalación de dispositivo GPS cuyo costo corre por cuenta de EL DEUDOR.

**ARTÍCULO 5: VALOR DEL VEHÍCULO.** Conforme al artículo 16, numeral 5 de la Ley 45-20, el vehículo ha sido valorado en **{{vehicle_valuation_words}} ({{loan_currency}} {{vehicle_valuation_amount}})**.

**ARTÍCULO 6–9: OBLIGACIONES, SEGURO, INCUMPLIMIENTO Y EJECUCIÓN.** EL DEUDOR se obliga a mantener el vehículo asegurado al 100% con endoso a favor de EL ACREEDOR, conservarlo en buen estado y no gravarlo ni transferirlo sin autorización escrita. El atraso de treinta (30) días o dos (2) cuotas vencidas faculta a EL ACREEDOR a iniciar la ejecución extrajudicial conforme a la Ley 45-20 mediante ejecutor designado (**{{executor_name}}**, cédula **{{executor_document}}**) y secuestrario (**{{custodian_agent_name}}**, cédula **{{custodian_agent_document}}**).

**ARTÍCULO 10–13: AUTORIZACIÓN CREDITICIA, GASTOS, CESIÓN Y DOMICILIO.** EL DEUDOR autoriza consultas ante Sociedades de Información Crediticia (Ley 172-13), asume gastos legales y de registro SEGM, y las partes eligen domicilio en:
- **EL ACREEDOR:** {{creditor_address}} · Atención: {{creditor_manager_name}} · Tel.: {{creditor_phone}} · Email: {{creditor_email}}
- **EL DEUDOR:** {{debtor_address}} · Atención: {{debtor_name}} · Tel.: {{debtor_phone}} · Email: {{debtor_email}}

Hecho y firmado en cinco (5) originales en **{{city}}**, en fecha **{{contract_date}}**.

Por **EL ACREEDOR**: _______________________ ({{creditor_manager_name}})  
Por **EL DEUDOR**: _______________________ ({{debtor_name}})

Yo, **{{notary_name}}**, Notario Público de los del Número de **{{notary_jurisdiction}}**, Matrícula No. **{{notary_license}}**, **CERTIFICO Y DOY FE** que las firmas que anteceden fueron puestas en mi presencia en **{{city}}**, en fecha **{{contract_date}}**.

_______________________  
**{{notary_name}}** — Notario Público
