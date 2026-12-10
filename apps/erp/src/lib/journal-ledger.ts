/**
 * Libro diario y libro mayor (#25). Cálculo puro.
 *
 * Los importes están en centavos (enteros) para que los saldos concilien sin
 * errores de redondeo. El saldo de una cuenta sigue su lado normal: activos y
 * gastos aumentan por el débito; pasivos, patrimonio e ingresos, por el crédito.
 */

export type AccountType = "asset" | "liability" | "equity" | "income" | "expense";

export function toCents(value: number | string | null | undefined): number {
  return Math.round(Number(value ?? 0) * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}

export function normalSide(type: AccountType | string): "debit" | "credit" {
  return type === "asset" || type === "expense" ? "debit" : "credit";
}

export interface LedgerInputLine {
  lineId: string;
  entryId: string;
  entryDate: string;
  description: string;
  debitCents: number;
  creditCents: number;
}

export interface LedgerRow extends LedgerInputLine {
  /** Saldo acumulado en el lado normal de la cuenta; negativo si queda del lado contrario. */
  balanceCents: number;
}

export interface Ledger {
  openingCents: number;
  rows: LedgerRow[];
  totalDebitCents: number;
  totalCreditCents: number;
  closingCents: number;
}

function movement(side: "debit" | "credit", debitCents: number, creditCents: number): number {
  return side === "debit" ? debitCents - creditCents : creditCents - debitCents;
}

/** Saldo inicial a partir de los totales previos al período. */
export function openingBalance(type: AccountType | string, priorDebitCents: number, priorCreditCents: number): number {
  return movement(normalSide(type), priorDebitCents, priorCreditCents);
}

/** Orden estable: fecha, asiento y línea. */
export function buildLedger(type: AccountType | string, openingCents: number, lines: LedgerInputLine[]): Ledger {
  const side = normalSide(type);
  const ordered = [...lines].sort((a, b) =>
    a.entryDate === b.entryDate
      ? a.entryId === b.entryId ? a.lineId.localeCompare(b.lineId) : a.entryId.localeCompare(b.entryId)
      : a.entryDate.localeCompare(b.entryDate)
  );
  let running = openingCents;
  let totalDebit = 0;
  let totalCredit = 0;
  const rows = ordered.map((line) => {
    running += movement(side, line.debitCents, line.creditCents);
    totalDebit += line.debitCents;
    totalCredit += line.creditCents;
    return { ...line, balanceCents: running };
  });
  return { openingCents, rows, totalDebitCents: totalDebit, totalCreditCents: totalCredit, closingCents: running };
}

export interface EntryTotals {
  debitCents: number;
  creditCents: number;
  balanced: boolean;
}

export function entryTotals(lines: Array<{ debitCents: number; creditCents: number }>): EntryTotals {
  const debitCents = lines.reduce((sum, line) => sum + line.debitCents, 0);
  const creditCents = lines.reduce((sum, line) => sum + line.creditCents, 0);
  return { debitCents, creditCents, balanced: debitCents === creditCents };
}

export const SOURCE_TYPE_LABELS: Record<string, string> = {
  invoice_revenue: "Factura de venta",
  invoice_cost: "Costo de venta",
  payment_collection: "Cobro",
  payment_supplier: "Pago a suplidor",
  supplier_advance: "Anticipo a suplidor",
  supplier_tax_document: "Compra a suplidor",
  supplier_tax_payment: "Pago de compra",
  consignment_settlement_payment: "Pago a propietario de consignación",
  commission_accrued: "Comisión causada",
  commission_paid: "Comisión pagada",
  vehicle_cost_component: "Costo de vehículo",
  vehicle_cost_cogs_adjustment: "Ajuste COGS de vehículo",
  trade_in_received: "Permuta recibida",
  manual_transaction: "Movimiento de banco o caja",
  transaction_transfer: "Transferencia interna",
  petty_cash_disbursement: "Vale de caja chica",
  petty_cash_replenishment: "Reposición de caja chica",
  credit_note: "Nota de crédito",
  debit_note: "Nota de débito",
  opening_import: "Apertura importada",
  opening: "Apertura",
  year_close: "Cierre de año"
};

export function sourceTypeLabel(sourceType: string | null): string {
  if (!sourceType) return "Manual";
  return SOURCE_TYPE_LABELS[sourceType] ?? sourceType;
}

export interface ResolvedSource {
  orderId: string | null;
  orderNo: string | null;
  vehicleId: string | null;
  vehicleLabel: string | null;
  reference: string | null;
}

/** Enlace a la venta (o al vehículo si no hay venta) a partir del origen resuelto. */
export function sourceLink(source: ResolvedSource | undefined): { href: string; label: string } | null {
  if (!source) return null;
  if (source.orderId) return { href: `/sales/${source.orderId}`, label: source.orderNo ? `Venta ${source.orderNo}` : "Venta" };
  if (source.vehicleId) return { href: `/inventory/${source.vehicleId}`, label: source.vehicleLabel ?? "Vehículo" };
  return null;
}

/** Une los identificadores de origen de una venta en un solo conjunto, sin repetir. */
export function uniqueIds(...groups: Array<Array<string | null | undefined>>): string[] {
  return [...new Set(groups.flat().filter((id): id is string => Boolean(id)))];
}
