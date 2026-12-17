// Panel de cumplimiento PLA/FT. Lógica pura: las consultas viven en `compliance-panel-data.ts`.
//
// Base normativa: Norma General DGII 02-2018.
// - Art. 13 f: el oficial de cumplimiento elabora los Reportes de Transacciones en Efectivo (RTE) y los remite a la UAF.
// - Art. 34: el RTE se hace por cada acto u operación desde US$15,000; los pagos parciales del mismo acto no
//   generan otro reporte. La norma no fija un plazo, así que el panel no inventa uno.
// - Art. 33: los registros y los resultados de los análisis se conservan 10 años.

import { reachesCashThreshold, type CashAct, type KycAlertProfile } from "./compliance-alerts";
import type { EnhancedCashCase } from "./enhanced-diligence";
import { isValidDateOnly, reviewStatus } from "./kyc";

/** Qué se hizo con el reporte de efectivo de una operación. */
export type CashReportStatus = "sent" | "not_required";

export interface CashReportRecord {
  saleOrderId: string;
  status: CashReportStatus;
  reportedOn: string | null;
  reference: string | null;
  amountUsd: number | null;
  note: string | null;
  updatedAt: string;
}

/** Cada vez que se guardó, corrigió o reabrió el registro de una operación (Norma 02-2018, art. 33). */
export type CashReportEventKind = "recorded" | "updated" | "reopened";

export const CASH_REPORT_EVENT_LABELS: Record<CashReportEventKind, string> = {
  recorded: "Registrado",
  updated: "Corregido",
  reopened: "Reabierto"
};

export interface CashReportEvent {
  event: CashReportEventKind;
  status: CashReportStatus;
  reportedOn: string | null;
  reference: string | null;
  amountUsd: number | null;
  /** Análisis del oficial: el motivo por el que no se reporta, o la nota del envío. */
  note: string | null;
  /** Por qué se reabrió. Solo en los eventos «reopened». */
  reason: string | null;
  actorName: string | null;
  createdAt: string;
}

export function isCashReportEventKind(value: unknown): value is CashReportEventKind {
  return value === "recorded" || value === "updated" || value === "reopened";
}

