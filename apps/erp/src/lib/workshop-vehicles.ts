import { vehicleExitReasonLabel } from "@/lib/vehicle-exits";

/**
 * Vehículos que están (o estuvieron) en un taller. Una fila es un vehículo en un taller y sale de dos fuentes:
 * - un conduce de taller o pintura (abierto o devuelto), con o sin taller del catálogo;
 * - una orden de reparación abierta cuyo vehículo no tiene conduce abierto (taller interno «sin conduce»).
 * Si un vehículo tiene las dos cosas, se muestra una sola fila con el conduce y la orden juntos.
 * Todo es lógica pura para poder probarla sin base de datos.
 */

export const WORKSHOP_EXIT_REASON_FILTERS = ["workshop", "paint"] as const;
export const OPEN_REPAIR_STATUSES = ["received", "in_progress", "ready"] as const;

export type WorkshopVehicleState = "inside" | "overdue" | "returned";

export const WORKSHOP_STATE_FILTERS = ["present", "overdue", "returned", "all"] as const;
export type WorkshopStateFilter = (typeof WORKSHOP_STATE_FILTERS)[number];

export const WORKSHOP_STATE_FILTER_LABELS: Record<WorkshopStateFilter, string> = {
  present: "Adentro ahora",
  overdue: "Atrasados",
  returned: "Ya regresaron",
  all: "Todos"
};

export const WORKSHOP_VEHICLE_STATE_LABELS: Record<WorkshopVehicleState, string> = {
  inside: "Adentro",
  overdue: "Atrasado",
  returned: "Regresó"
};

/** Texto del taller cuando la fila viene de una orden de reparación sin conduce. */
export const NO_CONDUCE_WORKSHOP_LABEL = "Taller interno (sin conduce)";

export interface WorkshopVehicleInfo {
  stock_no: string;
  make: string;
  model: string;
  year: number | null;
  vin: string | null;
}

export interface WorkshopExitInput {
  id: string;
  conduce_no: string;
  vehicle_id: string;
  reason: string;
  workshop_id: string | null;
  to_location: string | null;
  out_at: string;
  expected_return_at: string | null;
  returned_at: string | null;
  odometer_out: number | null;
}

export interface WorkshopOrderInput {
  id: string;
  ro_no: string;
  vehicle_id: string;
  status: string;
  entered_at: string;
  promise_date: string | null;
}

export interface WorkshopCatalogInfo {
  name: string;
  kind: string;
}

export interface WorkshopVehicleRow {
  key: string;
  vehicle_id: string;
  vehicle_label: string;
  vin: string | null;
  exit_id: string | null;
  conduce_no: string | null;
  reason: string | null;
  workshop_id: string | null;
  workshop_name: string;
  workshop_kind: string | null;
  /** El destino viene de un taller del catálogo (no de texto libre). */
  in_catalog: boolean;
  entered_at: string;
  expected_return_at: string | null;
  returned_at: string | null;
  odometer_out: number | null;
  days: number;
  state: WorkshopVehicleState;
  order_id: string | null;
  ro_no: string | null;
  order_status: string | null;
  mechanic_ids: string[];
  mechanic_names: string[];
  /** Texto en minúsculas para la búsqueda libre. */
  search: string;
}

export interface BuildWorkshopVehicleInput {
  exits: WorkshopExitInput[];
  orders: WorkshopOrderInput[];
  vehicles: ReadonlyMap<string, WorkshopVehicleInfo>;
  workshops: ReadonlyMap<string, WorkshopCatalogInfo>;
  /** Mecánicos asignados por orden de reparación. */
  mechanicsByOrder: ReadonlyMap<string, readonly { id: string; name: string }[]>;
  now: Date;
}

const DAY_MS = 86_400_000;

/** Un mecánico puede estar asignado dos veces a la misma orden; en la vista cuenta una sola vez. */
function uniqueMechanics(list: readonly { id: string; name: string }[] | undefined): { id: string; name: string }[] {
  const seen = new Map<string, { id: string; name: string }>();
  for (const mechanic of list ?? []) if (!seen.has(mechanic.id)) seen.set(mechanic.id, mechanic);
  return [...seen.values()];
}

/** Fin del día en hora del dealer (UTC-4 todo el año) para una fecha sin hora. */
function endOfDealerDay(date: string): string {
  return `${date}T23:59:59-04:00`;
}

function vehicleLabel(vehicle: WorkshopVehicleInfo | undefined): string {
  if (!vehicle) return "-";
  return `${vehicle.stock_no} · ${vehicle.make} ${vehicle.model}${vehicle.year ? ` ${vehicle.year}` : ""}`;
}

function daysBetween(fromIso: string, to: Date): number {
  const from = new Date(fromIso).getTime();
  if (Number.isNaN(from)) return 0;
  return Math.max(0, Math.floor((to.getTime() - from) / DAY_MS));
}

