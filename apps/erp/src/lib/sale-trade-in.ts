import type { Dgii607PaymentSplit } from "./dgii-607";

export type TradeInCurrency = "DOP" | "USD";

export interface NewTradeInVehicleInput {
  stock_no: string;
  vin: string;
  make: string;
  model: string;
  year: number | null;
  color: string | null;
  mileage: number;
}

export interface SaleTradeInPayload {
  mode: "existing" | "new";
  vehicle_id: string | null;
  new_vehicle: NewTradeInVehicleInput | null;
  owner_id: string;
  owner_authorization_ref: string | null;
  acquisition_doc_ref: string;
  agreed_value: number;
  currency: TradeInCurrency;
  exchange_rate: number | null;
  applied_amount: number;
  received_at: string;
  notes: string | null;
}

export type ParseSaleTradeInResult =
  | { ok: true; tradeIn: SaleTradeInPayload | null }
  | { ok: false; error: string };

type Getter = { get(name: string): FormDataEntryValue | null };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VIN_RE = /^[A-Z0-9]{5,17}$/;
const USER_FACING_CODES = new Set(["23514", "42501", "P0002", "22023", "23505"]);

const round2 = (value: number) => Math.round((value + Number.EPSILON * Math.abs(value)) * 100) / 100;

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

function isIsoDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Convierte el valor pactado de la permuta a la moneda de la orden de venta. */
export function convertTradeInToSaleCurrency(input: {
  agreedValue: number;
  tradeInCurrency: TradeInCurrency;
  saleCurrency: TradeInCurrency;
  exchangeRate?: number | null;
}): { ok: true; appliedAmount: number; exchangeRate: number | null } | { ok: false; error: string } {
  const agreedValue = Number(input.agreedValue);
  if (!Number.isFinite(agreedValue) || agreedValue <= 0) {
    return { ok: false, error: "El valor pactado de la permuta debe ser mayor que cero." };
  }
  if (Math.abs(agreedValue * 100 - Math.round(agreedValue * 100)) > 1e-6) {
    return { ok: false, error: "El valor pactado admite máximo dos decimales." };
  }

  const rawRate = input.exchangeRate ?? null;
  const validRate = rawRate !== null && Number.isFinite(rawRate) && rawRate > 0 ? Number(rawRate) : null;

  if (input.tradeInCurrency === input.saleCurrency) {
    return { ok: true, appliedAmount: round2(agreedValue), exchangeRate: validRate };
  }

  if (!validRate) {
    return { ok: false, error: "Indica una tasa de cambio válida para convertir la permuta a la moneda de la venta." };
  }

  const appliedAmount = input.tradeInCurrency === "USD" && input.saleCurrency === "DOP"
    ? round2(agreedValue * validRate)
    : round2(agreedValue / validRate);

  if (appliedAmount <= 0) {
    return { ok: false, error: "El valor convertido de la permuta debe ser mayor que cero." };
  }

  return { ok: true, appliedAmount, exchangeRate: validRate };
}

