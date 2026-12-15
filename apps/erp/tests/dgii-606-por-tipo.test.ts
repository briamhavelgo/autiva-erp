import { describe, expect, it } from "vitest";
import { buildDgii606Text, summarizeDgii606ByType, summarizeDgii606Text, type Dgii606Document } from "@/lib/dgii-606";

const base: Dgii606Document = {
  id: "doc-1",
  supplier_name: "Proveedor de prueba",
  supplier_document: "999999992",
  supplier_document_type: 1,
  ncf: "B0100000001",
  modified_ncf: null,
  issue_date: "2026-09-20",
  expense_type: 2,
  currency: "DOP",
  exchange_rate: 1,
  amount_services: 100,
  amount_goods: 200,
  itbis_facturado: 18,
  itbis_proportionality: 0,
  itbis_to_cost: 0,
  itbis_perceived: 0,
  isr_perceived: 0,
  isc: 0,
  other_taxes: 0,
  legal_tip: 0,
  default_payment_form: 4,
  ecf_status: "not_applicable",
  source_file_path: "dealer/doc-1/factura.pdf"
};

const build = (documents: Dgii606Document[]) => buildDgii606Text({ issuerDocument: "999999992", period: "202609", documents, payments: [] });

describe("summarizeDgii606ByType", () => {
  it("un solo tipo: cantidad, monto e ITBIS", () => {
    const text = build([base, { ...base, id: "doc-2", ncf: "B0100000002", amount_services: 0, amount_goods: 50, itbis_facturado: 9 }]);

    expect(summarizeDgii606ByType(text)).toEqual([{ type: "B01", count: 2, totalAmount: 350, itbis: 27 }]);
  });

  it("separa los tipos y los ordena por prefijo", () => {
    const text = build([
      { ...base, id: "a", ncf: "B1500000001", amount_services: 10, amount_goods: 0, itbis_facturado: 1.8 },
      { ...base, id: "b", ncf: "B1100000001", amount_services: 20, amount_goods: 0, itbis_facturado: 0 },
      base,
      { ...base, id: "c", ncf: "B0100000002", amount_services: 5, amount_goods: 0, itbis_facturado: 0.9 }
    ]);

    expect(summarizeDgii606ByType(text)).toEqual([
      { type: "B01", count: 2, totalAmount: 305, itbis: 18.9 },
      { type: "B11", count: 1, totalAmount: 20, itbis: 0 },
      { type: "B15", count: 1, totalAmount: 10, itbis: 1.8 }
    ]);
  });

  it("la nota de crédito resta en su propio tipo y la suma de los tipos coincide con el total", () => {
    const credit: Dgii606Document = { ...base, id: "nc", ncf: "B0400000001", modified_ncf: "B0100000001", amount_services: 0, amount_goods: 100, itbis_facturado: 18 };
    const text = build([base, credit]);
    const byType = summarizeDgii606ByType(text);

    expect(byType).toEqual([
      { type: "B01", count: 1, totalAmount: 300, itbis: 18 },
      { type: "B04", count: 1, totalAmount: -100, itbis: -18 }
    ]);
    const summary = summarizeDgii606Text(text);
    expect(byType.reduce((sum, entry) => sum + entry.count, 0)).toBe(summary.records);
    expect(byType.reduce((sum, entry) => sum + entry.totalAmount, 0)).toBe(summary.totalAmount);
    expect(byType.reduce((sum, entry) => sum + entry.itbis, 0)).toBe(summary.itbis);
  });

  it("e-CF aceptado cuenta en su tipo (E31)", () => {
    const text = build([base, { ...base, id: "e", ncf: "E310000000001", ecf_status: "accepted" }]);

    expect(summarizeDgii606ByType(text).map((entry) => [entry.type, entry.count])).toEqual([["B01", 1], ["E31", 1]]);
  });

  it("el encabezado no cuenta como registro y un TXT sin detalle da lista vacía", () => {
    expect(summarizeDgii606ByType("606|999999992|202609|0\r\n")).toEqual([]);
  });
});
