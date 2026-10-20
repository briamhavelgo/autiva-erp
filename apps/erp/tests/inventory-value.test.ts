import { describe, expect, it } from "vitest";
import { inventoryValueByCurrency } from "@/lib/inventory-value";

describe("inventoryValueByCurrency", () => {
  it("keeps DOP and USD inventory separate", () => {
    expect(
      inventoryValueByCurrency([
        { list_price: 1000, list_currency: "DOP" },
        { list_price: 2000, list_currency: "USD" },
        { list_price: 500, list_currency: "DOP" }
      ])
    ).toEqual({ DOP: 1500, USD: 2000 });
  });

  it("defaults missing currency to DOP and ignores null prices", () => {
    expect(
      inventoryValueByCurrency([
        { list_price: 1000, list_currency: null },
        { list_price: null, list_currency: "USD" }
      ])
    ).toEqual({ DOP: 1000, USD: 0 });
  });
});
