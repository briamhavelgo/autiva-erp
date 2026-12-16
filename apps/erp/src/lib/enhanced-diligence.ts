// Debida diligencia ampliada por efectivo de clientes no residentes. Lógica pura: las consultas viven en
// `compliance-alerts-data.ts`.
//
// Base normativa: Norma General DGII 02-2018.
// - Art. 26 e: siempre se aplica la debida diligencia ampliada a los «clientes no residentes en la República Dominicana
//   que realicen operaciones en efectivo mayor a quince mil dólares estadounidenses (US$15,000.00) diario en una misma
//   operación o en varias operaciones vinculadas a un mismo acto u operación».
// - Art. 26, párrafo II: la debida diligencia ampliada incluye información bancaria, evidencia de verificación de lo que
//   el cliente informa y referencias comerciales.
//
// Se mide por operación (la orden de venta) y por día: el efectivo de un mismo acto se suma si llegó el mismo día. La cifra
// es la de la norma, no la del umbral del reporte de efectivo, que cada concesionario puede ajustar.

import { usdEquivalent, type CashPayment } from "./compliance-alerts";
import { diligenceFor, HOME_COUNTRY, type DiligenceType, type RiskLevel } from "./kyc";
import type { DailyAlert } from "./time-alerts";

/** US$15,000: el efectivo diario debe ser mayor a esta cifra (art. 26 e). */
export const ENHANCED_DILIGENCE_CASH_USD = 15000;

/** Efectivo recibido en una operación durante un mismo día, en dólares. */
export interface DailyCashAct {
  actKey: string;
  orderNo: string;
  customerId: string | null;
  customerName: string;
  date: string;
  usd: number;
  /** Cobros en pesos de ese día que no se pudieron convertir por falta de tipo de cambio. */
  unconverted: number;
}

export function dailyCashByAct(payments: readonly CashPayment[], referenceRate: number | null): DailyCashAct[] {
  const days = new Map<string, DailyCashAct>();
  for (const payment of payments) {
    const key = `${payment.actKey}|${payment.date}`;
    const day = days.get(key) ?? {
      actKey: payment.actKey,
      orderNo: payment.orderNo,
      customerId: payment.customerId,
      customerName: payment.customerName,
      date: payment.date,
      usd: 0,
      unconverted: 0
    };
    const converted = usdEquivalent(payment, referenceRate);
    if (converted === null) day.unconverted += 1;
    else day.usd += converted;
    days.set(key, day);
  }
  return [...days.values()].map((day) => ({ ...day, usd: Math.round(day.usd * 100) / 100 }));
}

export type Residency = "resident" | "non_resident" | "unknown";

/** Residencia según el país de la ficha. Sin país no se adivina: se pide registrarlo. */
export function residencyOf(residenceCountry: string | null | undefined): Residency {
  const country = residenceCountry?.trim().toUpperCase();
  if (!country) return "unknown";
  return country === HOME_COUNTRY ? "resident" : "non_resident";
}

/** Datos de la ficha que sirven para saber si es no residente y si ya tiene lo que pide la debida diligencia ampliada. */
export interface DiligenceProfile {
  residenceCountry: string | null;
  bankReference: string | null;
  commercialReferences: string | null;
  verificationNotes: string | null;
}

export type DiligenceItemKey = "bank_reference" | "verification" | "commercial_references";

export const DILIGENCE_ITEM_LABELS: Record<DiligenceItemKey, string> = {
  bank_reference: "Información bancaria",
  verification: "Evidencia de verificación de los datos",
  commercial_references: "Referencias comerciales"
};

function filled(value: string | null | undefined): boolean {
  return Boolean(value && value.trim());
}

/** Lo que falta en la ficha de lo que enumera el art. 26, párrafo II. Sin ficha falta todo. */
export function enhancedDiligenceGaps(profile: DiligenceProfile | null | undefined): { key: DiligenceItemKey; label: string }[] {
  const missing: DiligenceItemKey[] = [];
  if (!filled(profile?.bankReference)) missing.push("bank_reference");
  if (!filled(profile?.verificationNotes)) missing.push("verification");
  if (!filled(profile?.commercialReferences)) missing.push("commercial_references");
  return missing.map((key) => ({ key, label: DILIGENCE_ITEM_LABELS[key] }));
}

