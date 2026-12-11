import { z } from "zod";
import type { Database } from "@autiva/database";

export type CommercialVehicle = Database["public"]["Views"]["crm_available_vehicles"]["Row"];
export type QuoteSnapshot = {
  stock_no: string;
  vin: string;
  make: string;
  model: string;
  year: number | null;
  color: string | null;
  mileage: number;
  engine: string | null;
  transmission: string | null;
  location: string | null;
  description: string | null;
  photos: string[];
};

export const quoteSnapshotSchema: z.ZodType<QuoteSnapshot> = z.strictObject({
  stock_no: z.string(),
  vin: z.string(),
  make: z.string(),
  model: z.string(),
  year: z.number().nullable(),
  color: z.string().nullable(),
  mileage: z.number(),
  engine: z.string().nullable(),
  transmission: z.string().nullable(),
  location: z.string().nullable(),
  description: z.string().nullable(),
  photos: z.array(z.string())
});

export function santoDomingoDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Santo_Domingo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export type QuoteStatus = "draft" | "sent" | "accepted" | "rejected" | "converted" | "expired";

/** Estado para mostrar: una cotización abierta cuya vigencia ya pasó se muestra vencida aunque la base aún no la haya marcado. */
export function effectiveQuoteStatus(status: string, validUntil: string, today: string): string {
  return ["draft", "sent", "accepted"].includes(status) && validUntil < today ? "expired" : status;
}

export function addCalendarDays(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function formatCommercialPrice(amount: number, currency: "DOP" | "USD"): string {
  return new Intl.NumberFormat("es-DO", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(amount);
}

export function buildErpLeadHandoffHref(erpUrl: string, leadId: string, quoteId: string): string {
  const url = new URL("/sales/new", erpUrl);
  url.searchParams.set("lead_id", leadId);
  url.searchParams.set("quote_id", quoteId);
  return url.toString();
}

export function buildErpSaleHref(erpUrl: string, saleOrderId: string): string {
  return new URL(`/sales/${encodeURIComponent(saleOrderId)}`, erpUrl).toString();
}

export function buildVehicleSnapshot(vehicle: CommercialVehicle): QuoteSnapshot {
  return {
    stock_no: vehicle.stock_no,
    vin: vehicle.vin,
    make: vehicle.make,
    model: vehicle.model,
    year: vehicle.year,
    color: vehicle.color,
    mileage: vehicle.mileage,
    engine: vehicle.engine,
    transmission: vehicle.transmission,
    location: vehicle.location,
    description: vehicle.description,
    photos: vehicle.photos
  };
}


export const QUOTE_PAYMENT_FORMS = { cash: "Contado", financing: "Financiamiento" } as const;
export type QuotePaymentForm = keyof typeof QUOTE_PAYMENT_FORMS;

export type QuoteCharge = { concept: string; amount: number; currency: "DOP" | "USD" };

const hasTwoDecimals = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;

export const quoteChargeSchema = z.strictObject({
  concept: z.string().trim().min(1, "Cada cargo necesita un concepto").max(80, "El concepto de un cargo no puede superar 80 caracteres"),
  amount: z.number("El monto de un cargo no es válido")
    .min(0, "El monto de un cargo no puede ser negativo")
    .max(999999999999.99, "El monto de un cargo es demasiado grande")
    .refine(hasTwoDecimals, "El monto de un cargo admite hasta dos decimales"),
  currency: z.enum(["DOP", "USD"], "Indica la moneda de cada cargo")
});
export const quoteChargesSchema = z.array(quoteChargeSchema).max(12, "Una cotización admite hasta 12 cargos");

/** Cargos guardados en la cotización; un valor que no cumple el formato se ignora en lugar de romper la pantalla. */
export function parseQuoteCharges(value: unknown): QuoteCharge[] {
  const parsed = quoteChargesSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}

const quoteChargesField = z.string().optional().transform((raw, ctx): QuoteCharge[] => {
  if (!raw) return [];
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    ctx.addIssue({ code: "custom", message: "Los cargos no son válidos" });
    return z.NEVER;
  }
  const parsed = quoteChargesSchema.safeParse(json);
  if (!parsed.success) {
    ctx.addIssue({ code: "custom", message: parsed.error.issues[0]?.message ?? "Los cargos no son válidos" });
    return z.NEVER;
  }
  return parsed.data;
});

/** Suma de los cargos por moneda; nunca mezcla DOP con USD. */
export function sumQuoteCharges(charges: QuoteCharge[]): { currency: "DOP" | "USD"; total: number }[] {
  const totals = new Map<"DOP" | "USD", number>();
  for (const charge of charges) {
    totals.set(charge.currency, Math.round(((totals.get(charge.currency) ?? 0) + charge.amount) * 100) / 100);
  }
  return [...totals].map(([currency, total]) => ({ currency, total }));
}

/** Precio más cargos estimados, solo cuando todos los cargos están en la moneda de la cotización. */
export function estimatedQuoteTotal(price: number, currency: "DOP" | "USD", charges: QuoteCharge[]): number | null {
  if (charges.length === 0 || charges.some((charge) => charge.currency !== currency)) return null;
  return Math.round((price + charges.reduce((sum, charge) => sum + charge.amount, 0)) * 100) / 100;
}

export function quoteFormSchema(today: string) {
  return z.object({
    vehicle_id: z.uuid("Selecciona un vehículo"),
    conditions: z.string().trim().max(2000, "Las condiciones no pueden superar 2,000 caracteres").optional(),
    valid_until: z.iso.date("Indica una fecha válida").refine((date) => date >= today, "La vigencia no puede estar en el pasado"),
    payment_form: z.enum(["cash", "financing"], "Indica la forma de pago"),
    payment_details: z.string().trim().max(500, "El detalle de la forma de pago no puede superar 500 caracteres").optional(),
    charges: quoteChargesField
  });
}
