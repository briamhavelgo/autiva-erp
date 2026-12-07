/** Formas de cobro de una cuenta por cobrar. */
export type ReceiptMethod = "cash" | "transfer" | "card" | "check" | "other";

/** El efectivo entra a una caja; transferencia, tarjeta y cheque entran a una cuenta bancaria. */
export function receiptDestination(method: ReceiptMethod): "cash_box" | "bank_account" | "none" {
  if (method === "cash") return "cash_box";
  if (method === "transfer" || method === "card" || method === "check") return "bank_account";
  return "none";
}

/** Mensajes de la base que el usuario necesita leer en español. */
export function receiptErrorMessage(
  error: { code?: string | null; message?: string | null } | null | undefined,
  fallback = "No se pudo registrar el cobro"
): string {
  if (!error) return fallback;
  const message = error.message ?? "";
  if (/Receipt exceeds the pending installment balance/i.test(message)) return "El cobro (más el ITBIS retenido) supera el saldo pendiente de la cuota";
  if (/no pending installment/i.test(message)) return "La cuenta por cobrar no tiene cuotas pendientes";
  if (/Receivable is not active/i.test(message)) return "La cuenta por cobrar está cerrada y no admite cobros";
  if (/cash box is not open/i.test(message)) return "La caja no está abierta";
  if (/cash box currency/i.test(message)) return "La moneda de la caja no coincide con la de la cuenta por cobrar";
  if (/cash box does not belong/i.test(message)) return "La caja no pertenece a este concesionario";
  if (/bank account currency/i.test(message)) return "La moneda de la cuenta bancaria no coincide con la de la cuenta por cobrar";
  if (/bank account is not active/i.test(message)) return "La cuenta bancaria no está activa";
  if (/bank account does not belong/i.test(message)) return "La cuenta bancaria no pertenece a este concesionario";
  if (/either to a cash box or to a bank account/i.test(message)) return "El cobro entra a una caja o a una cuenta bancaria, no a las dos";
  if (/does not record its installment/i.test(message)) return "Este cobro es anterior y no registra su cuota: no se puede anular desde la aplicación";
  if (/installment was adjusted/i.test(message)) return "La cuota fue ajustada y sus cobros no se pueden anular";
  if (/Receipt is not active/i.test(message)) return "El recibo no existe o ya está anulado";
  if (/belongs to a receipt/i.test(message)) return "Este cobro pertenece a un recibo: anula el recibo completo";
  if (/installment selection mode cannot be verified|consult current receipt state/i.test(message)) {
    return "No se puede verificar cómo se registró este recibo histórico: consulta el estado actual de la cuenta antes de reintentar";
  }
  if (/Receipt idempotency key|already recorded outside/i.test(message)) return "Este recibo ya se registró con otros datos: recarga la página e inténtalo de nuevo";
  if (/between one and ten payment lines/i.test(message)) return "Un recibo admite de una a diez formas de pago";
  if (/repeats a payment line/i.test(message)) return "El recibo repite una forma de pago";
  if (/method does not match/i.test(message)) return "La forma de pago no coincide con su caja o cuenta bancaria";
  if (/Payment is not active/i.test(message)) return "El cobro no existe o ya está anulado";
  if (/Receivable is not available/i.test(message)) return "La cuenta por cobrar no está disponible";
  if (/void reason/i.test(message)) return "Indica un motivo de al menos cinco caracteres";
  if (/Invalid customer receipt details/i.test(message)) return "Los datos del recibo no son válidos";
  return message || fallback;
}
