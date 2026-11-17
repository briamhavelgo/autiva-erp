import { describe, expect, it } from "vitest";
import { computeClosingCharge, computeLegWithCharges, parseClosingCharges, type ClosingChargeInput } from "../src/lib/closing-charges";

const ALFA = "22222222-2222-4222-8222-222222222222";

const input = (overrides: Partial<ClosingChargeInput> = {}): ClosingChargeInput => ({
  leg_ref: ALFA,
  concept: "Gastos de cierre",
  beneficiary_kind: "financier",
  beneficiary_name: null,
  basis: "fixed",
  value: 25_000,
  mode: "financed",
  interest_on_charge: true,
  tax_treatment: "none",
  tax_rate: 0,
  amount_includes_tax: false,
  support_ref: null,
  waiver_reason: null,
  waiver_cost_borne_by: null,
  ...overrides
});
const ctx = { legPrincipal: 700_000, legTermMonths: 36, salePrice: 1_000_000 };

describe("parseClosingCharges", () => {
  it("vacío no es error", () => {
    expect(parseClosingCharges("")).toEqual({ charges: [] });
    expect(parseClosingCharges("[]")).toEqual({ charges: [] });
  });

  it("rechaza JSON inválido, valores fuera de catálogo y más de 12 líneas", () => {
    expect(parseClosingCharges("{no").error).toBeTruthy();
    expect(parseClosingCharges(JSON.stringify([{ ...input(), mode: "regalado" }])).error).toMatch(/no válidos/);
    expect(parseClosingCharges(JSON.stringify(Array.from({ length: 13 }, () => input()))).error).toMatch(/máximo 12/);
  });

  it("normaliza textos opcionales", () => {
    const { charges } = parseClosingCharges(JSON.stringify([{ ...input(), beneficiary_name: "  ", support_ref: " REC-1 " }]));
    expect(charges[0]?.beneficiary_name).toBeNull();
    expect(charges[0]?.support_ref).toBe("REC-1");
  });
});

describe("computeClosingCharge", () => {
  it("monto fijo sin impuesto", () => {
    const { charge } = computeClosingCharge(input(), ctx);
    expect(charge).toMatchObject({ net_amount: 25_000, tax_amount: 0, total_amount: 25_000 });
  });

  it("porcentaje del tramo y del precio", () => {
    expect(computeClosingCharge(input({ basis: "percent_leg", value: 2 }), ctx).charge?.total_amount).toBe(14_000);
    expect(computeClosingCharge(input({ basis: "percent_price", value: 1.5 }), ctx).charge?.total_amount).toBe(15_000);
  });

  it("ITBIS cotizado antes de impuesto se suma", () => {
    const { charge } = computeClosingCharge(input({ tax_treatment: "taxable", tax_rate: 18 }), ctx);
    expect(charge).toMatchObject({ net_amount: 25_000, tax_amount: 4_500, total_amount: 29_500 });
  });

  it("ITBIS incluido en el monto se desglosa", () => {
    const { charge } = computeClosingCharge(input({ tax_treatment: "taxable", tax_rate: 18, amount_includes_tax: true, value: 11_800 }), ctx);
    expect(charge).toMatchObject({ net_amount: 10_000, tax_amount: 1_800, total_amount: 11_800 });
  });

  it("exento y sin impuesto no calculan ITBIS aunque venga una tasa", () => {
    expect(computeClosingCharge(input({ tax_treatment: "exempt", tax_rate: 18 }), ctx).charge).toMatchObject({ tax_amount: 0, tax_rate: 0, total_amount: 25_000 });
  });

  it("solo financiado genera interés", () => {
    expect(computeClosingCharge(input({ mode: "paid", interest_on_charge: true }), ctx).charge?.interest_on_charge).toBe(false);
    expect(computeClosingCharge(input({ mode: "financed", interest_on_charge: true }), ctx).charge?.interest_on_charge).toBe(true);
  });

  it("exonerado conserva el importe original, el motivo y quién asume el costo", () => {
    const { charge, error } = computeClosingCharge(input({ mode: "waived", waiver_reason: "Promoción de apertura", waiver_cost_borne_by: "dealer" }), ctx);
    expect(error).toBeUndefined();
    expect(charge).toMatchObject({ mode: "waived", total_amount: 25_000, waiver_reason: "Promoción de apertura", waiver_cost_borne_by: "dealer" });
  });

  it("valida los datos obligatorios", () => {
    expect(computeClosingCharge(input({ concept: "" }), ctx).error).toMatch(/concepto/);
    expect(computeClosingCharge(input({ value: 0 }), ctx).error).toMatch(/mayor que cero/);
    expect(computeClosingCharge(input({ basis: "percent_leg", value: 120 }), ctx).error).toMatch(/100/);
    expect(computeClosingCharge(input({ beneficiary_kind: "third_party" }), ctx).error).toMatch(/tercero/);
    expect(computeClosingCharge(input({ tax_treatment: "taxable", tax_rate: 0 }), ctx).error).toMatch(/ITBIS/);
    expect(computeClosingCharge(input({ mode: "waived" }), ctx).error).toMatch(/motivo/);
    expect(computeClosingCharge(input({ mode: "financed" }), { ...ctx, legTermMonths: 0 }).error).toMatch(/plazo/);
    expect(computeClosingCharge(input({ mode: "paid" }), { ...ctx, legTermMonths: 0 }).error).toBeUndefined();
  });
});

