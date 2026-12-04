import { describe, expect, it } from "vitest";
import { receiptAmountSuggestion, receiptCashLimit } from "@/lib/receivable-payment-amount";

describe("receiptCashLimit", () => {
  it("subtracts retained ITBIS from the installment balance in cents", () => {
    expect(receiptCashLimit(200, 10)).toBe(190);
    expect(receiptCashLimit(0.3, 0.1)).toBe(0.2);
  });

  it("never returns a negative cash limit", () => {
    expect(receiptCashLimit(10, 10)).toBe(0);
    expect(receiptCashLimit(10, 10.01)).toBe(0);
    expect(receiptCashLimit(10, -1)).toBe(10);
  });

  it("updates the suggestion unless the user already edited the amount", () => {
    expect(receiptAmountSuggestion(200, 10, "200.00", false)).toBe("190.00");
    expect(receiptAmountSuggestion(200, 10, "125.00", true)).toBe("125.00");
  });
});
