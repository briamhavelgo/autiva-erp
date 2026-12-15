import { VEHICLE_EXIT_REASONS, type VehicleExitReason } from "@/lib/vehicle-exits";

export const EXIT_STATE_FILTERS = ["all", "active", "open", "overdue", "returned", "voided"] as const;
export type ExitStateFilter = (typeof EXIT_STATE_FILTERS)[number];

export const EXIT_STATE_FILTER_LABELS: Record<ExitStateFilter, string> = {
  all: "Todos los estados",
  active: "Fuera ahora (abiertos y atrasados)",
  open: "Abiertos",
  overdue: "Atrasados",
  returned: "Devueltos y entregados",
  voided: "Anulados"
};

export interface ExitFilters {
  q: string | null;
  state: ExitStateFilter;
  reason: VehicleExitReason | null;
  from: string | null;
  to: string | null;
  page: number;
  size: number;
}

type RawParams = Record<string, string | string[] | undefined>;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Los mismos tamaños que ofrece el selector «Filas por página» de DataTable (components/data-table.tsx). */
export const EXIT_PAGE_SIZES: readonly number[] = [10, 20, 50, 100];

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function validDate(value: string): string | null {
  if (!ISO_DATE.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : value;
}

/** Filtros de la lista de conduces a partir de la URL; cualquier valor inválido se ignora. */
export function parseExitFilters(params: RawParams): ExitFilters {
  const q = first(params.q).replace(/[^\p{L}\p{N} -]/gu, "").trim().slice(0, 60) || null;
  const stateRaw = first(params.state);
  const state = (EXIT_STATE_FILTERS as readonly string[]).includes(stateRaw) ? (stateRaw as ExitStateFilter) : "all";
  const reasonRaw = first(params.reason);
  const reason = (VEHICLE_EXIT_REASONS as readonly string[]).includes(reasonRaw) ? (reasonRaw as VehicleExitReason) : null;
  let from = validDate(first(params.from));
  let to = validDate(first(params.to));
  if (from && to && from > to) [from, to] = [to, from];
  const page = Math.max(1, Math.trunc(Number(first(params.page))) || 1);
  const sizeRaw = Math.trunc(Number(first(params.size)));
  const size = EXIT_PAGE_SIZES.includes(sizeRaw) ? sizeRaw : 10;
  return { q, state, reason, from, to, page, size };
}

/** Lo mínimo que se usa de un query builder de PostgREST; permite probar el filtro sin base de datos. */
interface FilterChain {
  is(column: string, value: null): FilterChain;
  not(column: string, operator: string, value: null): FilterChain;
  or(filters: string): FilterChain;
  lt(column: string, value: string): FilterChain;
  eq(column: string, value: string): FilterChain;
  gte(column: string, value: string): FilterChain;
}

/** Primer día (YYYY-MM-DD) posterior al indicado: el filtro «hasta» incluye todo ese día. */
export function nextDayStart(date: string): string {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

/**
 * Aplica estado, motivo y fechas. Las fechas se comparan sobre `out_at` en hora del dealer (UTC-4 todo el año):
 * «desde» incluye ese día completo y «hasta» también.
 */
export function applyExitFilters<B extends FilterChain>(builder: B, filters: ExitFilters, nowIso: string): B {
  let q: FilterChain = builder;
  switch (filters.state) {
    case "active":
      q = q.is("returned_at", null).is("voided_at", null);
      break;
    case "open":
      q = q.is("returned_at", null).is("voided_at", null)
        .or(`expected_return_at.is.null,expected_return_at.gte.${nowIso}`);
      break;
    case "overdue":
      q = q.is("returned_at", null).is("voided_at", null).lt("expected_return_at", nowIso);
      break;
    case "returned":
      q = q.not("returned_at", "is", null).is("voided_at", null);
      break;
    case "voided":
      q = q.not("voided_at", "is", null);
      break;
    default:
      break;
  }
  if (filters.reason) q = q.eq("reason", filters.reason);
  if (filters.from) q = q.gte("out_at", `${filters.from}T00:00:00-04:00`);
  if (filters.to) q = q.lt("out_at", `${nextDayStart(filters.to)}T00:00:00-04:00`);
  return q as B;
}
