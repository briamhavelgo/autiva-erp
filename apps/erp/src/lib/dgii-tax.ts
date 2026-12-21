// Cálculo de tasas regulatorias DGII + totales de factura (docs/dgii-vehicle-tax-spec.md).
// Puro: mismo código en cliente (preview del form) y servidor (fuente de verdad).
import { resolveVehicleFees, type FeeMode, type VehicleFee, type VehicleFeeConcept } from "./vehicle-fee-policy";

export interface FacturaDgiiInput {
  cifUsd: number | null | undefined;
  tasaCambio: number | null | undefined;
  co2GPerKm: number | null | undefined;
  anioFabricacion: number | null | undefined;
  /** @deprecated El corte del marbete se fija por temporada, no por año calendario. */
  anioActual?: number;
  precioVenta: number; // precio del vehículo con ITBIS en la moneda de la venta
  moneda: "DOP" | "USD";
  tasasGuardadas?: StoredVehicleTaxes;
  feeModes?: Partial<Record<VehicleFeeConcept, FeeMode>>;
}

export interface StoredTaxAmount {
  amount: number | null | undefined;
  currency: "DOP" | "USD";
}

export interface StoredVehicleTaxes {
  placa: StoredTaxAmount;
  marbete: StoredTaxAmount;
  co2: StoredTaxAmount;
}

