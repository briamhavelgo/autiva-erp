/**
 * Líneas de gastos de cierre de un tramo de financiamiento (#16). Cálculo puro.
 *
 * No hay tarifas por defecto: el monto, el modo de cobro, el tratamiento de ITBIS
 * y quién cobra llegan como datos de cada operación. El sistema solo calcula y
 * valida; la política (tarifario de la financiera, ITBIS por concepto, ingreso
 * contable) la aprueba el negocio y el contador.
 *
 * Modos:
 * - paid: se cobra junto con la inicial.
 * - financed: se suma al capital del tramo; `interest_on_charge` decide si genera interés.
 * - waived: condonación comercial; se conserva el importe original, el motivo y quién asume el costo.
 */

import { buildAmortizationSchedule, buildFinancingPortion, type FinancingPortion } from "./sale-financing";

export type ChargeMode = "paid" | "financed" | "waived";
export type ChargeBeneficiary = "dealer" | "financier" | "third_party";
export type ChargeBasis = "fixed" | "percent_leg" | "percent_price";
export type ChargeTaxTreatment = "none" | "taxable" | "exempt";

export interface ClosingChargeInput {
  /** Tramo al que pertenece: id de la financiera (tramo externo) o "dealer". */
  leg_ref: string;
  concept: string;
  beneficiary_kind: ChargeBeneficiary;
  beneficiary_name?: string | null;
  basis: ChargeBasis;
  /** Monto (fixed) o porcentaje (percent_leg, percent_price). */
  value: number;
  mode: ChargeMode;
  interest_on_charge: boolean;
  tax_treatment: ChargeTaxTreatment;
  tax_rate: number;
  amount_includes_tax: boolean;
  support_ref?: string | null;
  waiver_reason?: string | null;
  waiver_cost_borne_by?: ChargeBeneficiary | null;
}

export interface ClosingCharge {
  concept: string;
  beneficiary_kind: ChargeBeneficiary;
  beneficiary_name: string | null;
  basis: ChargeBasis;
  basis_value: number;
  mode: ChargeMode;
  interest_on_charge: boolean;
  tax_treatment: ChargeTaxTreatment;
  tax_rate: number;
  amount_includes_tax: boolean;
  net_amount: number;
  tax_amount: number;
  /** Importe cotizado con impuesto. En modo waived es el importe condonado. */
  total_amount: number;
  support_ref: string | null;
  waiver_reason: string | null;
  waiver_cost_borne_by: ChargeBeneficiary | null;
}

const round2 = (value: number) => Math.round(value * 100) / 100;
const cents = (value: number) => Math.round(value * 100);
const MODES: ChargeMode[] = ["paid", "financed", "waived"];
const BENEFICIARIES: ChargeBeneficiary[] = ["dealer", "financier", "third_party"];
const BASES: ChargeBasis[] = ["fixed", "percent_leg", "percent_price"];
const TAX: ChargeTaxTreatment[] = ["none", "taxable", "exempt"];

