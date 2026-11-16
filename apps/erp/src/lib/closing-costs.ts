/**
 * Gastos de cierre de una venta financiada (#16). Cálculo puro.
 *
 * No decide reglas de negocio: el monto, el modo y si el cargo financiado genera
 * interés llegan como entradas explícitas. Quien lo use (formulario, Server
 * Action) es quien aplica la política aprobada. Los gastos de cierre son un
 * cargo aparte del precio: no cambian la factura ni `inicial + banco + dealer`.
 *
 * Modos:
 * - paid: se cobra junto con la inicial; el financiamiento no cambia.
 * - financed: se suma al principal financiado.
 * - waived: no se cobra; queda registrado el monto exonerado.
 */

import { buildAmortizationSchedule, buildFinancingPortion, type FinancingPortion } from "./sale-financing";

export type ClosingCostMode = "paid" | "financed" | "waived";

export interface ClosingCostInput {
  /** Principal financiado antes de gastos de cierre (banco o dealer, el que aplique). */
  principal: number;
  annualRatePct: number;
  months: number;
  /** Monto de los gastos de cierre, sin ITBIS ni otros impuestos. */
  closingCost: number;
  mode: ClosingCostMode;
  /** Solo aplica en modo "financed": si el cargo financiado también genera interés. */
  interestOnClosingCost: boolean;
}

export interface ClosingCostResult {
  mode: ClosingCostMode;
  /** Monto cobrado al cierre junto con la inicial (solo modo "paid"). */
  paidAtClosing: number;
  /** Monto sumado al financiamiento (solo modo "financed"). */
  financedClosingCost: number;
  /** Monto exonerado (solo modo "waived"). */
  waivedAmount: number;
  portion: FinancingPortion;
  /** Cuotas en centavos exactos; la última absorbe el residuo. */
  schedule: number[];
  /** Suma de cuotas: capital + gastos financiados + intereses. */
  totalScheduled: number;
  error?: string;
}

const round2 = (value: number) => Math.round(value * 100) / 100;
const cents = (value: number) => Math.round(value * 100);

export function computeClosingCosts(input: ClosingCostInput): ClosingCostResult {
  const closingCost = Math.max(0, round2(input.closingCost));
  const empty: FinancingPortion = { principal: 0, payment: 0, interest: 0, total: 0, months: 0 };

  if (!Number.isFinite(input.closingCost) || input.closingCost < 0) {
    return { mode: input.mode, paidAtClosing: 0, financedClosingCost: 0, waivedAmount: 0, portion: empty, schedule: [], totalScheduled: 0, error: "El monto de gastos de cierre no es válido." };
  }
  if (input.mode === "financed" && closingCost > 0 && (input.months <= 0 || input.principal <= 0)) {
    return { mode: input.mode, paidAtClosing: 0, financedClosingCost: 0, waivedAmount: 0, portion: empty, schedule: [], totalScheduled: 0, error: "Para financiar los gastos de cierre debe existir un financiamiento con plazo." };
  }

  const baseOnly = (): { portion: FinancingPortion; schedule: number[] } => {
    const portion = buildFinancingPortion(input.principal, input.annualRatePct, input.months);
    return { portion, schedule: buildAmortizationSchedule(portion) };
  };

  if (input.mode === "paid") {
    const { portion, schedule } = baseOnly();
    return { mode: "paid", paidAtClosing: closingCost, financedClosingCost: 0, waivedAmount: 0, portion, schedule, totalScheduled: sum(schedule) };
  }

  if (input.mode === "waived") {
    const { portion, schedule } = baseOnly();
    return { mode: "waived", paidAtClosing: 0, financedClosingCost: 0, waivedAmount: closingCost, portion, schedule, totalScheduled: sum(schedule) };
  }

  // Financiado con interés: el cargo entra al principal y sigue la misma anualidad.
  if (input.interestOnClosingCost || closingCost === 0) {
    const portion = buildFinancingPortion(round2(input.principal + closingCost), input.annualRatePct, input.months);
    const schedule = buildAmortizationSchedule(portion);
    return { mode: "financed", paidAtClosing: 0, financedClosingCost: closingCost, waivedAmount: 0, portion, schedule, totalScheduled: sum(schedule) };
  }

  // Financiado sin interés: el cargo se reparte en partes iguales sobre las cuotas del capital.
  const base = baseOnly();
  const months = base.portion.months;
  const evenCents = Math.floor(cents(closingCost) / months);
  const residueCents = cents(closingCost) - evenCents * months;
  const schedule = base.schedule.map((amount, index) => {
    const extra = evenCents + (index === months - 1 ? residueCents : 0);
    return (cents(amount) + extra) / 100;
  });
  const portion: FinancingPortion = {
    principal: round2(base.portion.principal + closingCost),
    payment: base.portion.payment,
    interest: base.portion.interest,
    total: round2(base.portion.total + closingCost),
    months
  };
  return { mode: "financed", paidAtClosing: 0, financedClosingCost: closingCost, waivedAmount: 0, portion, schedule, totalScheduled: sum(schedule) };
}

function sum(values: number[]): number {
  return values.reduce((total, value) => total + cents(value), 0) / 100;
}
