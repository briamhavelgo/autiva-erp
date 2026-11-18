import type { BadgeVariant } from "@/lib/format";

export const CLAIM_CATEGORIES = [
  { value: "warranty", label: "Garantía" },
  { value: "service", label: "Servicio" },
  { value: "documentation", label: "Documentación" },
  { value: "other", label: "Otro" }
] as const;

export const CLAIM_STATUSES = [
  { value: "open", label: "Abierta", variant: "warning" },
  { value: "in_review", label: "En revisión", variant: "info" },
  { value: "approved", label: "Aprobada", variant: "success" },
  { value: "rejected", label: "Rechazada", variant: "destructive" },
  { value: "closed", label: "Cerrada", variant: "outline" }
] as const;

// Reglas del negocio (2026-11-18, sección F): responsable y plazo de respuesta de 24 horas, prioridad y adjuntos.
export const CLAIM_RESPONSE_HOURS = 24;
export const CLAIM_ASSIGNEE_ROLES = ["owner", "admin", "manager", "service"] as const;
// Aprueba o rechaza una garantía el "gerente general": los usuarios con acceso total a la plataforma.
export const WARRANTY_DECISION_ROLES = ["owner", "admin"] as const;

export function canDecideWarranty(role: string | null | undefined): boolean {
  return Boolean(role && (WARRANTY_DECISION_ROLES as readonly string[]).includes(role));
}

/** Estados que una reclamación de garantía solo cambia el gerente general. */
export const WARRANTY_DECISION_STATUSES = ["approved", "rejected"] as const;

export const CLAIM_PRIORITIES = [
  { value: "urgent", label: "Urgente", variant: "destructive" },
  { value: "normal", label: "Normal", variant: "outline" },
  { value: "low", label: "Baja", variant: "secondary" }
] as const;
// Casos urgentes (respuestas del negocio, 2026-11-18). Elegir uno marca la reclamación como urgente.
export const CLAIM_URGENT_REASONS = [
  { value: "severe_mechanical_failure", label: "Falla mecánica grave" },
  { value: "immobilized_vehicle", label: "Vehículo inmovilizado" },
  { value: "brake_or_steering_failure", label: "Falla de frenos o dirección" },
  { value: "document_error", label: "Documentos con error" }
] as const;
export type ClaimUrgentReason = (typeof CLAIM_URGENT_REASONS)[number]["value"];
export const CLAIM_URGENT_REASON_LABELS: Record<string, string> = Object.fromEntries(
  CLAIM_URGENT_REASONS.map((reason) => [reason.value, reason.label])
);

/** Prioridad que corresponde: un motivo de urgencia fuerza "urgente"; sin motivo se respeta la elegida. */
export function claimPriorityFor(priority: string, urgentReason: string | null | undefined): string {
  return urgentReason ? "urgent" : priority;
}

export type ClaimPriority = (typeof CLAIM_PRIORITIES)[number]["value"];
export const CLAIM_PRIORITY_LABELS: Record<string, string> = Object.fromEntries(CLAIM_PRIORITIES.map((priority) => [priority.value, priority.label]));
export const CLAIM_PRIORITY_VARIANTS: Record<string, BadgeVariant> = Object.fromEntries(
  CLAIM_PRIORITIES.map((priority) => [priority.value, priority.variant])
) as Record<string, BadgeVariant>;

export type ClaimResponseState =
  | { kind: "responded" }
  | { kind: "no_deadline" }
  | { kind: "on_time"; hoursLeft: number }
  | { kind: "overdue"; hoursLate: number };

/** Plazo de respuesta: la reclamación sigue "abierta" hasta que alguien cambia su estado; pasadas 24 horas se atrasa. */
export function claimResponseState(
  claim: { status: string; due_at: string | null; first_response_at: string | null },
  now: Date
): ClaimResponseState {
  if (claim.first_response_at || claim.status !== "open") return { kind: "responded" };
  if (!claim.due_at) return { kind: "no_deadline" };
  const diffHours = (new Date(claim.due_at).getTime() - now.getTime()) / 3_600_000;
  return diffHours >= 0 ? { kind: "on_time", hoursLeft: Math.ceil(diffHours) } : { kind: "overdue", hoursLate: Math.ceil(-diffHours) };
}

export type ClaimCategory = (typeof CLAIM_CATEGORIES)[number]["value"];
export type ClaimStatus = (typeof CLAIM_STATUSES)[number]["value"];

export const CLAIM_CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  CLAIM_CATEGORIES.map((category) => [category.value, category.label])
);

export const CLAIM_STATUS_LABELS: Record<string, string> = Object.fromEntries(
  CLAIM_STATUSES.map((status) => [status.value, status.label])
);

export const CLAIM_STATUS_VARIANTS: Record<string, BadgeVariant> = Object.fromEntries(
  CLAIM_STATUSES.map((status) => [status.value, status.variant])
) as Record<string, BadgeVariant>;

export function claimCategoryLabel(value: string): string {
  return CLAIM_CATEGORY_LABELS[value] ?? value;
}

export function claimStatusLabel(value: string): string {
  return CLAIM_STATUS_LABELS[value] ?? value;
}

/** Vínculo mínimo de la orden de venta para validar una reclamación. */
export interface ClaimOrderLink {
  customer_id: string | null;
  vehicle_id: string | null;
}

export type ClaimVehicleResolution = { vehicleId: string | null } | { error: string };

/**
 * Decide qué vehículo guardar y rechaza combinaciones cruzadas.
 * La Server Action ya comprobó que la orden existe en el dealer.
 */
export function resolveClaimVehicle(input: {
  customerId: string;
  vehicleId: string | null;
  order: ClaimOrderLink | null;
  customerVehicleIds: string[];
}): ClaimVehicleResolution {
  const { customerId, vehicleId, order, customerVehicleIds } = input;

  if (order) {
    if (order.customer_id !== customerId) {
      return { error: "La orden seleccionada no pertenece al cliente" };
    }
    if (order.vehicle_id && vehicleId && vehicleId !== order.vehicle_id) {
      return { error: "El vehículo no corresponde a la orden seleccionada" };
    }
  }

  const resolved = order?.vehicle_id ?? vehicleId;
  if (resolved && !customerVehicleIds.includes(resolved)) {
    return { error: "El vehículo no está asociado a una venta del cliente" };
  }

  return { vehicleId: resolved };
}