export function parseClosingCharges(raw: unknown): { charges: ClosingChargeInput[]; error?: string } {
  if (raw === undefined || raw === null || raw === "") return { charges: [] };
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return { charges: [], error: "Los gastos de cierre no son válidos." };
    }
  }
  if (!Array.isArray(value)) return { charges: [], error: "Los gastos de cierre no son válidos." };
  if (value.length > 12) return { charges: [], error: "Una venta admite como máximo 12 líneas de gastos de cierre." };

  const charges: ClosingChargeInput[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) return { charges: [], error: "Los gastos de cierre no son válidos." };
    const e = item as Record<string, unknown>;
    const mode = e.mode as ChargeMode;
    const beneficiary = e.beneficiary_kind as ChargeBeneficiary;
    const basis = e.basis as ChargeBasis;
    const tax = (e.tax_treatment ?? "none") as ChargeTaxTreatment;
    if (!MODES.includes(mode) || !BENEFICIARIES.includes(beneficiary) || !BASES.includes(basis) || !TAX.includes(tax)) {
      return { charges: [], error: "Hay una línea de gastos de cierre con datos no válidos." };
    }
    const waiverBorneBy = e.waiver_cost_borne_by === undefined || e.waiver_cost_borne_by === null || e.waiver_cost_borne_by === ""
      ? null
      : (e.waiver_cost_borne_by as ChargeBeneficiary);
    if (waiverBorneBy !== null && !BENEFICIARIES.includes(waiverBorneBy)) {
      return { charges: [], error: "Hay una línea de gastos de cierre con datos no válidos." };
    }
    charges.push({
      leg_ref: String(e.leg_ref ?? "").trim(),
      concept: String(e.concept ?? "").trim(),
      beneficiary_kind: beneficiary,
      beneficiary_name: typeof e.beneficiary_name === "string" && e.beneficiary_name.trim() ? e.beneficiary_name.trim() : null,
      basis,
      value: Number(e.value),
      mode,
      interest_on_charge: e.interest_on_charge === true,
      tax_treatment: tax,
      tax_rate: Number(e.tax_rate ?? 0),
      amount_includes_tax: e.amount_includes_tax === true,
      support_ref: typeof e.support_ref === "string" && e.support_ref.trim() ? e.support_ref.trim() : null,
      waiver_reason: typeof e.waiver_reason === "string" && e.waiver_reason.trim() ? e.waiver_reason.trim() : null,
      waiver_cost_borne_by: waiverBorneBy
    });
  }
  return { charges };
}

export function computeClosingCharge(
  input: ClosingChargeInput,
  context: { legPrincipal: number; legTermMonths: number; salePrice: number }
): { charge?: ClosingCharge; error?: string } {
  const label = input.concept ? `«${input.concept}»` : "sin concepto";
  if (input.concept.length < 2 || input.concept.length > 80) return { error: "Cada gasto de cierre necesita un concepto (2 a 80 caracteres)." };
  if (!Number.isFinite(input.value) || input.value <= 0) return { error: `El gasto de cierre ${label} necesita un monto o porcentaje mayor que cero.` };
  if (input.basis !== "fixed" && input.value > 100) return { error: `El porcentaje del gasto de cierre ${label} no puede pasar de 100.` };
  if (input.beneficiary_kind === "third_party" && !input.beneficiary_name) {
    return { error: `Indica quién es el tercero que cobra el gasto de cierre ${label}.` };
  }
  if (input.tax_treatment === "taxable" && !(input.tax_rate > 0 && input.tax_rate <= 100)) {
    return { error: `Indica la tasa de ITBIS del gasto de cierre ${label}.` };
  }
  if (input.mode === "financed" && context.legTermMonths <= 0) {
    return { error: `El gasto de cierre ${label} no se puede financiar: esa financiera no tiene plazo.` };
  }
  if (input.mode === "waived" && (!input.waiver_reason || !input.waiver_cost_borne_by)) {
    return { error: `La condonación de ${label} requiere motivo y quién asume el costo.` };
  }

  const base = input.basis === "fixed" ? input.value
    : input.basis === "percent_leg" ? (context.legPrincipal * input.value) / 100
      : (context.salePrice * input.value) / 100;
  const quoted = round2(base);
  if (quoted <= 0) return { error: `El gasto de cierre ${label} resulta en cero; revisa el monto o la base.` };

  const taxable = input.tax_treatment === "taxable";
  const rate = taxable ? input.tax_rate : 0;
  let net = quoted;
  let tax = 0;
  let total = quoted;
  if (taxable) {
    if (input.amount_includes_tax) {
      net = round2(quoted / (1 + rate / 100));
      tax = round2(quoted - net);
    } else {
      tax = round2(quoted * rate / 100);
      total = round2(quoted + tax);
    }
  }

  return {
    charge: {
      concept: input.concept,
      beneficiary_kind: input.beneficiary_kind,
      beneficiary_name: input.beneficiary_name ?? null,
      basis: input.basis,
      basis_value: input.value,
      mode: input.mode,
      interest_on_charge: input.mode === "financed" && input.interest_on_charge,
      tax_treatment: input.tax_treatment,
      tax_rate: rate,
      amount_includes_tax: taxable && input.amount_includes_tax,
      net_amount: net,
      tax_amount: tax,
      total_amount: total,
      support_ref: input.support_ref ?? null,
      waiver_reason: input.mode === "waived" ? input.waiver_reason ?? null : null,
      waiver_cost_borne_by: input.mode === "waived" ? input.waiver_cost_borne_by ?? null : null
    }
  };
}

