# DGII Vehicle Tax Spec
Technical specifications and reference documentation for calculating DGII Dominican Republic vehicle registration taxes and invoice breakdown.

## Especificación Técnica: Cálculo de Impuestos de Vehículos (DGII / DGA - República Dominicana)
Esta documentación está diseñada para desarrolladores e ingenieros de software que necesiten implementar la lógica de cálculo de impuestos de registro vehicular (DGII/DGA) y desglose de facturación fiscal en la República Dominicana.

## 1. Conceptos Fundamentales

> **Discrepancia fiscal por validar:** los rangos de CO₂ descritos en §2.2 no coinciden con la implementación actual en `apps/erp/src/lib/dgii-tax.ts`. El documento indica 2% entre 181–220 g/km y 3% por encima de 220; el código aplica 1% desde 120 hasta 220, 2% por encima de 220 hasta 380 y 3% por encima de 380. No tomes ninguno como criterio normativo confirmado ni cambies código o tasas por esta nota; valida la regla con una fuente oficial DGII/DGA y el asesor fiscal.
El cálculo de la venta de un vehículo importado involucra la determinación del Valor CIF (Cost, Insurance, and Freight) en moneda local (DOP), sobre el cual se calculan los impuestos aduanales y los aranceles de registro de la Dirección General de Impuestos Internos (DGII).

### Variables de Entrada Principales
- **VALOR_CIF_USD**: Valor CIF del vehículo en Dólares Estadounidenses.
- **TASA_CAMBIO**: Tasa de cambio oficial USD a DOP. Se toma la tasa de venta del Banco Central vigente a la **fecha de emisión del CIF** (`vehicles.cif_issued_at`); si todavía no existe, se usa la fecha de adquisición. El lookup (`apps/erp/src/lib/banco-central.ts`) aplica la tasa del día hábil anterior.
- **PRECIO_BASE_DOP**: Valor neto de venta comercial del vehículo antes de ITBIS.
- **CO2_G_KM**: Emisiones de CO2 en gramos por kilómetro (determina la escala de impuesto de emisión).
- **ANIO_FABRICACION**: Año del modelo del vehículo.
- **ANIO_ACTUAL**: Año en que se realiza la transacción/registro.

## 2. Reglas de Cálculo e Impuestos DGII

### 2.1. Impuesto a la Primera Placa (Registro)
- **Descripción**: Impuesto sobre la matriculación e inscripción inicial de un vehículo importado.
- **Base Imponible**: `VALOR_CIF_DOP = VALOR_CIF_USD × TASA_CAMBIO`
- **Alícuota**: 17%
- **Tratamiento Fiscal (ITBIS)**: Exento (0%). No genera ITBIS.
- **Fórmula**: $$\text{Monto Placa} = \text{VALOR_CIF_DOP} \times 0.17$$

### 2.2. Impuesto a las Emisiones de CO2
- **Descripción**: Gravamen según el nivel de emisión de CO2 en g/km (según Ficha Técnica o DGA/DGII).
- **Base Imponible**: `VALOR_CIF_DOP`
- **Escala de Alícuotas**:
  - $< 120\text{ g/km}$: 0%
  - $120 - 180\text{ g/km}$: 1%
  - $181 - 220\text{ g/km}$: 2%
  - $> 220\text{ g/km}$: 3%
- **Tratamiento Fiscal (ITBIS)**: Exento (0%). No genera ITBIS.
- **Fórmula**: $$\text{Monto CO2} = \text{VALOR_CIF_DOP} \times \text{Porcentaje\_CO2}$$

### 2.3. Impuesto de Circulación Vehicular (Marbete)
- **Descripción**: Tasa anual fija de derecho a circulación.
- **Temporada 2026–2027**: [Resolución DDG-AR1-2026-00009 (DGII)](https://dgii.gov.do/noticias/Paginas/DGII-ajusta-las-tarifas-marbete-inicio-periodo-renovacion.aspx), del 29 de octubre de 2026 al 31 de enero de 2027.
  - Fabricados hasta 2021 inclusive: RD$2,000.
  - Fabricados desde 2022: RD$4,000.
- El corte no cambia en enero. Actualizar la regla cuando la DGII publique la siguiente temporada; no recalcular montos guardados.
- **Tratamiento Fiscal (ITBIS)**: Exento (0%). No genera ITBIS.

### 2.4. Venta del Vehículo e ITBIS
- **Precio Neto (PRECIO_BASE)**: Base imponible del bien/vehículo.
- **ITBIS (18%)**: $$\text{ITBIS} = \text{PRECIO_BASE} \times 0.18$$
- **Precio Subtotal del Vehículo**: $$\text{SUBTOTAL\_VEHICULO} = \text{PRECIO_BASE} + \text{ITBIS}$$

## 3. Resumen y Totalización de la Factura
El monto total a facturar al cliente se calcula sumando el vehículo gravado más los trámites/gastos exentos de la DGII:

$$\text{TOTAL\_FACTURA} = \text{SUBTOTAL\_VEHICULO} + \text{Monto Placa} + \text{Monto CO2} + \text{Monto Marbete}$$

### Estructura de Totales Fiscales (NFC / e-NCF)
- **SubTotal Gravado**: `PRECIO_BASE`
- **Impuestos Gravados (ITBIS 18%)**: `ITBIS`
- **Monto Exento / Aranceles No Gravados**: `Monto Placa + Monto CO2 + Monto Marbete`
- **Total General**: `SubTotal Gravado + Impuestos Gravados + Monto Exento`

## 4. Referencia de Algoritmo en Pseudo-código

```typescript
interface ParametrosCalculo {
  valorCifUsd: number;
  tasaCambio: number;
  precioBaseNeto: number;
  co2GramsPerKm: number;
  anioFabricacion: number;
}

interface ResultadoFactura {
  precioBaseNeto: number;
  itbisVehiculo: number;
  subtotalVehiculo: number;
  montoPrimeraPlaca: number;
  montoCo2: number;
  montoMarbete: number;
  totalExentoDgii: number;
  totalFactura: number;
}

function calcularFacturaVehiculo(p: ParametrosCalculo): ResultadoFactura {
  const valorCifDop = p.valorCifUsd * p.tasaCambio;

  // 1. ITBIS Vehículo (18%)
  const itbisVehiculo = p.precioBaseNeto * 0.18;
  const subtotalVehiculo = p.precioBaseNeto + itbisVehiculo;

  // 2. Primera Placa DGII (17% del CIF DOP)
  const montoPrimeraPlaca = valorCifDop * 0.17;

  // 3. CO2 DGII
  let porcentajeCo2 = 0;
  if (p.co2GramsPerKm > 220) porcentajeCo2 = 0.03;
  else if (p.co2GramsPerKm >= 181) porcentajeCo2 = 0.02;
  else if (p.co2GramsPerKm >= 120) porcentajeCo2 = 0.01;
  else porcentajeCo2 = 0.0;

  const montoCo2 = valorCifDop * porcentajeCo2;

  // 4. Marbete DGII
  const montoMarbete = p.anioFabricacion <= 2021 ? 2000.00 : 4000.00;

  // Totales
  const totalExentoDgii = montoPrimeraPlaca + montoCo2 + montoMarbete;
  const totalFactura = subtotalVehiculo + totalExentoDgii;

  return {
    precioBaseNeto: p.precioBaseNeto,
    itbisVehiculo,
    subtotalVehiculo,
    montoPrimeraPlaca,
    montoCo2,
    montoMarbete,
    totalExentoDgii,
    totalFactura
  };
}
```
