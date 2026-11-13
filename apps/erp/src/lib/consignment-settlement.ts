export const SETTLEMENT_STATUS_LABELS: Record<string, string> = {
  open: "Por pagar",
  paid: "Pagada",
  void: "Anulada"
};

export const SETTLEMENT_PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: "Efectivo",
  transfer: "Transferencia",
  check: "Cheque"
};

export interface SettlementPaymentRow {
  id: string;
  amount: number;
  payment_date: string;
  method: string;
  status: string;
  note: string | null;
  void_reason: string | null;
}

export interface ConsignmentSettlementSummary {
  id: string;
  currency: string;
  sale_amount: number;
  commission_amount: number;
  owner_amount: number;
  status: string;
  payments: SettlementPaymentRow[];
}

/** Errores del RPC que sí se pueden mostrar tal cual: son reglas de negocio en español. */
const USER_FACING_CODES = new Set(["23514", "42501", "P0002", "22023", "23505"]);

export function settlementErrorMessage(
  error: { code?: string | null; message?: string | null } | null | undefined,
  fallback = "No se pudo completar la operación. Intenta de nuevo."
): string {
  if (error?.code && USER_FACING_CODES.has(error.code) && error.message) return error.message;
  return fallback;
}

/** Solo cuenta la liquidación vigente: una anulada queda como historial. */
export function activeSettlement<T extends { status: string }>(rows: readonly T[]): T | null {
  return rows.find((row) => row.status !== "void") ?? null;
}

const cents = (value: number) => Math.round(value * 100);

/** Lo pagado (solo pagos activos) y lo que queda pendiente con el propietario. */
export function settlementBalance(
  ownerAmount: number,
  payments: ReadonlyArray<{ amount: number; status: string }>
): { paid: number; pending: number } {
  const paidCents = payments.filter((p) => p.status === "active").reduce((sum, p) => sum + cents(p.amount), 0);
  return { paid: paidCents / 100, pending: (cents(ownerAmount) - paidCents) / 100 };
}

export interface SettlementPaymentInput {
  settlement_id: string;
  amount: number;
  payment_date: string;
  method: "cash" | "transfer" | "check";
  cash_box_id: string | null;
  bank_account_id: string | null;
  note: string | null;
}

type Getter = { get(name: string): FormDataEntryValue | null };

function text(v: FormDataEntryValue | null): string {
  return typeof v === "string" ? v.trim() : "";
}

/** Valida el formulario de pago al propietario; la caja o cuenta depende del medio. */
export function parseSettlementPayment(
  form: Getter,
  today: string
): { ok: true; payment: SettlementPaymentInput } | { ok: false; error: string } {
  const settlementId = text(form.get("settlement_id"));
  if (!settlementId) return { ok: false, error: "Liquidación no encontrada" };

  const rawAmount = text(form.get("amount"));
  const amount = Number(rawAmount);
  if (!rawAmount || !Number.isFinite(amount) || amount <= 0) return { ok: false, error: "Indica un monto mayor que cero" };
  if (Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) return { ok: false, error: "El monto admite máximo dos decimales" };

  const date = text(form.get("payment_date")) || today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(`${date}T00:00:00Z`).getTime())) {
    return { ok: false, error: "Fecha de pago inválida" };
  }
  if (date > today) return { ok: false, error: "La fecha del pago no puede ser futura" };

  const method = text(form.get("method"));
  if (method !== "cash" && method !== "transfer" && method !== "check") return { ok: false, error: "Selecciona el medio de pago" };

  const cashBox = text(form.get("cash_box_id"));
  const bank = text(form.get("bank_account_id"));
  if (method === "cash" && !cashBox) return { ok: false, error: "Selecciona la caja de la que sale el efectivo" };
  if (method !== "cash" && !bank) return { ok: false, error: "Selecciona la cuenta bancaria de la que sale el pago" };

  const note = text(form.get("note"));
  if (note.length > 500) return { ok: false, error: "La nota no puede superar 500 caracteres" };

  return {
    ok: true,
    payment: {
      settlement_id: settlementId,
      amount: Math.round(amount * 100) / 100,
      payment_date: date,
      method,
      cash_box_id: method === "cash" ? cashBox : null,
      bank_account_id: method === "cash" ? null : bank,
      note: note || null
    }
  };
}
