import type { createSupabaseServerClient } from "@autiva/database";
import { conduceDateTime } from "@/lib/conduce-pdf-data";
import { toCsv } from "@/lib/csv";
import { OPERATIONAL_REPORT_HEADERS, type ReportFilters } from "@/lib/operational-reports";
import { readPaginatedRows, splitIntoChunks } from "@/lib/read-paginated-rows";
import { applyExitFilters, EXIT_STATE_FILTERS, type ExitStateFilter } from "@/lib/vehicle-exit-filters";
import {
  fuelLevelLabel,
  VEHICLE_EXIT_STATE_LABELS,
  vehicleExitReasonLabel,
  vehicleExitState,
  type VehicleExitState
} from "@/lib/vehicle-exits";

// Reporte de conduces de salida (Fase 6 del módulo de conduces): vehículos fuera ahora, atrasados, pendientes de firma
// e historial por vehículo (VIN o stock) y por cliente. Cada conduce es una fila.

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export interface ConducesReportRow {
  id: string;
  conduce_no: string;
  out_at: string;
  reason: string;
  vehicle_id: string;
  vehicle: string;
  vin: string;
  customer: string;
  driver: string;
  from_location: string;
  to_location: string;
  handed_over_by: string;
  received_by: string;
  condition_out: string;
  return_condition: string;
  return_received_by: string;
  expected_return_at: string | null;
  returned_at: string | null;
  odometer_out: number | null;
  odometer_in: number | null;
  fuel_out: string | null;
  fuel_in: string | null;
  state: VehicleExitState;
  signed: boolean;
  sale_order_id: string | null;
  order_no: string;
}

/** Valores del filtro de estado del reporte: los de la lista de conduces (sin «abiertos») y «sin firma». */
export const CONDUCES_REPORT_STATUS_OPTIONS: ReadonlyArray<readonly [value: string, label: string]> = [
  ["active", "Fuera ahora (abiertos y atrasados)"],
  ["overdue", "Atrasados"],
  ["unsigned", "Sin firma"],
  ["returned", "Devueltos y entregados"],
  ["voided", "Anulados"]
];

export function conducesReportStatus(value: string | undefined): ExitStateFilter | "unsigned" | null {
  if (value === "unsigned") return "unsigned";
  return value && value !== "open" && value !== "all" && (EXIT_STATE_FILTERS as readonly string[]).includes(value)
    ? (value as ExitStateFilter)
    : null;
}

export function toConducesCsv(rows: ConducesReportRow[]): string {
  const km = (value: number | null) => (value == null ? "" : String(value));
  return toCsv(
    OPERATIONAL_REPORT_HEADERS.conduces,
    rows.map((row) => [
      row.conduce_no, conduceDateTime(row.out_at), vehicleExitReasonLabel(row.reason), row.vehicle, row.vin, row.customer,
      row.driver, row.from_location, row.to_location, row.handed_over_by, row.received_by,
      row.expected_return_at ? conduceDateTime(row.expected_return_at) : "",
      row.returned_at ? conduceDateTime(row.returned_at) : "", km(row.odometer_out), km(row.odometer_in),
      row.fuel_out ? fuelLevelLabel(row.fuel_out) : "", row.fuel_in ? fuelLevelLabel(row.fuel_in) : "",
      row.condition_out, row.return_condition, row.return_received_by,
      VEHICLE_EXIT_STATE_LABELS[row.state], row.state === "voided" ? "" : row.signed ? "Sí" : "No", row.order_no
    ])
  );
}

export interface ConducesSummaryItem {
  label: string;
  value: string;
}

/** Totales del reporte. «Sin firma» no cuenta los anulados, que no se firman. */
export function conducesSummaryItems(rows: readonly Pick<ConducesReportRow, "state" | "signed">[]): ConducesSummaryItem[] {
  const count = (predicate: (row: Pick<ConducesReportRow, "state" | "signed">) => boolean) => rows.filter(predicate).length;
  return [
    { label: "Conduces", value: String(rows.length) },
    { label: "Fuera ahora", value: String(count((row) => row.state === "open" || row.state === "overdue")) },
    { label: "Atrasados", value: String(count((row) => row.state === "overdue")) },
    { label: "Sin firma", value: String(count((row) => row.state !== "voided" && !row.signed)) },
    { label: "Entregados o devueltos", value: String(count((row) => row.state === "returned" || row.state === "delivered")) },
    { label: "Anulados", value: String(count((row) => row.state === "voided")) }
  ];
}