export interface FacturaDgii {
  placa: number;
  marbete: number;
  co2: number;
  vehicleSubtotal: number;  // precio del vehículo SIN ITBIS
  vehicleItbis: number;    // ITBIS 18% redondeado; vehicleSubtotal = precioVenta − vehicleItbis
  totalRedondo: number;    // = vehicleSubtotal + vehicleItbis + placa + marbete + co2
  feeLines: VehicleFee[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Separa el ITBIS de un importe que ya lo incluye sin perder centavos:
 * el ITBIS es el 18% del valor exacto sin ITBIS y la base es el residuo.
 */
function splitItbisIncluded(total: number): { subtotal: number; itbis: number } {
  const itbis = round2((total * 0.18) / 1.18);
  return { subtotal: round2(total - itbis), itbis };
}

function feeAmount(amount: number | null | undefined): string {
  if (amount == null) return "0.00";
  if (!Number.isFinite(amount) || amount < 0) throw new Error("Monto de cargo inválido");
  return round2(amount).toFixed(2);
}

function convertCurrency(amount: number, from: "DOP" | "USD", to: "DOP" | "USD", tasa: number): number {
  if (from === to) return round2(amount);
  if (tasa <= 0) return 0;
  return from === "DOP" ? round2(amount / tasa) : round2(amount * tasa);
}

// DGII, Resolución DDG-AR1-2026-00009: temporada 2026–2027.
const MARBETE_2026_2027_ULTIMO_ANIO_TRAMO_BAJO = 2021;

export function calcularMarbete(anioFabricacion: number | null | undefined): number {
  if (!anioFabricacion) return 0;
  return anioFabricacion <= MARBETE_2026_2027_ULTIMO_ANIO_TRAMO_BAJO ? 2000 : 4000;
}

export function calcularFacturaDgii(p: FacturaDgiiInput): FacturaDgii {
  const tasa = p.tasaCambio ?? 0;
  const modes = {
    placa: p.feeModes?.placa ?? "additional",
    marbete: p.feeModes?.marbete ?? "additional",
    co2: p.feeModes?.co2 ?? "additional"
  };
  let fees: VehicleFee[];

  if (p.tasasGuardadas) {
    fees = [
      { concept: "placa", amount: feeAmount(p.tasasGuardadas.placa.amount), currency: p.tasasGuardadas.placa.currency, mode: modes.placa },
      { concept: "marbete", amount: feeAmount(p.tasasGuardadas.marbete.amount), currency: p.tasasGuardadas.marbete.currency, mode: modes.marbete },
      { concept: "co2", amount: feeAmount(p.tasasGuardadas.co2.amount), currency: p.tasasGuardadas.co2.currency, mode: modes.co2 }
    ];
  } else {
    const cifDop = (p.cifUsd ?? 0) * tasa;
    const placa = cifDop > 0 ? round2(cifDop * 0.17) : 0;

    let pctCo2 = 0;
    const g = p.co2GPerKm ?? 0;
    if (g > 380) pctCo2 = 0.03;
    else if (g > 220) pctCo2 = 0.02;
    else if (g >= 120) pctCo2 = 0.01;
    const co2 = cifDop > 0 ? round2(cifDop * pctCo2) : 0;
    const marbete = calcularMarbete(p.anioFabricacion);

    fees = [
      { concept: "placa", amount: feeAmount(placa), currency: "DOP", mode: modes.placa },
      { concept: "marbete", amount: feeAmount(marbete), currency: "DOP", mode: modes.marbete },
      { concept: "co2", amount: feeAmount(co2), currency: "DOP", mode: modes.co2 }
    ];
  }

  // Legacy rows have no saved mode; preserve the current invoice behavior until policy is approved and persisted.
  const resolvedFees = resolveVehicleFees({
    source: p.tasasGuardadas ? "dealer_purchase" : "import",
    currency: p.moneda,
    exchangeRate: p.tasaCambio == null ? null : String(p.tasaCambio),
    fees
  });
  const amountByConcept = new Map(
    resolvedFees.fees.filter((fee) => fee.mode === "additional").map((fee) => [fee.concept, Number(fee.amount)])
  );
  const placaSC = amountByConcept.get("placa") ?? 0;
  const marbeteSC = amountByConcept.get("marbete") ?? 0;
  const co2SC = amountByConcept.get("co2") ?? 0;
  const feesSC = Number(resolvedFees.additionalTotal);

  // precioVenta ya incluye ITBIS; extraer la base sin ITBIS y el ITBIS del vehículo.
  const { subtotal: precioVehiculo, itbis: vehicleItbis } = splitItbisIncluded(p.precioVenta);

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
    totalRedondo,
    feeLines: resolvedFees.fees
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
  /** @deprecated El corte del marbete se fija por temporada, no por año calendario. */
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

export interface CompraDealerInput {
  precioCompra: number;
  monedaCompra: "DOP" | "USD";
  tasas: StoredVehicleTaxes;
  tasaCambio: number;
  precioLista?: number | null;
}

export interface CompraDealerResult {
  tasasEnMonedaCompra: number;
  precioLimpioConItbis: number;
  baseImponibleSinItbis: number;
  itbisVehiculo: number;
  requiereTasaCambio: boolean;
  conversionValida: boolean;
}

export function calcularPrecioCompraDealer(p: CompraDealerInput): CompraDealerResult {
  const currencies = [p.tasas.placa.currency, p.tasas.marbete.currency, p.tasas.co2.currency];
  const requiereTasaCambio = currencies.some((currency) => currency !== p.monedaCompra);
  const conversionValida = !requiereTasaCambio || p.tasaCambio > 0;
  const tasa = p.tasaCambio || 0;
  const placa = convertCurrency(Number(p.tasas.placa.amount) || 0, p.tasas.placa.currency, p.monedaCompra, tasa);
  const marbete = convertCurrency(Number(p.tasas.marbete.amount) || 0, p.tasas.marbete.currency, p.monedaCompra, tasa);
  const co2 = convertCurrency(Number(p.tasas.co2.amount) || 0, p.tasas.co2.currency, p.monedaCompra, tasa);
  const tasasEnMonedaCompra = round2(placa + marbete + co2);
  const baseBruta = (p.precioLista !== undefined && p.precioLista !== null && p.precioLista > 0)
    ? p.precioLista
    : p.precioCompra;

  // Al precio total se le restan marbete, co2 y placa (ya incluidos) para obtener el precio neto con ITBIS
  const precioLimpioConItbis = round2(Math.max(0, baseBruta - tasasEnMonedaCompra));
  const { subtotal: baseImponibleSinItbis, itbis: itbisVehiculo } = splitItbisIncluded(precioLimpioConItbis);

  return {
    tasasEnMonedaCompra,
    precioLimpioConItbis,
    baseImponibleSinItbis,
    itbisVehiculo,
    requiereTasaCambio,
    conversionValida
  };
}

export function calcularImpuestosVehiculo(p: VehiculoImpuestosInput): VehiculoImpuestosResult {
  const tasa = p.tasaCambio ?? 0;
  const cifDop = round2((p.cifUsd ?? 0) * tasa);
  const placa = cifDop > 0 ? round2(cifDop * 0.17) : 0;

  let pctCo2 = 0;
  const g = p.co2GPerKm ?? 0;
  if (g > 380) pctCo2 = 0.03;
  else if (g > 220) pctCo2 = 0.02;
  else if (g >= 120) pctCo2 = 0.01;
  const co2 = cifDop > 0 ? round2(cifDop * pctCo2) : 0;

  const marbete = calcularMarbete(p.anioFabricacion);

  const totalTasasDop = round2(placa + marbete + co2);
  const totalTasasMoneda = p.monedaLista === "USD" && tasa > 0 ? round2(totalTasasDop / tasa) : totalTasasDop;

  const precioLista = p.precioLista ?? 0;
  const precioLimpioConItbis = precioLista > 0 ? Math.max(0, round2(precioLista - totalTasasMoneda)) : 0;
  const { subtotal: baseImponibleSinItbis, itbis: itbisVehiculo } = splitItbisIncluded(precioLimpioConItbis);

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

export interface RentabilidadVehiculoInput {
  precioLista: number;
  monedaLista: "DOP" | "USD";
  precioCompra: number;
  monedaCompra: "DOP" | "USD";
  source: string;
  tasaCambio?: number | null;
  tasas: {
    placa: { amount: number | null | undefined; currency: "DOP" | "USD" };
    marbete: { amount: number | null | undefined; currency: "DOP" | "USD" };
    co2: { amount: number | null | undefined; currency: "DOP" | "USD" };
  };
  costosAdicionales?: Array<{
    amount: number | null | undefined;
    currency: "DOP" | "USD";
    type?: string;
    source_type?: string | null;
  }>;
}

export interface RentabilidadVehiculoResult {
  moneda: "DOP" | "USD";
  precioListaBruto: number;
  tasasVenta: number;
  precioVentaLimpioConItbis: number;
  ventaSinItbis: number;
  itbisVenta: number;

  isDealerPurchase: boolean;
  costoCompraBruto: number;
  tasasCompra: number;
  costoCompraLimpioConItbis: number;
  compraSinItbis: number;
  itbisCompra: number;

  otrosCostosDirectos: number;
  totalCostosSinItbis: number;

  gananciaNeta: number;
  isProfitable: boolean;
  margenPct: number;
  itbisDiferencial: number;
}

export function calcularRentabilidadVehiculo(p: RentabilidadVehiculoInput): RentabilidadVehiculoResult {
  const moneda = p.monedaLista || p.monedaCompra || "DOP";
  const tasa = Number(p.tasaCambio) || 0;

  // Tasas DGII normalizadas a la moneda de referencia
  const placa = convertCurrency(Number(p.tasas.placa.amount) || 0, p.tasas.placa.currency, moneda, tasa);
  const marbete = convertCurrency(Number(p.tasas.marbete.amount) || 0, p.tasas.marbete.currency, moneda, tasa);
  const co2 = convertCurrency(Number(p.tasas.co2.amount) || 0, p.tasas.co2.currency, moneda, tasa);
  const totalTasas = round2(placa + marbete + co2);

  // Venta (Precio de lista)
  const precioListaBruto = round2(convertCurrency(Number(p.precioLista) || 0, p.monedaLista, moneda, tasa));
  let precioVentaLimpioConItbis = 0;
  let ventaSinItbis = 0;
  let itbisVenta = 0;

  if (precioListaBruto > 0) {
    precioVentaLimpioConItbis = Math.max(0, round2(precioListaBruto - totalTasas));
    const split = splitItbisIncluded(precioVentaLimpioConItbis);
    ventaSinItbis = split.subtotal;
    itbisVenta = split.itbis;
  }

  // Compra / Costo de Adquisición
  const isDealerPurchase = p.source === "dealer_purchase";
  const costoCompraBruto = round2(convertCurrency(Number(p.precioCompra) || 0, p.monedaCompra, moneda, tasa));
  let costoCompraLimpioConItbis = 0;
  let compraSinItbis = 0;
  let itbisCompra = 0;

  if (isDealerPurchase) {
    costoCompraLimpioConItbis = Math.max(0, round2(costoCompraBruto - totalTasas));
    const split = splitItbisIncluded(costoCompraLimpioConItbis);
    compraSinItbis = split.subtotal;
    itbisCompra = split.itbis;
  } else {
    // Importación o compra FOB/exterior: no tiene ITBIS dominicano de origen
    costoCompraLimpioConItbis = costoCompraBruto;
    compraSinItbis = costoCompraBruto;
    itbisCompra = 0;
  }

  // Otros Costos Directos (Taller, mejoras, etc.)
  const otrosCostosDirectos = (p.costosAdicionales ?? []).reduce((acc, c) => {
    // Excluir costos base de compra y tasas DGII
    const st = c.source_type;
    if (st === "vehicle_purchase" || st === "vehicle_tax_placa" || st === "vehicle_tax_marbete" || st === "vehicle_tax_co2") {
      return acc;
    }
    const amt = convertCurrency(Number(c.amount) || 0, c.currency, moneda, tasa);
    return acc + amt;
  }, 0);

  const otrosCostosRound = round2(otrosCostosDirectos);
  const totalCostosSinItbis = round2(compraSinItbis + otrosCostosRound);

  const gananciaNeta = round2(ventaSinItbis - totalCostosSinItbis);
  const isProfitable = gananciaNeta >= 0;
  const margenPct = ventaSinItbis > 0 ? round2((gananciaNeta / ventaSinItbis) * 100) : 0;
  const itbisDiferencial = round2(itbisVenta - itbisCompra);

  return {
    moneda,
    precioListaBruto,
    tasasVenta: totalTasas,
    precioVentaLimpioConItbis,
    ventaSinItbis,
    itbisVenta,
    isDealerPurchase,
    costoCompraBruto,
    tasasCompra: totalTasas,
    costoCompraLimpioConItbis,
    compraSinItbis,
    itbisCompra,
    otrosCostosDirectos: otrosCostosRound,
    totalCostosSinItbis,
    gananciaNeta,
    isProfitable,
    margenPct,
    itbisDiferencial
  };
}
