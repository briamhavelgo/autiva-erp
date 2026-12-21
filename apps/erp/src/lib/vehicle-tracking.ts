import type { VehicleStatus, VehicleTrackingStage } from "@autiva/database";

/**
 * Orden del ciclo de vida del vehículo. Cada etapa se registra una sola vez
 * por vehículo (`unique (vehicle_id, stage)`) y avanza el estado operativo.
 */
export const VEHICLE_TRACKING_STAGES: VehicleTrackingStage[] = [
  "acquisition",
  "shipping",
  "customs",
  "taxes_paid",
  "arrival",
  "inspection",
  "ready_for_sale"
];

export const VEHICLE_TRACKING_LABELS: Record<VehicleTrackingStage, string> = {
  acquisition: "Adquisición",
  shipping: "Embarque / tránsito",
  customs: "Aduana / CIF",
  taxes_paid: "Tasas pagadas",
  arrival: "Llegada al dealer",
  inspection: "Inspección / acondicionamiento",
  ready_for_sale: "Listo para venta"
};

const IMPORT_ONLY_STAGES: VehicleTrackingStage[] = ["shipping", "customs", "taxes_paid"];
const LOCAL_SOURCES = ["dealer_purchase", "trade_in", "consignment"];

const STAGE_STATUS: Record<VehicleTrackingStage, VehicleStatus> = {
  acquisition: "in_transit",
  shipping: "in_transit",
  customs: "in_transit",
  taxes_paid: "in_transit",
  arrival: "in_stock",
  inspection: "in_stock",
  ready_for_sale: "available"
};

/** Estados que el tracking nunca pisa: los decide la operación (venta, reserva, taller). */
const PROTECTED_STATUSES: VehicleStatus[] = ["sold", "reserved", "in_repair", "returned", "lost"];

/** Avance permitido del estado; el tracking nunca retrocede un vehículo. */
const STATUS_RANK: Partial<Record<VehicleStatus, number>> = {
  in_transit: 0,
  in_stock: 1,
  available: 2
};

export function isImportSource(source: string | null | undefined): boolean {
  return !LOCAL_SOURCES.includes(source ?? "");
}

/** Etapas aplicables al origen: una compra local no pasa por embarque ni aduana. */
export function stagesForSource(source: string | null | undefined): VehicleTrackingStage[] {
  return isImportSource(source)
    ? VEHICLE_TRACKING_STAGES
    : VEHICLE_TRACKING_STAGES.filter((stage) => !IMPORT_ONLY_STAGES.includes(stage));
}

export function nextTrackingStage(
  done: readonly VehicleTrackingStage[],
  source?: string | null
): VehicleTrackingStage | null {
  return stagesForSource(source).find((stage) => !done.includes(stage)) ?? null;
}

/** Estado que corresponde a la etapa; conserva el actual si está protegido o ya avanzó más. */
export function statusForStage(
  current: VehicleStatus,
  stage: VehicleTrackingStage,
  source?: string | null
): VehicleStatus {
  if (PROTECTED_STATUSES.includes(current)) return current;
  const target = isImportSource(source) || stage === "ready_for_sale" ? STAGE_STATUS[stage] : "in_stock";
  const currentRank = STATUS_RANK[current] ?? -1;
  return (STATUS_RANK[target] ?? -1) >= currentRank ? target : current;
}

/** Etapa más avanzada registrada (para la lista de inventario). */
export function latestTrackingStage(done: readonly VehicleTrackingStage[]): VehicleTrackingStage | null {
  for (let i = VEHICLE_TRACKING_STAGES.length - 1; i >= 0; i--) {
    const stage = VEHICLE_TRACKING_STAGES[i];
    if (stage && done.includes(stage)) return stage;
  }
  return null;
}

export interface TrackingStageEventValues {
  occurred_at: string;
  reference: string | null;
  notes: string | null;
  cost: { amount: number; currency: string; type: string } | null;
}

export interface TrackingStageFormValues {
  occurred_at: string;
  reference: string;
  notes: string;
  cost_amount: string;
  cost_currency: "DOP" | "USD";
  cost_concept: string;
}

/**
 * Valores iniciales del formulario de una etapa: al corregir una etapa existente
 * precarga lo guardado (fecha, referencia, notas y costo) para no borrar datos al
 * guardar; una etapa nueva arranca con la fecha de hoy y los campos vacíos.
 */
export function trackingStageFormValues(
  event: TrackingStageEventValues | null | undefined,
  today: string
): TrackingStageFormValues {
  return {
    occurred_at: event ? event.occurred_at.slice(0, 10) : today,
    reference: event?.reference ?? "",
    notes: event?.notes ?? "",
    cost_amount: event?.cost ? String(event.cost.amount) : "",
    cost_currency: event?.cost?.currency === "USD" ? "USD" : "DOP",
    cost_concept: event?.cost?.type ?? ""
  };
}
