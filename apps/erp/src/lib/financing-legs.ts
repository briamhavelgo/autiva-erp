/**
 * Tramos de financiamiento de una venta (#16). Cálculo puro.
 *
 * Una venta financiada se reparte entre una o varias financieras externas
 * (banco, Alfa Global, etc.) y, opcionalmente, crédito del propio dealer.
 * El tramo principal recibe el remanente después de las demás financieras; las
 * financieras adicionales y el tramo del dealer llevan monto explícito.
 */

import { buildAmortizationSchedule, buildFinancingPortion } from "./sale-financing";

export interface FinancingLeg {
  creditor_kind: "external" | "dealer";
  financial_entity_id: string | null;
  principal: number;
  annual_rate: number;
  term_months: number;
}

export interface ExtraFinancingLegInput {
  financial_entity_id: string;
  principal: number;
  annual_rate: number;
  term_months: number;
}

export interface BuildFinancingLegsInput {
  /** Monto financiado por entidades externas (total − inicial − permuta − dealer). */
  externalAmount: number;
  primaryEntityId: string | null;
  primaryRate: number;
  primaryTerm: number;
  extras: ExtraFinancingLegInput[];
  dealerAmount: number;
  dealerRate: number;
  dealerTerm: number;
}

export interface BuildFinancingLegsResult {
  /** Vacío: la venta usa el flujo anterior (sin tramos). */
  legs: FinancingLeg[];
  error?: string;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

export function parseExtraFinancingLegs(raw: unknown): { legs: ExtraFinancingLegInput[]; error?: string } {
  if (raw === undefined || raw === null || raw === "") return { legs: [] };
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return { legs: [], error: "Las financieras adicionales no son válidas." };
    }
  }
  if (!Array.isArray(value)) return { legs: [], error: "Las financieras adicionales no son válidas." };
  if (value.length > 4) return { legs: [], error: "Una venta admite como máximo 4 financieras adicionales." };

  const legs: ExtraFinancingLegInput[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) return { legs: [], error: "Las financieras adicionales no son válidas." };
    const entry = item as Record<string, unknown>;
    const entityId = typeof entry.financial_entity_id === "string" ? entry.financial_entity_id.trim() : "";
    const principal = round2(Number(entry.principal));
    const rate = Number(entry.annual_rate ?? 0);
    const term = Number(entry.term_months ?? 0);
    if (!entityId) return { legs: [], error: "Selecciona la financiera de cada tramo adicional." };
    if (!Number.isFinite(principal) || principal <= 0) return { legs: [], error: "Indica el monto de cada financiera adicional." };
    if (!Number.isFinite(rate) || rate < 0) return { legs: [], error: "La tasa de una financiera adicional no es válida." };
    if (!Number.isInteger(term) || term < 1) return { legs: [], error: "Indica el plazo de cada financiera adicional." };
    legs.push({ financial_entity_id: entityId, principal, annual_rate: rate, term_months: term });
  }
  return { legs };
}

export function buildFinancingLegs(input: BuildFinancingLegsInput): BuildFinancingLegsResult {
  const extrasTotal = round2(input.extras.reduce((sum, leg) => sum + leg.principal, 0));
  const primaryPrincipal = round2(input.externalAmount - extrasTotal);
  if (primaryPrincipal < -0.01) {
    return { legs: [], error: "Las financieras adicionales suman más que el monto a financiar por entidades externas." };
  }
  const entityIds = new Set<string>();

  const legs: FinancingLeg[] = [];
  if (primaryPrincipal > 0.004) {
    if (!input.primaryEntityId) {
      // Entidad escrita a mano (fuera del catálogo): no se pueden crear tramos.
      if (input.extras.length > 0) return { legs: [], error: "Selecciona la financiera principal del catálogo." };
      return { legs: [] };
    }
    if (input.primaryTerm <= 0) return { legs: [], error: "Indica el plazo del financiamiento de la financiera principal." };
    legs.push({
      creditor_kind: "external",
      financial_entity_id: input.primaryEntityId,
      principal: primaryPrincipal,
      annual_rate: input.primaryRate,
      term_months: input.primaryTerm
    });
    entityIds.add(input.primaryEntityId);
  }

  for (const extra of input.extras) {
    if (entityIds.has(extra.financial_entity_id)) {
      return { legs: [], error: "Cada financiera aparece una sola vez en la venta; suma sus montos en un mismo tramo." };
    }
    entityIds.add(extra.financial_entity_id);
    legs.push({ creditor_kind: "external", ...extra });
  }

  const dealerAmount = round2(input.dealerAmount);
  if (dealerAmount > 0) {
    if (input.dealerTerm <= 0) return { legs: [], error: "Indica el plazo del financiamiento directo del dealer." };
    legs.push({
      creditor_kind: "dealer",
      financial_entity_id: null,
      principal: dealerAmount,
      annual_rate: input.dealerRate,
      term_months: input.dealerTerm
    });
  }

  return { legs };
}

export interface StoredFinancingLeg {
  id: string;
  position: number;
  creditor_kind: "external" | "dealer";
  entity_name: string;
  principal: number | string;
  annual_rate: number | string;
  term_months: number;
}

export interface LegReceivablePayload {
  leg_id: string;
  description: string;
  principal: number;
  interest: number;
  total: number;
  months: number;
  start_date: string;
  next_due_date: string;
  amortizations: { due_date: string; amount: number }[];
}

/** Nombre de un tramo para contratos, cuadre y pantallas. */
export function financingLegLabel(leg: { creditor_kind: string; entity_name: string }): string {
  return leg.creditor_kind === "dealer" ? "Financiamiento directo del dealer" : `Financiamiento ${leg.entity_name}`;
}

const DAY_MS = 86_400_000;

/** Calendario de un tramo para emitir la factura; null si el tramo no tiene plazo. */
export function buildLegReceivablePayload(
  leg: StoredFinancingLeg,
  orderNo: string,
  now: Date = new Date(),
  extraPrincipal = 0
): LegReceivablePayload | null {
  if (leg.term_months <= 0) return null;
  const portion = buildFinancingPortion(round2(Number(leg.principal) + extraPrincipal), Number(leg.annual_rate), leg.term_months);
  const iso = (offsetDays: number) => new Date(now.getTime() + offsetDays * DAY_MS).toISOString().slice(0, 10);
  const label = leg.creditor_kind === "dealer" ? "Financiamiento directo del dealer" : `Financiamiento ${leg.entity_name}`;
  return {
    leg_id: leg.id,
    description: `${label} ${orderNo}`,
    principal: portion.principal,
    interest: portion.interest,
    total: portion.total,
    months: portion.months,
    start_date: iso(0),
    next_due_date: iso(30),
    amortizations: buildAmortizationSchedule(portion).map((amount, index) => ({ due_date: iso((index + 1) * 30), amount }))
  };
}
