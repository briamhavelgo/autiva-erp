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

export function isPastCommittedDateChange(date: string, originalDate: string | null, today: string): boolean {
  return date < today && date !== originalDate;
}

// Solo los beneficios y los regalos llevan monto, cantidad, kilometraje límite y vigencia (respuesta del negocio, A2).
export const BENEFIT_DETAIL_TYPES = ["benefit", "gift"] as const;
export function hasBenefitDetails(type: string): boolean {
  return (BENEFIT_DETAIL_TYPES as readonly string[]).includes(type);
}

/**
 * Tipos de acuerdo cuya hora es obligatoria. Hoy ninguno: la respuesta del negocio (26 nov) es «fecha obligatoria y
 * hora opcional; la hora puede ser obligatoria en la entrega y en la revisión programada», sin confirmar. Para
 * exigirla en un tipo basta agregarlo aquí (p. ej. ["review"]).
 */
export const AGREEMENT_TIME_REQUIRED_TYPES: readonly AgreementType[] = [];

export function isAgreementTimeRequired(type: string): boolean {
  return (AGREEMENT_TIME_REQUIRED_TYPES as readonly string[]).includes(type);
}

/** La base devuelve la hora como HH:MM:SS; en pantalla y en el formulario es HH:MM. */
export function normalizeCommittedTime(value: string | null | undefined): string | null {
  return value ? value.slice(0, 5) : null;
}

// Los navegadores envían los saltos de línea como CRLF; se guardan como LF para que exportaciones y plantillas no los arrastren.
export function normalizeNewlines(value: string): string {
  return value.replace(/\r\n?/g, "\n");
}

/**
 * Convierte lo que se escribe en un monto a un número con punto decimal ("" si no hay nada, "NaN" si es ambiguo).
 * La coma es separador de miles cuando agrupa de tres en tres (1,200 · 12,000 · 1,234,567) y decimal cuando le siguen
 * uno o dos dígitos (1200,50). Con punto y coma juntos manda el último: 1,200.50 y 1.200,50 son 1200.50.
 */
export function normalizeLocaleNumber(raw: string): string {
  const text = raw.trim().replace(/\s+/g, "");
  if (!text) return "";
  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    return lastComma > lastDot ? text.replace(/\./g, "").replace(",", ".") : text.replace(/,/g, "");
  }
  if (lastComma < 0) return text;
  if (/^\d{1,3}(,\d{3})+$/.test(text)) return text.replace(/,/g, "");
  if (/^\d+,\d{1,2}$/.test(text)) return text.replace(",", ".");
  return "NaN";
}

function optionalNumberField(message: string, options: { min: number; max: number; integer?: boolean }) {
  return z.string().default("").transform((raw, ctx) => {
    const value = normalizeLocaleNumber(raw);
    if (!value) return null;
    const number = Number(value);
    if (!Number.isFinite(number) || number < options.min || number > options.max || (options.integer && !Number.isInteger(number))) {
      ctx.addIssue({ code: "custom", message });
      return z.NEVER;
    }
    return options.integer ? number : Math.round(number * 100) / 100;
  });
}

const optionalDateField = z.string().default("").transform((raw, ctx) => {
  const value = raw.trim();
  if (!value) return null;
  if (!isValidCalendarDate(value)) {
    ctx.addIssue({ code: "custom", message: "Vigencia inválida" });
    return z.NEVER;
  }
  return value;
});

const optionalTimeField = z.string().default("").transform((raw, ctx) => {
  const value = raw.trim();
  if (!value) return null;
  if (!/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)) {
    ctx.addIssue({ code: "custom", message: "Hora comprometida inválida" });
    return z.NEVER;
  }
  return value.slice(0, 5);
});

const agreementFields = {
  agreement_type: z.enum(AGREEMENT_TYPES, { message: "Tipo de acuerdo inválido" }),
  description: z.string().transform(normalizeNewlines).pipe(z.string().trim().min(1, "Describe el acuerdo").max(2000, "La descripción no puede superar 2,000 caracteres")),
  conditions: z.string().transform(normalizeNewlines).pipe(z.string().trim().max(2000, "Las condiciones no pueden superar 2,000 caracteres")),
  assigned_to: z.string().uuid("Selecciona un responsable"),
  committed_date: z.string().refine(isValidCalendarDate, "Fecha comprometida inválida"),
  committed_time: optionalTimeField,
  benefit_amount: optionalNumberField("El monto debe ser un número de 0 en adelante", { min: 0, max: 999_999_999 }),
  benefit_quantity: optionalNumberField("La cantidad debe ser un entero de 1 a 10,000", { min: 1, max: 10_000, integer: true }),
  benefit_km_limit: optionalNumberField("El kilometraje límite debe ser un entero de 1 en adelante", { min: 1, max: 10_000_000, integer: true }),
  valid_until: optionalDateField
};

function withBenefitRules<T extends z.ZodType<{ agreement_type: string; committed_date: string; committed_time: string | null; benefit_amount: number | null; benefit_quantity: number | null; benefit_km_limit: number | null; valid_until: string | null }>>(schema: T) {
  return schema
    .refine(
      (value) => hasBenefitDetails(value.agreement_type) || (value.benefit_amount === null && value.benefit_quantity === null && value.benefit_km_limit === null && value.valid_until === null),
      { message: "El monto, la cantidad, el kilometraje y la vigencia solo aplican a beneficios y regalos", path: ["benefit_amount"] }
    )
    .refine((value) => value.committed_time !== null || !isAgreementTimeRequired(value.agreement_type), {
      message: "Indica la hora del compromiso para este tipo de acuerdo",
      path: ["committed_time"]
    })
    .refine((value) => !value.valid_until || value.valid_until >= value.committed_date, {
      message: "La vigencia no puede ser anterior a la fecha comprometida",
      path: ["valid_until"]
    });
}

