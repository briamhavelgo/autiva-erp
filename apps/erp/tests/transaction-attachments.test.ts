import { describe, expect, it } from "vitest";
import {
  buildTransactionAttachmentPath,
  isValidTransactionAttachmentPath,
} from "@/lib/transaction-attachments";

describe("transaction-attachments helpers", () => {
  it("builds and validates dealer/transaction scoped paths", () => {
    const path = buildTransactionAttachmentPath("dealer-1", "tx-1", "uuid-1", "Comprobante Banco.pdf");
    expect(path).toMatch(/^dealer-1\/tx-1\/uuid-1-/);
    expect(isValidTransactionAttachmentPath(path, "dealer-1", "tx-1")).toBe(true);
    expect(isValidTransactionAttachmentPath(path, "dealer-2", "tx-1")).toBe(false);
    expect(isValidTransactionAttachmentPath("dealer-1/tx-1/../secret.pdf", "dealer-1", "tx-1")).toBe(false);
  });
});
