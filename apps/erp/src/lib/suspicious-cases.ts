// Registro de operaciones sospechosas (ROS). Lógica pura: las consultas viven en `suspicious-cases-data.ts`.
//
// Base normativa: Norma General DGII 02-2018.
// - Art. 13 e: el oficial de cumplimiento elabora los ROS y los remite a la UAF.
// - Art. 36: el ROS se remite a la UAF dentro de 5 días hábiles después de realizada o intentada la operación.
// - Art. 38: señales de alerta «explicativas y no limitativas».
// - Art. 40: cliente en el listado de terroristas del Consejo de Seguridad de la ONU: se notifica al Ministerio Público y
//   se presenta un ROS a la UAF.
// - Art. 39: no se puede revelar al cliente ni a terceros que se examina una operación por sospecha.
// - Art. 30: reporte estadístico a la DGII en los 15 días hábiles del mes siguiente, solo si hubo ROS en el mes.

import { addBusinessDays, businessDaysUntil, nthBusinessDayOfMonth } from "./business-days";
import { isValidDateOnly } from "./kyc";

/** Días hábiles para remitir el ROS a la UAF desde la operación (art. 36). */
export const ROS_BUSINESS_DAYS = 5;
/** Días hábiles del mes siguiente para el reporte estadístico a la DGII (art. 30). */
export const STATS_REPORT_BUSINESS_DAYS = 15;
/** Cuántos días hábiles antes del plazo se considera «por vencer». */
export const ROS_SOON_BUSINESS_DAYS = 2;

export interface SuspicionSignal {
  key: string;
  label: string;
  norm: string;
}

/** Señales de alerta del art. 38 de la Norma, más el listado de la ONU (art. 40) y una abierta, porque la lista no es limitativa. */
export const SUSPICION_SIGNALS: readonly SuspicionSignal[] = [
  { key: "profile_mismatch", label: "Transacción que no guarda relación con el perfil económico del cliente", norm: "art. 38 a" },
  { key: "evades_information", label: "El cliente trata de evitar o evadir los requisitos de información", norm: "art. 38 b" },
  { key: "incomplete_information", label: "Información insuficiente o falsa del cliente", norm: "art. 38 c" },
  { key: "third_party_unaware", label: "Operación a nombre de terceros que la desconocen", norm: "art. 38 d" },
  { key: "high_risk_organizations", label: "Organizaciones sin fines de lucro, cooperativas, fundaciones u ONG de perfil bajo con muchos recursos", norm: "art. 38 e" },
  { key: "mass_vehicle_purchases", label: "Compras masivas de vehículos, juntas o en 1 o 2 meses, sin relación con su actividad", norm: "art. 38 f" },
  { key: "below_market_sale", label: "Cambio o venta de sus vehículos por valores muy inferiores a los del mercado", norm: "art. 38 g" },
  { key: "full_cash_prepayment", label: "Pago total anticipado y en efectivo de una compra en cuotas", norm: "art. 38 h" },
  { key: "negative_public_info", label: "Información pública negativa vinculada al lavado de activos o sus delitos precedentes", norm: "art. 38 i" },
  { key: "un_listed", label: "Cliente en el listado de terroristas del Consejo de Seguridad de la ONU (también se notifica al Ministerio Público)", norm: "art. 40" },
  { key: "other", label: "Otra situación insólita, compleja o extraordinaria", norm: "art. 38, párrafo" }
];

/** Señal de un cliente designado como terrorista en los listados de la ONU (art. 40). */
export const UN_LISTED_SIGNAL = "un_listed";

/** ¿El caso incluye un cliente del listado de la ONU, y por tanto hay que notificar al Ministerio Público? */
export function needsProsecutorNotice(signals: readonly string[]): boolean {
  return signals.includes(UN_LISTED_SIGNAL);
}

const SIGNAL_KEYS = new Set(SUSPICION_SIGNALS.map((signal) => signal.key));
const SIGNAL_LABELS = new Map(SUSPICION_SIGNALS.map((signal) => [signal.key, signal.label]));

export function signalLabel(key: string): string {
  return SIGNAL_LABELS.get(key) ?? key;
}

export type CaseStatus = "open" | "reported" | "dismissed";

export const CASE_STATUS_LABELS: Record<CaseStatus, string> = {
  open: "Por decidir",
  reported: "Reportado a la UAF",
  dismissed: "No se reporta"
};