/** Valida y normaliza los campos de permuta desde el formulario de orden o detalle. */
export function parseSaleTradeInForm(
  form: Getter,
  context: {
    saleCurrency: TradeInCurrency;
    customerId: string;
    soldVehicleId?: string;
    exchangeRate?: number | null;
    today: string;
    requireEnabled?: boolean;
  }
): ParseSaleTradeInResult {
  if (!context.requireEnabled && form.get("has_trade_in") !== "on") {
    return { ok: true, tradeIn: null };
  }

  const modeRaw = text(form.get("trade_in_mode")) || "new";
  if (modeRaw !== "existing" && modeRaw !== "new") {
    return { ok: false, error: "Selecciona si el vehículo recibido es nuevo o existente en inventario." };
  }

  let vehicleId: string | null = null;
  let newVehicle: NewTradeInVehicleInput | null = null;

  if (modeRaw === "existing") {
    const id = text(form.get("trade_in_vehicle_id"));
    if (!UUID_RE.test(id)) {
      return { ok: false, error: "Selecciona el vehículo recibido en permuta." };
    }
    if (context.soldVehicleId && id === context.soldVehicleId) {
      return { ok: false, error: "El vehículo vendido no puede ser la permuta de la misma venta." };
    }
    vehicleId = id;
  } else {
    const stockNo = text(form.get("trade_in_stock_no"));
    if (stockNo.length < 1 || stockNo.length > 60) {
      return { ok: false, error: "Indica el número de stock del vehículo recibido." };
    }
    const vin = text(form.get("trade_in_vin")).toUpperCase();
    if (!VIN_RE.test(vin)) {
      return { ok: false, error: "El VIN del vehículo recibido debe tener entre 5 y 17 caracteres alfanuméricos." };
    }
    const make = text(form.get("trade_in_make"));
    const model = text(form.get("trade_in_model"));
    if (!make || !model) {
      return { ok: false, error: "Indica la marca y el modelo del vehículo recibido." };
    }
    const yearRaw = text(form.get("trade_in_year"));
    let year: number | null = null;
    if (yearRaw) {
      const parsedYear = Number(yearRaw);
      if (!Number.isInteger(parsedYear) || parsedYear < 1900 || parsedYear > 2100) {
        return { ok: false, error: "El año del vehículo recibido debe estar entre 1900 y 2100." };
      }
      year = parsedYear;
    }
    const mileageRaw = text(form.get("trade_in_mileage"));
    const mileage = mileageRaw ? Number(mileageRaw) : 0;
    if (!Number.isInteger(mileage) || mileage < 0) {
      return { ok: false, error: "El millaje del vehículo recibido debe ser un entero mayor o igual a cero." };
    }
    const color = text(form.get("trade_in_color")) || null;
    newVehicle = { stock_no: stockNo, vin, make, model, year, color, mileage };
  }

  const ownerId = text(form.get("trade_in_owner_id")) || context.customerId;
  if (!UUID_RE.test(ownerId)) {
    return { ok: false, error: "Selecciona el propietario o titular del vehículo recibido." };
  }

  const ownerAuthRef = text(form.get("trade_in_authorization_ref"));
  if (ownerId !== context.customerId && (ownerAuthRef.length < 3 || ownerAuthRef.length > 120)) {
    return { ok: false, error: "Indica la referencia de la autorización de venta del titular del vehículo recibido." };
  }
  if (ownerAuthRef.length > 120) {
    return { ok: false, error: "La referencia de autorización no puede superar 120 caracteres." };
  }

  const acquisitionDocRef = text(form.get("trade_in_acquisition_ref"));
  if (acquisitionDocRef.length < 2 || acquisitionDocRef.length > 120) {
    return { ok: false, error: "Indica la referencia del comprobante o acto de compra del vehículo recibido." };
  }

  const currencyRaw = text(form.get("trade_in_currency")) || context.saleCurrency;
  if (currencyRaw !== "DOP" && currencyRaw !== "USD") {
    return { ok: false, error: "La moneda de la permuta debe ser DOP o USD." };
  }

  const rawAgreed = text(form.get("trade_in_agreed_value"));
  const agreedValue = Number(rawAgreed);
  if (!rawAgreed || !Number.isFinite(agreedValue) || agreedValue <= 0) {
    return { ok: false, error: "Indica un valor pactado mayor que cero para la permuta." };
  }

  const receivedAt = text(form.get("trade_in_received_at")) || context.today;
  if (!isIsoDate(receivedAt)) {
    return { ok: false, error: "La fecha de recepción del vehículo no es válida." };
  }
  if (receivedAt > context.today) {
    return { ok: false, error: "La fecha de recepción no puede ser futura." };
  }

  const rawRate = text(form.get("trade_in_exchange_rate"));
  const exchangeRate = rawRate ? Number(rawRate) : (context.exchangeRate ?? null);
  const converted = convertTradeInToSaleCurrency({
    agreedValue,
    tradeInCurrency: currencyRaw,
    saleCurrency: context.saleCurrency,
    exchangeRate
  });
  if (!converted.ok) {
    return { ok: false, error: converted.error };
  }

  const notes = text(form.get("trade_in_notes"));
  if (notes.length > 500) {
    return { ok: false, error: "Las notas de la permuta no pueden superar 500 caracteres." };
  }

  return {
    ok: true,
    tradeIn: {
      mode: modeRaw,
      vehicle_id: vehicleId,
      new_vehicle: newVehicle,
      owner_id: ownerId,
      owner_authorization_ref: ownerAuthRef || null,
      acquisition_doc_ref: acquisitionDocRef,
      agreed_value: round2(agreedValue),
      currency: currencyRaw,
      exchange_rate: converted.exchangeRate,
      applied_amount: converted.appliedAmount,
      received_at: receivedAt,
      notes: notes || null
    }
  };
}

export function map607PaymentBucket(method: string): keyof Dgii607PaymentSplit {
  const normalized = method
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (normalized.includes("efectivo")) return "efectivo";
  if (normalized.includes("transfer") || normalized.includes("cheque") || normalized.includes("deposito")) return "transferencia";
  if (normalized.includes("tarjeta")) return "tarjeta";
  if (normalized.includes("bono")) return "bonos";
  if (normalized.includes("permuta") || normalized.includes("trueque")) return "permuta";
  return "otras";
}

/** Reparte el total de la factura entre permuta, crédito y medio monetario para el 607. */
export function buildInvoice607PaymentSplit(input: {
  total: number;
  saleType?: string | null;
  financedAmount?: number | null;
  tradeInAmount?: number | null;
  paymentMethod?: string | null;
}): Dgii607PaymentSplit {
  const payments: Record<keyof Dgii607PaymentSplit, number> = {
    efectivo: 0,
    transferencia: 0,
    tarjeta: 0,
    credito: 0,
    bonos: 0,
    permuta: 0,
    otras: 0
  };
  const total = Math.max(0, round2(Number(input.total)));
  const permuta = Math.min(total, Math.max(0, round2(Number(input.tradeInAmount ?? 0))));
  const rawCredito = input.saleType === "financed" ? Math.max(0, round2(Number(input.financedAmount ?? 0))) : 0;
  const credito = Math.min(round2(total - permuta), rawCredito);
  const monetary = Math.max(0, round2(total - credito - permuta));

  payments.permuta = permuta;
  payments.credito = credito;

  if (monetary > 0) {
    const rawBucket = map607PaymentBucket(input.paymentMethod ?? "");
    const bucket = rawBucket === "permuta" ? "efectivo" : rawBucket;
    payments[bucket] = round2(payments[bucket] + monetary);
  }

  return payments;
}

export function tradeInErrorMessage(
  error: { code?: string | null; message?: string | null } | null | undefined,
  fallback = "No se pudo completar la operación de permuta. Intenta de nuevo."
): string {
  if (error?.code && USER_FACING_CODES.has(error.code) && error.message) return error.message;
  return fallback;
}
