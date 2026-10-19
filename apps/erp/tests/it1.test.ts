import { describe, expect, it } from "vitest";
import { buildIr17RetentionSummary, computeIt1Totals, convertTaxAmountToDop, It1ExchangeRateError, TaxReportDataError } from "@/lib/it1";

const base = {
  itbisVentas: 180000,
  itbisComprasFacturado: 100000,
  itbisLlevadoAlCosto: 10000,
  itbisProporcionalidad: 2000,
  itbisPercibido: 5000,
  itbisRetenidoPorTerceros: 0,
  saldoAnterior: 0
};

describe("computeIt1Totals", () => {
  it("computes the purchase credit and the estimated payment", () => {
    const totals = computeIt1Totals(base);
    expect(totals.itbisAdelantar).toBe(88000);
    expect(totals.itbisAPagar).toBe(97000);
  });

  it("treats ITBIS withheld by customers as a credit", () => {
    expect(computeIt1Totals({ ...base, itbisRetenidoPorTerceros: 1500 }).itbisAPagar).toBe(95500);
  });

  it("applies a previous credit balance once and separates the remaining credit", () => {
    expect(computeIt1Totals({ ...base, saldoAnterior: 100000 })).toMatchObject({
      itbisAPagar: 0,
      saldoAFavor: 3000
    });
  });
});

describe("convertTaxAmountToDop", () => {
  it("converts USD fiscal amounts with the stored exchange rate", () => {
    expect(convertTaxAmountToDop(18, "USD", 60, "ITBIS factura USD")).toBe(1080);
  });

  it("rejects a missing or invalid USD exchange rate with the source label", () => {
    expect(() => convertTaxAmountToDop(18, "USD", null, "ITBIS factura USD")).toThrowError(It1ExchangeRateError);
    expect(() => convertTaxAmountToDop(18, "USD", 0, "ITBIS factura USD")).toThrow("ITBIS factura USD");
    expect(() => convertTaxAmountToDop(18, "USD", Number.NaN, "ITBIS factura USD")).toThrowError(It1ExchangeRateError);
  });

  it("rejects unsupported currency and non-finite amounts instead of misreporting DOP", () => {
    expect(() => convertTaxAmountToDop(18, "EUR", 60, "Factura extranjera")).toThrow("moneda EUR no está soportada");
    expect(() => convertTaxAmountToDop(Number.NaN, "DOP", null, "Factura local")).toThrowError(TaxReportDataError);
  });
});

describe("buildIr17RetentionSummary", () => {
  it("adds 609 retentions by type and excludes a payment already represented by a supplier event", () => {
    const result = buildIr17RetentionSummary({
      supplierPayments: [
        { paymentId: "payment-shared", currency: "USD", exchangeRate: 60, isrRetentionType: 2, isrRetained: 10 }
      ],
      foreignPayments: [
        { paymentId: "payment-shared", currency: "USD", exchangeRate: 60, isrRetentionType: 2, isrRetained: 10 },
        { paymentId: "payment-609", currency: "USD", exchangeRate: 60, isrRetentionType: 3, isrRetained: 5 }
      ]
    });

    expect(result.total).toBe(900);
    expect(result.byType).toEqual([
      { tipo: 2, count: 1, total: 600 },
      { tipo: 3, count: 1, total: 300 }
    ]);
  });

  it("rejects invalid retention types and missing types for retained ISR", () => {
    expect(() => buildIr17RetentionSummary({
      supplierPayments: [{ paymentId: "bad-type", currency: "DOP", exchangeRate: 1, isrRetentionType: 10, isrRetained: 100 }],
      foreignPayments: []
    })).toThrow("tipo de retención debe estar entre 1 y 9");
    expect(() => buildIr17RetentionSummary({
      supplierPayments: [],
      foreignPayments: [{ paymentId: "missing-type", currency: "DOP", exchangeRate: 1, isrRetentionType: null, isrRetained: 100 }]
    })).toThrow("una retención requiere su tipo");
  });
});