function stateOf(returnedAt: string | null, expectedIso: string | null, now: Date): WorkshopVehicleState {
  if (returnedAt) return "returned";
  if (expectedIso && new Date(expectedIso).getTime() < now.getTime()) return "overdue";
  return "inside";
}

function searchText(parts: readonly (string | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ").toLowerCase();
}

/** Arma las filas y las ordena: primero los que siguen adentro, del que lleva más días al que lleva menos. */
export function buildWorkshopVehicleRows(input: BuildWorkshopVehicleInput): WorkshopVehicleRow[] {
  const { exits, orders, vehicles, workshops, mechanicsByOrder, now } = input;

  // La orden abierta más reciente de cada vehículo.
  const openOrderByVehicle = new Map<string, WorkshopOrderInput>();
  for (const order of orders) {
    if (!(OPEN_REPAIR_STATUSES as readonly string[]).includes(order.status)) continue;
    const current = openOrderByVehicle.get(order.vehicle_id);
    if (!current || new Date(order.entered_at).getTime() > new Date(current.entered_at).getTime()) {
      openOrderByVehicle.set(order.vehicle_id, order);
    }
  }

  const rows: WorkshopVehicleRow[] = [];
  const vehiclesWithOpenExit = new Set<string>();

  for (const exit of exits) {
    const vehicle = vehicles.get(exit.vehicle_id);
    const catalog = exit.workshop_id ? workshops.get(exit.workshop_id) : undefined;
    const isOpen = !exit.returned_at;
    if (isOpen) vehiclesWithOpenExit.add(exit.vehicle_id);
    const order = isOpen ? openOrderByVehicle.get(exit.vehicle_id) : undefined;
    const mechanics = order ? uniqueMechanics(mechanicsByOrder.get(order.id)) : [];
    const expected = exit.expected_return_at ?? (isOpen && order?.promise_date ? endOfDealerDay(order.promise_date) : null);
    const workshopName = catalog?.name ?? (exit.to_location?.trim() || "Sin destino indicado");
    rows.push({
      key: `exit-${exit.id}`,
      vehicle_id: exit.vehicle_id,
      vehicle_label: vehicleLabel(vehicle),
      vin: vehicle?.vin ?? null,
      exit_id: exit.id,
      conduce_no: exit.conduce_no,
      reason: exit.reason,
      workshop_id: catalog ? exit.workshop_id : null,
      workshop_name: workshopName,
      workshop_kind: catalog?.kind ?? null,
      in_catalog: Boolean(catalog),
      entered_at: exit.out_at,
      expected_return_at: expected,
      returned_at: exit.returned_at,
      odometer_out: exit.odometer_out,
      days: daysBetween(exit.out_at, exit.returned_at ? new Date(exit.returned_at) : now),
      state: stateOf(exit.returned_at, expected, now),
      order_id: order?.id ?? null,
      ro_no: order?.ro_no ?? null,
      order_status: order?.status ?? null,
      mechanic_ids: mechanics.map((m) => m.id),
      mechanic_names: mechanics.map((m) => m.name),
      search: searchText([
        vehicleLabel(vehicle), vehicle?.vin, exit.conduce_no, order?.ro_no, workshopName,
        vehicleExitReasonLabel(exit.reason), ...mechanics.map((m) => m.name)
      ])
    });
  }

  // Órdenes abiertas de vehículos que no tienen un conduce abierto: están en el taller interno sin conduce.
  for (const [vehicleId, order] of openOrderByVehicle) {
    if (vehiclesWithOpenExit.has(vehicleId)) continue;
    const vehicle = vehicles.get(vehicleId);
    const mechanics = uniqueMechanics(mechanicsByOrder.get(order.id));
    const expected = order.promise_date ? endOfDealerDay(order.promise_date) : null;
    rows.push({
      key: `order-${order.id}`,
      vehicle_id: vehicleId,
      vehicle_label: vehicleLabel(vehicle),
      vin: vehicle?.vin ?? null,
      exit_id: null,
      conduce_no: null,
      reason: null,
      workshop_id: null,
      workshop_name: NO_CONDUCE_WORKSHOP_LABEL,
      workshop_kind: null,
      in_catalog: false,
      entered_at: order.entered_at,
      expected_return_at: expected,
      returned_at: null,
      odometer_out: null,
      days: daysBetween(order.entered_at, now),
      state: stateOf(null, expected, now),
      order_id: order.id,
      ro_no: order.ro_no,
      order_status: order.status,
      mechanic_ids: mechanics.map((m) => m.id),
      mechanic_names: mechanics.map((m) => m.name),
      search: searchText([vehicleLabel(vehicle), vehicle?.vin, order.ro_no, NO_CONDUCE_WORKSHOP_LABEL, ...mechanics.map((m) => m.name)])
    });
  }

  return rows.sort((a, b) => {
    const aInside = a.state === "returned" ? 1 : 0;
    const bInside = b.state === "returned" ? 1 : 0;
    if (aInside !== bInside) return aInside - bInside;
    return b.days - a.days || a.vehicle_label.localeCompare(b.vehicle_label);
  });
}

// ----------------------------- filtros -------------------------------------

/** Valores especiales del filtro de taller; cualquier otro valor es el id de un taller del catálogo. */
export const WORKSHOP_FILTER_ALL = "all";
export const WORKSHOP_FILTER_UNCATALOGED = "uncataloged";

export interface WorkshopVehicleFilters {
  q: string;
  workshop: string;
  kind: "all" | "own" | "external";
  reason: "all" | (typeof WORKSHOP_EXIT_REASON_FILTERS)[number];
  state: WorkshopStateFilter;
  mechanic: string;
  conduce: "all" | "with" | "without";
  from: string;
  to: string;
}

export const DEFAULT_WORKSHOP_VEHICLE_FILTERS: WorkshopVehicleFilters = {
  q: "",
  workshop: WORKSHOP_FILTER_ALL,
  kind: "all",
  reason: "all",
  state: "present",
  mechanic: "all",
  conduce: "all",
  from: "",
  to: ""
};

/** ¿Hay algún filtro distinto del valor inicial? Sirve para mostrar «Limpiar filtros». */
export function hasActiveWorkshopFilters(filters: WorkshopVehicleFilters): boolean {
  return (Object.keys(DEFAULT_WORKSHOP_VEHICLE_FILTERS) as (keyof WorkshopVehicleFilters)[])
    .some((key) => filters[key] !== DEFAULT_WORKSHOP_VEHICLE_FILTERS[key]);
}

function matchesState(row: WorkshopVehicleRow, state: WorkshopStateFilter): boolean {
  switch (state) {
    case "present": return row.state !== "returned";
    case "overdue": return row.state === "overdue";
    case "returned": return row.state === "returned";
    default: return true;
  }
}

export function filterWorkshopVehicleRows(rows: readonly WorkshopVehicleRow[], filters: WorkshopVehicleFilters): WorkshopVehicleRow[] {
  const q = filters.q.trim().toLowerCase();
  const fromMs = filters.from ? new Date(`${filters.from}T00:00:00-04:00`).getTime() : null;
  const toMs = filters.to ? new Date(`${filters.to}T23:59:59.999-04:00`).getTime() : null;
  return rows.filter((row) => {
    if (!matchesState(row, filters.state)) return false;
    if (q && !row.search.includes(q)) return false;
    if (filters.workshop === WORKSHOP_FILTER_UNCATALOGED) {
      if (row.in_catalog || !row.exit_id) return false;
    } else if (filters.workshop !== WORKSHOP_FILTER_ALL && row.workshop_id !== filters.workshop) {
      return false;
    }
    if (filters.kind !== "all" && row.workshop_kind !== filters.kind) return false;
    if (filters.reason !== "all" && row.reason !== filters.reason) return false;
    if (filters.mechanic !== "all" && !row.mechanic_ids.includes(filters.mechanic)) return false;
    if (filters.conduce === "with" && !row.exit_id) return false;
    if (filters.conduce === "without" && row.exit_id) return false;
    const enteredMs = new Date(row.entered_at).getTime();
    if (fromMs !== null && enteredMs < fromMs) return false;
    if (toMs !== null && enteredMs > toMs) return false;
    return true;
  });
}

// ----------------------------- resumen -------------------------------------

export interface WorkshopVehicleKpis {
  inside: number;
  overdue: number;
  /** Con la orden de reparación en «Lista»: se pueden ir a buscar. */
  ready: number;
  withoutConduce: number;
  averageDays: number;
  byWorkshop: { name: string; count: number }[];
}

/** Resumen de los vehículos que siguen adentro (las filas ya devueltas no cuentan). */
export function workshopVehicleKpis(rows: readonly WorkshopVehicleRow[]): WorkshopVehicleKpis {
  const present = rows.filter((row) => row.state !== "returned");
  const counts = new Map<string, number>();
  for (const row of present) counts.set(row.workshop_name, (counts.get(row.workshop_name) ?? 0) + 1);
  const totalDays = present.reduce((sum, row) => sum + row.days, 0);
  return {
    inside: present.length,
    overdue: present.filter((row) => row.state === "overdue").length,
    ready: present.filter((row) => row.order_status === "ready").length,
    withoutConduce: present.filter((row) => !row.exit_id).length,
    averageDays: present.length ? Math.round((totalDays / present.length) * 10) / 10 : 0,
    byWorkshop: [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  };
}

const REPAIR_STATUS_LABELS: Record<string, string> = {
  received: "Recibida",
  in_progress: "En curso",
  ready: "Lista",
  delivered: "Entregada",
  cancelled: "Cancelada"
};

export function repairStatusLabel(status: string | null | undefined): string {
  return status ? (REPAIR_STATUS_LABELS[status] ?? status) : "-";
}
