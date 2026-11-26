---
code: recepcion_vehiculo_autorizacion_venta
name: Autorización de Venta / Recepción de Vehículo Recibido
family: recepcion_entrega
version: v1
effective_from: 2026-11-16
custodian: Operaciones / Legal
modality: permuta_consignacion
required_phase: before_confirm
signers:
  - Propietario del vehículo recibido
  - Notario Público
annexes:
  - Cédula del propietario
  - Matrícula original del vehículo recibido
---

# AUTORIZACIÓN DE VENTA DE VEHÍCULO RECIBIDO

Por medio de la presente quien suscribe, **{{owner_name}}**, de nacionalidad **{{owner_nationality}}**, mayor de edad, estado civil **{{owner_civil_status}}**, portador(a) de cédula de identidad no. **{{owner_document}}**, domiciliado(a) y residente en **{{owner_address}}**, autorizo a la compañía **{{dealer_legal_name}}** (RNC **{{dealer_rnc}}**), con domicilio en **{{dealer_address}}**, representada por su Gerente **{{dealer_manager_name}}** (cédula **{{dealer_manager_document}}**), a gestionar en mi nombre la venta del vehículo que se describe a continuación:

- **MARCA:** {{vehicle_make}}
- **TIPO:** {{vehicle_type}}
- **MODELO:** {{vehicle_model}}
- **AÑO:** {{vehicle_year}}
- **COLOR:** {{vehicle_color}}
- **CHASIS / VIN:** {{vehicle_vin}}

a nombre de **{{owner_name}}**.

El precio autorizado para gestionar la venta es de **{{authorized_price_words}} ({{sale_currency}} {{authorized_price}})**; me hago responsable de la legalidad y originalidad de la documentación original, comprometiéndome a entregarla y a firmar los documentos de transferencia al cliente captado. Si resultase una diferencia entre el precio autorizado y el precio cobrado al cliente, autorizo a **{{dealer_legal_name}}** a conservar ese diferencial como comisión por la gestión realizada.

Dado en **{{city}}**, a los **{{issue_day}}** días del mes de **{{issue_month}}** del año **{{issue_year}}**.

_______________________________________  
**{{owner_name}}**  
Cédula: {{owner_document}}

Yo, **{{notary_name}}**, Abogado Notario Público, Matrícula No. **{{notary_license}}**, **CERTIFICO Y DOY FE** que la firma que aparece en el presente documento fue puesta libre y voluntariamente por **{{owner_name}}**. En **{{city}}**, en fecha **{{issue_date}}**.

_______________________________________  
**{{notary_name}}** — Notario Público
