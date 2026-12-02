// Facturas de gasto: el comprobante del 606 enlazado a su cuenta por pagar.
// Estados, condiciones de pago, filtros y paginación de la lista de Finanzas → Facturas de gasto.

export type ExpenseInvoiceStatus = "pending" | "partial" | "paid" | "voided";

export const EXPENSE_STATUS_LABELS: Record<ExpenseInvoiceStatus, string> = {
  pending: "Pendiente",
  partial: "Pago parcial",
  paid: "Pagada",
  voided: "Anulada"
};

export const EXPENSE_STATUS_VARIANTS = {
  pending: "warning",
  partial: "info",
  paid: "success",
  voided: "outline"
} as const;

export const EXPENSE_STATUS_VALUES = Object.keys(EXPENSE_STATUS_LABELS) as ExpenseInvoiceStatus[];

/** Estado de una factura de gasto a partir del comprobante, su cuenta por pagar y lo ya aplicado. */
export function expenseInvoiceStatus(input: {
  recordStatus: string;
  payableStatus: string | null | undefined;
  amount: number;
  settled: number;
}): ExpenseInvoiceStatus {
  if (input.recordStatus === "voided" || input.payableStatus === "cancelled") return "voided";
  if (input.payableStatus === "paid" || (input.amount > 0 && input.settled >= input.amount - 0.005)) return "paid";
  if (input.settled > 0.005) return "partial";
  return "pending";
}

/** Estado de una cuenta por pagar suelta (sin factura): «open» se muestra como Pendiente o Pago parcial. */
export function payableStatusKey(status: string, paid: number): "open" | "partial" | "paid" | "cancelled" {
  if (status === "paid") return "paid";
  if (status === "cancelled") return "cancelled";
  return paid > 0.005 ? "partial" : "open";
}

export const PAYABLE_STATUS_LABELS = {
  open: "Pendiente",
  partial: "Pago parcial",
  paid: "Pagada",
  cancelled: "Anulada"
} as const;

export const PAYABLE_STATUS_VARIANTS = {
  open: "warning",
  partial: "info",
  paid: "success",
  cancelled: "outline"
} as const;

// ---------------------------------------------------------------------------
// Condición de pago → modo de pago y vencimiento
// ---------------------------------------------------------------------------

export const PAYMENT_TERMS = [
  { value: "cash", label: "De contado" },
  { value: "15", label: "Crédito a 15 días" },
  { value: "30", label: "Crédito a 30 días" },
  { value: "45", label: "Crédito a 45 días" },
  { value: "60", label: "Crédito a 60 días" },
  { value: "custom", label: "Crédito con otra fecha de vencimiento" }
] as const;

export type PaymentTermsResult =
  | { ok: true; paymentMode: "credit" | "cash"; dueDate: string }
  | { ok: false; error: string };

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Suma días a una fecha `YYYY-MM-DD` sin depender de la zona horaria. */
export function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Convierte la condición de pago elegida en el modo de pago y la fecha de vencimiento que se guardan. */
export function resolvePaymentTerms(terms: string, issueDate: string, customDueDate: string): PaymentTermsResult {
  if (!isIsoDate(issueDate)) return { ok: false, error: "La fecha del comprobante no es válida" };
  if (terms === "cash") return { ok: true, paymentMode: "cash", dueDate: issueDate };
  if (terms === "custom") {
    if (!isIsoDate(customDueDate)) return { ok: false, error: "Indica la fecha de vencimiento" };
    if (customDueDate < issueDate) return { ok: false, error: "El vencimiento no puede ser anterior a la fecha del comprobante" };
    return { ok: true, paymentMode: "credit", dueDate: customDueDate };
  }
  const days = PAYMENT_TERMS.find((term) => term.value === terms && /^\d+$/.test(term.value))?.value;
  if (!days) return { ok: false, error: "Elige la condición de pago" };
  return { ok: true, paymentMode: "credit", dueDate: addDays(issueDate, Number(days)) };
}

// ---------------------------------------------------------------------------
// Lista: filtros y paginación
// ---------------------------------------------------------------------------

export const EXPENSE_PAGE_SIZE = 25;

export interface ExpenseListParams {
  page: number;
  status: ExpenseInvoiceStatus | null;
  supplier: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseExpenseListParams(searchParams: Record<string, string | string[] | undefined>): ExpenseListParams {
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const page = Number.parseInt(first(searchParams.page), 10);
  const status = first(searchParams.status);
  const supplier = first(searchParams.supplier);
  return {
    page: Number.isFinite(page) && page > 0 ? page : 1,
    status: (EXPENSE_STATUS_VALUES as string[]).includes(status) ? (status as ExpenseInvoiceStatus) : null,
    supplier: UUID.test(supplier) ? supplier : null
  };
}

export function paginate<T>(rows: T[], page: number, pageSize: number = EXPENSE_PAGE_SIZE) {
  const totalPages = Math.max(Math.ceil(rows.length / pageSize), 1);
  const current = Math.min(Math.max(page, 1), totalPages);
  return {
    rows: rows.slice((current - 1) * pageSize, current * pageSize),
    page: current,
    totalPages,
    total: rows.length
  };
}