export const agreementFormSchema = withBenefitRules(
  z.object({ ...agreementFields, idempotency_key: z.string().uuid("Formulario inválido; recarga la página") })
);

export const agreementUpdateSchema = withBenefitRules(
  z.object({ ...agreementFields, reschedule_reason: z.string().transform(normalizeNewlines).pipe(z.string().trim().max(1000, "El motivo no puede superar 1,000 caracteres")).optional() })
);

// ---------------------------------------------------------------------------------------------
// Aviso de acuerdo repetido (respuesta del negocio, A9): se avisa, no se bloquea.
// ---------------------------------------------------------------------------------------------
export function normalizeAgreementText(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

export function findSimilarAgreement<T extends { agreement_type: string; description: string; status: string }>(
  candidate: { agreement_type: string; description: string },
  existing: readonly T[]
): T | undefined {
  const wanted = normalizeAgreementText(candidate.description);
  if (!wanted) return undefined;
  return existing.find((agreement) => {
    if (agreement.status === "cancelled" || agreement.agreement_type !== candidate.agreement_type) return false;
    const other = normalizeAgreementText(agreement.description);
    if (other === wanted) return true;
    const [shorter, longer] = other.length <= wanted.length ? [other, wanted] : [wanted, other];
    return shorter.length >= 12 && longer.includes(shorter);
  });
}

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

// ---------------------------------------------------------------------------------------------
// Seguimiento y evidencia (tarjeta #36). Estados y permisos de cierre: propuesta pendiente de negocio.
// ---------------------------------------------------------------------------------------------
export const REOPEN_ROLES = ["owner", "admin", "manager"] as const;

export function canReopenAgreement(role: string | null | undefined): boolean {
  return Boolean(role && (REOPEN_ROLES as readonly string[]).includes(role));
}

// Cancelar, reabrir y autorizar el cierre con pasos pendientes son de la gerencia (respuestas B2, B3 y B4).
export const canCancelAgreement = canReopenAgreement;
export const isAgreementManager = canReopenAgreement;

// Solo el responsable, quien registró el acuerdo y la gerencia lo gestionan (respuesta A5); la base lo impone también.
export function canManageAgreement(
  role: string | null | undefined,
  userId: string | null | undefined,
  agreement: { assigned_to: string | null; created_by: string | null }
): boolean {
  if (isAgreementManager(role)) return true;
  return Boolean(userId && (agreement.assigned_to === userId || agreement.created_by === userId));
}

export const EVENT_LABELS: Record<string, string> = {
  created: "Acuerdo registrado",
  step_added: "Paso agregado",
  step_done: "Paso completado",
  step_reopened: "Paso reabierto",
  evidence_added: "Evidencia adjuntada",
  fulfilled: "Acuerdo cumplido",
  cancelled: "Acuerdo cancelado",
  reopened: "Acuerdo reabierto",
  rescheduled: "Acuerdo reprogramado",
  edited: "Acuerdo editado"
};

/** Fecha de calendario (sin hora) en formato legible, sin desfase de zona horaria. */
export function formatCalendarDate(value: string): string {
  if (!isValidCalendarDate(value)) return value;
  return new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
}

/** Fecha anterior y nueva de una reprogramación, tal como las guarda el historial en `meta`. */
export function agreementRescheduleChange(meta: unknown): { from: string; to: string } | null {
  if (!meta || typeof meta !== "object") return null;
  const { from, to } = meta as { from?: unknown; to?: unknown };
  if (typeof from !== "string" || typeof to !== "string") return null;
  if (!isValidCalendarDate(from) || !isValidCalendarDate(to)) return null;
  return { from, to };
}

export function agreementEditChanges(meta: unknown): { field: "agreement_type" | "description" | "conditions" | "assigned_to" | "committed_time"; from: string | null; to: string | null }[] {
  if (!meta || typeof meta !== "object") return [];
  const value = meta as { changed_fields?: unknown; changes?: unknown };
  const changedFields = value.changed_fields;
  if (!Array.isArray(changedFields) || !value.changes || typeof value.changes !== "object") return [];
  const changes = value.changes as Record<string, unknown>;
  const fields = ["agreement_type", "description", "conditions", "assigned_to", "committed_time"] as const;
  return fields.flatMap((field) => {
    if (!changedFields.includes(field)) return [];
    const change = changes[field];
    if (!change || typeof change !== "object") return [];
    const { from, to } = change as { from?: unknown; to?: unknown };
    if ((from !== null && typeof from !== "string") || (to !== null && typeof to !== "string")) return [];
    return [{ field, from, to }];
  });
}

export const stepTitleSchema = z.string().trim().min(1, "Describe el paso").max(300, "El paso no puede superar 300 caracteres");
const reasonSchema = z.string().transform(normalizeNewlines).pipe(z.string().trim().max(1000, "El motivo no puede superar 1,000 caracteres"));

export const fulfilSchema = z.object({
  fulfilled_on: z.string().refine(isValidCalendarDate, "Indica la fecha real de cumplimiento"),
  reason: reasonSchema
});
export const cancelSchema = z.object({ reason: reasonSchema.pipe(z.string().min(1, "Indica el motivo de la cancelación")) });
export const reopenSchema = z.object({ reason: reasonSchema.pipe(z.string().min(1, "Indica el motivo de la reapertura")) });

export function stepProgress(steps: readonly { status: string }[]): { done: number; total: number; pending: number } {
  const done = steps.filter(({ status }) => status === "done").length;
  return { done, total: steps.length, pending: steps.length - done };
}
