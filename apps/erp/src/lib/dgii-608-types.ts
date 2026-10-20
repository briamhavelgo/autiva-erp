/**
 * Motivos oficiales de anulación del formato 608 (instructivo DGII).
 * Client-safe: solo etiquetas, sin dependencias de servidor.
 */
export const CANCELLATION_TYPES: Array<[string, string]> = [
  ["1", "Deterioro de factura preimpresa"],
  ["2", "Errores de impresión (factura preimpresa)"],
  ["3", "Impresión defectuosa"],
  ["4", "Corrección de la información"],
  ["5", "Cambio de productos"],
  ["6", "Devolución de productos"],
  ["7", "Omisión de productos"],
  ["8", "Errores en secuencia de NCF"],
  ["9", "Por cese de operaciones"],
  ["10", "Pérdida o hurto de talonarios"]
];

export const CANCELLATION_TYPE_LABELS: Record<number, string> = Object.fromEntries(
  CANCELLATION_TYPES.map(([value, label]) => [value, `${value}. ${label}`])
);
