import { describe, expect, it } from "vitest";
import { computeIt1Totals } from "@/lib/it1";

const base = {
  itbisVentas: 180000,
  itbisComprasFacturado: 100000,
  itbisLlevadoAlCosto: 10000,
  itbisProporcionalidad: 2000,
  itbisPercibido: 5000,
  itbisRetenidoPorTerceros: 0
};

describe("computeIt1Totals", () => {
  it("computes the purchase credit and the estimated payment", () => {
    const totals = computeIt1Totals(base);
    expect(totals.itbisAdelantar).toBe(88000);
    expect(totals.itbisAPagar).toBe(95000);
  });

  it("treats ITBIS withheld by customers as a credit", () => {
    expect(computeIt1Totals({ ...base, itbisRetenidoPorTerceros: 1500 }).itbisAPagar).toBe(93500);
  });
});
