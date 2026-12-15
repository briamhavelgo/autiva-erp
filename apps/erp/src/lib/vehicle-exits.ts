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

/** Límites de los textos libres del movimiento; coinciden con los CHECK de la tabla. */
export const EXIT_TEXT_LIMITS = { location: 200, person: 120, condition: 1000 } as const;

/** Texto libre sin espacios sobrantes; vacío se guarda como `null`. */
export function cleanExitText(value: string | null | undefined): string | null {
  const text = (value ?? "").replace(/\r\n?/g, "\n").trim();
  return text === "" ? null : text;
}

/** Mensaje si falta el destino en un movimiento interno (lo único obligatorio además del motivo); `null` si está bien. */
export function exitDestinationError(reason: string | null | undefined, toLocation: string | null | undefined): string | null {
  if (!isInternalMoveReason(reason)) return null;
  return cleanExitText(toLocation) ? null : "Indica el destino del traslado (taller, pintura u otra ubicación).";
}

/** Recorrido del vehículo para tablas: «Patio → Taller», «Desde Patio», «Hacia Taller» o «-» si no se indicó. */
export function exitRouteLabel(from: string | null | undefined, to: string | null | undefined): string {
  const a = cleanExitText(from);
  const b = cleanExitText(to);
  if (a && b) return `${a} → ${b}`;
  if (a) return `Desde ${a}`;
  if (b) return `Hacia ${b}`;
  return "-";
}

/** Quién entrega, quién recibe y quién recibió al regreso, en una línea; «-» si no se indicó ninguno. */
export function exitHandoffLabel(exit: { handed_over_by?: string | null; received_by?: string | null; return_received_by?: string | null }): string {
  const parts = [
    ["Entrega", exit.handed_over_by],
    ["Recibe", exit.received_by],
    ["Recibió al regreso", exit.return_received_by]
  ].flatMap(([label, value]) => {
    const text = cleanExitText(value);
    return text ? [`${label}: ${text}`] : [];
  });
  return parts.length ? parts.join(" · ") : "-";
}

/**
 * Dónde está y quién tiene un vehículo con un conduce abierto, para la ficha: «Está en Taller El Rápido, con Luis».
 * Devuelve `null` si el conduce no indica ni destino ni quién recibe.
 */
export function exitWhereaboutsText(exit: { to_location?: string | null; received_by?: string | null; driver_name?: string | null }): string | null {
  const place = cleanExitText(exit.to_location);
  const holder = cleanExitText(exit.received_by) ?? cleanExitText(exit.driver_name);
  if (place && holder) return `Está en ${place}, con ${holder}.`;
  if (place) return `Está en ${place}.`;
  if (holder) return `Lo tiene ${holder}.`;
  return null;
}

/** Una hora del navegador puede adelantarse un poco a la del servidor: se tolera ese margen (igual que en la base de datos). */
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000;

/**
 * Valida la fecha y hora indicadas a mano para una salida o un regreso (ya convertida a instante ISO).
 * No puede estar en el futuro y un regreso no puede ser anterior a la salida. `null` si es válida.
 */
export function exitDateTimeError(kind: "salida" | "regreso", iso: string, now: Date, outAtIso?: string | null): string | null {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return `La fecha y hora de ${kind} no es válida`;
  if (time > now.getTime() + FUTURE_TOLERANCE_MS) return `La fecha y hora de ${kind} no puede estar en el futuro`;
  if (kind === "regreso" && outAtIso && time < new Date(outAtIso).getTime()) {
    return "La fecha y hora de regreso no puede ser anterior a la de salida";
  }
  return null;
}

/** Mensaje si un texto libre supera su límite; `null` si cabe. */
export function exitTextLengthError(label: string, value: string | null, max: number): string | null {
  return value !== null && value.length > max ? `${label} no puede superar ${max.toLocaleString("en-US")} caracteres` : null;
}

/** Estados en los que el vehículo no está físicamente en el dealer o no es suyo todavía. */
const NEVER_EXIT_STATUSES: Record<string, string> = {
  in_transit: "todavía está en tránsito",
  in_auction: "está en subasta",
  returned: "fue devuelto",
  lost: "figura como perdido"
};

/** Estados desde los que un vehículo nunca puede salir (ver `vehicleExitBlockReason`). */
export const EXIT_BLOCKED_STATUSES: readonly string[] = Object.keys(NEVER_EXIT_STATUSES);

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