export interface SuspiciousCase {
  id: string;
  customerId: string;
  customerName: string;
  saleOrderId: string | null;
  orderNo: string | null;
  branchName: string | null;
  signals: string[];
  description: string;
  operationOn: string;
  attempted: boolean;
  amount: number | null;
  currency: string | null;
  status: CaseStatus;
  analysis: string | null;
  decidedAt: string | null;
  reportedOn: string | null;
  reference: string | null;
  /** Fecha en que el oficial notificó al Ministerio Público (art. 40); solo aplica con la señal del listado de la ONU. */
  prosecutorNotifiedOn: string | null;
  prosecutorReference: string | null;
  createdAt: string;
}

/** Falta notificar al Ministerio Público: el caso es del listado de la ONU, sigue vigente y no hay constancia. */
export function prosecutorNoticePending(item: Pick<SuspiciousCase, "signals" | "status" | "prosecutorNotifiedOn">): boolean {
  return needsProsecutorNotice(item.signals) && item.status !== "dismissed" && !item.prosecutorNotifiedOn;
}

/** Fecha límite para remitir el ROS a la UAF: 5 días hábiles después de la operación realizada o intentada (art. 36). */
export function rosDeadline(operationOn: string, holidays: ReadonlySet<string> = new Set()): string {
  return addBusinessDays(operationOn, ROS_BUSINESS_DAYS, holidays);
}

export type DeadlineState = "overdue" | "today" | "soon" | "ok";

export interface DeadlineStatus {
  deadline: string;
  /** Días hábiles que faltan (0 = vence hoy; negativo = días hábiles de atraso). */
  daysLeft: number;
  state: DeadlineState;
}

export function deadlineStatus(operationOn: string, today: string, holidays: ReadonlySet<string> = new Set()): DeadlineStatus {
  const deadline = rosDeadline(operationOn, holidays);
  const daysLeft = businessDaysUntil(today, deadline, holidays);
  const state: DeadlineState = daysLeft < 0 ? "overdue" : daysLeft === 0 ? "today" : daysLeft <= ROS_SOON_BUSINESS_DAYS ? "soon" : "ok";
  return { deadline, daysLeft, state };
}

/** Los casos abiertos, primero los que vencen antes. */
export function sortOpenCases<T extends Pick<SuspiciousCase, "operationOn" | "createdAt">>(cases: readonly T[]): T[] {
  return [...cases].sort((a, b) => a.operationOn.localeCompare(b.operationOn) || a.createdAt.localeCompare(b.createdAt));
}

// ------------------------------------------------------------------ entrada de datos

export interface SuspicionFields {
  operationOn: string | null;
  attempted: boolean;
  amount: string | null;
  currency: string | null;
  signals: readonly string[];
  description: string | null;
}

export interface SuspicionInput {
  operationOn: string;
  attempted: boolean;
  amount: number | null;
  currency: "DOP" | "USD" | null;
  signals: string[];
  description: string;
}

/** Valida lo que anota quien detecta una operación inusual. */
export function parseSuspicionInput(fields: SuspicionFields, today: string): { value: SuspicionInput } | { error: string } {
  const operationOn = fields.operationOn?.trim() ?? "";
  if (!operationOn) return { error: "Indica la fecha de la operación" };
  if (!isValidDateOnly(operationOn)) return { error: "La fecha de la operación no es válida" };
  if (operationOn > today) return { error: "La fecha de la operación no puede ser futura" };

  const description = fields.description?.trim() ?? "";
  if (description.length < 10) return { error: "Describe qué te llamó la atención (mínimo 10 caracteres)" };
  if (description.length > 2000) return { error: "La descripción no puede superar 2000 caracteres" };

  const signals = [...new Set(fields.signals)];
  if (signals.some((key) => !SIGNAL_KEYS.has(key))) return { error: "Una de las señales de alerta no es válida" };

  let amount: number | null = null;
  let currency: "DOP" | "USD" | null = null;
  const rawAmount = fields.amount?.trim() ?? "";
  if (rawAmount) {
    amount = Number(rawAmount.replace(/,/g, ""));
    if (!Number.isFinite(amount) || amount < 0) return { error: "El monto no es válido" };
    amount = Math.round(amount * 100) / 100;
    if (fields.currency !== "DOP" && fields.currency !== "USD") return { error: "Elige la moneda del monto" };
    currency = fields.currency;
  }
  return { value: { operationOn, attempted: fields.attempted, amount, currency, signals, description } };
}

export interface DecisionFields {
  decision: string | null;
  reportedOn: string | null;
  reference: string | null;
  analysis: string | null;
}

export type CaseDecision =
  | { status: "reported"; reportedOn: string; reference: string | null; analysis: string }
  | { status: "dismissed"; analysis: string };

