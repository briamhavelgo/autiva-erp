import { describe, expect, it } from "vitest";
import { buildDgii606Text, Dgii606ValidationError, summarizeDgii606Text, type Dgii606Document } from "@/lib/dgii-606";

const baseDocument: Dgii606Document = {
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

describe("buildDgii606Text", () => {
  it("reports invoice retentions on the issuance date without a cash payment", () => {
    const text = buildDgii606Text({
      issuerDocument: "999999992",
      period: "202609",
      documents: [{ ...baseDocument, invoice_itbis_retained: 5.4, invoice_isr_retained: 10, invoice_isr_retention_type: 2 }],
      payments: []
    });
    const detail = text.split("\r\n")[1]?.split("|");
    expect([detail?.[6], detail?.[11], detail?.[16], detail?.[17]]).toEqual(["20260920", "5.40", "02", "10.00"]);
  });

  it("creates the pipe-delimited header and the 23 fields in the DGII order", () => {
    const text = buildDgii606Text({ issuerDocument: "999999992", period: "202609", documents: [baseDocument], payments: [] });
    const [header, detail] = text.trimEnd().split("\r\n");

    expect(header).toBe("606|999999992|202609|1");
    expect(detail?.split("|")).toEqual([
      "999999992", "1", "02", "B0100000001", "", "20260920", "", "100.00", "200.00", "300.00",
      "18.00", "0.00", "0.00", "0.00", "18.00", "0.00", "", "0.00", "0.00", "0.00", "0.00", "0.00", "04"
    ]);
  });

  it("converts USD amounts using the stored rate without floating-point cent drift", () => {
    const text = buildDgii606Text({
      issuerDocument: "999999992",
      period: "202609",
      documents: [{ ...baseDocument, currency: "USD", exchange_rate: 59.4415 }],
      payments: []
    });

    expect(text.split("\r\n")[1]?.split("|").slice(7, 11)).toEqual(["5944.15", "11888.30", "17832.45", "1069.95"]);
  });

  it("serializes the perceived ITBIS and ISR fields instead of replacing them with zero", () => {
    const text = buildDgii606Text({
      issuerDocument: "999999992",
      period: "202609",
      documents: [{ ...baseDocument, itbis_perceived: 12.34, isr_perceived: 56.78 }],
      payments: []
    });
    const detail = text.split("\r\n")[1]?.split("|");

    expect(detail?.[15]).toBe("12.34");
    expect(detail?.[18]).toBe("56.78");
  });

  it("repeats the original invoice data in a later period when payment retentions are reported", () => {
    const text = buildDgii606Text({
      issuerDocument: "999999992",
      period: "202610",
      documents: [baseDocument],
      payments: [{
        document_id: "doc-1", paid_at: "2026-10-05", amount_paid: 100,
        payment_form: 2, exchange_rate: 1, itbis_retained: 5.4,
        isr_retention_type: 2, isr_retained: 15
      }]
    });
    const detail = text.split("\r\n")[1]?.split("|");

    expect(detail?.[5]).toBe("20260920");
    expect(detail?.[6]).toBe("20261005");
    expect(detail?.[11]).toBe("5.40");
    expect(detail?.[16]).toBe("02");
    expect(detail?.[17]).toBe("15.00");
  });

  it("rejects an unverified supplier e-CF instead of exporting it", () => {
    expect(() => buildDgii606Text({
      issuerDocument: "999999992",
      period: "202609",
      documents: [{ ...baseDocument, ncf: "E4100000000001", ecf_status: "pending_review" }],
      payments: []
    })).toThrow(Dgii606ValidationError);
  });

  it("rejects an 11-character value that is not an NCF series B", () => {
    expect(() => buildDgii606Text({
      issuerDocument: "999999992",
      period: "202609",
      documents: [{ ...baseDocument, ncf: "QA000000001" }],
      payments: []
    })).toThrow(/NCF inválido/);
  });

  it("rejects a supplier RNC with an invalid checksum", () => {
    expect(() => buildDgii606Text({
      issuerDocument: "999999992",
      period: "202609",
      documents: [{ ...baseDocument, supplier_document: "999999991" }],
      payments: []
    })).toThrow(/documento del proveedor inválido/);
  });

  it("rejects a supplier cédula with an invalid checksum", () => {
    expect(() => buildDgii606Text({
      issuerDocument: "999999992",
      period: "202609",
      documents: [{ ...baseDocument, supplier_document: "99999999999", supplier_document_type: 2 }],
      payments: []
    })).toThrow(/documento del proveedor inválido/);
  });

  it("rejects an issuer RNC with an invalid checksum", () => {
    expect(() => buildDgii606Text({
      issuerDocument: "999999991",
      period: "202609",
      documents: [{ ...baseDocument, supplier_document: "999999992" }],
      payments: []
    })).toThrow(/documento del emisor inválido/);
  });

  it("rejects retention events on multiple dates in the same reporting period", () => {
    expect(() => buildDgii606Text({
      issuerDocument: "999999992",
      period: "202610",
      documents: [baseDocument],
      payments: [
        { document_id: "doc-1", paid_at: "2026-10-05", amount_paid: 50, payment_form: 2, exchange_rate: 1, itbis_retained: 2, isr_retention_type: null, isr_retained: 0 },
        { document_id: "doc-1", paid_at: "2026-10-10", amount_paid: 50, payment_form: 2, exchange_rate: 1, itbis_retained: 3, isr_retention_type: null, isr_retained: 0 }
      ]
    })).toThrow("B0100000001: tiene pagos en fechas distintas y al menos uno con retención del período 202610; el 606 solo admite una fecha por registro.");
  });

  it("accepts multiple payment dates when no payment-level retentions are reported", () => {
    const text = buildDgii606Text({
      issuerDocument: "999999992",
      period: "202610",
      documents: [{ ...baseDocument, issue_date: "2026-10-01" }],
      payments: [
        { document_id: "doc-1", paid_at: "2026-10-05", amount_paid: 50, payment_form: 2, exchange_rate: 1, itbis_retained: 0, isr_retention_type: null, isr_retained: 0 },
        { document_id: "doc-1", paid_at: "2026-10-10", amount_paid: 50, payment_form: 3, exchange_rate: 1, itbis_retained: 0, isr_retention_type: null, isr_retained: 0 }
      ]
    });
    const detail = text.split("\r\n")[1]?.split("|");

    expect(detail?.[6]).toBe("20261010");
    expect(detail?.[22]).toBe("07");
  });
});

describe("notas de crédito y de débito de proveedor en el 606", () => {
  const credit: Dgii606Document = { ...baseDocument, id: "nc-1", ncf: "B0400000001", modified_ncf: "B0100000001", amount_services: 0, amount_goods: 100, itbis_facturado: 18 };

  it("lleva la nota de crédito con importes positivos y el NCF que modifica", () => {
    const text = buildDgii606Text({ issuerDocument: "999999992", period: "202609", documents: [credit], payments: [] });
    const detail = text.trimEnd().split("\r\n")[1]?.split("|");

    expect(detail?.[3]).toBe("B0400000001");
    expect(detail?.[4]).toBe("B0100000001");
    expect(detail?.slice(7, 15)).toEqual(["0.00", "100.00", "100.00", "18.00", "0.00", "0.00", "0.00", "18.00"]);
  });

  it("rechaza una nota de crédito o de débito sin el NCF que modifica", () => {
    for (const ncf of ["B0400000001", "B0300000001"]) {
      expect(() => buildDgii606Text({ issuerDocument: "999999992", period: "202609", documents: [{ ...credit, ncf, modified_ncf: null }], payments: [] }))
        .toThrow(`${ncf}: la nota requiere el NCF de la factura que modifica.`);
    }
  });

  it("la vista previa resta las notas de crédito del total y del ITBIS", () => {
    const text = buildDgii606Text({ issuerDocument: "999999992", period: "202609", documents: [baseDocument, credit], payments: [] });

    expect(summarizeDgii606Text(text)).toEqual({ records: 2, totalAmount: 200, itbis: 0 });
  });

  it("la vista previa suma las notas de débito como una factura", () => {
    const debit: Dgii606Document = { ...baseDocument, id: "nd-1", ncf: "B0300000001", modified_ncf: "B0100000001", amount_services: 0, amount_goods: 50, itbis_facturado: 9 };
    const text = buildDgii606Text({ issuerDocument: "999999992", period: "202609", documents: [baseDocument, debit], payments: [] });

    expect(summarizeDgii606Text(text)).toEqual({ records: 2, totalAmount: 350, itbis: 27 });
  });
});
