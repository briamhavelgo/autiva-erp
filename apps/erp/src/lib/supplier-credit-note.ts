import { z } from "zod";
import type { BadgeVariant } from "@/lib/format";
import { advanceAvailable, advanceStatus, eligiblePayablesForAdvance, proposedApplicationAmount, type AdvanceTarget } from "@/lib/supplier-advance";

// Notas de crédito y de débito de proveedor: clasificación por NCF, estado del crédito y lectura del formulario de
// aplicación. Las reglas de fondo (proveedor, moneda, saldos, fecha) las imponen la clasificación al insertar el
// documento y `apply_supplier_credit_note`.

export type SupplierDocumentKind = "invoice" | "credit_note" | "debit_note";
export type CreditNoteStatus = "new" | "partial" | "applied" | "voided";

export const DOCUMENT_KIND_LABELS: Record<SupplierDocumentKind, string> = {
  invoice: "Factura",
  credit_note: "Nota de crédito",
  debit_note: "Nota de débito"
};

export const DOCUMENT_KIND_VARIANTS: Record<SupplierDocumentKind, BadgeVariant> = {
  invoice: "outline",
  credit_note: "info",
  debit_note: "default"
};

export const CREDIT_NOTE_STATUS_LABELS: Record<CreditNoteStatus, string> = {
  new: "Sin aplicar",
  partial: "Parcialmente aplicada",
  applied: "Aplicada",
  voided: "Anulada"
};

export const CREDIT_NOTE_STATUS_VARIANTS: Record<CreditNoteStatus, BadgeVariant> = {
  new: "info",
  partial: "default",
  applied: "success",
  voided: "outline"
};

/** Misma clasificación que hace la base al insertar el documento: B04/E34 crédito, B03/E33 débito, lo demás factura. */
export function supplierDocumentKind(ncf: string): SupplierDocumentKind {
  const prefix = ncf.trim().toUpperCase().slice(0, 3);
  if (prefix === "B04" || prefix === "E34") return "credit_note";
  if (prefix === "B03" || prefix === "E33") return "debit_note";
  return "invoice";
}

/** Valor de la nota: igual que el total de una factura (bienes, servicios, ITBIS, ISC, otros impuestos y propina). */
export function supplierDocumentTotal(document: {
  amount_goods: number | string;
  amount_services: number | string;
  itbis_facturado: number | string;
  isc: number | string;
  other_taxes: number | string;
  legal_tip: number | string;
}): number {
  const cents = (value: number | string) => Math.round(Number(value) * 100);
  return (cents(document.amount_goods) + cents(document.amount_services) + cents(document.itbis_facturado)
    + cents(document.isc) + cents(document.other_taxes) + cents(document.legal_tip)) / 100;
}

/** Estado de la nota de crédito según lo aplicado: se calcula, no se guarda. */
export function creditNoteStatus(input: { amount: number; applied: number; recordStatus: string }): CreditNoteStatus {
  return advanceStatus(input);
}

/** Lo que todavía se puede aplicar de la nota de crédito. */
export function creditNoteAvailable(amount: number, applied: number): number {
  return advanceAvailable(amount, applied);
}

/** Cuentas por pagar a las que se puede aplicar una nota: abiertas, del mismo proveedor y de la misma moneda. */
export function eligiblePayablesForCreditNote<T extends AdvanceTarget>(note: { supplier_id: string; currency: string }, payables: readonly T[]): T[] {
  return eligiblePayablesForAdvance(note, payables);
}

export { proposedApplicationAmount };

function validDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const maxMoney = 999_999_999_999.99;
const applicationSchema = z.object({
  payment_id: z.string().uuid("Aplicación inválida"),
  credit_note_id: z.string().uuid("Nota de crédito inválida"),
  payable_id: z.string().uuid("Elige la cuenta por pagar"),
  applied_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha de aplicación no es válida"),
  amount: z.number().finite().positive("El monto a aplicar debe ser mayor que cero")
    .max(maxMoney, "El monto debe tener hasta dos decimales y estar dentro del rango permitido")
    .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, "El monto debe tener hasta dos decimales y estar dentro del rango permitido"),
  note: z.string().trim().max(500).nullable()
});

export interface CreditNoteApplicationInput {
  paymentId: string;
  creditNoteId: string;
  payableId: string;
  appliedOn: string;
  amount: number;
  note: string | null;
}

export type CreditNoteApplicationParse = { ok: true; data: CreditNoteApplicationInput } | { ok: false; error: string };

export function parseCreditNoteApplication(raw: Record<string, string>): CreditNoteApplicationParse {
  const text = (name: string) => (raw[name] ?? "").trim();
  const parsed = applicationSchema.safeParse({
    payment_id: text("payment_id"),
    credit_note_id: text("credit_note_id"),
    payable_id: text("payable_id"),
    applied_on: text("applied_on"),
    amount: text("amount") === "" ? 0 : Number(text("amount")),
    note: text("note") || null
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos de la aplicación inválidos" };
  if (!validDate(parsed.data.applied_on)) return { ok: false, error: "La fecha de aplicación no es válida" };
  return {
    ok: true,
    data: {
      paymentId: parsed.data.payment_id,
      creditNoteId: parsed.data.credit_note_id,
      payableId: parsed.data.payable_id,
      appliedOn: parsed.data.applied_on,
      amount: parsed.data.amount,
      note: parsed.data.note
    }
  };
}

/** Reglas del comprobante antes de insertarlo; la base las vuelve a imponer. Devuelve el mensaje o null. */
export function supplierNoteFormError(input: {
  ncf: string;
  modifiedNcf: string;
  supplierId: string | null;
  purchaseOrderId: string | null;
}): string | null {
  const kind = supplierDocumentKind(input.ncf);
  if (kind === "invoice") return null;
  const label = DOCUMENT_KIND_LABELS[kind].toLowerCase();
  if (!input.modifiedNcf) return `La ${label} requiere el NCF de la factura que modifica`;
  if (input.modifiedNcf === input.ncf) return "El NCF modificado no puede ser el mismo de la nota";
  if (kind === "credit_note" && !input.supplierId) return "La nota de crédito requiere un proveedor registrado: elige o crea el proveedor";
  if (kind === "credit_note" && input.purchaseOrderId) return "La nota de crédito no se vincula a una orden de compra";
  return null;
}

/** Mensajes de la base que el usuario necesita leer en español. */
export function creditNoteErrorMessage(error: { code?: string | null; message?: string | null } | null | undefined, fallback = "No se pudo completar la operación"): string {
  const message = error?.message ?? "";
  if (/credit note is not active/i.test(message)) return "La nota de crédito no está activa";
  if (/Payable is not open/i.test(message)) return "La cuenta por pagar no está disponible";
  if (/idempotency key/i.test(message)) return "Esta operación ya se registró con otros datos; recarga la página e inténtalo de nuevo.";
  if (/Only the server finance flow/i.test(message)) return "La operación no pudo validarse desde el flujo financiero autorizado.";
  if (/Invalid credit note application/i.test(message)) return "Revisa el monto, la fecha y la cuenta por pagar de la aplicación";
  return message || fallback;
}

/** Filtro «Tipo» de la lista de facturas de gasto: solo acepta los tres tipos conocidos. */
export function parseDocumentKindParam(value: string | string[] | undefined): SupplierDocumentKind | null {
  const first = (Array.isArray(value) ? value[0] : value) ?? "";
  return first === "invoice" || first === "credit_note" || first === "debit_note" ? first : null;
}
