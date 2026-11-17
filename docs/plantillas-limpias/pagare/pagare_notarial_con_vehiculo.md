---
code: pagare_notarial_con_vehiculo
name: Pagaré Notarial (Con Descripción de Vehículo)
family: pagare
version: v1
effective_from: 2026-11-16
custodian: Legal / Finanzas
modality: banco_permuta
required_phase: before_confirm
signers:
  - Deudor (Cliente)
  - Acreedor (Financiera)
  - Testigo 1
  - Testigo 2
  - Notario Público
annexes:
  - Cédula del deudor
  - Matrícula o contrato del vehículo
---

# PAGARÉ NOTARIAL (CON DESCRIPCIÓN DEL VEHÍCULO)

**ACTO NÚMERO: {{act_number}} / {{act_year}}.**

En **{{city}}**, a los **{{issue_day}}** días del mes de **{{issue_month}}** del año **{{issue_year}}**, **YO, {{notary_name}}**, dominicano(a), mayor de edad, portador(a) de la Cédula de Identidad y Electoral número **{{notary_document}}**, Abogado Notario Público de los del número de **{{notary_jurisdiction}}**, Matrícula del Colegio de Notarios No. **{{notary_license}}**, con estudio profesional en **{{notary_address}}**, **CERTIFICO Y DOY FE**; asistido de los testigos instrumentales que al final serán nombrados, ha comparecido personalmente **{{debtor_name}}**, de nacionalidad **{{debtor_nationality}}**, mayor de edad, estado civil **{{debtor_civil_status}}**, portador(a) de cédula de identidad no. **{{debtor_document}}**, domiciliado(a) y residente en **{{debtor_address}}**, quien en lo sucesivo se denominará **EL (LA) DEUDOR(A)**, y me ha declarado **LIBRE Y VOLUNTARIAMENTE** lo siguiente:

**PRIMERO:** **DEBO Y PAGARÉ** a la sociedad comercial **{{creditor_legal_name}}**, portadora de RNC **{{creditor_rnc}}**, con domicilio social en **{{creditor_address}}**, debidamente representada por su Gerente **{{creditor_manager_name}}**, portador(a) de la Cédula de Identidad y Electoral No. **{{creditor_manager_document}}**, la suma de **{{principal_amount_words}} ({{loan_currency}} {{principal_amount}})**, comprometiéndose a pagarla en un plazo no mayor de **{{term_description}}**, mediante **{{installments_count}}** cuota(s) de **{{installment_amount_words}} ({{loan_currency}} {{installment_amount}})**, con vencimiento el **{{first_due_date}}** y término el **{{final_due_date}}**, a una tasa de interés del **{{interest_rate}}%** mensual fijo. En caso de incumplimiento perderá el beneficio del término y asumirá los honorarios legales pactados (**{{collection_fee_rate}}%**) sobre el valor total adeudado.

**SEGUNDO:** EL (LA) DEUDOR(A) otorga fe pública a este **PAGARÉ NOTARIAL** para que tenga fuerza de **TÍTULO EJECUTORIO** conforme al artículo 545 del Código de Procedimiento Civil, comprometiendo sus bienes presentes y futuros y el vehículo:
- **MARCA:** {{vehicle_make}}
- **TIPO:** {{vehicle_type}}
- **MODELO:** {{vehicle_model}}
- **AÑO:** {{vehicle_year}}
- **COLOR:** {{vehicle_color}}
- **CHASIS / VIN:** {{vehicle_vin}}
- **PLACA:** {{vehicle_plate}}

**TERCERO–OCTAVO:** Se expide copia auténtica al ACREEDOR; los gastos de registro corren por cuenta de EL (LA) DEUDOR(A); autoriza inscripción de privilegio o hipoteca en caso de ejecución; declara conocer el artículo 545 del Código de Procedimiento Civil y reconoce la obligación del artículo 1326 del Código Civil.

Hecho, redactado y transcrito en presencia de los testigos **{{witness_1_name}}** (cédula **{{witness_1_document}}**) y **{{witness_2_name}}** (cédula **{{witness_2_document}}**), quienes firman junto conmigo. **CERTIFICO Y DOY FE.**

_______________________ ({{debtor_name}} — Deudor)  
_______________________ ({{creditor_manager_name}} — Por {{creditor_legal_name}})  
_______________________ ({{witness_1_name}} — Testigo)  
_______________________ ({{witness_2_name}} — Testigo)  
_______________________ ({{notary_name}} — Notario Público)
