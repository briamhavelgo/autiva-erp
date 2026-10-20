import { describe, expect, it } from "vitest";
import { buildDgii607Text, Dgii607ValidationError, type Dgii607Invoice } from "@/lib/dgii-607";

const baseInvoice: Dgii607Invoice = {
  id: "inv-1",
  ncf: "B0100000001",
  issue_date: "2026-09-20",
  currency: "DOP",
  exchange_rate: 1,
  monto_facturado: 300,
  otros_impuestos: 0,
  itbis_facturado: 54,
  total: 354,
  customer_document: "999999992",
  customer_document_type: 1,
  payments: { efectivo: 0, transferencia: 354, tarjeta: 0, credito: 0, bonos: 0, permuta: 0, otras: 0 }
};

describe("buildDgii607Text", () => {
  it("creates the pipe-delimited header and the 23 fields in the official 607 order", () => {
    const result = buildDgii607Text({ issuerDocument: "999999992", period: "202609", invoices: [baseInvoice] });
    const [header, detail] = result.text.trimEnd().split("\r\n");

    expect(header).toBe("607|999999992|202609|1");
    expect(result.recordCount).toBe(1);
    expect(detail?.split("|")).toEqual([
      "999999992", "1", "B0100000001", "", "01", "20260920", "", "300.00", "54.00",
      "0.00", "0.00", "0.00", "0.00", "0.00", "0.00", "0.00",
      "0.00", "354.00", "0.00", "0.00", "0.00", "0.00", "0.00"
    ]);
  });

  it("excludes consumo invoices below RD$250,000 and reports how many were omitted", () => {
    const consumo: Dgii607Invoice = {
      ...baseInvoice,
      ncf: "B0200000001",
      monto_facturado: 211_864.40,
      itbis_facturado: 38_135.59,
      total: 249_999.99,
      customer_document: "00113918205",
      customer_document_type: 2,
      payments: { efectivo: 249_999.99, transferencia: 0, tarjeta: 0, credito: 0, bonos: 0, permuta: 0, otras: 0 }
    };
    const result = buildDgii607Text({ issuerDocument: "999999992", period: "202609", invoices: [consumo, baseInvoice] });

    expect(result.recordCount).toBe(1);
    expect(result.excludedConsumo).toBe(1);
    expect(result.excludedAmountDop).toBe(249_999.99);
    expect(result.text).not.toContain("B0200000001");
  });

  it("includes consumo invoices from RD$250,000 with the buyer's cédula", () => {
    const consumo: Dgii607Invoice = {
      ...baseInvoice,
      ncf: "B0200000002",
      monto_facturado: 254_237.29,
      itbis_facturado: 45_762.71,
      total: 300_000,
      customer_document: "00113918205",
      customer_document_type: 2,
      payments: { efectivo: 0, transferencia: 0, tarjeta: 0, credito: 180_000, bonos: 0, permuta: 0, otras: 120_000 }
    };
    const result = buildDgii607Text({ issuerDocument: "999999992", period: "202609", invoices: [consumo] });
    const detail = result.text.split("\r\n")[1]?.split("|");

    expect(result.recordCount).toBe(1);
    expect(detail?.[0]).toBe("00113918205");
    expect(detail?.[1]).toBe("2");
    expect(detail?.[19]).toBe("180000.00");
    expect(detail?.[22]).toBe("120000.00");
  });

  it("blocks a consumo invoice from RD$250,000 without the buyer's identification", () => {
    const consumo: Dgii607Invoice = {
      ...baseInvoice,
      ncf: "B0200000003",
      total: 250_000,
      customer_document: null,
      customer_document_type: null,
      payments: { efectivo: 250_000, transferencia: 0, tarjeta: 0, credito: 0, bonos: 0, permuta: 0, otras: 0 }
    };

    expect(() => buildDgii607Text({ issuerDocument: "999999992", period: "202609", invoices: [consumo] }))
      .toThrowError(/requiere la identificación del comprador/);
  });

  it("rejects a payment split that does not add up to the invoice total", () => {
    const invoice = { ...baseInvoice, payments: { ...baseInvoice.payments, transferencia: 300 } };

    expect(() => buildDgii607Text({ issuerDocument: "999999992", period: "202609", invoices: [invoice] }))
      .toThrowError(/no coincide con el total de la factura/);
  });

  it("converts USD amounts with the stored rate without floating-point cent drift", () => {
    const invoice: Dgii607Invoice = {
      ...baseInvoice,
      currency: "USD",
      exchange_rate: 59.4415,
      monto_facturado: 100,
      itbis_facturado: 18,
      total: 118,
      payments: { efectivo: 0, transferencia: 0, tarjeta: 0, credito: 0, bonos: 0, permuta: 0, otras: 118 }
    };
    const detail = buildDgii607Text({ issuerDocument: "999999992", period: "202609", invoices: [invoice] })
      .text.split("\r\n")[1]?.split("|");

    expect(detail?.[7]).toBe("5944.15");
    expect(detail?.[8]).toBe("1069.95");
    expect(detail?.[22]).toBe("7014.10");
  });

  it("excludes e-CF sales (already reported online to the DGII) and counts them", () => {
    const ecf = { ...baseInvoice, id: "inv-ecf", ncf: "E310000000001" };
    const result = buildDgii607Text({ issuerDocument: "999999992", period: "202609", invoices: [ecf, baseInvoice] });

    expect(result.recordCount).toBe(1);
    expect(result.excludedEcf).toBe(1);
    expect(result.text).not.toContain("E310000000001");
  });

  it("reports placa/marbete/CO2 style taxes in the Otros Impuestos field", () => {
    const invoice: Dgii607Invoice = {
      ...baseInvoice,
      monto_facturado: 300,
      otros_impuestos: 71.32,
      itbis_facturado: 54,
      total: 425.32,
      payments: { efectivo: 0, transferencia: 425.32, tarjeta: 0, credito: 0, bonos: 0, permuta: 0, otras: 0 }
    };
    const detail = buildDgii607Text({ issuerDocument: "999999992", period: "202609", invoices: [invoice] })
      .text.split("\r\n")[1]?.split("|");

    expect(detail?.[14]).toBe("71.32");
    expect(detail?.[7]).toBe("300.00");
  });

  it("orders detail rows by issue date and rejects an invalid NCF", () => {
    const later = { ...baseInvoice, id: "inv-2", ncf: "B0100000002", issue_date: "2026-09-25" };
    const result = buildDgii607Text({ issuerDocument: "999999992", period: "202609", invoices: [later, baseInvoice] });

    expect(result.text.trimEnd().split("\r\n")[1]).toContain("B0100000001");
    expect(() => buildDgii607Text({
      issuerDocument: "999999992",
      period: "202609",
      invoices: [{ ...baseInvoice, ncf: "X0100000001" }]
    })).toThrowError(Dgii607ValidationError);
  });

  it("requires a valid issuer document and at least one record", () => {
    expect(() => buildDgii607Text({ issuerDocument: "12345", period: "202609", invoices: [baseInvoice] }))
      .toThrowError(/RNC de 9 dígitos o cédula de 11 dígitos/);
    expect(() => buildDgii607Text({ issuerDocument: "999999992", period: "202609", invoices: [] }))
      .toThrowError(/No hay operaciones 607/);
  });
});
