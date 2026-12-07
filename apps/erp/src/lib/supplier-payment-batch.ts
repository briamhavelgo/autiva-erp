import { z } from "zod";
import { resolvePaymentSource, type SupplierPaymentMethod } from "./supplier-payment";

// Pago de varias facturas de un proveedor con un solo pago (lote). Las reglas de fondo (mismo proveedor y moneda, deudas
// abiertas, cuenta o caja del dealer, saldo de la caja) las impone `record_supplier_batch_payment`; aquí se valida el
// formulario y se arman las líneas que recibe el RPC.

/** Máximo de facturas por lote; coincide con el límite de `record_supplier_batch_payment`. */
export const MAX_BATCH_LINES = 30;

/** Formas de pago de un lote: solo las que sacan el dinero de una caja o de una cuenta bancaria. */
export const BATCH_PAYMENT_FORMS = [
  { value: 1, label: "01 · Efectivo (caja)" },
  { value: 2, label: "02 · Cheque, transferencia o depósito" },
  { value: 3, label: "03 · Tarjeta de crédito o débito" }
] as const;

const lineSchema = z.object({
  payable_id: z.string().uuid("Una factura del pago no es válida"),
  amount: z.number().finite().positive("Cada factura debe pagarse por un monto mayor que cero"),
  document_id: z.string().uuid().nullable(),
  itbis_retained: z.number().finite().nonnegative(),
  isr_retention_type: z.number().int().min(1).max(9).nullable(),
  isr_retained: z.number().finite().nonnegative()
});

const schema = z.object({
  batch_id: z.string().uuid(),
  paid_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha de pago no es válida"),
  payment_form: z.number().int().min(1, "Elige la forma de pago").max(3, "Elige la forma de pago"),
  exchange_rate: z.number().finite().nonnegative(),
  cash_box_id: z.string().uuid().nullable(),
  bank_account_id: z.string().uuid().nullable(),
  reference: z.string().trim().max(80, "La referencia no puede superar 80 caracteres").nullable(),
  note: z.string().trim().max(500).nullable(),
  lines: z.array(lineSchema).min(1, "Selecciona al menos una factura").max(MAX_BATCH_LINES, `Un pago agrupa hasta ${MAX_BATCH_LINES} facturas`)
});

export interface SupplierBatchLineInput {
  payableId: string;
  amount: number;
  documentId: string | null;
  itbisRetained: number;
  isrRetentionType: number | null;
  isrRetained: number;
}

export interface SupplierBatchInput {
  batchId: string;
  paidAt: string;
  paymentForm: number;
  method: SupplierPaymentMethod;
  bankAccountId: string | null;
  cashBoxId: string | null;
  exchangeRate: number;
  reference: string | null;
  note: string | null;
  lines: SupplierBatchLineInput[];
}

export type SupplierBatchParse = { ok: true; data: SupplierBatchInput } | { ok: false; error: string };

function validDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function hasCentPrecision(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

/** Valida el formulario del lote: campos compartidos y la lista `lines` (JSON) con una fila por factura. */
export function parseSupplierPaymentBatch(raw: Record<string, string>): SupplierBatchParse {
  const text = (name: string) => (raw[name] ?? "").trim();
  const number = (name: string) => (text(name) === "" ? 0 : Number(text(name)));

  let rawLines: unknown;
  try {
    rawLines = JSON.parse(text("lines") || "[]");
  } catch {
    return { ok: false, error: "Las facturas del pago no son válidas" };
  }
  if (!Array.isArray(rawLines)) return { ok: false, error: "Las facturas del pago no son válidas" };

  const parsed = schema.safeParse({
    batch_id: text("batch_id"),
    paid_at: text("paid_at"),
    payment_form: Number(text("payment_form")),
    exchange_rate: number("exchange_rate"),
    cash_box_id: text("cash_box_id") || null,
    bank_account_id: text("bank_account_id") || null,
    reference: text("reference") || null,
    note: text("note") || null,
    lines: rawLines.map((line) => {
      const value = (line ?? {}) as Record<string, unknown>;
      const documentId = typeof value.document_id === "string" ? value.document_id.trim() : "";
      return {
        payable_id: typeof value.payable_id === "string" ? value.payable_id.trim() : "",
        amount: Number(value.amount),
        document_id: !documentId || documentId === "__none" ? null : documentId,
        itbis_retained: value.itbis_retained === undefined || value.itbis_retained === "" ? 0 : Number(value.itbis_retained),
        isr_retention_type: value.isr_retention_type === undefined || value.isr_retention_type === null || value.isr_retention_type === "" ? null : Number(value.isr_retention_type),
        isr_retained: value.isr_retained === undefined || value.isr_retained === "" ? 0 : Number(value.isr_retained)
      };
    })
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos de pago inválidos" };
  const p = parsed.data;

  if (!validDate(p.paid_at)) return { ok: false, error: "La fecha de pago no es válida" };
  if (new Set(p.lines.map((line) => line.payable_id)).size !== p.lines.length) {
    return { ok: false, error: "Una factura no puede repetirse dentro del mismo pago" };
  }
  for (const line of p.lines) {
    if ([line.amount, line.itbis_retained, line.isr_retained].some((value) => !hasCentPrecision(value))) {
      return { ok: false, error: "Los montos llevan máximo dos decimales" };
    }
    if (line.isr_retained > 0 && line.isr_retention_type === null) return { ok: false, error: "Selecciona el tipo de retención de ISR" };
    if (!line.document_id && (line.itbis_retained > 0 || line.isr_retained > 0)) {
      return { ok: false, error: "Vincula una factura 606 para registrar retenciones" };
    }
  }

  const source = resolvePaymentSource({
    paymentForm: p.payment_form,
    transferKind: text("transfer_kind") || null,
    bankAccountId: p.bank_account_id,
    cashBoxId: p.cash_box_id
  });
  if (!source.ok) return source;

  return {
    ok: true,
    data: {
      batchId: p.batch_id,
      paidAt: p.paid_at,
      paymentForm: p.payment_form,
      method: source.method,
      bankAccountId: source.bankAccountId,
      cashBoxId: source.cashBoxId,
      exchangeRate: p.exchange_rate,
      reference: p.reference,
      note: p.note,
      lines: p.lines.map((line) => ({
        payableId: line.payable_id,
        amount: line.amount,
        documentId: line.document_id,
        itbisRetained: line.itbis_retained,
        isrRetentionType: line.isr_retention_type,
        isrRetained: line.isr_retained
      }))
    }
  };
}

export type BatchRpcLine = {
  payment_id: string;
  payable_id: string;
  amount: number;
  document_id: string | null;
  payment_form: number | null;
  exchange_rate: number | null;
  itbis_retained: number;
  isr_retention_type: number | null;
  isr_retained: number;
};

/**
 * Arma las líneas del RPC. Una tasa de cambio es obligatoria en dólares (el asiento la usa) y con factura 606; con pesos
 * y factura 606 la tasa es 1, y un pago en pesos sin factura no lleva tasa.
 */
export function buildBatchRpcLines(
  input: SupplierBatchInput,
  currency: string,
  paymentIdFor: (payableId: string) => string
): { ok: true; lines: BatchRpcLine[] } | { ok: false; error: string } {
  if (currency === "USD" && !(input.exchangeRate > 0)) {
    return { ok: false, error: "Indica la tasa de cambio del pago en dólares: el asiento la usa" };
  }
  return {
    ok: true,
    lines: input.lines.map((line) => ({
      payment_id: paymentIdFor(line.payableId),
      payable_id: line.payableId,
      amount: line.amount,
      document_id: line.documentId,
      payment_form: line.documentId ? input.paymentForm : null,
      exchange_rate: currency === "USD" ? input.exchangeRate : line.documentId ? 1 : null,
      itbis_retained: line.itbisRetained,
      isr_retention_type: line.documentId ? line.isrRetentionType : null,
      isr_retained: line.isrRetained
    }))
  };
}

export interface BatchTotals {
  /** Dinero que sale de la cuenta o la caja. */
  paid: number;
  /** ITBIS e ISR retenidos: bajan la deuda pero no salen de la cuenta. */
  retained: number;
  /** Lo que se salda de las cuentas por pagar (pago más retenciones). */
  settled: number;
  count: number;
}

/** Totales del lote para mostrar antes de confirmar. */
export function batchTotals(lines: { amount: number; itbisRetained: number; isrRetained: number }[]): BatchTotals {
  let paid = 0;
  let retained = 0;
  for (const line of lines) {
    paid += Math.round(line.amount * 100);
    retained += Math.round(line.itbisRetained * 100) + Math.round(line.isrRetained * 100);
  }
  return { paid: paid / 100, retained: retained / 100, settled: (paid + retained) / 100, count: lines.length };
}

export interface SupplierPaymentView {
  id: string;
  payableId: string;
  /** Descripción de la cuenta por pagar que salda este pago. */
  payableLabel: string;
  date: string;
  amount: number;
  currency: string;
  method: string;
  reference: string | null;
  batchId: string | null;
}

export interface SupplierBatchView {
  id: string;
  date: string;
  currency: string;
  method: string;
  reference: string | null;
  /** Dinero que salió de la cuenta o la caja: la suma de los pagos activos del lote. */
  total: number | null;
  payments: SupplierPaymentView[];
}

export type SupplierPaymentHistoryEntry =
  | { type: "batch"; batch: SupplierBatchView }
  | { type: "single"; payment: SupplierPaymentView };

export function prepareSupplierPaymentHistory(
  history: readonly SupplierPaymentHistoryEntry[],
  isPartial: boolean,
  canPay: boolean
): { entries: SupplierPaymentHistoryEntry[]; canVoidBatches: boolean } {
  return {
    entries: history.filter((entry) => !isPartial || entry.type === "single"),
    canVoidBatches: canPay && !isPartial
  };
}

export function supplierPaymentHistoryIsPartial(
  totalPayables: number | null,
  loadedPayables: number,
  totalPayments: number | null,
  loadedPayments: number
): boolean {
  return totalPayables === null || totalPayables > loadedPayables || totalPayments === null || totalPayments > loadedPayments;
}

export function supplierBatchDocumentIds(
  payables: readonly { supplier_tax_document_id: string | null }[],
  recentDocumentIds: readonly string[]
): string[] {
  const recentIds = new Set(recentDocumentIds);
  return [...new Set(payables.flatMap(({ supplier_tax_document_id }) =>
    supplier_tax_document_id && !recentIds.has(supplier_tax_document_id) ? [supplier_tax_document_id] : []
  ))];
}

/**
 * Separa los pagos activos de un proveedor en pagos de varias facturas (agrupados por lote) y pagos sueltos.
 * Lo más reciente va primero, incluso al combinar los dos tipos.
 */
export function groupSupplierPayments(
  payments: readonly SupplierPaymentView[],
  isPartial = false
): { batches: SupplierBatchView[]; singles: SupplierPaymentView[]; history: SupplierPaymentHistoryEntry[] } {
  const byBatch = new Map<string, SupplierPaymentView[]>();
  const singles: SupplierPaymentView[] = [];
  for (const payment of payments) {
    if (!payment.batchId) {
      singles.push(payment);
      continue;
    }
    byBatch.set(payment.batchId, [...(byBatch.get(payment.batchId) ?? []), payment]);
  }
  const newestFirst = (a: { date: string; id: string }, b: { date: string; id: string }) =>
    b.date.localeCompare(a.date) || a.id.localeCompare(b.id);
  const batches = [...byBatch.entries()].map(([id, items]) => {
    const first = items[0]!;
    return {
      id,
      date: first.date,
      currency: first.currency,
      method: first.method,
      reference: first.reference,
      total: isPartial ? null : batchTotals(items.map((item) => ({ amount: item.amount, itbisRetained: 0, isrRetained: 0 }))).paid,
      payments: [...items].sort((a, b) => a.payableLabel.localeCompare(b.payableLabel, "es") || a.id.localeCompare(b.id))
    };
  });
  const sortedBatches = batches.sort(newestFirst);
  const sortedSingles = [...singles].sort(newestFirst);
  const history: SupplierPaymentHistoryEntry[] = [
    ...sortedBatches.map((batch) => ({ type: "batch" as const, batch })),
    ...sortedSingles.map((payment) => ({ type: "single" as const, payment }))
  ].sort((a, b) => newestFirst(a.type === "batch" ? a.batch : a.payment, b.type === "batch" ? b.batch : b.payment));
  return { batches: sortedBatches, singles: sortedSingles, history };
}
