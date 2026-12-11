import { nextDayStart } from "@/lib/vehicle-exit-filters";
import { MOVEMENT_TYPES, parsePartFilter } from "@/lib/warehouse-parts";

// Filtros del historial de movimientos del almacén. Viven en la URL para que sobrevivan al cambio de página y a la
// recarga; aquí se leen y se limpian antes de llegar a la consulta.

export type MovementType = (typeof MOVEMENT_TYPES)[number]["value"];

/** Tamaños de página que ofrece `DataTable`; cualquier otro valor cae en el predeterminado. */
export const MOVEMENT_PAGE_SIZES = [10, 20, 50, 100] as const;
export const MOVEMENT_DEFAULT_PAGE_SIZE = 20;

/** Largo máximo del texto de búsqueda: el código de una pieza admite hasta 80 caracteres. */
export const MOVEMENT_SEARCH_MAX_LENGTH = 80;
/** Largo máximo de un VIN o chasis en el almacén. */
export const MOVEMENT_VIN_MAX_LENGTH = 32;

/** Parámetros de la URL que pertenecen al historial de movimientos. */
export const MOVEMENT_FILTER_PARAMS = ["q", "vin", "warehouse", "type", "user", "from", "to"] as const;
export type MovementFilterParam = (typeof MOVEMENT_FILTER_PARAMS)[number];

export interface MovementFilters {
  /** Texto que se busca en el nombre o el código de la pieza. */
  q: string | null;
  /** Fragmento de VIN, original o de destino. */
  vin: string | null;
  warehouseId: string | null;
  type: MovementType | null;
  /** Usuario que registró el movimiento. */
  userId: string | null;
  /** Pieza cuyo historial se pide (`?part=`). */
  partId: string | null;
  from: string | null;
  to: string | null;
  page: number;
  size: number;
}

type RawParams = Record<string, string | string[] | undefined>;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MIN_DATE = "1900-01-01";
const MAX_DATE = "2999-12-31";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE_RE = /^\d{1,6}$/;

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function validDate(value: string): string | null {
  if (!ISO_DATE.test(value) || value < MIN_DATE || value > MAX_DATE) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : value;
}

function validUuid(value: string): string | null {
  return UUID_RE.test(value) ? value.toLowerCase() : null;
}

/**
 * Texto de búsqueda sin los caracteres que rompen la sintaxis de filtros de PostgREST (`,` `(` `)` `%` `*` `\` y
 * comillas, entre otros): solo quedan letras, números, espacios y la puntuación habitual de un código de pieza.
 */
export function sanitizeMovementSearch(value: string): string | null {
  const clean = value
    .replace(/[^\p{L}\p{N} \-_.\/#+]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MOVEMENT_SEARCH_MAX_LENGTH)
    .trim();
  return clean === "" ? null : clean;
}

/** Fragmento de VIN como se guarda en la base: mayúsculas, sin espacios y solo letras, números y guiones. */
export function sanitizeMovementVin(value: string): string | null {
  const clean = value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, MOVEMENT_VIN_MAX_LENGTH);
  return clean === "" ? null : clean;
}

/** Filtros del historial de movimientos a partir de la URL; cualquier valor inválido cae en su valor por defecto. */
export function parseMovementFilters(params: RawParams): MovementFilters {
  const typeRaw = first(params.type);
  const type = MOVEMENT_TYPES.some((option) => option.value === typeRaw) ? (typeRaw as MovementType) : null;
  let from = validDate(first(params.from));
  let to = validDate(first(params.to));
  if (from && to && from > to) [from, to] = [to, from];
  const pageRaw = first(params.page);
  const page = PAGE_RE.test(pageRaw) ? Math.max(1, Number(pageRaw)) : 1;
  const sizeRaw = first(params.size);
  const size = PAGE_RE.test(sizeRaw) && (MOVEMENT_PAGE_SIZES as readonly number[]).includes(Number(sizeRaw))
    ? Number(sizeRaw)
    : MOVEMENT_DEFAULT_PAGE_SIZE;
  return {
    q: sanitizeMovementSearch(first(params.q)),
    vin: sanitizeMovementVin(first(params.vin)),
    warehouseId: validUuid(first(params.warehouse)),
    type,
    userId: validUuid(first(params.user)),
    partId: parsePartFilter(first(params.part)),
    from,
    to,
    page,
    size
  };
}

/** Hay algún filtro aplicado además de la paginación y de la pieza (`?part=`). */
export function hasActiveMovementFilters(filters: MovementFilters): boolean {
  return Boolean(filters.q || filters.vin || filters.warehouseId || filters.type || filters.userId || filters.from || filters.to);
}

/** Filas que pide la página actual (rango inclusivo de PostgREST). */
export function movementPageRange(filters: Pick<MovementFilters, "page" | "size">): { from: number; to: number } {
  const from = (filters.page - 1) * filters.size;
  return { from, to: from + filters.size - 1 };
}

/** Última página con filas para un total dado; sin filas es la primera. */
export function lastMovementPage(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size));
}

