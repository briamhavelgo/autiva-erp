import { describe, expect, it } from "vitest";
import {
  bankChargeTypeLabel,
  calculateSuggestedBankTax015,
  isBankChargeType,
} from "@/lib/bank-charges";

describe("bank-charges helpers", () => {
  it("calculates 0.15% rounded to 2 decimals", () => {
    expect(calculateSuggestedBankTax015(10000)).toBe(15);
    expect(calculateSuggestedBankTax015(12345.67)).toBe(18.52);
    expect(calculateSuggestedBankTax015(0)).toBe(0);
    expect(calculateSuggestedBankTax015(-500)).toBe(0);
  });

  it("validates and labels bank charge types", () => {
    expect(isBankChargeType("tax_015")).toBe(true);
    expect(isBankChargeType("bank_fee")).toBe(true);
    expect(isBankChargeType("other_charge")).toBe(true);
    expect(isBankChargeType("unknown")).toBe(false);

    expect(bankChargeTypeLabel("tax_015")).toBe("Impuesto 0.15 %");
    expect(bankChargeTypeLabel("bank_fee")).toBe("Comisión bancaria");
    expect(bankChargeTypeLabel(null)).toBe("Sin clasificar");
  });
});
