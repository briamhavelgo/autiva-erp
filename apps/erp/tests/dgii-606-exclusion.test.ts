import { describe, expect, it } from "vitest";
import { buildDgii606Report, buildDgii606Text, Dgii606ValidationError, type Dgii606Document } from "@/lib/dgii-606";

const good: Dgii606Document = {
  id: "doc-good",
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
  source_file_path: "dealer/doc/factura.pdf"
};

const pendingEcf: Dgii606Document = { ...good, id: "doc-ecf", ncf: "E310000000002", ecf_status: "pending_review", issue_date: "2026-09-21" };
const noSupport: Dgii606Document = { ...good, id: "doc-nosupport", ncf: "B0100000003", source_file_path: null, issue_date: "2026-09-22" };

const base = { issuerDocument: "999999992", period: "202609", payments: [] };

describe("buildDgii606Report: errores por documento", () => {
  it("reúne los errores de todos los documentos con problemas, no solo del primero", () => {
    try {
      buildDgii606Text({ ...base, documents: [good, pendingEcf, noSupport] });
      throw new Error("debía fallar");
    } catch (error) {
      expect(error).toBeInstanceOf(Dgii606ValidationError);
      const failure = error as Dgii606ValidationError;
      expect(failure.documentIssues.map((item) => item.document_id)).toEqual(["doc-ecf", "doc-nosupport"]);
      expect(failure.documentIssues[0]).toMatchObject({ ncf: "E310000000002" });
      expect(failure.issues).toHaveLength(2);
    }
  });

  it("deja fuera los documentos excluidos que fallan y devuelve cuáles quedaron fuera", () => {
    const { text, excluded } = buildDgii606Report({ ...base, documents: [good, pendingEcf, noSupport], excludedDocumentIds: new Set(["doc-ecf", "doc-nosupport"]) });

    expect(text.split("\r\n")[0]).toBe("606|999999992|202609|1");
    expect(text).toContain("B0100000001");
    expect(text).not.toContain("E310000000002");
    expect(excluded.map((item) => item.document_id)).toEqual(["doc-ecf", "doc-nosupport"]);
    expect(excluded[0]?.issues[0]).toMatch(/e-CF/);
  });

  it("sigue fallando por los documentos con errores que no se excluyeron", () => {
    try {
      buildDgii606Report({ ...base, documents: [good, pendingEcf, noSupport], excludedDocumentIds: new Set(["doc-ecf"]) });
      throw new Error("debía fallar");
    } catch (error) {
      expect((error as Dgii606ValidationError).documentIssues.map((item) => item.document_id)).toEqual(["doc-nosupport"]);
    }
  });

  it("no excluye un documento que ya no tiene errores: vuelve a entrar al archivo", () => {
    const { text, excluded } = buildDgii606Report({ ...base, documents: [good, { ...pendingEcf, ecf_status: "accepted" }], excludedDocumentIds: new Set(["doc-ecf"]) });

    expect(excluded).toEqual([]);
    expect(text.split("\r\n")[0]).toBe("606|999999992|202609|2");
  });

  it("ignora ids excluidos que no pertenecen al período", () => {
    const { text, excluded } = buildDgii606Report({ ...base, documents: [good], excludedDocumentIds: new Set(["otro-doc"]) });
    expect(excluded).toEqual([]);
    expect(text.split("\r\n")[0]).toBe("606|999999992|202609|1");
  });

  it("trata los pagos con retención en fechas distintas como error del documento y se puede excluir", () => {
    const payments = [
      { document_id: "doc-good", paid_at: "2026-09-25", amount_paid: 50, payment_form: 2, exchange_rate: 1, itbis_retained: 2, isr_retention_type: null, isr_retained: 0 },
      { document_id: "doc-good", paid_at: "2026-09-28", amount_paid: 50, payment_form: 2, exchange_rate: 1, itbis_retained: 3, isr_retention_type: null, isr_retained: 0 }
    ];
    expect(() => buildDgii606Report({ ...base, documents: [good, { ...good, id: "doc-other", ncf: "B0100000009", issue_date: "2026-09-23" }], payments })).toThrow("B0100000001: tiene pagos en fechas distintas y al menos uno con retención del período 202609; el 606 solo admite una fecha por registro.");

    const { text, excluded } = buildDgii606Report({
      ...base,
      documents: [good, { ...good, id: "doc-other", ncf: "B0100000009", issue_date: "2026-09-23" }],
      payments,
      excludedDocumentIds: new Set(["doc-good"])
    });
    expect(text.split("\r\n")[0]).toBe("606|999999992|202609|1");
    expect(excluded.map((item) => item.ncf)).toEqual(["B0100000001"]);
  });

  it("explica correctamente un solo pago retenido cuando otro pago del período no tuvo retención", () => {
    const payments = [
      { document_id: "doc-good", paid_at: "2026-09-25", amount_paid: 50, payment_form: 2, exchange_rate: 1, itbis_retained: 2, isr_retention_type: null, isr_retained: 0 },
      { document_id: "doc-good", paid_at: "2026-09-28", amount_paid: 50, payment_form: 2, exchange_rate: 1, itbis_retained: 0, isr_retention_type: null, isr_retained: 0 }
    ];

    try {
      buildDgii606Report({ ...base, documents: [good], payments });
      throw new Error("debía fallar");
    } catch (error) {
      expect(error).toBeInstanceOf(Dgii606ValidationError);
      const failure = error as Dgii606ValidationError;
      expect(failure.documentIssues[0]?.issues[0]).toBe("B0100000001: tiene pagos en fechas distintas y al menos uno con retención del período 202609; el 606 solo admite una fecha por registro.");
    }

    const { excluded } = buildDgii606Report({
      ...base,
      documents: [good, { ...good, id: "doc-other", ncf: "B0100000009", issue_date: "2026-09-23" }],
      payments,
      excludedDocumentIds: new Set(["doc-good"])
    });
    expect(excluded[0]?.issues[0]).toBe("B0100000001: tiene pagos en fechas distintas y al menos uno con retención del período 202609; el 606 solo admite una fecha por registro.");
  });

  it("falla si, tras excluir, no queda ninguna operación", () => {
    expect(() => buildDgii606Report({ ...base, documents: [pendingEcf], excludedDocumentIds: new Set(["doc-ecf"]) })).toThrow(/No hay operaciones 606/);
  });

  it("buildDgii606Text mantiene el mismo resultado sin exclusiones", () => {
    expect(buildDgii606Text({ ...base, documents: [good] })).toBe(buildDgii606Report({ ...base, documents: [good] }).text);
  });
});
