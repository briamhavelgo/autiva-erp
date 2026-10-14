/**
 * Puente entre los pagos de Finanzas a proveedores no residentes y el
 * formato 609. Puro y determinístico: recibe las filas ya consultadas y
 * decide qué pagos están pendientes de registrar y cómo precargar el alta.
 *
 * Reglas:
 * - Solo cuentan pagos activos cuya cuenta por pagar pertenece a un
 *   proveedor marcado `is_foreign`; los pagos locales van por el 606.
 * - Un pago queda cubierto si ya existe un registro 609 con su `payment_id`.
 */

export type FinancePaymentRow = {
  id: string;
  date: string;
  amount: number;
  currency: "DOP" | "USD";
  note: string | null;
  record_status: string;
  payables: {
    description: string | null;
    suppliers: {
      name: string;
      rnc: string | null;
      country_code: string | null;
      is_foreign: boolean;
    } | null;
  } | null;
};

export type LinkedForeignPaymentRow = { payment_id: string | null };

export interface PendingForeignPayment {
  id: string;
  date: string;
  amount: number;
  currency: "DOP" | "USD";
  supplierName: string;
  description: string | null;
}

export interface ForeignPaymentPrefill {
  financePaymentId: string;
  beneficiaryName: string;
  beneficiaryId: string;
  countryCode: string;
  documentNumber: string;
  documentDate: string;
  currency: "DOP" | "USD";
  amount: number;
  isrRetainedAt: string;
  notes: string | null;
}

export function findPendingForeignPayments(
  payments: FinancePaymentRow[],
  records: LinkedForeignPaymentRow[]
): PendingForeignPayment[] {
  const linked = new Set(records.map((record) => record.payment_id).filter((id): id is string => Boolean(id)));

  const pending: PendingForeignPayment[] = [];
  for (const payment of payments) {
    const supplier = payment.payables?.suppliers;
    if (payment.record_status !== "active" || !supplier?.is_foreign) continue;
    if (linked.has(payment.id)) continue;
    pending.push({
      id: payment.id,
      date: payment.date,
      amount: Number(payment.amount),
      currency: payment.currency,
      supplierName: supplier.name,
      description: payment.payables?.description ?? null
    });
  }
  return pending;
}

export function buildForeignPaymentPrefill(payment: FinancePaymentRow): ForeignPaymentPrefill | null {
  const supplier = payment.payables?.suppliers;
  if (!supplier?.is_foreign || payment.record_status !== "active") return null;

  return {
    financePaymentId: payment.id,
    beneficiaryName: supplier.name,
    beneficiaryId: supplier.rnc ?? "",
    countryCode: supplier.country_code ?? "",
    documentNumber: (payment.note ?? payment.payables?.description ?? "").slice(0, 30),
    documentDate: payment.date,
    currency: payment.currency,
    amount: Number(payment.amount),
    // La fecha de retención del ISR por pagos al exterior es la del pago.
    isrRetainedAt: payment.date,
    notes: payment.payables?.description ?? null
  };
}
