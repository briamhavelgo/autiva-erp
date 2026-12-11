import type { createSupabaseServerClient } from "@autiva/database";
import { fmtDateTime } from "@/lib/format";
import { vehicleExitReasonLabel } from "@/lib/vehicle-exits";

/**
 * «Fuera»: un vehículo está fuera cuando tiene un conduce abierto (sin regreso y sin anular). Es un dato derivado:
 * no cambia `vehicles.status` ni `vehicles.location`. Lo usan la lista de inventario, las reservas y las ventas
 * para mostrar dónde está y avisar (sin bloquear) antes de reservar o vender.
 */
export interface OpenExitInfo {
  id: string;
  vehicle_id: string;
  conduce_no: string;
  reason: string;
  customer_name: string | null;
  driver_name: string | null;
  out_at: string;
  expected_return_at: string | null;
}

export const OPEN_EXIT_COLUMNS = "id, vehicle_id, conduce_no, reason, customer_name, driver_name, out_at, expected_return_at";

type ServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * Conduces abiertos del dealer por vehículo. Sin `vehicleIds` trae todos los vehículos que están fuera
 * (una sola salida abierta por vehículo, así que el conjunto es pequeño). `failed` avisa si la consulta falló.
 */
export async function fetchOpenExits(
  supabase: ServerClient,
  dealerId: string,
  vehicleIds?: string[]
): Promise<{ byVehicle: Map<string, OpenExitInfo>; failed: boolean }> {
  const byVehicle = new Map<string, OpenExitInfo>();
  if (vehicleIds && vehicleIds.length === 0) return { byVehicle, failed: false };
  let query = supabase
    .from("vehicle_exits")
    .select(OPEN_EXIT_COLUMNS)
    .eq("dealer_id", dealerId)
    .is("returned_at", null)
    .is("voided_at", null)
    .order("out_at", { ascending: false })
    .limit(1000);
  if (vehicleIds) query = query.in("vehicle_id", vehicleIds);
  const { data, error } = await query;
  if (error) return { byVehicle, failed: true };
  for (const exit of data ?? []) {
    if (!byVehicle.has(exit.vehicle_id)) byVehicle.set(exit.vehicle_id, exit);
  }
  return { byVehicle, failed: false };
}

type ExitSummaryInput = Pick<OpenExitInfo, "reason" | "customer_name" | "driver_name">;

/** Adónde va, según los datos que hoy guarda el conduce: el motivo y, si lo hay, el cliente. */
export function exitDestinationLabel(exit: ExitSummaryInput): string {
  const reason = vehicleExitReasonLabel(exit.reason);
  const customer = exit.customer_name?.trim();
  return customer ? `${reason} · ${customer}` : reason;
}

/** Quién lo lleva: el chofer del conduce, si se indicó. */
export function exitResponsibleLabel(exit: ExitSummaryInput): string | null {
  return exit.driver_name?.trim() || null;
}

/** ¿Pasó la hora esperada de regreso? */
export function isOpenExitOverdue(exit: Pick<OpenExitInfo, "expected_return_at">, now: Date = new Date()): boolean {
  return Boolean(exit.expected_return_at) && new Date(exit.expected_return_at as string).getTime() < now.getTime();
}

/** Aviso (no bloqueo) para quien va a reservar o vender un vehículo que está fuera. */
export function openExitNotice(exit: OpenExitInfo): string {
  const who = exitResponsibleLabel(exit);
  return `Este vehículo está fuera desde ${fmtDateTime(exit.out_at)} con el conduce ${exit.conduce_no} (${exitDestinationLabel(exit)}${who ? `; chofer: ${who}` : ""}). Puedes continuar, pero confirma que regrese a tiempo.`;
}

/** Texto corto para las listas desplegables. */
export function openExitOptionSuffix(exit: Pick<OpenExitInfo, "conduce_no" | "reason">): string {
  return ` · Fuera (${exit.conduce_no}, ${vehicleExitReasonLabel(exit.reason).toLowerCase()})`;
}
