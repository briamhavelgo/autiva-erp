// Cálculo de tasas regulatorias DGII + totales de factura (docs/dgii-vehicle-tax-spec.md).
// Puro: mismo código en cliente (preview del form) y servidor (fuente de verdad).

export interface FacturaDgiiInput {
  cifUsd: number | null | undefined;
  tasaCambio: number | null | undefined;
  co2GPerKm: number | null | undefined;
  anioFabricacion: number | null | undefined;
  anioActual: number;
  precioVenta: number; // precio del vehículo con ITBIS en la moneda de la venta
  moneda: "DOP" | "USD";
}

export interface FacturaDgii {
  placa: number;
  marbete: number;
  co2: number;
  vehicleSubtotal: number;  // precio del vehículo SIN ITBIS
  vehicleItbis: number;    // = vehicleSubtotal × 0.18
  totalRedondo: number;    // = vehicleSubtotal + vehicleItbis + placa + marbete + co2
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function toMoneda(dop: number, tasa: number, moneda: "DOP" | "USD"): number {
  return moneda === "USD" && tasa > 0 ? round2(dop / tasa) : dop;
}

export function calcularFacturaDgii(p: FacturaDgiiInput): FacturaDgii {
  const cifDop = (p.cifUsd ?? 0) * (p.tasaCambio ?? 0);
  const placa = cifDop > 0 ? round2(cifDop * 0.17) : 0;

  let pctCo2 = 0;
  const g = p.co2GPerKm ?? 0;
  if (g > 380) pctCo2 = 0.03;
  else if (g > 220) pctCo2 = 0.02;
  else if (g >= 120) pctCo2 = 0.01;
  const co2 = cifDop > 0 ? round2(cifDop * pctCo2) : 0;

  const marbete = p.anioFabricacion
    ? p.anioActual - p.anioFabricacion <= 5 ? 3000 : 1500
    : 0;

  // Convertir tasas a la moneda de la venta antes de sumar.
  const placaSC = toMoneda(placa, p.tasaCambio ?? 0, p.moneda);
  const marbeteSC = toMoneda(marbete, p.tasaCambio ?? 0, p.moneda);
  const co2SC = toMoneda(co2, p.tasaCambio ?? 0, p.moneda);
  const feesSC = placaSC + marbeteSC + co2SC;

  // precioVenta ya incluye ITBIS; extraer el precio sin ITBIS y el ITBIS del vehículo.
  const precioVehiculo = round2(p.precioVenta / 1.18);
  const vehicleItbis = round2(precioVehiculo * 0.18);

  // subtotal = precio del vehículo sin ITBIS + tasas (exentas)
  const subtotalFactura = round2(precioVehiculo + feesSC);

  // total = subtotal + ITBIS (exacto; sin redondeo para no inflar el ITBIS)
  const totalRedondo = round2(subtotalFactura + vehicleItbis);

  return {
    placa: placaSC,
    marbete: marbeteSC,
    co2: co2SC,
    vehicleSubtotal: precioVehiculo,
    vehicleItbis,
    totalRedondo
  };
}

export const CO2_OPTIONS = [
  { value: "0", label: "Emisiones inferiores a 120g CO2 / Km = 0%", percent: 0 },
  { value: "150", label: "Emisiones mayores a 120 y hasta 220 g CO2 / Km = 1%", percent: 0.01 },
  { value: "250", label: "Emisiones mayores a 220 y hasta 380 g CO2 / Km = 2%", percent: 0.02 },
  { value: "400", label: "Emisiones superiores a 380 g CO2 / Km = 3%", percent: 0.03 }
] as const;

export function getCo2OptionValue(gPerKm: number | null | undefined): string {
  if (gPerKm == null) return "0";
  if (gPerKm > 380) return "400";
  if (gPerKm > 220) return "250";
  if (gPerKm >= 120) return "150";
  return "0";
}

export function getCo2PercentLabel(gPerKm: number | null | undefined): string {
  if (gPerKm == null) return "0%";
  if (gPerKm > 380) return "3%";
  if (gPerKm > 220) return "2%";
  if (gPerKm >= 120) return "1%";
  return "0%";
}

export interface VehiculoImpuestosInput {
  cifUsd: number | null | undefined;
  tasaCambio: number | null | undefined;
  co2GPerKm: number | null | undefined;
  anioFabricacion: number | null | undefined;
  anioActual?: number;
  precioLista?: number | null;
  monedaLista?: "DOP" | "USD";
}

export interface VehiculoImpuestosResult {
  cifDop: number;
  placa: number; // en DOP
  marbete: number; // en DOP
  co2: number; // en DOP
  pctCo2: number;
  totalTasasDop: number;
  totalTasasMoneda: number;
  precioLimpioConItbis: number;
  baseImponibleSinItbis: number;
  itbisVehiculo: number;
}

export function calcularImpuestosVehiculo(p: VehiculoImpuestosInput): VehiculoImpuestosResult {
  const anioActual = p.anioActual ?? new Date().getFullYear();
  const tasa = p.tasaCambio ?? 0;
  const cifDop = round2((p.cifUsd ?? 0) * tasa);
  const placa = cifDop > 0 ? round2(cifDop * 0.17) : 0;

  let pctCo2 = 0;
  const g = p.co2GPerKm ?? 0;
  if (g > 380) pctCo2 = 0.03;
  else if (g > 220) pctCo2 = 0.02;
  else if (g >= 120) pctCo2 = 0.01;
  const co2 = cifDop > 0 ? round2(cifDop * pctCo2) : 0;

  const marbete = p.anioFabricacion
    ? anioActual - p.anioFabricacion <= 5 ? 3000 : 1500
    : 0;

  const totalTasasDop = round2(placa + marbete + co2);
  const totalTasasMoneda = p.monedaLista === "USD" && tasa > 0 ? round2(totalTasasDop / tasa) : totalTasasDop;

  const precioLista = p.precioLista ?? 0;
  const precioLimpioConItbis = precioLista > 0 ? Math.max(0, round2(precioLista - totalTasasMoneda)) : 0;
  const baseImponibleSinItbis = round2(precioLimpioConItbis / 1.18);
  const itbisVehiculo = round2(baseImponibleSinItbis * 0.18);

  return {
    cifDop,
    placa,
    marbete,
    co2,
    pctCo2,
    totalTasasDop,
    totalTasasMoneda,
    precioLimpioConItbis,
    baseImponibleSinItbis,
    itbisVehiculo
  };
}