describe("computeLegWithCharges", () => {
  const leg = { principal: 700_000, annualRatePct: 12, months: 36 };
  const charge = (overrides: Partial<{ mode: "paid" | "financed" | "waived"; interest_on_charge: boolean; total_amount: number }> = {}) => ({
    mode: "financed" as const,
    interest_on_charge: true,
    total_amount: 25_000,
    ...overrides
  });

  it("sin cargos es el calendario normal del tramo", () => {
    const result = computeLegWithCharges(leg, []);
    expect(result.portion.principal).toBe(700_000);
    expect(result.schedule).toHaveLength(36);
    expect(result.totalScheduled).toBe(result.portion.total);
  });

  it("pagado: se cobra al cierre y el calendario no cambia", () => {
    const result = computeLegWithCharges(leg, [charge({ mode: "paid" })]);
    expect(result.paidAtClosing).toBe(25_000);
    expect(result.financedTotal).toBe(0);
    expect(result.schedule).toEqual(computeLegWithCharges(leg, []).schedule);
  });

  it("exonerado: no cobra ni financia y registra lo condonado", () => {
    const result = computeLegWithCharges(leg, [charge({ mode: "waived" })]);
    expect(result.waivedTotal).toBe(25_000);
    expect(result.paidAtClosing).toBe(0);
    expect(result.portion.principal).toBe(700_000);
  });

  it("financiado con interés entra al capital y el calendario cuadra", () => {
    const result = computeLegWithCharges(leg, [charge()]);
    expect(result.financedTotal).toBe(25_000);
    expect(result.portion.principal).toBe(725_000);
    expect(result.totalScheduled).toBe(result.portion.total);
  });

  it("financiado sin interés: capital con interés más el cargo repartido sin interés", () => {
    const plain = computeLegWithCharges(leg, []);
    const result = computeLegWithCharges(leg, [charge({ interest_on_charge: false })]);
    expect(result.portion.principal).toBe(725_000);
    expect(result.portion.interest).toBe(plain.portion.interest);
    expect(result.portion.total).toBe(Math.round((plain.portion.total + 25_000) * 100) / 100);
    expect(result.totalScheduled).toBe(result.portion.total);
  });

  it("mezcla de financiados con y sin interés y un monto que no divide exacto en centavos", () => {
    const result = computeLegWithCharges({ ...leg, months: 7 }, [charge({ total_amount: 10_000.01, interest_on_charge: false }), charge({ total_amount: 5_000.55 })]);
    expect(result.financedTotal).toBe(15_000.56);
    expect(result.portion.principal).toBe(715_000.56);
    expect(result.totalScheduled).toBe(result.portion.total);
    expect(result.schedule).toHaveLength(7);
  });

  it("tasa cero con y sin interés da el mismo total", () => {
    const a = computeLegWithCharges({ ...leg, annualRatePct: 0 }, [charge()]);
    const b = computeLegWithCharges({ ...leg, annualRatePct: 0 }, [charge({ interest_on_charge: false })]);
    expect(a.portion.total).toBe(725_000);
    expect(b.portion.total).toBe(725_000);
    expect(a.totalScheduled).toBe(725_000);
    expect(b.totalScheduled).toBe(725_000);
  });
});
