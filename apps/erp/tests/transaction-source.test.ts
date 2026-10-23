import { describe, expect, it } from "vitest";
import { parseTransactionSource } from "@/lib/transaction-source";

describe("parseTransactionSource", () => {
  it("parses bank and cash sources", () => {
    expect(parseTransactionSource("bank:abc")).toEqual({ kind: "bank", id: "abc" });
    expect(parseTransactionSource("cash:123")).toEqual({ kind: "cash", id: "123" });
  });

  it("rejects invalid sources", () => {
    expect(parseTransactionSource("")).toBeNull();
    expect(parseTransactionSource("bank:")).toBeNull();
    expect(parseTransactionSource("card:abc")).toBeNull();
    expect(parseTransactionSource("bank:a:b")).toBeNull();
  });
});
