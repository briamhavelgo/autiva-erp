import { describe, expect, it } from "vitest";
import { findUnmarkedForeignPayables, type ForeignPayableRow } from "@/lib/foreign-payables-609";

const supplier = { name: "Proveedor USA", rnc: "123", country_code: "840", is_foreign: true };
const localSupplier = { name: "Proveedor Local", rnc: "130862346", country_code: "214", is_foreign: false };

function payable(overrides: Partial<ForeignPayableRow>): ForeignPayableRow {
  return {
    id: "p-1",
    description: "Servicio",
    amount: 100,
    currency: "USD",
    status: "open",
    due_date: "2026-11-01",
    is_609_reportable: false,
    suppliers: supplier,
    ...overrides
  };
}

describe("foreign payables 609", () => {
  it("lists only unmarked CxP from foreign suppliers", () => {
    const result = findUnmarkedForeignPayables([
      payable({ id: "open", due_date: "2026-11-02" }),
      payable({ id: "paid", status: "paid", due_date: "2026-10-20" }),
      payable({ id: "cancelled", status: "cancelled" }),
      payable({ id: "marked", is_609_reportable: true }),
      payable({ id: "local", suppliers: localSupplier }),
      payable({ id: "no-supplier", suppliers: null })
    ]);

    expect(result.map((row) => row.id)).toEqual(["paid", "open"]);
    expect(result[0]).toMatchObject({
      supplierName: "Proveedor USA",
      status: "paid",
      currency: "USD"
    });
  });

  it("sorts by due date and leaves null dates at the end", () => {
    const result = findUnmarkedForeignPayables([
      payable({ id: "no-date", due_date: null }),
      payable({ id: "later", due_date: "2026-12-01" }),
      payable({ id: "sooner", due_date: "2026-11-01" })
    ]);

    expect(result.map((row) => row.id)).toEqual(["sooner", "later", "no-date"]);
  });

  it("coerces the numeric amount", () => {
    const result = findUnmarkedForeignPayables([payable({ amount: "150.50" as unknown as number })]);
    expect(result[0]?.amount).toBe(150.5);
  });
});
