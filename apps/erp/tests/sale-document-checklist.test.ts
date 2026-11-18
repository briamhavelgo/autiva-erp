import { describe, expect, it } from "vitest";
import { buildOrderChecklists, pendingByStage, resolveOrderModalities } from "../src/lib/sale-document-checklist";

const order = (overrides = {}) => ({ saleType: "financed", financingInstitutionName: "BHD", dealerFinancedAmount: 0, legs: [], ...overrides });

describe("modalidades de la orden (mismas reglas que la base de datos)", () => {
  it("contado", () => {
    expect(resolveOrderModalities(order({ saleType: "cash", financingInstitutionName: null })).modalities).toEqual(["bank_cash"]);
  });

  it("financiada por banco, sin tramos", () => {
    expect(resolveOrderModalities(order()).modalities).toEqual(["bank"]);
  });

  it("Alfa Global como institución, sin importar mayúsculas ni espacios", () => {
    expect(resolveOrderModalities(order({ financingInstitutionName: "  ALFA global " })).modalities).toEqual(["alfa_global"]);
  });

  it("financiamiento directo del dealer agrega el adicional", () => {
    expect(resolveOrderModalities(order({ dealerFinancedAmount: 50_000 })).modalities).toEqual(["bank", "bank_additional"]);
  });

  it("con tramos: el primero define la base y los demás agregan el adicional", () => {
    const legs = [
      { position: 2, creditor_kind: "external", entity_name: "Alfa Global" },
      { position: 1, creditor_kind: "external", entity_name: "BHD" }
    ];
    expect(resolveOrderModalities(order({ legs })).modalities).toEqual(["bank", "bank_additional"]);
  });

  it("con tramos: Alfa Global sola", () => {
    expect(resolveOrderModalities(order({ legs: [{ position: 1, creditor_kind: "external", entity_name: "Alfa Global" }] })).modalities).toEqual(["alfa_global"]);
  });

  it("con tramos: solo el dealer usa banco más adicional", () => {
    expect(resolveOrderModalities(order({ legs: [{ position: 1, creditor_kind: "dealer", entity_name: "Dealer" }] })).modalities).toEqual(["bank", "bank_additional"]);
  });

  it("con tramos, el nombre de la orden no manda", () => {
    const legs = [{ position: 1, creditor_kind: "external", entity_name: "BHD" }];
    expect(resolveOrderModalities(order({ financingInstitutionName: "Alfa Global", legs })).modalities).toEqual(["bank"]);
  });
});

describe("checklist", () => {
  const documents = [
    { id: "1", sale_document_code: "conozca_cliente", created_at: "2026-11-10T10:00:00Z", version: 1 },
    { id: "2", sale_document_code: "conozca_cliente", created_at: "2026-11-12T10:00:00Z", version: 2 },
    { id: "3", sale_document_code: null, created_at: "2026-11-12T11:00:00Z" }
  ];

  it("sin política muestra la lista de D2 como vista previa y marca lo recibido", () => {
    const [checklist] = buildOrderChecklists({ modalities: ["bank"], policies: [], documents, hasTradeIn: false });
    expect(checklist?.source).toBe("preview");
    expect(checklist?.policyVersion).toBeNull();
    const kyc = checklist?.items.find((item) => item.code === "conozca_cliente");
    expect(kyc).toMatchObject({ received: true, documentCount: 2, currentVersion: 2, lastReceivedAt: "2026-11-12T10:00:00Z", stages: [] });
    expect(checklist?.received).toBe(1);
    expect(checklist?.pending).toBe((checklist?.items.length ?? 0) - 1);
  });

  it("con política activa usa sus requisitos y etapas", () => {
    const policy = {
      modality: "bank",
      version: 2,
      requirements: [
        { stage: "before_invoice", document_code: "conozca_cliente" },
        { stage: "before_confirm", document_code: "conozca_cliente" },
        { stage: "before_delivery", document_code: "conduce_vehiculo" },
        { stage: "etapa_rara", document_code: "otro" }
      ]
    };
    const [checklist] = buildOrderChecklists({ modalities: ["bank"], policies: [policy], documents, hasTradeIn: false });
    expect(checklist).toMatchObject({ source: "policy", policyVersion: 2 });
    expect(checklist?.items.map((item) => item.code)).toEqual(["conozca_cliente", "conduce_vehiculo"]);
    expect(checklist?.items[0]?.stages).toEqual(["before_confirm", "before_invoice"]);
    expect(checklist?.items[1]).toMatchObject({ received: false, stages: ["before_delivery"] });
  });

  it("una política de otra modalidad no se aplica", () => {
    const [checklist] = buildOrderChecklists({ modalities: ["alfa_global"], policies: [{ modality: "bank", version: 1, requirements: [{ stage: "before_confirm", document_code: "x" }] }], documents: [], hasTradeIn: false });
    expect(checklist?.source).toBe("preview");
  });

  it("la permuta agrega su lista de D2, salvo con Alfa Global, y nunca bloquea", () => {
    const withTradeIn = buildOrderChecklists({ modalities: ["bank"], policies: [], documents: [], hasTradeIn: true });
    expect(withTradeIn.map((checklist) => checklist.modality)).toEqual(["bank", "bank_trade_in"]);
    expect(withTradeIn[1]?.items.every((item) => item.stages.length === 0)).toBe(true);
    expect(buildOrderChecklists({ modalities: ["alfa_global"], policies: [], documents: [], hasTradeIn: true }).map((checklist) => checklist.modality)).toEqual(["alfa_global"]);
  });

  it("lo pendiente por etapa solo cuenta con política activa", () => {
    const policy = {
      modality: "bank",
      version: 1,
      requirements: [
        { stage: "before_confirm", document_code: "conozca_cliente" },
        { stage: "before_invoice", document_code: "conduce_vehiculo" },
        { stage: "before_invoice", document_code: "cuadre_operacion" }
      ]
    };
    const checklists = buildOrderChecklists({ modalities: ["bank"], policies: [policy], documents: [{ id: "1", sale_document_code: "cuadre_operacion", created_at: "2026-11-10T00:00:00Z" }], hasTradeIn: false });
    expect(pendingByStage(checklists)).toEqual({
      before_confirm: ["Formulario conozca su cliente"],
      before_invoice: ["Conduce de vehículo"],
      before_delivery: []
    });
    expect(pendingByStage(buildOrderChecklists({ modalities: ["bank"], policies: [], documents: [], hasTradeIn: false }))).toEqual({ before_confirm: [], before_invoice: [], before_delivery: [] });
  });
});
