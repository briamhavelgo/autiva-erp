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
