import { z } from "zod";
import type { BadgeVariant } from "@/lib/format";

// Reservas de vehículos para otros dealers (dealers aliados). Las reglas las impone la base
// (`20261127100000_allied_dealers_vehicle_reservations.sql`); aquí viven las etiquetas y la validación de formularios.

export const RESERVATION_STATUSES = [
  { value: "active", label: "Activa", variant: "info" },
  { value: "sold", label: "Vendida", variant: "success" },
  { value: "expired", label: "Vencida", variant: "warning" },
  { value: "cancelled", label: "Cancelada", variant: "outline" }
] as const;

export type ReservationStatus = (typeof RESERVATION_STATUSES)[number]["value"];

export const RESERVATION_STATUS_VALUES = RESERVATION_STATUSES.map((status) => status.value) as [ReservationStatus, ...ReservationStatus[]];
export const RESERVATION_STATUS_LABELS: Record<string, string> = Object.fromEntries(
  RESERVATION_STATUSES.map((status) => [status.value, status.label])
);
export const RESERVATION_STATUS_VARIANTS: Record<string, BadgeVariant> = Object.fromEntries(
  RESERVATION_STATUSES.map((status) => [status.value, status.variant])
) as Record<string, BadgeVariant>;

/** Estados desde los que una unidad se puede reservar; replica `create_vehicle_reservation`. */
export const RESERVABLE_VEHICLE_STATUSES = ["available", "in_stock", "consigned"] as const;

/** Roles que pueden ser responsables de una reserva; replica `create_vehicle_reservation`. */
export const RESERVATION_RESPONSIBLE_ROLES = ["owner", "admin", "manager", "sales"] as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const dateField = (message: string) => z.string().refine(isRealDate, message);

function optionalText(max: number, message: string) {
  return z
    .string()
    .trim()
    .max(max, message)
    .transform((value) => (value === "" ? null : value));
}

export const alliedDealerSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre del dealer aliado").max(160, "El nombre no puede superar 160 caracteres"),
  contact_name: optionalText(160, "El contacto no puede superar 160 caracteres"),
  phone: optionalText(40, "El teléfono no puede superar 40 caracteres"),
  email: optionalText(160, "El correo no puede superar 160 caracteres").refine(
    (value) => value === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
    "El correo no es válido"
  ),
  customer_id: z.string().uuid("Cliente inválido").nullable(),
  notes: optionalText(1000, "Las notas no pueden superar 1000 caracteres")
});

export type AlliedDealerInput = z.infer<typeof alliedDealerSchema>;

export const reservationSchema = z.object({
  vehicle_id: z.string().uuid("Selecciona la unidad"),
  allied_dealer_id: z.string().uuid("Selecciona el dealer aliado"),
  responsible_id: z.string().uuid("Selecciona el responsable"),
  expires_on: dateField("Indica una fecha de vencimiento válida"),
  notes: optionalText(1000, "Las notas no pueden superar 1000 caracteres")
});

export const extendReservationSchema = z.object({
  reservation_id: z.string().uuid("Reserva inválida"),
  expires_on: dateField("Indica una fecha de vencimiento válida")
});

export const cancelReservationSchema = z.object({
  reservation_id: z.string().uuid("Reserva inválida"),
  reason: z.string().trim().min(3, "Indica el motivo de la cancelación").max(500, "El motivo no puede superar 500 caracteres")
});

/** El vencimiento se compara con la fecha de Santo Domingo, igual que en la base. */
export function expiryDateError(expiresOn: string, today: string): string | null {
  return expiresOn < today ? "La fecha de vencimiento no puede estar en el pasado" : null;
}

export type ReservationDeadline =
  | { kind: "closed" }
  | { kind: "overdue"; days: number }
  | { kind: "today" }
  | { kind: "days_left"; days: number };

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / 86_400_000);
}

/**
 * Plazo de una reserva activa respecto a hoy. Una reserva vale hasta su día de vencimiento inclusive;
 * "overdue" solo aparece mientras el cierre automático no la ha procesado o tiene una venta abierta.
 */
export function reservationDeadline(reservation: { status: string; expires_on: string }, today: string): ReservationDeadline {
  if (reservation.status !== "active") return { kind: "closed" };
  const days = daysBetween(today, reservation.expires_on);
  if (days < 0) return { kind: "overdue", days: -days };
  if (days === 0) return { kind: "today" };
  return { kind: "days_left", days };
}

/**
 * Estado de la reserva a la fecha indicada. Una reserva sigue "activa" en la base hasta que el cierre automático la
 * procesa; para los reportes ya cuenta como vencida si su plazo pasó y no tiene una venta en curso.
 */
export function effectiveReservationStatus(
  reservation: { status: string; expires_on: string; sale_order_id: string | null },
  today: string
): string {
  return reservation.status === "active" && reservation.expires_on < today && !reservation.sale_order_id ? "expired" : reservation.status;
}

const KNOWN_DB_CODES = new Set(["23514", "23503", "42501", "P0002"]);

/**
 * Mensaje para el usuario a partir de un error de la base. Los RPC y triggers de reservas levantan mensajes en
 * español pensados para mostrarse; cualquier otro error se reemplaza por uno genérico.
 */
export function reservationErrorMessage(error: { code?: string | null; message?: string | null } | null | undefined, fallback: string): string {
  if (!error) return fallback;
  if (error.code === "23505") {
    return (error.message ?? "").includes("allied_dealers_name_idx")
      ? "Ya existe un dealer aliado con ese nombre"
      : "La unidad ya tiene una reserva activa";
  }
  const message = (error.message ?? "").trim();
  if (error.code && KNOWN_DB_CODES.has(error.code) && message && !/row-level security|permission denied|violates/i.test(message)) {
    return message;
  }
  if (error.code === "42501") return "No tienes permiso para esta acción";
  return fallback;
}

export function vehicleLabel(vehicle: { stock_no: string; make: string | null; model: string | null; year: number | null } | null | undefined): string {
  if (!vehicle) return "-";
  return `${vehicle.stock_no} · ${[vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(" ")}`.trim();
}
