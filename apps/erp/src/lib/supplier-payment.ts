import { z } from "zod";

// Pago de una factura de proveedor: de dónde sale el dinero (banco o caja), la referencia, las retenciones y la tasa.
// Las reglas de fondo (cuenta del dealer, activa, misma moneda, saldo de la caja) las impone `record_supplier_payable_payment`.

export type SupplierPaymentMethod = "cash" | "transfer" | "check" | "card" | "credit" | "barter" | "credit_note" | "mixed";

/** Formas de pago del 606 (columna «forma de pago»). */
export const PAYMENT_FORMS = [
  { value: 1, label: "01 · Efectivo" },
  { value: 2, label: "02 · Cheque, transferencia o depósito" },
  { value: 3, label: "03 · Tarjeta de crédito o débito" },
  { value: 4, label: "04 · Compra a crédito" },
  { value: 5, label: "05 · Permuta" },
  { value: 6, label: "06 · Nota de crédito" },
  { value: 7, label: "07 · Mixto" }
] as const;

/**
 * Tipos de retención de ISR del 606. Los nombres son los del instructivo del formato; el contador debe confirmarlos
 * antes de apoyarse en ellos (el sistema no calcula la retención, solo la registra).
 */
export const ISR_RETENTION_TYPES = [
  { value: 1, label: "01 · Alquileres" },
  { value: 2, label: "02 · Honorarios por servicios" },
  { value: 3, label: "03 · Otras rentas" },
  { value: 4, label: "04 · Otras rentas (rentas presuntas)" },
  { value: 5, label: "05 · Intereses pagados a personas jurídicas residentes" },
  { value: 6, label: "06 · Intereses pagados a personas físicas residentes" },
  { value: 7, label: "07 · Retención por proveedores del Estado" },
  { value: 8, label: "08 · Juegos telefónicos" },
  { value: 9, label: "09 · Otra retención" }
] as const;

export function isrRetentionLabel(type: number | null | undefined): string {
  return ISR_RETENTION_TYPES.find((item) => item.value === type)?.label ?? "-";
}

/** Subtipos de la forma 02: cheque o transferencia (el depósito entra como transferencia). */
export const BANK_TRANSFER_KINDS = [
  { value: "transfer", label: "Transferencia o depósito" },
  { value: "check", label: "Cheque" }
] as const;

/** Cómo se paga una factura de contado al registrarla: cada medio y su forma de pago del 606. */
export const QUICK_PAYMENT_METHODS = [
  { value: "transfer", label: "Transferencia o depósito", form: 2 },
  { value: "check", label: "Cheque", form: 2 },
  { value: "card", label: "Tarjeta", form: 3 },
  { value: "cash", label: "Efectivo (caja)", form: 1 }
] as const;

export type PaymentSourceResult =
  | { ok: true; method: SupplierPaymentMethod; bankAccountId: string | null; cashBoxId: string | null }
  | { ok: false; error: string };

/**
 * Convierte la forma de pago del 606 y la cuenta elegida en el método del pago y su origen. El efectivo sale de una caja;
 * cheque, transferencia y tarjeta, de una cuenta bancaria; el crédito, la permuta, la nota de crédito y el pago mixto no
 * mueven dinero de una cuenta.
 */
export function resolvePaymentSource(input: {
  paymentForm: number;
  transferKind: string | null;
  bankAccountId: string | null;
  cashBoxId: string | null;
}): PaymentSourceResult {
  switch (input.paymentForm) {
    case 1:
      if (!input.cashBoxId) return { ok: false, error: "Selecciona la caja de donde sale el efectivo" };
      return { ok: true, method: "cash", bankAccountId: null, cashBoxId: input.cashBoxId };
    case 2: {
      if (!input.bankAccountId) return { ok: false, error: "Selecciona la cuenta bancaria de donde sale el pago" };
      const method = input.transferKind === "check" ? "check" : "transfer";
      return { ok: true, method, bankAccountId: input.bankAccountId, cashBoxId: null };
    }
    case 3:
      if (!input.bankAccountId) return { ok: false, error: "Selecciona la cuenta bancaria de la tarjeta" };
      return { ok: true, method: "card", bankAccountId: input.bankAccountId, cashBoxId: null };
    case 4:
      return { ok: true, method: "credit", bankAccountId: null, cashBoxId: null };
    case 5:
      return { ok: true, method: "barter", bankAccountId: null, cashBoxId: null };
    case 6:
      return { ok: true, method: "credit_note", bankAccountId: null, cashBoxId: null };
    case 7:
      return { ok: true, method: "mixed", bankAccountId: null, cashBoxId: null };
    default:
      return { ok: false, error: "Elige la forma de pago" };
  }
}

