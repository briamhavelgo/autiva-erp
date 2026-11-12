import { z } from "zod";

// Tipos pendientes de confirmar con negocio (tarjeta #35); se pueden ampliar con una migración.
export const AGREEMENT_TYPES = ["benefit", "review", "gift", "other"] as const;
export type AgreementType = (typeof AGREEMENT_TYPES)[number];
export const AGREEMENT_TYPE_LABELS: Record<AgreementType, string> = {
  benefit: "Beneficio",
  review: "Revisión",
  gift: "Regalo",
  other: "Otro compromiso"
};
export const AGREEMENT_STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente",
  fulfilled: "Cumplido",
  cancelled: "Cancelado"
};

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidCalendarDate(value: string): boolean {
  const match = DATE_RE.exec(value);
  if (!match) return false;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export const agreementFormSchema = z.object({
  agreement_type: z.enum(AGREEMENT_TYPES, { message: "Tipo de acuerdo inválido" }),
  description: z.string().trim().min(1, "Describe el acuerdo").max(2000, "La descripción no puede superar 2,000 caracteres"),
  conditions: z.string().trim().max(2000, "Las condiciones no pueden superar 2,000 caracteres"),
  assigned_to: z.string().uuid("Selecciona un responsable"),
  committed_date: z.string().refine(isValidCalendarDate, "Fecha comprometida inválida"),
  idempotency_key: z.string().uuid("Formulario inválido; recarga la página")
});

export const agreementUpdateSchema = agreementFormSchema.omit({ idempotency_key: true });

export const saleOrderIdSchema = z.string().uuid("Venta inválida");
export const agreementIdSchema = z.string().uuid("Acuerdo inválido");

export function isAgreementOverdue(status: string, committedDate: string, today: string): boolean {
  return status === "pending" && isValidCalendarDate(committedDate) && committedDate < today;
}

export function agreementsByOrder<T extends { sale_order_id: string }>(rows: readonly T[]): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const list = grouped.get(row.sale_order_id);
    if (list) list.push(row);
    else grouped.set(row.sale_order_id, [row]);
  }
  return grouped;
}
