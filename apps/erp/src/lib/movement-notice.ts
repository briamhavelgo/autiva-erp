/**
 * Un aviso de «guardado sin asiento» solo tiene sentido mientras el movimiento que lo originó siga sin asiento.
 * Si ya se contabilizó (por «Contabilizar» en la fila, por ejemplo) o se anuló, el aviso se retira.
 * Un aviso de «guardado y contabilizado» no se retira solo: informa de lo que acaba de pasar.
 */
export function isMovementNoticeResolved(
  notice: { posted: boolean },
  transaction: { has_journal_entry: boolean; record_status: string } | undefined
): boolean {
  if (notice.posted || !transaction) return false;
  return transaction.has_journal_entry || transaction.record_status === "voided";
}
