import { describe, expect, it } from "vitest";
import {
  SALE_FEE_POLICY_DRAFT_RULES,
  buildSaleFeePolicyDraftRules,
  resolveSaleFeeOrigin
} from "@/lib/sale-fee-policy-draft";

describe("sale fee policy v2 origin rules", () => {
  it("uses reviewed defaults only for the source values present in this dealer", () => {
    const rules = buildSaleFeePolicyDraftRules([
      "purchase",
      "import",
      "auction_copart",
      "auction_manheim",
      "dealer_purchase",
      "consignment",
      "trade_in",
      "unrecognized"
    ]);

    expect(rules.schema_version).toBe(2);
    expect(rules.origin_rules).toEqual({
      purchase: "imported",
      import: "imported",
      auction_copart: "imported",
      auction_manheim: "imported",
      dealer_purchase: "dealer_purchase",
      consignment: "excluded",
      trade_in: null,
      unrecognized: null
    });
    expect(resolveSaleFeeOrigin("trade_in", rules)).toBeNull();
    expect(resolveSaleFeeOrigin("unrecognized", rules)).toBeNull();
  });

  it("uses an explicitly selected local class instead of the proposal default", () => {
    const rules = buildSaleFeePolicyDraftRules(["purchase"]);
    rules.origin_rules.purchase = "local";

    expect(resolveSaleFeeOrigin("purchase", rules)).toBe("local");
  });

  it("fails closed when a runtime origin entry is undefined", () => {
    const rules = buildSaleFeePolicyDraftRules(["purchase"]);
    (rules.origin_rules as Record<string, "imported" | "local" | "dealer_purchase" | "excluded" | null | undefined>).purchase = undefined;

    expect(resolveSaleFeeOrigin("purchase", rules)).toBeNull();
  });

  it("keeps the v1 draft unchanged and additional charges blocked in v2", () => {
    const rules = buildSaleFeePolicyDraftRules(["purchase"]);

    expect(SALE_FEE_POLICY_DRAFT_RULES.schema_version).toBe(1);
    expect(rules.rules.additional.currently_blocked).toBe(true);
    expect(rules.rules.imported.proposal).toBe("informational");
    expect(rules.rules.local.proposal).toBe("no_automatic_charge");
    expect(rules.rules.dealer_purchase.proposal).toBe("included");
    expect(rules.effective).toBe(false);
  });
});
