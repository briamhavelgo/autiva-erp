/** Reglas de edición y cancelación de una cuenta por pagar, iguales a las de la base. */

export type PayableEditability =
  | { editable: true }
  | { editable: false; reason: "invoice" | "status" | "payments" };

/**
 * Una cuenta por pagar se edita o cancela solo si es manual (no nace de una factura 606: esa se
 * cancela anulando la factura), está abierta y no tiene pagos activos.
 */
export function payableEditability(input: {
  status: string;
  paid: number;
  supplierTaxDocumentId: string | null;
}): PayableEditability {
  if (input.supplierTaxDocumentId) return { editable: false, reason: "invoice" };
  if (input.status !== "open") return { editable: false, reason: "status" };
  if (input.paid > 0.005) return { editable: false, reason: "payments" };
  return { editable: true };
}

/** Mensajes de la base que el usuario necesita leer en español. */
export function payableErrorMessage(
  error: { message?: string | null } | null | undefined,
  fallback = "No se pudo completar la operación"
): string {
  const message = error?.message ?? "";
  if (/created from a supplier invoice/i.test(message)) return "Esta cuenta viene de una factura de gasto: se cancela anulando la factura";
  if (/active payments/i.test(message)) return "La cuenta tiene pagos activos: anula los pagos antes de editarla o cancelarla";
  if (/Only an open payable/i.test(message)) return "Solo se puede editar o cancelar una cuenta por pagar abierta";
  if (/not available for this dealer/i.test(message)) return "La cuenta por pagar no está disponible";
  if (/Supplier does not belong/i.test(message)) return "El proveedor no pertenece a este concesionario";
  if (/reported in the 609/i.test(message)) return "La cuenta está marcada para el 609: necesita un proveedor no residente";
  if (/amount must be greater than zero/i.test(message)) return "El monto debe ser mayor que cero";
  if (/description is required/i.test(message)) return "La descripción es obligatoria";
  if (/void reason/i.test(message)) return "Indica un motivo de al menos cinco caracteres";
  if (/Only the server finance flow/i.test(message)) return "La operación no pudo validarse desde el flujo financiero autorizado.";
  if (/cannot (edit|cancel) payables/i.test(message)) return "No tienes permiso para esta operación";
  return message || fallback;
}

/** Texto corto de por qué una cuenta no se puede editar, para mostrarlo en la tabla. */
export function payableLockedLabel(reason: "invoice" | "status" | "payments"): string {
  if (reason === "invoice") return "Desde factura";
  if (reason === "payments") return "Con pagos";
  return "Cerrada";
}
