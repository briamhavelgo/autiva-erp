/** Máximo de formas de pago de un recibo (el mismo límite que `record_receivable_receipt`). */
export const MAX_RECEIPT_LINES = 10;

/** Monto máximo representable en `numeric(14, 2)` (`payments`). */
export const MAX_MONETARY_AMOUNT = 999_999_999_999.99;

const toCents = (value: number) => Math.round(value * 100);

/** Suma los montos escritos de las líneas, en centavos exactos; un monto vacío o inválido cuenta como cero. */
export function receiptLinesTotal(lines: { amount: string }[]): number {
  const cents = lines.reduce((sum, line) => {
    const amount = Number(line.amount);
    return sum + (Number.isFinite(amount) && amount > 0 ? toCents(amount) : 0);
  }, 0);
  return cents / 100;
}

/** Lo que falta por repartir entre las formas de pago (nunca negativo). */
export function receiptLinesRemaining(limit: number, lines: { amount: string }[]): number {
  return Math.max(0, toCents(limit) - toCents(receiptLinesTotal(lines))) / 100;
}

/** Monto sugerido para una forma de pago nueva: lo que aún no cubren las anteriores. */
export function newReceiptLineAmount(limit: number, lines: { amount: string }[]): string {
  return receiptLinesRemaining(limit, lines).toFixed(2);
}

/** ¿El monto tiene como máximo dos decimales? */
export function hasCentPrecision(amount: number): boolean {
  return Number.isFinite(amount) && Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-6;
}

/** Valida precisión de centavos y rango almacenado en `numeric(14, 2)` sin redondear silenciosamente. */
export function isValidMonetaryAmount(amount: number, options: { allowZero?: boolean } = {}): boolean {
  if (!Number.isFinite(amount)) return false;
  if (options.allowZero ? amount < 0 : amount <= 0) return false;
  if (amount > MAX_MONETARY_AMOUNT) return false;
  return hasCentPrecision(amount);
}

/** Parsea una entrada monetaria validando formato decimal exacto antes de convertir a float64. */
export function parseMonetaryInput(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export interface ReceiptLineInfo {
  id: string;
  method: string;
  amount: number;
  /** Banco o caja donde entró el dinero; null en cobros anteriores. */
  destination: string | null;
  reference: string | null;
}

/** Un cobro tal como lo guarda la base: una línea, con el recibo al que pertenece si lo tiene. */
export interface ReceiptPaymentRecord extends ReceiptLineInfo {
  receiptId: string | null;
  date: string;
  createdAt: string;
  itbisRetained: number;
  note: string | null;
  createdBy: string | null;
  /** Solo los cobros que registran su cuota se pueden anular. */
  canVoid: boolean;
}

/** Lo que se muestra en el historial: un cobro suelto o un recibo con todas sus formas de pago. */
export interface ReceiptRow {
  /** Clave de la fila: el recibo, o el cobro suelto. */
  id: string;
  /** Recibo completo que se anula; null en cobros sueltos anteriores. */
  receiptId: string | null;
  /** Cobro suelto que se anula; null cuando es un recibo. */
  paymentId: string | null;
  date: string;
  createdAt: string;
  amount: number;
  itbisRetained: number;
  note: string | null;
  createdBy: string | null;
  canVoid: boolean;
  lines: ReceiptLineInfo[];
}

/**
 * Junta las líneas de cada recibo en una sola fila del historial. Los cobros sin recibo (anteriores) quedan como
 * filas de una línea. Conserva el orden en que aparece cada recibo por primera vez.
 */
export function groupReceiptPayments(payments: ReceiptPaymentRecord[]): ReceiptRow[] {
  const rows = new Map<string, ReceiptRow>();
  for (const payment of payments) {
    const line: ReceiptLineInfo = {
      id: payment.id,
      method: payment.method,
      amount: payment.amount,
      destination: payment.destination,
      reference: payment.reference
    };
    const key = payment.receiptId ?? payment.id;
    const existing = rows.get(key);
    if (!existing) {
      rows.set(key, {
        id: key,
        receiptId: payment.receiptId,
        paymentId: payment.receiptId ? null : payment.id,
        date: payment.date,
        createdAt: payment.createdAt,
        amount: payment.amount,
        itbisRetained: payment.itbisRetained,
        note: payment.note,
        createdBy: payment.createdBy,
        canVoid: payment.canVoid,
        lines: [line]
      });
      continue;
    }
    existing.amount = toCents(existing.amount + payment.amount) / 100;
    existing.itbisRetained = toCents(existing.itbisRetained + payment.itbisRetained) / 100;
    existing.note = existing.note ?? payment.note;
    existing.canVoid = existing.canVoid && payment.canVoid;
    existing.lines.push(line);
  }
  return [...rows.values()];
}

/** Forma de pago de la fila: la única, o «Mixto» cuando el recibo mezcla varias. */
export function receiptRowMethod(row: Pick<ReceiptRow, "lines">, labels: Record<string, string>): string {
  const methods = [...new Set(row.lines.map((line) => line.method))];
  if (methods.length === 1) return labels[methods[0]!] ?? methods[0]!;
  return "Mixto";
}
