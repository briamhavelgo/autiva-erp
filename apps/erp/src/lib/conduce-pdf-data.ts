/**
 * Datos del conduce impreso. Sigue el formulario original del negocio (`CONDUCE (5).docx`):
 * fecha, tipo de operación, cliente, vehículo, observaciones, checklist de accesorios,
 * advertencia, cláusula de riesgos y dos firmas («Entregado por» y «Recibido conforme por»).
 */
import { fuelLevelLabel, isInternalMoveReason, vehicleExitReasonLabel } from "@/lib/vehicle-exits";

const DEALER_TIME_ZONE = "America/Santo_Domingo";

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

/** Los diez accesorios del formulario, en el orden de sus dos columnas. */
export const CONDUCE_ACCESSORIES: ReadonlyArray<readonly [string, string]> = [
  ["Tapón radiador", "Tapa de aro"],
  ["Radio", "Llave de rueda"],
  ["Gato", "Encendedor"],
  ["Goma de repuesto", "Juego de herramientas"],
  ["Tapón de gasolina", "Manual de propietario"]
];

export const CONDUCE_NOTICE = [
  "IMPORTANTE: Revise su vehículo contra su conocimiento, no firme este conduce en caso de diferencia.",
  "La aceptación de este conduce implica la conformidad con lo detallado en el mismo."
] as const;

/** Cláusula de traspaso de riesgos tal como aparece en el formulario original del negocio. */
export const CONDUCE_RISK_CLAUSE =
  "Desde la fecha de este conduce quedan a cargo del comprador los riesgos del mueble, siendo por tanto responsable de la pérdida, destrucción o deterioro que sufra, así como de los daños que causa. En consecuencia el vendedor no podrá en ningún caso ser responsable en cualesquiera daños u otras responsabilidades u obligaciones en que incurra el comprador respecto de terceras personas por accidentes, por cualquier otra causa: Obligándose expresa e irrevocablemente el mencionado comprador, en caso de que cualquier persona intentare contra el vendedor alguna acción en cobro de indemnización o de otro género por causa de accidente o por otros motivos causados por el comprador o por el mueble mismo o quien lo tuviere en su poder o guarda, a tomar en caso las obligaciones que por tal concepto pudiera perseguirse contra el vendedor, y indemnizar a este cualesquiera desembolso que tuviere que hacer, incluyendo los costos de cualquier litigo que dicho vendedor se viera obligado a sostener.";

export const CONDUCE_OPERATIONS = [
  { key: "cash", label: "VENTA CONTADO" },
  { key: "credit", label: "VENTA CRÉDITO" },
  { key: "return", label: "DEVOLUCIÓN" },
  { key: "other", label: "OTROS" }
] as const;

export type ConduceOperationKey = (typeof CONDUCE_OPERATIONS)[number]["key"];

/**
 * Casilla de tipo de operación que se imprime marcada. Un conduce de entrega enlazado a una venta toma
 * contado o crédito de la venta; sin venta queda sin marcar para llenarla a mano. Pruebas de manejo y
 * salidas externas se imprimen como «OTROS», igual que el formulario original cuando no es una venta.
 */
export function conduceMarkedOperation(reason: string | null | undefined, saleType?: string | null): ConduceOperationKey | null {
  if (reason === "test_drive" || reason === "external" || isInternalMoveReason(reason)) return "other";
  if (reason === "delivery") {
    if (saleType === "cash") return "cash";
    if (saleType === "financed") return "credit";
  }
  return null;
}

/** Parte de una fecha en la hora de República Dominicana. */
export function conduceDateParts(iso: string | null | undefined): { day: string; month: string; year: string } | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: DEALER_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const month = Number(pick("month"));
  return { day: pick("day"), month: MONTHS[month - 1] ?? pick("month"), year: pick("year") };
}

