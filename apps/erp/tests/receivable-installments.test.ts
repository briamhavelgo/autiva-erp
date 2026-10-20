import { describe, expect, it } from "vitest";
import { installmentSettlement } from "@/lib/receivable-installments";

describe("installmentSettlement", () => {
  it("treats an adjusted installment as settled and not collectible", () => {
    expect(installmentSettlement("adjusted", 0)).toBe("adjusted");
  });

  it("keeps installments with an open positive balance collectible", () => {
    expect(installmentSettlement("pending", 125)).toBe("collectible");
    expect(installmentSettlement("overdue", 125)).toBe("collectible");
  });

  it("does not collect paid or unknown states", () => {
    expect(installmentSettlement("paid", 0)).toBe("paid");
    expect(installmentSettlement("unexpected", 125)).toBe("unavailable");
  });
});
