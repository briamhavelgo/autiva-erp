import { z } from "zod";
import type { BadgeVariant } from "@/lib/format";

// Almacén de piezas por chasis. Las reglas las impone la base (`20261127120000_warehouse_parts.sql`): todo se valida
// antes de descontar existencias. Aquí viven las etiquetas, la validación de formularios y los cálculos de pantalla.

export const PART_KINDS = [
  { value: "individual", label: "Pieza individual" },
  { value: "group", label: "Grupo de piezas" }
] as const;
export type PartKind = (typeof PART_KINDS)[number]["value"];
export const PART_KIND_LABELS: Record<string, string> = Object.fromEntries(PART_KINDS.map((kind) => [kind.value, kind.label]));

export const MOVEMENT_TYPES = [
  { value: "entry", label: "Entrada", variant: "success" },
  { value: "exit", label: "Salida", variant: "warning" },
  { value: "reassignment", label: "Cambio de chasis", variant: "info" }
] as const;
export const MOVEMENT_TYPE_LABELS: Record<string, string> = Object.fromEntries(MOVEMENT_TYPES.map((type) => [type.value, type.label]));
export const MOVEMENT_TYPE_VARIANTS: Record<string, BadgeVariant> = Object.fromEntries(
  MOVEMENT_TYPES.map((type) => [type.value, type.variant])
) as Record<string, BadgeVariant>;

/** Roles que pueden cambiar un chasis ya asignado; replica `reassign_warehouse_part_vin`. */
export const PART_VIN_CHANGE_ROLES = ["owner", "admin", "manager"] as const;
/** Roles que administran los almacenes; replica las políticas de `warehouses`. */
export const WAREHOUSE_MANAGER_ROLES = ["owner", "admin", "manager"] as const;

const VIN_RE = /^[A-Z0-9-]{5,32}$/;
const VIN_MESSAGE = "El VIN solo admite letras, números y guiones (5 a 32 caracteres)";

/** VIN o chasis normalizado como en la base: mayúsculas y sin espacios. Vacío equivale a "sin VIN". */
export function normalizeVin(value: string | null | undefined): string | null {
  const normalized = (value ?? "").replace(/\s+/g, "").toUpperCase();
  return normalized === "" ? null : normalized;
}

export function isValidVin(value: string | null): boolean {
  return value === null || VIN_RE.test(value);
}

/** El VIN digitado como destino difiere del asignado a la pieza. Sin asignación no hay diferencia. */
export function vinDiffers(assignedVin: string | null, destinationVin: string | null | undefined): boolean {
  const destination = normalizeVin(destinationVin);
  return assignedVin !== null && destination !== null && destination !== assignedVin;
}

function optionalText(max: number, message: string) {
  return z
    .string()
    .trim()
    .max(max, message)
    .transform((value) => (value === "" ? null : value));
}

const vinField = z
  .string()
  .transform((value) => normalizeVin(value))
  .refine(isValidVin, VIN_MESSAGE);

const quantityField = z.coerce
  .number("Indica la cantidad")
  .int("La cantidad debe ser un número entero")
  .min(1, "La cantidad debe ser mayor que cero")
  .max(1_000_000, "La cantidad es demasiado grande");

export const warehouseSchema = z.object({
  name: z.string().trim().min(2, "Escribe el nombre del almacén").max(120, "El nombre no puede superar 120 caracteres"),
  location: optionalText(200, "La ubicación no puede superar 200 caracteres")
});

export const partSchema = z
  .object({
    warehouse_id: z.string().uuid("Selecciona el almacén"),
    kind: z.enum(["individual", "group"], "Indica si es una pieza individual o un grupo"),
    name: z.string().trim().min(2, "Escribe la descripción de la pieza").max(160, "La descripción no puede superar 160 caracteres"),
    part_number: optionalText(80, "El código no puede superar 80 caracteres"),
    assigned_vin: vinField,
    quantity: quantityField,
    notes: optionalText(1000, "Las notas no pueden superar 1000 caracteres")
  })
  .superRefine((value, ctx) => {
    if (value.kind === "individual" && !value.assigned_vin) {
      ctx.addIssue({ code: "custom", path: ["assigned_vin"], message: "Toda pieza individual requiere el chasis (VIN) del vehículo" });
    }
    if (value.kind === "individual" && value.quantity !== 1) {
      ctx.addIssue({ code: "custom", path: ["quantity"], message: "Una pieza individual se registra con una sola unidad" });
    }
  });

export const partDetailsSchema = z.object({
  part_id: z.string().uuid("Pieza inválida"),
  name: z.string().trim().min(2, "Escribe la descripción de la pieza").max(160, "La descripción no puede superar 160 caracteres"),
  part_number: optionalText(80, "El código no puede superar 80 caracteres"),
  notes: optionalText(1000, "Las notas no pueden superar 1000 caracteres")
});

