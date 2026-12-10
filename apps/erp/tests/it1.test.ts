import { describe, expect, it } from "vitest";
import { buildIr17RetentionSummary, computeIt1Totals, computePurchaseItbis, computeSalesItbis, convertTaxAmountToDop, It1ExchangeRateError, TaxReportDataError } from "@/lib/it1";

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

describe("computeSalesItbis", () => {
  const invoice = (id: string, itbis: number, extra: Record<string, unknown> = {}) => ({ id, itbis, currency: "DOP", exchangeRate: null, ...extra });
  const note = (id: string, ecfType: "E33" | "E34", itbis: number, extra: Record<string, unknown> = {}) => ({ id, ecfType, itbis, currency: "DOP", exchangeRate: null, ...extra });
  const none = new Set<string>();

  it("suma el ITBIS de las facturas emitidas", () => {
    expect(computeSalesItbis({ invoices: [invoice("a", 180), invoice("b", 36.5)], rejectedInvoiceIds: none, adjustments: [] })).toBe(216.5);
  });

  it("excluye las facturas cuyo e-CF fue rechazado por la DGII", () => {
    expect(computeSalesItbis({ invoices: [invoice("a", 180), invoice("b", 36)], rejectedInvoiceIds: new Set(["b"]), adjustments: [] })).toBe(180);
  });

  it("resta las notas de crédito y suma las de débito", () => {
    const total = computeSalesItbis({
      invoices: [invoice("a", 180)],
      rejectedInvoiceIds: none,
      adjustments: [note("n1", "E34", 18), note("n2", "E33", 9)]
    });
    expect(total).toBe(171);
  });

  it("puede quedar negativo cuando las notas del mes superan las ventas", () => {
    expect(computeSalesItbis({ invoices: [], rejectedInvoiceIds: none, adjustments: [note("n1", "E34", 18)] })).toBe(-18);
  });

  it("convierte a DOP las facturas y notas en USD con la tasa de la factura original", () => {
    const total = computeSalesItbis({
      invoices: [invoice("a", 100, { currency: "USD", exchangeRate: 60 })],
      rejectedInvoiceIds: none,
      adjustments: [note("n1", "E34", 10, { currency: "USD", exchangeRate: 60 })]
    });
    expect(total).toBe(5400);
  });

  it("falla con una nota en USD sin tasa de cambio", () => {
    expect(() => computeSalesItbis({ invoices: [], rejectedInvoiceIds: none, adjustments: [note("n1", "E34", 10, { currency: "USD" })] })).toThrow(It1ExchangeRateError);
  });

  it("no exige tasa para una factura rechazada en USD", () => {
    expect(computeSalesItbis({ invoices: [invoice("a", 100, { currency: "USD" })], rejectedInvoiceIds: new Set(["a"]), adjustments: [] })).toBe(0);
  });
});

describe("computePurchaseItbis", () => {
  const purchase = (id: string, documentKind: string, itbisFacturado: number, overrides: Partial<Parameters<typeof computePurchaseItbis>[0][number]> = {}) => ({
    id,
    documentKind,
    currency: "DOP",
    exchangeRate: 1,
    itbisFacturado,
    itbisToCost: 0,
    itbisProportionality: 0,
    itbisPerceived: 0,
    ...overrides
  });

  it("suma facturas y notas de débito y resta las notas de crédito del proveedor", () => {
    const totals = computePurchaseItbis([
      purchase("f1", "invoice", 1000),
      purchase("d1", "debit_note", 90),
      purchase("c1", "credit_note", 180)
    ]);

    expect(totals.facturado).toBe(910);
  });

  it("la nota de crédito resta también lo llevado al costo, la proporcionalidad y lo percibido", () => {
    const totals = computePurchaseItbis([
      purchase("f1", "invoice", 1000, { itbisToCost: 100, itbisProportionality: 50, itbisPerceived: 20 }),
      purchase("c1", "credit_note", 180, { itbisToCost: 20, itbisProportionality: 10, itbisPerceived: 5 })
    ]);

    expect(totals).toEqual({ facturado: 820, llevadoAlCosto: 80, proporcionalidad: 40, percibido: 15 });
  });

  it("convierte las notas en USD con su tasa y falla si falta", () => {
    const usd = purchase("c1", "credit_note", 10, { currency: "USD", exchangeRate: 58.5 });
    expect(computePurchaseItbis([usd]).facturado).toBe(-585);
    expect(() => computePurchaseItbis([{ ...usd, exchangeRate: null }])).toThrow(It1ExchangeRateError);
  });

  it("una nota de crédito mayor que las compras deja el crédito de compras en cero o negativo", () => {
    const totals = computePurchaseItbis([purchase("f1", "invoice", 100), purchase("c1", "credit_note", 180)]);

    expect(totals.facturado).toBe(-80);
    expect(computeIt1Totals({ itbisVentas: 0, itbisComprasFacturado: totals.facturado, itbisLlevadoAlCosto: 0, itbisProporcionalidad: 0, itbisPercibido: 0, itbisRetenidoPorTerceros: 0 })).toEqual({ itbisAdelantar: -80, itbisAPagar: 80, saldoAFavor: 0 });
  });
});
