export const SETTLEMENT_STATUS_LABELS: Record<string, string> = {
  open: "Por pagar",
  paid: "Pagada",
  void: "Anulada"
};

export interface ConsignmentSettlementSummary {
  id: string;
  currency: string;
  sale_amount: number;
  commission_amount: number;
  owner_amount: number;
  status: string;
}

/** Errores del RPC que sí se pueden mostrar tal cual: son reglas de negocio en español. */
const USER_FACING_CODES = new Set(["23514", "42501", "P0002", "22023"]);

export function settlementErrorMessage(error: { code?: string | null; message?: string | null } | null | undefined): string {
  if (error?.code && USER_FACING_CODES.has(error.code) && error.message) return error.message;
  return "No se pudo calcular la liquidación. Intenta de nuevo.";
}

/** Solo cuenta la liquidación vigente: una anulada queda como historial. */
export function activeSettlement<T extends { status: string }>(rows: readonly T[]): T | null {
  return rows.find((row) => row.status !== "void") ?? null;
}