/**
 * Facturas 606 que se pueden asociar al pago de una cuenta por pagar. Una factura solo se paga desde su propia cuenta por
 * pagar (`record_supplier_payable_payment` lo exige): una cuenta enlazada ofrece únicamente su factura, y una cuenta
 * manual ofrece las facturas del proveedor y la moneda que no tienen cuenta propia. La base es la que decide.
 */
export function documentsForPayable<T extends { id: string; supplier_id: string | null; currency: string }>(
  documents: readonly T[],
  payable: { supplier_id: string | null; currency: string; supplier_tax_document_id: string | null },
  documentIdsWithOwnPayable: ReadonlySet<string>
): T[] {
  if (payable.supplier_tax_document_id) return documents.filter((document) => document.id === payable.supplier_tax_document_id);
  if (payable.supplier_id === null) return [];
  return documents.filter(
    (document) => document.supplier_id === payable.supplier_id && document.currency === payable.currency && !documentIdsWithOwnPayable.has(document.id)
  );
}

const schema = z.object({
  payment_id: z.string().uuid(),
  payable_id: z.string().uuid(),
  document_id: z.string().uuid().nullable(),
  cash_box_id: z.string().uuid().nullable(),
  bank_account_id: z.string().uuid().nullable(),
  paid_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha de pago no es válida"),
  amount: z.number().finite().positive("El monto pagado debe ser mayor que cero"),
  payment_form: z.number().int().min(1, "Elige la forma de pago").max(7, "Elige la forma de pago"),
  exchange_rate: z.number().finite().nonnegative(),
  itbis_retained: z.number().finite().nonnegative(),
  isr_retention_type: z.number().int().min(1).max(9).nullable(),
  isr_retained: z.number().finite().nonnegative(),
  reference: z.string().trim().max(80, "La referencia no puede superar 80 caracteres").nullable(),
  note: z.string().trim().max(500).nullable()
});

export interface SupplierPaymentInput {
  paymentId: string;
  payableId: string;
  documentId: string | null;
  paidAt: string;
  amount: number;
  paymentForm: number;
  method: SupplierPaymentMethod;
  bankAccountId: string | null;
  cashBoxId: string | null;
  exchangeRate: number;
  itbisRetained: number;
  isrRetentionType: number | null;
  isrRetained: number;
  reference: string | null;
  note: string | null;
}

export type SupplierPaymentParse = { ok: true; data: SupplierPaymentInput } | { ok: false; error: string };

function validDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Valida el formulario de pago de una cuenta por pagar. `payableCurrency` decide si la tasa es obligatoria. */
export function parseSupplierPayment(raw: Record<string, string>, payableCurrency: string): SupplierPaymentParse {
  const text = (name: string) => (raw[name] ?? "").trim();
  const number = (name: string) => (text(name) === "" ? 0 : Number(text(name)));
  const rawDocument = text("document_id");

  const parsed = schema.safeParse({
    payment_id: text("payment_id"),
    payable_id: text("payable_id"),
    document_id: !rawDocument || rawDocument === "__none" ? null : rawDocument,
    cash_box_id: text("cash_box_id") || null,
    bank_account_id: text("bank_account_id") || null,
    paid_at: text("paid_at"),
    amount: number("amount"),
    payment_form: Number(text("payment_form")),
    exchange_rate: number("exchange_rate"),
    itbis_retained: number("itbis_retained"),
    isr_retention_type: text("isr_retention_type") ? Number(text("isr_retention_type")) : null,
    isr_retained: number("isr_retained"),
    reference: text("reference") || null,
    note: text("note") || null
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos de pago inválidos" };
  const p = parsed.data;

  if (!validDate(p.paid_at)) return { ok: false, error: "La fecha de pago no es válida" };
  if (p.isr_retained > 0 && p.isr_retention_type === null) return { ok: false, error: "Selecciona el tipo de retención de ISR" };
  if (p.document_id && p.exchange_rate <= 0) return { ok: false, error: "Indica una tasa de cambio válida para el documento 606" };
  if (!p.document_id && payableCurrency === "USD" && p.exchange_rate <= 0) {
    return { ok: false, error: "Indica la tasa de cambio del pago en dólares: el asiento la usa" };
  }
  if (!p.document_id && (p.itbis_retained > 0 || p.isr_retained > 0)) return { ok: false, error: "Vincula una factura 606 para registrar retenciones" };

  const source = resolvePaymentSource({
    paymentForm: p.payment_form,
    transferKind: text("transfer_kind") || null,
    bankAccountId: p.bank_account_id,
    cashBoxId: p.cash_box_id
  });
  if (!source.ok) return source;
  // El número identifica el cheque en la cuenta (es único por cuenta y alimenta la conciliación): sin él no se registra.
  if (source.method === "check" && !p.reference) return { ok: false, error: CHECK_NUMBER_REQUIRED_MESSAGE };

  return {
    ok: true,
    data: {
      paymentId: p.payment_id,
      payableId: p.payable_id,
      documentId: p.document_id,
      paidAt: p.paid_at,
      amount: p.amount,
      paymentForm: p.payment_form,
      method: source.method,
      bankAccountId: source.bankAccountId,
      cashBoxId: source.cashBoxId,
      exchangeRate: p.exchange_rate,
      itbisRetained: p.itbis_retained,
      isrRetentionType: p.isr_retention_type,
      isrRetained: p.isr_retained,
      reference: p.reference,
      note: p.note
    }
  };
}

export const CHECK_NUMBER_REQUIRED_MESSAGE = "Indica el número del cheque";

/** El número de cheque es único por cuenta bancaria y un cheque anulado conserva el suyo. */
export function duplicateCheckMessage(number?: string | null): string {
  const label = number?.trim() ? `El cheque N.º ${number.trim()}` : "Ese número de cheque";
  return `${label} ya existe en esta cuenta bancaria (un cheque anulado conserva su número). Usa otro número.`;
}

/** Mensajes de la base que el usuario necesita leer en español. */
export function supplierPaymentErrorMessage(
  error: { code?: string | null; message?: string | null } | null | undefined,
  context?: { checkNumber?: string | null }
): string {
  if (!error) return "No se pudo registrar el pago";
  const message = error.message ?? "";
  if (/transactions_bank_check_number_unique/i.test(message)) return duplicateCheckMessage(context?.checkNumber);
  if (/does not have enough balance/i.test(message)) return "La caja no tiene saldo suficiente para este pago";
  if (/cash box is not open/i.test(message)) return "La caja no está abierta";
  if (/cash box currency/i.test(message)) return "La moneda de la caja no coincide con la de la cuenta por pagar";
  if (/bank account currency/i.test(message)) return "La moneda de la cuenta bancaria no coincide con la de la cuenta por pagar";
  if (/bank account is not active/i.test(message)) return "La cuenta bancaria no está activa";
  if (/bank account does not belong/i.test(message)) return "La cuenta bancaria no pertenece a este concesionario";
  if (/exceeds the remaining payable balance/i.test(message)) return "El pago (más las retenciones) supera el saldo pendiente de la cuenta por pagar";
  if (/Payable is not open/i.test(message)) return "La cuenta por pagar no está disponible";
  if (/must be paid from its own payable/i.test(message)) return "Esa factura tiene su propia cuenta por pagar: págala desde allí, no desde otra cuenta";
  if (/belongs to a different supplier invoice/i.test(message)) return "Esta cuenta por pagar es de otra factura: no se puede pagar contra una factura distinta";
  if (/exceeds the supplier invoice total/i.test(message)) return "El pago (más las retenciones) supera lo que queda por pagar de la factura 606";
  if (/belongs to a payment batch/i.test(message)) return "Este pago pertenece a un pago de varias facturas: anula el lote completo desde el historial de pagos";
  if (/same supplier/i.test(message)) return "Todas las facturas de un pago deben ser del mismo proveedor";
  if (/same currency/i.test(message)) return "Todas las facturas de un pago deben estar en la misma moneda";
  if (/cannot repeat a payment or a payable/i.test(message)) return "Una factura no puede repetirse dentro del mismo pago";
  if (/between 1 and 30 invoices/i.test(message)) return "Un pago agrupa de 1 a 30 facturas";
  if (/Batch idempotency key|payment of this batch already exists/i.test(message)) return "Este pago ya se registró con datos distintos. Cierra el diálogo y vuelve a intentarlo";
  if (/Payment batch is not active/i.test(message)) return "El pago ya estaba anulado o no existe";
  if (/Indica la tasa/i.test(message)) return message;
  return message || "No se pudo registrar el pago";
}
