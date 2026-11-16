import type { Json } from "@autiva/database";

export const SALE_FEE_POLICY_DRAFT_RULES = {
  schema_version: 1,
  proposal_reference: ["F-01", "F-02"],
  review_status: "pending_professional_review",
  concept_origin_mapping: "incomplete",
  effective: false,
  rules: {
    imported: { proposal: "informational" },
    local: { proposal: "no_automatic_charge" },
    dealer_purchase: {
      proposal: "included",
      requirements: ["supporting_evidence", "agreed_price"]
    },
    additional: {
      proposal: "additional",
      requirements: ["reason", "finance_approval"],
      currently_blocked: true
    }
  }
} as const satisfies Json;

export type SaleFeeOriginClass = "imported" | "local" | "dealer_purchase" | "excluded";

export type SaleFeePolicyRulesV2 = Omit<typeof SALE_FEE_POLICY_DRAFT_RULES, "schema_version" | "concept_origin_mapping"> & {
  schema_version: 2;
  concept_origin_mapping: "complete" | "incomplete";
  origin_rules: Record<string, SaleFeeOriginClass | null>;
};

const DEFAULT_ORIGIN_CLASSES = new Map<string, SaleFeeOriginClass>([
  ["purchase", "imported"],
  ["import", "imported"],
  ["auction_copart", "imported"],
  ["auction_manheim", "imported"],
  ["dealer_purchase", "dealer_purchase"],
  ["consignment", "excluded"]
]);

export function buildSaleFeePolicyDraftRules(sources: string[]): SaleFeePolicyRulesV2 {
  const origin_rules = Object.fromEntries(
    sources.map((source) => [source, DEFAULT_ORIGIN_CLASSES.get(source) ?? null])
  ) as Record<string, SaleFeeOriginClass | null>;

  return { ...SALE_FEE_POLICY_DRAFT_RULES, schema_version: 2, origin_rules };
}

export function resolveSaleFeeOrigin(source: string, rules: Pick<SaleFeePolicyRulesV2, "origin_rules">): SaleFeeOriginClass | null {
  return Object.prototype.hasOwnProperty.call(rules.origin_rules, source)
    ? rules.origin_rules[source] ?? null
    : null;
}