export interface EnhancedCashCase {
  act: DailyCashAct;
  residency: Exclude<Residency, "resident">;
  hasKyc: boolean;
  /** Lo que falta de la debida diligencia ampliada. Si no se sabe la residencia, también se muestra lo que falta. */
  gaps: { key: DiligenceItemKey; label: string }[];
  /** Requiere acción: falta saber la residencia o falta información de la debida diligencia. */
  pending: boolean;
}

/**
 * Casos de efectivo diario mayor a US$15,000 de clientes no residentes, o de los que no se sabe si lo son (sin ficha o
 * sin país de residencia). Los residentes no aplican. Primero los pendientes; dentro de cada grupo, el más reciente.
 */
export function buildEnhancedCashCases(
  payments: readonly CashPayment[],
  referenceRate: number | null,
  profiles: ReadonlyMap<string, DiligenceProfile>
): EnhancedCashCase[] {
  const cases: EnhancedCashCase[] = [];
  for (const act of dailyCashByAct(payments, referenceRate)) {
    if (!(act.usd > ENHANCED_DILIGENCE_CASH_USD)) continue;
    const profile = act.customerId ? profiles.get(act.customerId) ?? null : null;
    const residency = residencyOf(profile?.residenceCountry);
    if (residency === "resident") continue;
    const gaps = enhancedDiligenceGaps(profile);
    cases.push({ act, residency, hasKyc: Boolean(profile), gaps, pending: residency === "unknown" || gaps.length > 0 });
  }
  return cases.sort((a, b) => {
    if (a.pending !== b.pending) return a.pending ? -1 : 1;
    return b.act.date.localeCompare(a.act.date) || a.act.orderNo.localeCompare(b.act.orderNo);
  });
}

/** Tipo de debida diligencia de un cliente: la del riesgo, o la ampliada si es no residente con efectivo diario sobre la cifra. */
export function diligenceWithCash(level: RiskLevel, cases: readonly Pick<EnhancedCashCase, "residency">[]): DiligenceType {
  return cases.some((item) => item.residency === "non_resident") ? "enhanced" : diligenceFor(level);
}

function usd(amount: number): string {
  return `US$${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)}`;
}

function shortDate(isoDate: string): string {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : isoDate;
}

/** Una alerta por operación y día. No se repite: cuando la ficha se completa deja de haber casos pendientes. */
export function buildEnhancedDiligenceAlerts(cases: readonly EnhancedCashCase[]): DailyAlert[] {
  const alerts: DailyAlert[] = [];
  for (const item of cases) {
    if (!item.pending) continue;
    const { act } = item;
    const base = `${act.customerName} pagó ${usd(act.usd)} en efectivo el ${shortDate(act.date)} en la orden ${act.orderNo}`;
    const link = act.customerId ? `/customers/${act.customerId}/kyc` : `/sales/${act.actKey}`;
    if (item.residency === "unknown") {
      alerts.push({
        type: "dda_cash_residency_unknown",
        title: `Efectivo mayor a ${usd(ENHANCED_DILIGENCE_CASH_USD)}: falta saber si es residente`,
        body: `${base}. ${act.customerId ? "Registra su país de residencia en la ficha" : "La orden no tiene cliente"}: si no reside en el país corresponde la debida diligencia ampliada (Norma 02-2018, art. 26 e).`,
        link,
        app: "erp",
        dedupe_key: `dda-cash-unknown:${act.actKey}:${act.date}`
      });
    } else {
      alerts.push({
        type: "dda_cash_nonresident",
        title: `Cliente no residente con efectivo mayor a ${usd(ENHANCED_DILIGENCE_CASH_USD)}: ${act.customerName}`,
        body: `${base}. Corresponde la debida diligencia ampliada; en la ficha falta: ${item.gaps.map((gap) => gap.label.toLowerCase()).join(", ")} (Norma 02-2018, art. 26 e y párrafo II).`,
        link,
        app: "erp",
        dedupe_key: `dda-cash-nonresident:${act.actKey}:${act.date}`
      });
    }
  }
  return alerts;
}
