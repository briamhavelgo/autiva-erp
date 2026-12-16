// Asientos que nacen de un movimiento o transferencia de Finanzas. Su ciclo de vida
// pertenece al movimiento: se reversan anulándolo en Finanzas, no desde Asientos.
const FINANCE_MOVEMENT_SOURCES = ["manual_transaction", "transaction_transfer"];

export const FINANCE_MOVEMENT_REVERSAL_MESSAGE =
  "Este asiento nace de un movimiento de Finanzas. Anula el movimiento (o la transferencia) en Finanzas: así se reversa el asiento y el movimiento queda anulado.";

export function isFinanceMovementSource(sourceType: string | null | undefined) {
  return sourceType != null && FINANCE_MOVEMENT_SOURCES.includes(sourceType);
}

// Asientos que nacen de un vale o una reposición de caja chica. Su ciclo de vida
// pertenece al vale: el reverso manual desde Asientos dejaría la caja chica inconsistente
// (el vale seguiría formalizado y el saldo no se restauraría).
const PETTY_CASH_SOURCES = ["petty_cash_disbursement", "petty_cash_replenishment"];

export const PETTY_CASH_REVERSAL_MESSAGE =
  "Este asiento nace de un vale de caja chica. Anula el vale en Caja chica: así se reversa el asiento y el saldo de la caja queda correcto.";

export function isPettyCashSource(sourceType: string | null | undefined) {
  return sourceType != null && PETTY_CASH_SOURCES.includes(sourceType);
}
