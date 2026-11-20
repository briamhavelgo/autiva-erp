import { z } from "zod";

// Reglas de la entrega del vehículo (respuestas del negocio, 2026-11-18, sección D).
// Autoriza el "gerente de ventas", que el negocio equipara al administrador (el dueño tiene el mismo acceso total).
export const DELIVERY_AUTHORIZER_ROLES = ["owner", "admin"] as const;

export function canAuthorizeDelivery(role: string | null | undefined): boolean {
  return Boolean(role && (DELIVERY_AUTHORIZER_ROLES as readonly string[]).includes(role));
}

const DEALER_TIME_ZONE = "America/Santo_Domingo";
// La República Dominicana está en UTC-4 todo el año, sin horario de verano.
const DEALER_UTC_OFFSET = "-04:00";
const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** "2026-11-18T14:30" (hora del concesionario) a instante ISO; null si no es una fecha y hora reales. */
export function dealerLocalToIso(value: string): string | null {
  const match = LOCAL_DATE_TIME.exec(value);
  if (!match) return null;
  const [y, mo, d, h, mi] = match.slice(1).map(Number) as [number, number, number, number, number];
  const check = new Date(Date.UTC(y, mo - 1, d, h, mi));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || check.getUTCHours() !== h) return null;
  const date = new Date(`${value}:00${DEALER_UTC_OFFSET}`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Instante ISO a "YYYY-MM-DDTHH:mm" en la hora del concesionario, para un campo datetime-local. */
export function isoToDealerLocal(iso: string | Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: DEALER_TIME_ZONE,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(typeof iso === "string" ? new Date(iso) : iso);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

const requiredText = (label: string, max: number) =>
  z.string().transform((value) => value.replace(/\r\n?/g, "\n")).pipe(
    z.string().trim().min(1, `${label} es obligatorio`).max(max, `${label} no puede superar ${max.toLocaleString("en-US")} caracteres`)
  );
const optionalText = (label: string, max: number) =>
  z.string().transform((value) => value.replace(/\r\n?/g, "\n")).pipe(
    z.string().trim().max(max, `${label} no puede superar ${max.toLocaleString("en-US")} caracteres`)
  );

export const saleDeliverySchema = z.object({
  order_id: z.string().uuid("Orden inválida"),
  delivered_at: z.string().transform((value, ctx) => {
    const iso = dealerLocalToIso(value.trim());
    if (!iso) {
      ctx.addIssue({ code: "custom", message: "Indica la fecha y hora reales de la entrega" });
      return z.NEVER;
    }
    return iso;
  }),
  odometer_km: z.string().transform((value, ctx) => {
    const number = Number(value.trim().replace(/,/g, ""));
    if (!value.trim() || !Number.isInteger(number) || number < 0 || number > 10_000_000) {
      ctx.addIssue({ code: "custom", message: "El kilometraje debe ser un entero de 0 en adelante" });
      return z.NEVER;
    }
    return number;
  }),
  received_by: requiredText("Quién recibe", 200),
  vehicle_condition: requiredText("El estado del vehículo (rayones, golpes, observaciones)", 2000),
  accessories: optionalText("Los accesorios", 2000),
  keys_count: z.string().transform((value, ctx) => {
    const number = Number(value.trim());
    if (!value.trim() || !Number.isInteger(number) || number < 0 || number > 20) {
      ctx.addIssue({ code: "custom", message: "Las llaves entregadas deben ser un entero de 0 a 20" });
      return z.NEVER;
    }
    return number;
  }),
  documents_delivered: requiredText("Los documentos entregados", 2000),
  pending_commitments: optionalText("Los compromisos pendientes", 2000)
});

export type SaleDeliveryInput = z.output<typeof saleDeliverySchema>;