/** Fecha y hora corta en la hora de República Dominicana, p. ej. «11/12/2026 14:30». */
export function conduceDateTime(iso: string | null | undefined): string {
  if (!iso) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("es-DO", { timeZone: DEALER_TIME_ZONE, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(date);
}

/** Datos reales de la entrega (registro de entrega de la venta) que se imprimen como observaciones. */
export interface ConduceDeliveryInfo {
  odometer_km: number;
  keys_count: number;
  accessories: string | null;
  vehicle_condition: string;
  documents_delivered: string;
  pending_commitments: string | null;
}

export function conduceObservations(
  reason: string | null | undefined,
  notes: string | null | undefined,
  delivery?: ConduceDeliveryInfo | null,
  conditionOut?: string | null
): string {
  const label = vehicleExitReasonLabel(reason);
  const text = (notes ?? "").trim();
  const parts = [text ? `${label.toUpperCase()}. ${text}` : label.toUpperCase()];
  const condition = (conditionOut ?? "").trim();
  if (condition) parts.push(`Condición al salir: ${condition}`);
  if (delivery) {
    parts.push(`Kilometraje al entregar: ${conduceKm(delivery.odometer_km)}. Llaves entregadas: ${delivery.keys_count}.`);
    parts.push(`Estado: ${delivery.vehicle_condition.trim()}`);
    if (delivery.accessories?.trim()) parts.push(`Accesorios: ${delivery.accessories.trim()}`);
    parts.push(`Documentos entregados: ${delivery.documents_delivered.trim()}`);
    if (delivery.pending_commitments?.trim()) parts.push(`Compromisos pendientes: ${delivery.pending_commitments.trim()}`);
  }
  return parts.join(" ");
}

export function conduceKm(value: number | null | undefined): string {
  return value == null ? "-" : `${new Intl.NumberFormat("es-DO").format(value)} km`;
}

export interface ConduceControlLine {
  label: string;
  value: string;
}

/** Datos de control propios del sistema (el formulario original no los trae). */
export function conduceControlLines(exit: {
  driver_name: string | null;
  driver_license: string | null;
  odometer_out: number | null;
  fuel_out: string | null;
  expected_return_at: string | null;
  from_location?: string | null;
  to_location?: string | null;
}): ConduceControlLine[] {
  const route: ConduceControlLine[] = [
    { label: "Ubicación de salida", value: exit.from_location?.trim() ?? "" },
    { label: "Destino", value: exit.to_location?.trim() ?? "" }
  ].filter((line) => line.value !== "");
  return [
    { label: "Chofer", value: exit.driver_name?.trim() || "-" },
    { label: "Licencia", value: exit.driver_license?.trim() || "-" },
    { label: "Kilometraje de salida", value: conduceKm(exit.odometer_out) },
    { label: "Combustible de salida", value: fuelLevelLabel(exit.fuel_out) },
    ...route,
    { label: "Regreso esperado", value: conduceDateTime(exit.expected_return_at) }
  ];
}

export interface ConduceReturnInfo {
  returned_at: string | null;
  /** Conduce de entrega de una venta: la entrega autorizada sella returned_at sin regreso físico. */
  sale_order_id?: string | null;
  odometer_out?: number | null;
  odometer_in?: number | null;
  fuel_in?: string | null;
  return_received_by?: string | null;
  return_condition?: string | null;
  return_notes?: string | null;
}

/**
 * Datos del regreso de un conduce devuelto; vacío si sigue abierto o si es el conduce de
 * entrega de una venta (la autorización de la entrega cierra el conduce con returned_at).
 */
export function conduceReturnLines(exit: ConduceReturnInfo): ConduceControlLine[] {
  if (!exit.returned_at || exit.sale_order_id) return [];
  const travelled = exit.odometer_in != null && exit.odometer_out != null
    ? ` (${new Intl.NumberFormat("es-DO").format(exit.odometer_in - exit.odometer_out)} km recorridos)`
    : "";
  const lines: ConduceControlLine[] = [
    { label: "Fecha y hora de regreso", value: conduceDateTime(exit.returned_at) },
    { label: "Kilometraje de regreso", value: `${conduceKm(exit.odometer_in)}${travelled}` },
    { label: "Combustible de regreso", value: fuelLevelLabel(exit.fuel_in) },
    { label: "Recibido por", value: exit.return_received_by?.trim() || "-" },
    { label: "Condición al regresar", value: exit.return_condition?.trim() || "-" }
  ];
  const notes = exit.return_notes?.trim();
  if (notes) lines.push({ label: "Notas de regreso", value: notes });
  return lines;
}

export function conducePdfFileName(conduceNo: string): string {
  const safe = conduceNo.replace(/[^A-Za-z0-9-]+/g, "_").replace(/^_+|_+$/g, "");
  return `CONDUCE_${safe || "SIN_NUMERO"}.pdf`;
}