/** Quita los caracteres con significado en un filtro `or`/`ilike` de PostgREST. */
function safeText(value: string | undefined): string {
  return (value ?? "").replace(/[^\p{L}\p{N} -]/gu, "").trim().slice(0, 60);
}

export async function fetchConducesReport(
  supabase: SupabaseClient,
  dealerId: string,
  filters: ReportFilters,
  now: Date = new Date()
): Promise<ConducesReportRow[]> {
  const status = conducesReportStatus(filters.status);
  const customer = safeText(filters.customer);
  const vehicleText = safeText(filters.vin);

  // VIN o stock del vehículo: se resuelven primero los vehículos y luego se filtran sus conduces.
  let vehicleIds: string[] | null = null;
  if (vehicleText) {
    const { data, error } = await supabase
      .from("vehicles")
      .select("id")
      .eq("dealer_id", dealerId)
      .or(`vin.ilike.%${vehicleText}%,stock_no.ilike.%${vehicleText}%`)
      .limit(200);
    if (error) throw new Error(error.message);
    vehicleIds = (data ?? []).map((vehicle) => vehicle.id);
    if (vehicleIds.length === 0) return [];
  }

  const nowIso = now.toISOString();
  const exits = await readPaginatedRows((from, to) => {
    let query = supabase
      .from("vehicle_exits")
      .select("id, conduce_no, vehicle_id, reason, customer_name, driver_name, out_at, returned_at, expected_return_at, odometer_out, odometer_in, fuel_out, fuel_in, voided_at, signed_at, sale_order_id, from_location, to_location, handed_over_by, received_by, condition_out, return_condition, return_received_by, vehicles(stock_no, make, model, year, vin)")
      .eq("dealer_id", dealerId)
      .order("out_at", { ascending: false })
      .order("id", { ascending: true });
    query = applyExitFilters(
      query,
      { q: null, state: status && status !== "unsigned" ? status : "all", reason: null, from: filters.from ?? null, to: filters.to ?? null, page: 1, size: 10 },
      nowIso
    );
    if (status === "unsigned") query = query.is("signed_at", null).is("voided_at", null);
    if (customer) query = query.ilike("customer_name", `%${customer}%`);
    if (vehicleIds) query = query.in("vehicle_id", vehicleIds);
    return query.range(from, to);
  });

  const orderIds = [...new Set(exits.flatMap((exit) => (exit.sale_order_id ? [exit.sale_order_id] : [])))];
  const orderNos = new Map<string, string>();
  for (const chunk of splitIntoChunks(orderIds, 100)) {
    const { data, error } = await supabase.from("sale_orders").select("id, order_no").eq("dealer_id", dealerId).in("id", chunk);
    if (error) throw new Error(error.message);
    for (const order of data ?? []) orderNos.set(order.id, order.order_no);
  }

  return exits.map((exit) => {
    const vehicle = Array.isArray(exit.vehicles) ? exit.vehicles[0] : exit.vehicles;
    return {
      id: exit.id,
      conduce_no: exit.conduce_no,
      out_at: exit.out_at,
      reason: exit.reason,
      vehicle_id: exit.vehicle_id,
      vehicle: vehicle ? `${vehicle.stock_no} · ${vehicle.make} ${vehicle.model}${vehicle.year ? ` ${vehicle.year}` : ""}` : "",
      vin: vehicle?.vin ?? "",
      customer: exit.customer_name ?? "",
      driver: exit.driver_name ?? "",
      from_location: exit.from_location ?? "",
      to_location: exit.to_location ?? "",
      handed_over_by: exit.handed_over_by ?? "",
      received_by: exit.received_by ?? "",
      condition_out: exit.condition_out ?? "",
      return_condition: exit.return_condition ?? "",
      return_received_by: exit.return_received_by ?? "",
      expected_return_at: exit.expected_return_at,
      returned_at: exit.returned_at,
      odometer_out: exit.odometer_out,
      odometer_in: exit.odometer_in,
      fuel_out: exit.fuel_out,
      fuel_in: exit.fuel_in,
      state: vehicleExitState(exit, now),
      signed: exit.signed_at !== null,
      sale_order_id: exit.sale_order_id,
      order_no: exit.sale_order_id ? orderNos.get(exit.sale_order_id) ?? "" : ""
    };
  });
}