export const partEntrySchema = z.object({
  part_id: z.string().uuid("Pieza inválida"),
  quantity: quantityField,
  notes: optionalText(500, "Las notas no pueden superar 500 caracteres")
});

export const partExitSchema = z.object({
  part_id: z.string().uuid("Pieza inválida"),
  quantity: quantityField,
  destination_vin: vinField,
  reason: optionalText(500, "El motivo no puede superar 500 caracteres"),
  notes: optionalText(500, "Las notas no pueden superar 500 caracteres")
});

export const partVinSchema = z.object({
  part_id: z.string().uuid("Pieza inválida"),
  vin: vinField,
  reason: optionalText(500, "El motivo no puede superar 500 caracteres")
});

export interface PartStock {
  kind: string;
  assigned_vin: string | null;
  quantity_on_hand: number;
}

/**
 * Valida una salida con las mismas reglas que `register_warehouse_part_exit`, para avisar antes de enviar. La base
 * vuelve a validar todo dentro de la misma transacción en que descuenta.
 */
export function partExitError(
  part: PartStock,
  exit: { quantity: number; destination_vin: string | null; reason: string | null }
): string | null {
  if (exit.quantity > part.quantity_on_hand) {
    return `No hay existencia suficiente: quedan ${part.quantity_on_hand} en el almacén`;
  }
  if (part.assigned_vin !== null) {
    if (!exit.destination_vin) return "Digita el VIN del vehículo de destino: la pieza está asignada a un vehículo";
    if (exit.destination_vin !== part.assigned_vin && (exit.reason ?? "").trim().length < 5) {
      return `Indica el motivo: el VIN de destino (${exit.destination_vin}) no coincide con el asignado (${part.assigned_vin})`;
    }
  }
  return null;
}

export interface WarehouseStockSummary {
  warehouseId: string;
  /** Piezas o grupos con existencia. */
  items: number;
  /** Unidades en existencia. */
  units: number;
}

/** Existencias por almacén: cuántas piezas o grupos tienen stock y cuántas unidades suman. */
export function summarizeStockByWarehouse(parts: readonly { warehouse_id: string; quantity_on_hand: number }[]): WarehouseStockSummary[] {
  const byWarehouse = new Map<string, WarehouseStockSummary>();
  for (const part of parts) {
    const summary = byWarehouse.get(part.warehouse_id) ?? { warehouseId: part.warehouse_id, items: 0, units: 0 };
    if (part.quantity_on_hand > 0) {
      summary.items += 1;
      summary.units += part.quantity_on_hand;
    }
    byWarehouse.set(part.warehouse_id, summary);
  }
  return [...byWarehouse.values()];
}

/** Movimientos por página en el historial general del almacén. */
export const MOVEMENTS_PAGE_SIZE = 500;
/** Tope de piezas que carga la pantalla; por encima se avisa en vez de cortar en silencio. */
export const PARTS_MAX_ROWS = 10_000;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SearchParam = string | string[] | undefined;

/** Página del historial (1 = la más reciente) leída de la URL; un valor inválido cae en la primera. */
export function parseMovementPage(value: SearchParam): number {
  const page = typeof value === "string" && /^\d{1,6}$/.test(value) ? Number(value) : 1;
  return page >= 1 ? page : 1;
}

/** Pieza cuyo historial se pide en la URL, o null si el valor no es un identificador. */
export function parsePartFilter(value: SearchParam): string | null {
  return typeof value === "string" && UUID_RE.test(value) ? value.toLowerCase() : null;
}

/** Rango de filas de una página del historial; pide una fila de más para saber si hay movimientos anteriores. */
export function movementPageRange(page: number): { from: number; to: number } {
  const from = (page - 1) * MOVEMENTS_PAGE_SIZE;
  return { from, to: from + MOVEMENTS_PAGE_SIZE };
}

const KNOWN_DB_CODES = new Set(["23514", "23503", "42501", "P0002"]);

/**
 * Mensaje para el usuario a partir de un error de la base. Los RPC del almacén levantan mensajes en español pensados
 * para mostrarse; cualquier otro error se reemplaza por uno genérico.
 */
export function warehouseErrorMessage(error: { code?: string | null; message?: string | null } | null | undefined, fallback: string): string {
  if (!error) return fallback;
  const message = (error.message ?? "").trim();
  if (error.code === "23505") {
    return message.includes("warehouses_name_idx") ? "Ya existe un almacén con ese nombre" : fallback;
  }
  if (error.code && KNOWN_DB_CODES.has(error.code) && message && !/row-level security|permission denied|violates/i.test(message)) {
    return message;
  }
  if (error.code === "42501") return "No tienes permiso para esta acción";
  return fallback;
}