const BENEFICIARY_NAMES: Record<ChargeBeneficiary, string> = { dealer: "el dealer", financier: "la financiera", third_party: "un tercero" };

/** Texto del estado de una línea para pantallas y documentos. */
export function chargeModeLabel(charge: { mode: string; interest_on_charge: boolean; waiver_cost_borne_by?: string | null }): string {
  if (charge.mode === "paid") return "Pagado al cierre";
  if (charge.mode === "financed") return charge.interest_on_charge ? "Financiado con interés" : "Financiado sin interés";
  const borne = BENEFICIARY_NAMES[(charge.waiver_cost_borne_by ?? "") as ChargeBeneficiary];
  return borne ? `Condonado (lo asume ${borne})` : "Condonado";
}

export interface LegChargesResult {
  paidAtClosing: number;
  financedTotal: number;
  waivedTotal: number;
  portion: FinancingPortion;
  schedule: number[];
  totalScheduled: number;
}

/**
 * Calendario de un tramo con sus gastos de cierre. Los financiados con interés
 * entran al capital que genera interés; los financiados sin interés se reparten
 * en partes iguales sobre las cuotas, sin interés. La última cuota absorbe el residuo.
 */
export function computeLegWithCharges(
  leg: { principal: number; annualRatePct: number; months: number },
  charges: Array<Pick<ClosingCharge, "mode" | "interest_on_charge" | "total_amount">>
): LegChargesResult {
  const sum = (items: typeof charges) => round2(items.reduce((total, charge) => total + charge.total_amount, 0));
  const paid = sum(charges.filter((c) => c.mode === "paid"));
  const waived = sum(charges.filter((c) => c.mode === "waived"));
  const financedWithInterest = sum(charges.filter((c) => c.mode === "financed" && c.interest_on_charge));
  const financedFlat = sum(charges.filter((c) => c.mode === "financed" && !c.interest_on_charge));

  const interestPortion = buildFinancingPortion(round2(leg.principal + financedWithInterest), leg.annualRatePct, leg.months);
  const base = buildAmortizationSchedule(interestPortion);

  if (financedFlat <= 0 || interestPortion.months <= 0) {
    return {
      paidAtClosing: paid,
      financedTotal: financedWithInterest,
      waivedTotal: waived,
      portion: interestPortion,
      schedule: base,
      totalScheduled: base.reduce((total, amount) => total + cents(amount), 0) / 100
    };
  }

  const months = interestPortion.months;
  const evenCents = Math.floor(cents(financedFlat) / months);
  const residue = cents(financedFlat) - evenCents * months;
  const schedule = base.map((amount, index) => (cents(amount) + evenCents + (index === months - 1 ? residue : 0)) / 100);
  const portion: FinancingPortion = {
    principal: round2(interestPortion.principal + financedFlat),
    payment: interestPortion.payment,
    interest: interestPortion.interest,
    total: round2(interestPortion.total + financedFlat),
    months
  };
  return {
    paidAtClosing: paid,
    financedTotal: round2(financedWithInterest + financedFlat),
    waivedTotal: waived,
    portion,
    schedule,
    totalScheduled: schedule.reduce((total, amount) => total + cents(amount), 0) / 100
  };
}
