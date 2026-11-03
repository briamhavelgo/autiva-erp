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

export function quoteFormSchema(today: string) {
  return z.object({
    vehicle_id: z.uuid("Selecciona un vehículo"),
    conditions: z.string().trim().max(2000, "Las condiciones no pueden superar 2,000 caracteres").optional(),
    valid_until: z.iso.date("Indica una fecha válida").refine((date) => date >= today, "La vigencia no puede estar en el pasado")
  });
}