/** Ruta del historial con los filtros ya limpios, en la página indicada. */
export function movementFiltersHref(filters: MovementFilters, page: number = filters.page): string {
  const query = new URLSearchParams();
  if (filters.partId) query.set("part", filters.partId);
  if (filters.q) query.set("q", filters.q);
  if (filters.vin) query.set("vin", filters.vin);
  if (filters.warehouseId) query.set("warehouse", filters.warehouseId);
  if (filters.type) query.set("type", filters.type);
  if (filters.userId) query.set("user", filters.userId);
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", filters.to);
  query.set("page", String(page));
  query.set("size", String(filters.size));
  return `/warehouse?${query.toString()}`;
}

/** Lo mínimo que se usa de un query builder de PostgREST; permite probar el filtro sin base de datos. */
interface FilterChain {
  eq(column: string, value: string): FilterChain;
  gte(column: string, value: string): FilterChain;
  lt(column: string, value: string): FilterChain;
  or(filters: string, options?: { referencedTable?: string }): FilterChain;
}

/** Tabla embebida (`warehouse_parts!inner(...)`) sobre la que se busca el nombre y el código de la pieza. */
export const MOVEMENT_PART_TABLE = "warehouse_parts";

/**
 * Columnas del historial. La pieza se embebe con `!inner` para poder buscar por su nombre o su código en el servidor;
 * el nombre de la relación es el de la tabla real, la única a la que apunta `warehouse_part_movements_part_fkey`.
 */
export const MOVEMENT_SELECT = "id, part_id, warehouse_id, movement_type, quantity, balance_after, original_vin, destination_vin, destination_vehicle_id, vin_differs, reason, notes, performed_by, performed_at, warehouse_parts!inner(name, part_number)";

/**
 * Aplica los filtros a la consulta de `warehouse_part_movements`, que debe embeber `warehouse_parts!inner(...)` para
 * que el texto filtre también las filas del historial.
 *
 * - Texto: nombre o código de la pieza, por fragmento. Va en un `or` propio sobre la tabla embebida, porque un `or` no
 *   mezcla columnas del movimiento con las de la pieza. El valor va entre comillas dobles, que es como PostgREST admite
 *   puntos y otros caracteres reservados; `sanitizeMovementSearch` ya quitó comillas y barras invertidas.
 * - VIN: fragmento sobre el VIN original o el de destino.
 * - Fechas: sobre `performed_at` en hora del dealer (UTC-4 todo el año), igual que en Conduces: «desde» incluye ese
 *   día completo y «hasta» también.
 */
export function applyMovementFilters<B extends FilterChain>(builder: B, filters: MovementFilters): B {
  let q: FilterChain = builder;
  if (filters.partId) q = q.eq("part_id", filters.partId);
  if (filters.warehouseId) q = q.eq("warehouse_id", filters.warehouseId);
  if (filters.type) q = q.eq("movement_type", filters.type);
  if (filters.userId) q = q.eq("performed_by", filters.userId);
  if (filters.from) q = q.gte("performed_at", `${filters.from}T00:00:00-04:00`);
  if (filters.to) q = q.lt("performed_at", `${nextDayStart(filters.to)}T00:00:00-04:00`);
  if (filters.vin) q = q.or(`original_vin.ilike.%${filters.vin}%,destination_vin.ilike.%${filters.vin}%`);
  if (filters.q) {
    q = q.or(`name.ilike."%${filters.q}%",part_number.ilike."%${filters.q}%"`, { referencedTable: MOVEMENT_PART_TABLE });
  }
  return q as B;
}
