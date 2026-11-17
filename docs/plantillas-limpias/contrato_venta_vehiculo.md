---
code: contrato_venta_vehiculo
name: Contrato de Venta de Vehículo de Motor
family: contrato
version: v1
effective_from: 2026-11-16
custodian: Operaciones / Legal
modality: all
required_phase: before_confirm
formula_cuadre: sale_price + authorized_additional_fees_total
signers:
  - Vendedor / Dealer
  - Comprador
  - Apoderado (si aplica)
  - Notario Público
annexes:
  - Cédula o RNC del comprador
  - Matrícula del vehículo
  - Cuadre de operación
---

# CONTRATO DE VENTA DE VEHÍCULO DE MOTOR

**ENTRE:**

De una parte, **{{seller_name}}**, de nacionalidad **{{seller_nationality}}**, mayor de edad, estado civil **{{seller_civil_status}}**, portador(a) de cédula de identidad o RNC número **{{seller_document}}**, con domicilio y residencia en **{{seller_address}}**, quien en lo que sigue del presente contrato se denominará **EL (LA) VENDEDOR(A)**, o la primera parte;

Y, de la otra parte, **{{buyer_name}}**, de nacionalidad **{{buyer_nationality}}**, mayor de edad, estado civil **{{buyer_civil_status}}**, portador(a) de cédula de identidad, pasaporte o RNC número **{{buyer_document}}**, con domicilio y residencia en **{{buyer_address}}**, quien en lo que sigue del presente contrato se denominará **EL (LA) COMPRADOR(A)** o la segunda parte.

**HAN CONVENIDO Y PACTADO LO SIGUIENTE:**

**PRIMERO:** EL(LA) VENDEDOR(A), por medio del presente documento VENDE, CEDE Y TRANSFIERE, desde ahora y para siempre, libre de cargas y gravámenes, con todas las garantías legales en favor de EL(LA) COMPRADOR(A), quien acepta y recibe conforme, el vehículo que se describe a continuación:

- **MARCA:** {{vehicle_make}}
- **TIPO:** {{vehicle_type}}
- **MODELO:** {{vehicle_model}}
- **AÑO:** {{vehicle_year}}
- **COLOR:** {{vehicle_color}}
- **CHASIS / VIN:** {{vehicle_vin}}
- **PLACA:** {{vehicle_plate}}

**SEGUNDO:** El precio convenido y pactado entre las partes para la presente venta ha sido fijado en la suma de **{{total_amount_words}} ({{sale_currency}} {{total_amount}})**, desglosado conforme al cuadre de la operación (Orden **{{order_no}}**):
- Precio del vehículo: {{sale_currency}} {{sale_price}}
- Cargos adicionales autorizados: {{sale_currency}} {{authorized_additional_fees_total}}
- Total convenido (`precio + cargos adicionales autorizados`): **{{sale_currency}} {{total_amount}}**
- Inicial: {{sale_currency}} {{initial_payment}}
- Monto financiado: {{sale_currency}} {{financed_amount}}

**TERCERO:** EL (LA) VENDEDOR(A) justifica su derecho de propiedad mediante Matrícula No. **{{vehicle_registration_no}}**, expedida por la Dirección General de Impuestos Internos, en fecha **{{vehicle_registration_date}}**.

**CUARTO:** EL (LA) VENDEDOR(A) autoriza a la Dirección General de Impuestos Internos a realizar el traspaso del referido vehículo a favor de EL (LA) COMPRADOR(A) **{{buyer_name}}**.

**QUINTO:** EL (LA) COMPRADOR(A) AUTORIZA ENTREGAR LA MATRÍCULA que corresponde a dicho vehículo al (la) señor(a) **{{registration_recipient_name}}**, portador(a) de cédula de identidad no. **{{registration_recipient_document}}**.

**SEXTO:** Para lo no convenido en el presente contrato, las partes se remiten al derecho común de la República Dominicana.

En **{{city}}**, a los **{{sale_day}}** días del mes de **{{sale_month}}** del año **{{sale_year}}**.

---

___________________________________________  
**{{seller_name}}**  
VENDEDOR(A)

___________________________________________  
**{{buyer_name}}**  
COMPRADOR(A)

___________________________________________  
**{{attorney_name}}**  
APODERADO(A) *(si aplica)*

---

YO, **{{notary_name}}**, Abogado, Notario Público de los del Número de **{{notary_jurisdiction}}**, Matrícula No. **{{notary_license}}**, **CERTIFICO Y DOY FE:** Que las firmas que anteceden fueron puestas libre, voluntariamente y en mi presencia, por los señores **{{seller_name}}**, **{{buyer_name}}** y **{{attorney_name}}**, en sus indicadas calidades, de generales que constan y a quienes doy fe conocer, quienes me declararon bajo la fe del juramento ser estas las firmas que acostumbran usar en todos los actos de sus vidas públicas y privadas. En **{{city}}**, a los **{{sale_day}}** días del mes de **{{sale_month}}** del año **{{sale_year}}**.

___________________________________________  
**{{notary_name}}**  
NOTARIO PÚBLICO
