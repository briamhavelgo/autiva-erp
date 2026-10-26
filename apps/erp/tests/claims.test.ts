import { describe, expect, it } from "vitest";
import {
  CLAIM_CATEGORIES,
  CLAIM_CATEGORY_LABELS,
  CLAIM_STATUSES,
  CLAIM_STATUS_LABELS,
  CLAIM_STATUS_VARIANTS,
  claimCategoryLabel,
  claimStatusLabel
} from "@/lib/claims";

describe("claims catalog", () => {
  it("labels every category and status", () => {
    expect(CLAIM_CATEGORIES.every((category) => Boolean(CLAIM_CATEGORY_LABELS[category.value]))).toBe(true);
    expect(CLAIM_STATUSES.every((status) => Boolean(CLAIM_STATUS_LABELS[status.value]))).toBe(true);
    expect(CLAIM_STATUSES.every((status) => Boolean(CLAIM_STATUS_VARIANTS[status.value]))).toBe(true);
  });

  it("formats known values and falls back to the raw value", () => {
    expect(claimCategoryLabel("warranty")).toBe("Garantía");
    expect(claimStatusLabel("in_review")).toBe("En revisión");
    expect(claimCategoryLabel("unknown")).toBe("unknown");
    expect(claimStatusLabel("unknown")).toBe("unknown");
  });
});
