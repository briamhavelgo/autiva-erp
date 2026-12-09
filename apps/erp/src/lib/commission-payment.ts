export interface CommissionPaymentInput {
  commission_id: string;
  payment_date: string;
  method: "cash" | "transfer" | "check";
  cash_box_id: string | null;
  bank_account_id: string | null;
  exchange_rate: number | null;
  reference: string | null;
  note: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const USER_FACING_CODES = new Set(["23514", "42501", "P0002", "22023", "23505"]);

function text(value: FormDataEntryValue | null): string {
  return typeof value === "string" ? value.trim() : "";
}

export function todayInDealerZone(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Santo_Domingo" });
}

export function commissionErrorMessage(
  error: { code?: string | null; message?: string | null },
  fallback: string
): string {
  if (error.code && USER_FACING_CODES.has(error.code) && error.message) return error.message;
  return fallback;
}

/** Valida el formulario de pago de comisión al vendedor. */
export function parseCommissionPayment(
  form: { get(name: string): FormDataEntryValue | null },
  today: string
): { ok: true; payment: CommissionPaymentInput } | { ok: false; error: string } {
  const commissionId = text(form.get("commission_id"));
  if (!UUID_RE.test(commissionId)) return { ok: false, error: "Comisión requerida" };

  const paymentDate = text(form.get("payment_date")) || today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate) || Number.isNaN(new Date(`${paymentDate}T00:00:00Z`).getTime())) {
    return { ok: false, error: "Fecha de pago inválida" };
  }
  if (paymentDate > today) return { ok: false, error: "La fecha del pago no puede ser futura" };

  const method = text(form.get("method"));
  if (method !== "cash" && method !== "transfer" && method !== "check") {
    return { ok: false, error: "Selecciona el medio de pago" };
  }

  const cashBoxId = text(form.get("cash_box_id"));
  const bankAccountId = text(form.get("bank_account_id"));
  if (method === "cash" && !UUID_RE.test(cashBoxId)) {
    return { ok: false, error: "Selecciona la caja de la que sale el efectivo" };
  }
  if (method !== "cash" && !UUID_RE.test(bankAccountId)) {
    return { ok: false, error: "Selecciona la cuenta bancaria de la que sale el pago" };
  }

  const rawRate = text(form.get("exchange_rate"));
  let exchangeRate: number | null = null;
  if (rawRate) {
    const parsedRate = Number(rawRate);
    if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
      return { ok: false, error: "La tasa DOP por USD debe ser mayor que cero" };
    }
    exchangeRate = Math.round(parsedRate * 1_000_000) / 1_000_000;
  }

  const reference = text(form.get("reference"));
  if (reference.length > 120) return { ok: false, error: "La referencia no puede superar 120 caracteres" };

  const note = text(form.get("note"));
  if (note.length > 500) return { ok: false, error: "La nota no puede superar 500 caracteres" };

  return {
    ok: true,
    payment: {
      commission_id: commissionId,
      payment_date: paymentDate,
      method,
      cash_box_id: method === "cash" ? cashBoxId : null,
      bank_account_id: method === "cash" ? null : bankAccountId,
      exchange_rate: exchangeRate,
      reference: reference || null,
      note: note || null
    }
  };
}
