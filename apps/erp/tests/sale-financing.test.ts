import { describe, expect, it } from "vitest";
import { annuityPayment, buildAmortizationSchedule, buildFinancingPortion, financingInstitutionForPortion, splitSaleFinancing } from "../src/lib/sale-financing";

describe("sale financing split", () => {
  it("splits the financed amount between bank and dealer", () => {
    const split = splitSaleFinancing({ total: 1_000_000, downPayment: 200_000, dealerAmount: 100_000, saleType: "financed" });
    expect(split.bankAmount).toBe(700_000);
    expect(split.dealerAmount).toBe(100_000);
    expect(split.financedAmount).toBe(800_000);
    expect(split.difference).toBe(0);
    expect(split.error).toBeUndefined();
  });

  it("keeps the old behavior when the dealer does not finance", () => {
    const split = splitSaleFinancing({ total: 750_000, downPayment: 150_000, dealerAmount: 0, saleType: "financed" });
    expect(split.bankAmount).toBe(600_000);
    expect(split.financedAmount).toBe(600_000);
  });

  it("rejects a down payment plus dealer amount above the total", () => {
    const split = splitSaleFinancing({ total: 500_000, downPayment: 300_000, dealerAmount: 250_000, saleType: "financed" });
    expect(split.bankAmount).toBe(0);
    expect(split.difference).toBeLessThan(0);
    expect(split.error).toMatch(/supera el total/);
  });

  it("ignores financing on cash sales", () => {
    const split = splitSaleFinancing({ total: 900_000, downPayment: 900_000, dealerAmount: 120_000, saleType: "cash" });
    expect(split.bankAmount).toBe(0);
    expect(split.dealerAmount).toBe(0);
    expect(split.financedAmount).toBe(0);
  });
});

describe("financing portions", () => {
  it("labels dealer-only financing as the dealer's own financing", () => {
    expect(financingInstitutionForPortion(0, 200_000)).toBe("Financiamiento propio del concesionario");
    expect(financingInstitutionForPortion(800_000, 200_000, "Banco Popular")).toBe("Banco Popular");
    expect(financingInstitutionForPortion(0, 0, null)).toBeNull();
  });

  it("calculates the annuity with interest", () => {
    const portion = buildFinancingPortion(100_000, 12, 12);
    expect(portion.payment).toBe(8_884.88);
    expect(portion.total).toBe(106_618.56);
    expect(portion.interest).toBe(6_618.56);
  });

  it("handles zero rate", () => {
    expect(annuityPayment(120_000, 0, 12)).toBe(10_000);
    expect(buildFinancingPortion(120_000, 0, 12).interest).toBe(0);
  });

  it("keeps zero-interest installments exactly equal to principal after rounding", () => {
    const portion = buildFinancingPortion(200_000, 0, 12);
    const schedule = buildAmortizationSchedule(portion);

    expect(portion.total).toBe(200_000);
    expect(portion.interest).toBe(0);
    expect(schedule).toHaveLength(12);
    expect(schedule.at(-1)).toBe(16_666.63);
    expect(Math.round(schedule.reduce((sum, amount) => sum + amount, 0) * 100)).toBe(Math.round(portion.total * 100));
  });

  it("adjusts the last installment to the recorded total", () => {
    const portion = buildFinancingPortion(100_000, 12, 12);
    const schedule = buildAmortizationSchedule(portion);

    expect(schedule).toHaveLength(12);
    expect(Math.round(schedule.reduce((sum, amount) => sum + amount, 0) * 100)).toBe(Math.round(portion.total * 100));
  });

  it("returns zeros without principal or months", () => {
    expect(buildFinancingPortion(0, 12, 12)).toEqual({ principal: 0, payment: 0, interest: 0, total: 0, months: 0 });
    expect(buildFinancingPortion(50_000, 12, 0).payment).toBe(0);
  });
});