/** Ordena los eventos de un registro del más nuevo al más viejo. */
export function sortCashReportEvents(events: readonly CashReportEvent[]): CashReportEvent[] {
  return [...events].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * La última reapertura de una operación que sigue pendiente: lo que decía el análisis antes de reabrirla y por qué
 * se reabrió. Si después se volvió a registrar, ya no hay nada pendiente que explicar y devuelve null.
 */
export function pendingReopen(events: readonly CashReportEvent[]): CashReportEvent | null {
  const newest = sortCashReportEvents(events)[0];
  return newest && newest.event === "reopened" ? newest : null;
}

export const REOPEN_REASON_MIN = 5;
export const REOPEN_REASON_MAX = 300;

/** Valida el motivo con que el oficial reabre una operación que había marcado como no reportable. */
export function parseReopenReason(value: unknown): { reason: string } | { error: string } {
  const reason = typeof value === "string" ? value.trim() : "";
  if (reason.length < REOPEN_REASON_MIN) return { error: `Explica por qué reabres la operación (mínimo ${REOPEN_REASON_MIN} caracteres)` };
  if (reason.length > REOPEN_REASON_MAX) return { error: `El motivo no puede superar ${REOPEN_REASON_MAX} caracteres` };
  return { reason };
}

export const CASH_REPORT_STATUS_LABELS: Record<CashReportStatus | "pending", string> = {
  pending: "Pendiente de reportar",
  sent: "Reporte enviado",
  not_required: "No se reporta"
};

export interface CashPanelRow {
  act: CashAct;
  state: CashReportStatus | "pending";
  record: CashReportRecord | null;
  /** El cliente de la operación tiene ficha «Conozca su Cliente». `null` si la operación no tiene cliente. */
  hasKyc: boolean | null;
}

export interface CashPanel {
  rows: CashPanelRow[];
  /** Operaciones con cobros en pesos que no se pueden medir contra el umbral por falta de tipo de cambio. */
  withoutRate: CashAct[];
}

/**
 * Operaciones que merecen atención: las que llegan al umbral y las que ya tienen un registro (aunque después el
 * total cambie, el registro es evidencia). Primero las pendientes; dentro de cada grupo, la más reciente primero.
 */
export function buildCashPanel(
  acts: readonly CashAct[],
  records: readonly CashReportRecord[],
  thresholdUsd: number,
  customersWithKyc: ReadonlySet<string>
): CashPanel {
  const byOrder = new Map(records.map((record) => [record.saleOrderId, record]));
  const rows: CashPanelRow[] = [];
  const withoutRate: CashAct[] = [];
  for (const act of acts) {
    const record = byOrder.get(act.actKey) ?? null;
    if (record || reachesCashThreshold(act, thresholdUsd)) {
      rows.push({
        act,
        state: record ? record.status : "pending",
        record,
        hasKyc: act.customerId ? customersWithKyc.has(act.customerId) : null
      });
    } else if (act.unconverted > 0) {
      withoutRate.push(act);
    }
  }
  rows.sort((a, b) => {
    if ((a.state === "pending") !== (b.state === "pending")) return a.state === "pending" ? -1 : 1;
    return b.act.lastDate.localeCompare(a.act.lastDate) || a.act.orderNo.localeCompare(b.act.orderNo);
  });
  withoutRate.sort((a, b) => b.lastDate.localeCompare(a.lastDate));
  return { rows, withoutRate };
}

export type KycPanelStatus = "overdue" | "soon";

export interface KycPanelRow {
  customerId: string;
  customerName: string;
  nextReviewOn: string | null;
  review: KycPanelStatus | null;
  pepPending: boolean;
}

/** Fichas con la revisión vencida o por vencer y clientes PEP sin aprobación. Primero lo más urgente. */
export function buildKycPanel(profiles: readonly KycAlertProfile[], today: string): KycPanelRow[] {
  const rows: KycPanelRow[] = [];
  for (const profile of profiles) {
    const status = reviewStatus(profile.nextReviewOn, today);
    const review: KycPanelStatus | null = status === "overdue" || status === "soon" ? status : null;
    const pepPending = profile.isPep && !profile.pepApproved;
    if (!review && !pepPending) continue;
    rows.push({ customerId: profile.customerId, customerName: profile.customerName, nextReviewOn: profile.nextReviewOn, review, pepPending });
  }
  const rank = (row: KycPanelRow) => (row.review === "overdue" ? 0 : row.pepPending ? 1 : 2);
  return rows.sort((a, b) => rank(a) - rank(b) || (a.nextReviewOn ?? "9999-12-31").localeCompare(b.nextReviewOn ?? "9999-12-31") || a.customerName.localeCompare(b.customerName, "es"));
}

export interface PanelCounters {
  cashPending: number;
  cashWithoutRate: number;
  /** Casos de efectivo de no residentes que aún piden acción (art. 26 e). */
  enhancedPending: number;
  kycOverdue: number;
  kycSoon: number;
  pepPending: number;
}

export function panelCounters(cash: CashPanel, kyc: readonly KycPanelRow[], enhanced: readonly EnhancedCashCase[] = []): PanelCounters {
  return {
    cashPending: cash.rows.filter((row) => row.state === "pending").length,
    cashWithoutRate: cash.withoutRate.length,
    enhancedPending: enhanced.filter((item) => item.pending).length,
    kycOverdue: kyc.filter((row) => row.review === "overdue").length,
    kycSoon: kyc.filter((row) => row.review === "soon").length,
    pepPending: kyc.filter((row) => row.pepPending).length
  };
}

/** Cuánto atrás mira el panel buscando efectivo. Lo anterior a esa ventana no aparece, para no abrumar al empezar. */
export const CASH_RANGE_OPTIONS = [
  { days: 90, label: "Últimos 90 días" },
  { days: 365, label: "Último año" },
  { days: 1825, label: "Últimos 5 años" }
] as const;
export const DEFAULT_CASH_RANGE_DAYS = 90;

export function parseCashRange(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const days = Number(raw);
  return CASH_RANGE_OPTIONS.some((option) => option.days === days) ? days : DEFAULT_CASH_RANGE_DAYS;
}

export interface CashReportDecisionFields {
  status: string | null;
  reportedOn: string | null;
  reference: string | null;
  note: string | null;
}

export type CashReportDecision =
  | { status: "sent"; reportedOn: string; reference: string | null; note: string | null }
  | { status: "not_required"; note: string };

/** Valida lo que el oficial escribe al registrar qué pasó con el reporte de una operación. */
export function parseCashReportDecision(fields: CashReportDecisionFields, today: string): { value: CashReportDecision } | { error: string } {
  const reference = fields.reference?.trim() || null;
  const note = fields.note?.trim() || null;
  if (reference && reference.length > 120) return { error: "El número de acuse no puede superar 120 caracteres" };
  if (note && note.length > 500) return { error: "La nota no puede superar 500 caracteres" };

  if (fields.status === "sent") {
    const reportedOn = fields.reportedOn?.trim() ?? "";
    if (!reportedOn) return { error: "Indica la fecha en que enviaste el reporte" };
    if (!isValidDateOnly(reportedOn)) return { error: "La fecha de envío no es válida" };
    if (reportedOn > today) return { error: "La fecha de envío no puede ser futura" };
    return { value: { status: "sent", reportedOn, reference, note } };
  }
  if (fields.status === "not_required") {
    if (!note || note.length < 5) return { error: "Explica por qué no se reporta esta operación (mínimo 5 caracteres)" };
    return { value: { status: "not_required", note } };
  }
  return { error: "Elige si el reporte se envió o si no se reporta" };
}
