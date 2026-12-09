// Asientos que nacen de un movimiento o transferencia de Finanzas. Su ciclo de vida
// pertenece al movimiento: se reversan anulándolo en Finanzas, no desde Asientos.
const FINANCE_MOVEMENT_SOURCES = ["manual_transaction", "transaction_transfer"];

export const FINANCE_MOVEMENT_REVERSAL_MESSAGE =
  "Este asiento nace de un movimiento de Finanzas. Anula el movimiento (o la transferencia) en Finanzas: así se reversa el asiento y el movimiento queda anulado.";

export function isFinanceMovementSource(sourceType: string | null | undefined) {
  return sourceType != null && FINANCE_MOVEMENT_SOURCES.includes(sourceType);
}
