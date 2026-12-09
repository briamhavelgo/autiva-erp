import { toCsv } from "@/lib/csv";

export type BankDocumentKind = "check" | "transfer";
export type BankDocumentStatus = "issued" | "delivered" | "reconciled" | "voided";

export const BANK_DOCUMENT_KIND_LABELS: Record<BankDocumentKind, string> = {
  check: "Cheque",
  transfer: "Transferencia"
};

export const BANK_DOCUMENT_STATUS_LABELS: Record<BankDocumentStatus, string> = {
  issued: "Emitido",
  delivered: "Entregado",
  reconciled: "Conciliado",
  voided: "Anulado"
};

/**
 * Estado de un cheque o transferencia. «Anulado» manda sobre todo; después «Conciliado» (hay una línea
 * del extracto emparejada) y por último «Entregado» (solo cheques). El estado no se guarda: se deduce.
 */
export function bankDocumentStatus(doc: {
  kind: BankDocumentKind;
  recordStatus: string;
  deliveredAt: string | null;
  reconciled: boolean;
}): BankDocumentStatus {
  if (doc.recordStatus === "voided") return "voided";
  if (doc.reconciled) return "reconciled";
  if (doc.kind === "check" && doc.deliveredAt) return "delivered";
  return "issued";
}

/**
 * Siguiente número de cheque de una cuenta: el mayor número entero ya usado (aunque el cheque esté anulado)
 * más uno, con los mismos ceros a la izquierda. Los números no numéricos se ignoran.
 */
export function nextCheckNumber(usedNumbers: Array<string | null | undefined>): string {
  let max = -1;
  let width = 0;
  for (const raw of usedNumbers) {
    const value = (raw ?? "").trim();
    if (!/^\d{1,15}$/.test(value)) continue;
    const parsed = Number(value);
    if (parsed > max) {
      max = parsed;
      width = value.length;
    } else if (parsed === max) {
      width = Math.max(width, value.length);
    }
  }
  if (max < 0) return "";
  return String(max + 1).padStart(width, "0");
}

export interface BankDocumentExportRow {
  date: string;
  kind: BankDocumentKind;
  bankAccount: string;
  number: string | null;
  reference: string | null;
  beneficiary: string | null;
  beneficiaryBank: string | null;
  beneficiaryAccount: string | null;
  concept: string | null;
  amount: number;
  currency: string;
  status: BankDocumentStatus;
}

const EXPORT_HEADER = [
  "Fecha", "Tipo", "Cuenta bancaria", "Número", "Referencia", "Beneficiario",
  "Banco del beneficiario", "Cuenta del beneficiario", "Concepto", "Monto", "Moneda", "Estado"
];

/** CSV con BOM para que Excel respete las tildes; mismo escape (y defensa contra fórmulas) que las demás exportaciones. */
export function toBankDocumentsCsv(rows: readonly BankDocumentExportRow[]): string {
  const body = toCsv(EXPORT_HEADER, rows.map((row) => [
    row.date,
    BANK_DOCUMENT_KIND_LABELS[row.kind],
    row.bankAccount,
    row.number,
    row.reference,
    row.beneficiary,
    row.beneficiaryBank,
    row.beneficiaryAccount,
    row.concept,
    row.amount.toFixed(2),
    row.currency,
    BANK_DOCUMENT_STATUS_LABELS[row.status]
  ]));
  return String.fromCharCode(0xfeff) + body + String.fromCharCode(13, 10);
}
