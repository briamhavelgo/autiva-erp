import { describe, expect, it } from "vitest";
import {
  classifyBankReconciliation,
  summarizeBankReconciliation
} from "@/lib/bank-reconciliation-classification";

describe("classifyBankReconciliation", () => {
  it("classifies relevant transactions using the global matched-line groups", () => {
    const globalStatementLines = [
      { matched_transaction_id: "single", status: "matched" },
      { matched_transaction_id: "conflict", status: "matched", posted_on: "2026-10-31" },
      { matched_transaction_id: "conflict", status: "matched", posted_on: "2026-11-01" },
      { matched_transaction_id: "other", status: "matched" },
      { matched_transaction_id: "single", status: "unmatched" },
      { matched_transaction_id: "unlinked", status: "unmatched" }
    ];
    const classifications = classifyBankReconciliation(
      ["single", "conflict", "other", "unlinked"],
      globalStatementLines
    );

    expect([...classifications]).toEqual([
      ["single", "conciliada"],
      ["conflict", "en conflicto"],
      ["other", "conciliada"],
      ["unlinked", "sin vínculo"]
    ]);
  });

  it("counts conflicted transactions once and excludes them from reconciled and in-transit totals", () => {
    const globalStatementLines = [
      { matched_transaction_id: "conflict", status: "matched", bank_account_id: "account-a", posted_on: "2026-10-31" },
      { matched_transaction_id: "conflict", status: "matched", bank_account_id: "account-b", posted_on: "2026-11-01" },
      { matched_transaction_id: "single", status: "matched" },
      { matched_transaction_id: "unlinked", status: "unmatched" }
    ];
    const classifications = classifyBankReconciliation(
      ["conflict", "single", "unlinked"],
      globalStatementLines
    );

    expect(summarizeBankReconciliation(["conflict", "single", "unlinked"], classifications)).toEqual({
      reconciledCount: 1,
      inTransit: 1,
      conflictCount: 1
    });
  });
});
