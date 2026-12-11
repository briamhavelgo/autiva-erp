/**
 * Reglas del conduce de salida (`vehicle_exits`): motivos y cuándo un vehículo puede salir.
 *
 * Las reglas son provisionales hasta que el negocio confirme sus flujos (plan del módulo de conduces,
 * Fase 0): solo impiden salidas que no tienen sentido físico o que duplicarían un registro abierto.
 */
export const VEHICLE_EXIT_REASONS = ["test_drive", "delivery", "external"] as const;

export type VehicleExitReason = (typeof VEHICLE_EXIT_REASONS)[number];

export const VEHICLE_EXIT_REASON_LABELS: Record<VehicleExitReason, string> = {
  test_drive: "Prueba de manejo",
  delivery: "Entrega",
  external: "Externo"
};

/** Etiqueta en español; un motivo desconocido (dato antiguo) se muestra tal cual. */
export function vehicleExitReasonLabel(reason: string | null | undefined): string {
  if (!reason) return "-";
  return VEHICLE_EXIT_REASON_LABELS[reason as VehicleExitReason] ?? reason;
}

export function isVehicleExitReason(reason: string): reason is VehicleExitReason {
  return (VEHICLE_EXIT_REASONS as readonly string[]).includes(reason);
}

/** Estados en los que el vehículo no está físicamente en el dealer o no es suyo todavía. */
const NEVER_EXIT_STATUSES: Record<string, string> = {
  in_transit: "todavía está en tránsito",
  in_auction: "está en subasta",
  returned: "fue devuelto",
  lost: "figura como perdido"
};

export interface VehicleExitCheckInput {
  status: string;
  reason: VehicleExitReason;
  /** La venta del vehículo ya está facturada o entregada. */
  hasInvoicedSale: boolean;
  /** Fecha de salida de un conduce abierto (sin retorno), si existe. */
  openExitOutAt: string | null;
}

/** Devuelve el mensaje que impide la salida, o `null` si puede salir. */
export function vehicleExitBlockReason(input: VehicleExitCheckInput): string | null {
  if (input.openExitOutAt) {
    return "El vehículo ya tiene una salida abierta. Márcala como devuelta antes de registrar otra.";
  }
  const neverExit = NEVER_EXIT_STATUSES[input.status];
  if (neverExit) return `No se puede registrar la salida: el vehículo ${neverExit}.`;
  if (input.reason !== "delivery" && (input.status === "sold" || input.hasInvoicedSale)) {
    return "El vehículo ya está vendido: solo se puede registrar una salida por entrega.";
  }
  if (input.reason === "test_drive" && input.status === "in_repair") {
    return "El vehículo está en el taller: no se puede registrar una prueba de manejo.";
  }
  return null;
}
