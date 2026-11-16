import { describe, expect, it } from "vitest";
import { computeClosingCosts } from "../src/lib/closing-costs";

const base = { principal: 700_000, annualRatePct: 12, months: 36, closingCost: 25_000, interestOnClosingCost: true };

describe("closing costs", () => {
  it("paid: se cobra al cierre y no cambia el financiamiento", () => {
    const withCost = computeClosingCosts({ ...base, mode: "paid" });
    const without = computeClosingCosts({ ...base, closingCost: 0, mode: "paid" });
    expect(withCost.paidAtClosing).toBe(25_000);
    expect(withCost.financedClosingCost).toBe(0);
    expect(withCost.schedule).toEqual(without.schedule);
    expect(withCost.portion).toEqual(without.portion);
  });

  it("waived: no cobra ni financia y registra lo exonerado", () => {
    const result = computeClosingCosts({ ...base, mode: "waived" });
    expect(result.waivedAmount).toBe(25_000);
    expect(result.paidAtClosing).toBe(0);
    expect(result.financedClosingCost).toBe(0);
    expect(result.schedule).toEqual(computeClosingCosts({ ...base, closingCost: 0, mode: "waived" }).schedule);
  });

  it("financed con interés: el cargo entra al principal y el calendario cuadra con el total", () => {
    const result = computeClosingCosts({ ...base, mode: "financed" });
    expect(result.financedClosingCost).toBe(25_000);
    expect(result.portion.principal).toBe(725_000);
    expect(result.schedule).toHaveLength(36);
    expect(result.totalScheduled).toBe(result.portion.total);
    expect(result.portion.interest).toBe(Math.round((result.portion.total - 725_000) * 100) / 100);
  });

  it("financed sin interés: capital con interés más cargo repartido sin interés", () => {
    const plain = computeClosingCosts({ ...base, closingCost: 0, mode: "financed" });
    const result = computeClosingCosts({ ...base, mode: "financed", interestOnClosingCost: false });
    expect(result.portion.interest).toBe(plain.portion.interest);
    expect(result.portion.total).toBe(Math.round((plain.portion.total + 25_000) * 100) / 100);
    expect(result.totalScheduled).toBe(result.portion.total);
    expect(result.schedule).toHaveLength(36);
  });

  it("redondeo: un cargo que no divide exacto en centavos igual cuadra", () => {
    const result = computeClosingCosts({ ...base, closingCost: 10_000.01, months: 7, mode: "financed", interestOnClosingCost: false });
    expect(result.totalScheduled).toBe(result.portion.total);
    expect(result.schedule.every((amount) => Math.round(amount * 100) === amount * 100 || Math.abs(Math.round(amount * 100) - amount * 100) < 1e-6)).toBe(true);
  });

  it("tasa cero con y sin interés da el mismo total", () => {
    const a = computeClosingCosts({ ...base, annualRatePct: 0, mode: "financed", interestOnClosingCost: true });
    const b = computeClosingCosts({ ...base, annualRatePct: 0, mode: "financed", interestOnClosingCost: false });
    expect(a.portion.total).toBe(725_000);
    expect(b.portion.total).toBe(725_000);
    expect(a.totalScheduled).toBe(725_000);
    expect(b.totalScheduled).toBe(725_000);
    expect(a.portion.interest).toBe(0);
  });

  it("financed sin financiamiento o sin plazo da error", () => {
    expect(computeClosingCosts({ ...base, months: 0, mode: "financed" }).error).toBeTruthy();
    expect(computeClosingCosts({ ...base, principal: 0, mode: "financed" }).error).toBeTruthy();
    expect(computeClosingCosts({ ...base, months: 0, mode: "paid" }).error).toBeUndefined();
  });

  it("rechaza montos negativos o no numéricos", () => {
    expect(computeClosingCosts({ ...base, closingCost: -1, mode: "paid" }).error).toBeTruthy();
    expect(computeClosingCosts({ ...base, closingCost: Number.NaN, mode: "paid" }).error).toBeTruthy();
  });
});
