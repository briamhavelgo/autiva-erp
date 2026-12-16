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
// (el vale seguiría formalizado y el saldo no se restauraría). Caja chica todavía no ofrece
// una anulación de vale formalizado ni de reposición pagada, así que el aviso no promete una
// salida que no existe: el arreglo es un ajuste contable.
const PETTY_CASH_SOURCES = ["petty_cash_disbursement", "petty_cash_replenishment"];

const PETTY_CASH_DISBURSEMENT_REVERSAL_MESSAGE =
  "Este asiento nace de un vale de caja chica: no se reversa a mano. Si necesitas corregirlo, registra un ajuste.";

const PETTY_CASH_REPLENISHMENT_REVERSAL_MESSAGE =
  "Este asiento nace de una reposición de caja chica: no se reversa a mano. Si necesitas corregirlo, registra un ajuste.";

export function isPettyCashSource(sourceType: string | null | undefined) {
  return sourceType != null && PETTY_CASH_SOURCES.includes(sourceType);
}

export function pettyCashReversalMessage(sourceType: string | null | undefined) {
  return sourceType === "petty_cash_replenishment"
    ? PETTY_CASH_REPLENISHMENT_REVERSAL_MESSAGE
    : PETTY_CASH_DISBURSEMENT_REVERSAL_MESSAGE;
}
