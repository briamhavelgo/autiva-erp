import { describe, expect, it } from "vitest";
import { inventoryValueByCurrency, ownInventoryValueByCurrency } from "@/lib/inventory-value";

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

describe("ownInventoryValueByCurrency", () => {
  const rows = [
    { id: "own-1", list_price: 900000, list_currency: "DOP" },
    { id: "own-2", list_price: 20000, list_currency: "USD" },
    { id: "consigned-1", list_price: 1000000, list_currency: "DOP" }
  ];

  it("no mezcla la valoración de una unidad consignada con el inventario propio", () => {
    expect(ownInventoryValueByCurrency(rows, new Set(["consigned-1"]))).toEqual({ DOP: 900000, USD: 20000 });
  });

  it("excluye la consignada aunque esté reservada por una orden abierta", () => {
    const reserved = [...rows, { id: "consigned-2", list_price: 500000, list_currency: "DOP" }];
    expect(ownInventoryValueByCurrency(reserved, new Set(["consigned-1", "consigned-2"]))).toEqual({ DOP: 900000, USD: 20000 });
  });

  it("suma todo cuando no hay consignaciones vigentes", () => {
    expect(ownInventoryValueByCurrency(rows, new Set())).toEqual({ DOP: 1900000, USD: 20000 });
  });
});
