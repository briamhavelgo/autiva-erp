import { describe, expect, it } from "vitest";
import { hasExceededRowLimit } from "@/lib/bank-reconciliation-pagination";

describe("bank reconciliation pagination", () => {
  it("does not emit a summary when either source exceeds the row limit", () => {
    for (const counts of [[3, 0], [0, 3]]) {
      let summaryEmitted = false;
      if (!hasExceededRowLimit(counts, 2)) summaryEmitted = true;
      expect(summaryEmitted).toBe(false);
    }
  });

  it("allows a summary at the limit when the extra-row probe confirms completeness", () => {
    expect(hasExceededRowLimit([2, 0], 2)).toBe(false);
  });
});
