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
