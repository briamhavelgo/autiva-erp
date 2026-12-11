/**
 * Reglas del conduce de salida (`vehicle_exits`): motivos y cuándo un vehículo puede salir.
 *
 * Las reglas son provisionales hasta que el negocio confirme sus flujos (plan del módulo de conduces,
 * Fase 0): solo impiden salidas que no tienen sentido físico o que duplicarían un registro abierto.
 */
export const VEHICLE_EXIT_REASONS = ["test_drive", "delivery", "external", "workshop", "paint", "internal_transfer"] as const;

export type VehicleExitReason = (typeof VEHICLE_EXIT_REASONS)[number];

export const VEHICLE_EXIT_REASON_LABELS: Record<VehicleExitReason, string> = {
  test_drive: "Prueba de manejo",
  delivery: "Entrega",
  external: "Externo",
  workshop: "Taller",
  paint: "Pintura",
  internal_transfer: "Traslado interno"
};

/**
 * Motivos de un movimiento interno: el vehículo sigue siendo del dealer y no hay cliente ni venta. No crean venta,
 * movimiento bancario ni asiento contable.
 */
export const INTERNAL_MOVE_REASONS: readonly VehicleExitReason[] = ["workshop", "paint", "internal_transfer"];

export function isInternalMoveReason(reason: string | null | undefined): boolean {
  return INTERNAL_MOVE_REASONS.includes(reason as VehicleExitReason);
}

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

export const FUEL_LEVELS = ["empty", "quarter", "half", "three_quarters", "full"] as const;

export type FuelLevel = (typeof FUEL_LEVELS)[number];

export const FUEL_LEVEL_LABELS: Record<FuelLevel, string> = {
  empty: "Vacío",
  quarter: "1/4",
  half: "1/2",
  three_quarters: "3/4",
  full: "Lleno"
};

export function isFuelLevel(value: string): value is FuelLevel {
  return (FUEL_LEVELS as readonly string[]).includes(value);
}

export function fuelLevelLabel(value: string | null | undefined): string {
  if (!value) return "-";
  return FUEL_LEVEL_LABELS[value as FuelLevel] ?? value;
}

export type VehicleExitState = "open" | "overdue" | "returned" | "delivered" | "voided";

export const VEHICLE_EXIT_STATE_LABELS: Record<VehicleExitState, string> = {
  open: "Abierto",
  overdue: "Atrasado",
  returned: "Devuelto",
  delivered: "Entregado",
  voided: "Anulado"
};

/**
 * Estado de un conduce: anulado y devuelto cierran; uno abierto pasa a atrasado al vencer la hora esperada.
 * Un conduce enlazado a una venta que se cierra queda «entregado» (el vehículo no vuelve): lo cierra la autorización de la entrega.
 */
export function vehicleExitState(
  exit: { returned_at: string | null; voided_at: string | null; expected_return_at: string | null; sale_order_id?: string | null },
  now: Date = new Date()
): VehicleExitState {
  if (exit.voided_at) return "voided";
  if (exit.returned_at) return exit.sale_order_id ? "delivered" : "returned";
  if (exit.expected_return_at && new Date(exit.expected_return_at).getTime() < now.getTime()) return "overdue";
  return "open";
}

/** Mensaje si el kilometraje de regreso es menor que el de salida; `null` si es válido o falta alguno. */
export function odometerReturnError(out: number | null | undefined, back: number | null | undefined): string | null {
  if (out == null || back == null) return null;
  return back < out ? "El kilometraje de regreso no puede ser menor que el de salida." : null;
}