/** Valida la decisión del oficial: enviar el ROS a la UAF o no reportar, siempre con su análisis. */
export function parseDecisionInput(fields: DecisionFields, today: string): { value: CaseDecision } | { error: string } {
  const analysis = fields.analysis?.trim() ?? "";
  const reference = fields.reference?.trim() || null;
  if (analysis.length < 5) return { error: "Escribe el análisis que sustenta tu decisión (mínimo 5 caracteres)" };
  if (analysis.length > 2000) return { error: "El análisis no puede superar 2000 caracteres" };
  if (reference && reference.length > 120) return { error: "El número de acuse no puede superar 120 caracteres" };

  if (fields.decision === "reported") {
    const reportedOn = fields.reportedOn?.trim() ?? "";
    if (!reportedOn) return { error: "Indica la fecha en que enviaste el ROS a la UAF" };
    if (!isValidDateOnly(reportedOn)) return { error: "La fecha de envío no es válida" };
    if (reportedOn > today) return { error: "La fecha de envío no puede ser futura" };
    return { value: { status: "reported", reportedOn, reference, analysis } };
  }
  if (fields.decision === "dismissed") return { value: { status: "dismissed", analysis } };
  return { error: "Elige si el ROS se envió a la UAF o si no se reporta" };
}

export interface ProsecutorNoticeFields {
  notifiedOn: string | null;
  reference: string | null;
}

export interface ProsecutorNoticeInput {
  notifiedOn: string;
  reference: string | null;
}

/** Valida la constancia de la notificación al Ministerio Público (art. 40). */
export function parseProsecutorNotice(fields: ProsecutorNoticeFields, today: string): { value: ProsecutorNoticeInput } | { error: string } {
  const notifiedOn = fields.notifiedOn?.trim() ?? "";
  const reference = fields.reference?.trim() || null;
  if (!notifiedOn) return { error: "Indica la fecha en que notificaste al Ministerio Público" };
  if (!isValidDateOnly(notifiedOn)) return { error: "La fecha de la notificación no es válida" };
  if (notifiedOn > today) return { error: "La fecha de la notificación no puede ser futura" };
  if (reference && reference.length > 120) return { error: "La referencia no puede superar 120 caracteres" };
  return { value: { notifiedOn, reference } };
}

// ------------------------------------------------------------------ reporte estadístico (art. 30)

export interface MonthlyStatsRow {
  caseId: string;
  amount: number | null;
  currency: string | null;
  branchName: string | null;
  operationOn: string;
  attempted: boolean;
  reportedOn: string;
}

export interface MonthlyStats {
  month: string;
  /** Fecha límite para enviar el reporte a la DGII; `null` si en el mes no hubo ROS (no se envía). */
  deadline: string | null;
  rows: MonthlyStatsRow[];
  /** Monto reportado por moneda. */
  totals: Array<{ currency: string; amount: number }>;
  /** ROS del mes sin monto: el reporte pide el monto envuelto. */
  withoutAmount: number;
}

export function isValidMonth(value: string | null | undefined): value is string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function previousMonth(today: string): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
}

function nextMonthOf(month: string): { year: number; month: number } {
  const year = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return m === 12 ? { year: year + 1, month: 1 } : { year, month: m + 1 };
}

/**
 * Datos del reporte estadístico de un mes (art. 30): cantidad, monto, oficina y fechas de los ROS que se remitieron a la
 * UAF en ese mes. No incluye datos del cliente ni de la operación, porque el reporte es solo cuantitativo.
 */
export function monthlyStats(cases: readonly SuspiciousCase[], month: string, holidays: ReadonlySet<string> = new Set()): MonthlyStats {
  const rows: MonthlyStatsRow[] = cases
    .filter((item) => item.status === "reported" && item.reportedOn?.startsWith(month))
    .map((item) => ({
      caseId: item.id,
      amount: item.amount,
      currency: item.currency,
      branchName: item.branchName,
      operationOn: item.operationOn,
      attempted: item.attempted,
      reportedOn: item.reportedOn as string
    }))
    .sort((a, b) => a.reportedOn.localeCompare(b.reportedOn) || a.operationOn.localeCompare(b.operationOn));

  const byCurrency = new Map<string, number>();
  for (const row of rows) {
    if (row.amount !== null && row.currency) byCurrency.set(row.currency, (byCurrency.get(row.currency) ?? 0) + row.amount);
  }
  const next = nextMonthOf(month);
  return {
    month,
    deadline: rows.length > 0 ? nthBusinessDayOfMonth(next.year, next.month, STATS_REPORT_BUSINESS_DAYS, holidays) : null,
    rows,
    totals: [...byCurrency.entries()].map(([currency, amount]) => ({ currency, amount: Math.round(amount * 100) / 100 })),
    withoutAmount: rows.filter((row) => row.amount === null).length
  };
}
