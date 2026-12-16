import { describe, expect, it } from "vitest";
import { buildOrderChecklists, pendingByStage, parseResolvedOrderModalities } from "../src/lib/sale-document-checklist";
import { resolveApplicableTradeInRequirements } from "../src/lib/sale-document-compliance";
import { resolveOperationContextFromPersistedOrder } from "../src/lib/document-process-rules";

describe("modalidades resueltas por la base de datos", () => {
  it("acepta solo modalidades conocidas del resolver autoritativo", () => {
    expect(parseResolvedOrderModalities({ base: "financing", additional: true, modalities: ["financing", "bank_additional"] }))
      .toEqual(["financing", "bank_additional"]);
  });

  it("rechaza contexto ausente o inválido para no caer a una clasificación local", () => {
    expect(parseResolvedOrderModalities(null)).toBeNull();
    expect(parseResolvedOrderModalities({ base: "bank", additional: false, modalities: [] })).toBeNull();
    expect(parseResolvedOrderModalities({ base: "unknown", additional: false, modalities: ["bank"] })).toBeNull();
    expect(parseResolvedOrderModalities({ base: "bank", additional: false, modalities: ["alfa_global"] })).toBeNull();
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
    expect(withTradeIn.map((checklist) => checklist.modality)).toEqual(["bank"]);
    expect(withTradeIn[0]?.items.some((item) => item.code === "conduce_vehiculo_recibido")).toBe(true);
    expect(withTradeIn[0]?.items.find((item) => item.code === "conduce_vehiculo_recibido")?.stages).toEqual([]);
    expect(buildOrderChecklists({ modalities: ["financing"], policies: [], documents: [], hasTradeIn: true }).map((checklist) => checklist.modality)).toEqual(["financing"]);
  });

  it("solo bloquea las cuatro permutas activas/aplicables del catálogo efectivo para banco", () => {
    const checklists = buildOrderChecklists({
      modalities: ["bank", "bank_additional"],
      policies: [
        {
          modality: "bank",
          version: 1,
          requirements: [
            { stage: "before_confirm", document_code: "autorizacion_venta_vehiculo_recibido" },
            { stage: "before_invoice", document_code: "venta_firmada_vehiculo_recibido" },
            { stage: "before_confirm", document_code: "conduce_vehiculo_recibido" },
            { stage: "before_confirm", document_code: "pagare_notarial_monto_vehiculo_recibido" }
          ]
        },
        { modality: "bank_additional", version: 1, requirements: [] }
      ],
      activeTradeInRequirements: [
        { code: "autorizacion_venta_vehiculo_recibido", stage: "before_confirm" },
        { code: "pagare_notarial_monto_vehiculo_recibido", stage: "before_invoice" }
      ],
      documents: [],
      hasTradeIn: true
    });

    const bank = checklists[0]!;
    expect(bank.items.filter((item) => item.stages.length > 0).map((item) => [item.code, item.stages])).toEqual([
      ["autorizacion_venta_vehiculo_recibido", ["before_confirm"]],
      ["pagare_notarial_monto_vehiculo_recibido", ["before_invoice"]]
    ]);
    expect(bank.items.map((item) => item.code)).not.toContain("conduce_vehiculo_en_proceso_venta");
    expect(checklists[1]?.items.some((item) => item.code === "autorizacion_venta_vehiculo_recibido")).toBe(false);
    const withStatus = buildOrderChecklists({
      modalities: ["bank"],
      policies: [{ modality: "bank", version: 1, requirements: [] }],
      activeTradeInRequirements: [
        { code: "autorizacion_venta_vehiculo_recibido", stage: "before_confirm" },
        { code: "pagare_notarial_monto_vehiculo_recibido", stage: "before_confirm" }
      ],
      documents: [
        { id: "accepted", sale_document_code: "autorizacion_venta_vehiculo_recibido", created_at: "2026-11-10", review_status: "accepted" },
        { id: "pending", sale_document_code: "pagare_notarial_monto_vehiculo_recibido", created_at: "2026-11-10", review_status: "pending_review" }
      ],
      hasTradeIn: true
    });
    expect(pendingByStage(withStatus).before_confirm).toEqual(["Pagaré notarial por el monto del vehículo recibido"]);
    const withoutPolicy = buildOrderChecklists({
      modalities: ["bank"],
      policies: [],
      activeTradeInRequirements: [{ code: "autorizacion_venta_vehiculo_recibido", stage: "before_confirm" }],
      documents: [],
      hasTradeIn: true
    })[0]!;
    expect(withoutPolicy.source).toBe("catalog");
    expect(withoutPolicy.items.find((item) => item.code === "autorizacion_venta_vehiculo_recibido")?.stages)
      .toEqual(["before_confirm"]);
    expect(withoutPolicy.items.find((item) => item.code === "venta_firmada_vehiculo_recibido")?.stages).toEqual([]);
    expect(pendingByStage([withoutPolicy]).before_confirm)
      .toEqual(["Autorización de venta del vehículo recibido"]);
    expect(pendingByStage(checklists)).toEqual({
      before_confirm: ["Autorización de venta del vehículo recibido"],
      before_invoice: ["Pagaré notarial por el monto del vehículo recibido"],
      before_delivery: []
    });
  });

  it("resuelve la plantilla efectiva activa y aplicable de permuta, respetando el override dealer deshabilitado", () => {
    const context = resolveOperationContextFromPersistedOrder({
      saleType: "financed",
      financedAmount: 300_000,
      dealerFinancedAmount: 0,
      financingInstitution: "Banco",
      hasTradeIn: true,
      hasActiveDeposits: false,
      persistedContext: {}
    });
    const globalTemplate = {
      code: "autorizacion_venta_vehiculo_recibido",
      name: "Autorización",
      scope: "global",
      status: "active",
      process_code: "recepcion_vehiculo_pago",
      fulfillment_mode: "generable",
      rules: { stage: "before_confirm", payment_modes: ["bank"], requires_trade_in: true }
    };
    const dealerOverride = {
      ...globalTemplate,
      scope: "dealer",
      status: "inactive",
      rules: { disabled: true, stage: "before_confirm" }
    };
    expect(resolveApplicableTradeInRequirements([globalTemplate], context))
      .toEqual([{ code: globalTemplate.code, stage: "before_confirm" }]);
    expect(resolveApplicableTradeInRequirements([globalTemplate, dealerOverride], context))
      .toEqual([]);
  });

  it("incluye reconocimiento de descuento solo desde el booleano persistido y sin alterar etapas de política", () => {
    const build = (input: {
      modalities: string[];
      hasTradeIn: boolean;
      hasDiscount: boolean;
      policies?: Array<{ modality: string; version: number; requirements: Array<{ stage: string; document_code: string }> }>;
    }) => buildOrderChecklists({
      ...input,
      policies: input.policies ?? [],
      documents: []
    } as Parameters<typeof buildOrderChecklists>[0] & { hasDiscount: boolean });

    expect(build({ modalities: ["bank"], hasTradeIn: false, hasDiscount: false })[0]?.items)
      .not.toEqual(expect.arrayContaining([expect.objectContaining({ code: "reconocimiento_descuento" })]));
    expect(build({ modalities: ["bank"], hasTradeIn: true, hasDiscount: false })[0]?.items)
      .not.toEqual(expect.arrayContaining([expect.objectContaining({ code: "reconocimiento_descuento" })]));
    expect(build({ modalities: ["financing", "bank_additional"], hasTradeIn: false, hasDiscount: true })[1]?.items)
      .not.toEqual(expect.arrayContaining([expect.objectContaining({ code: "reconocimiento_descuento" })]));

    for (const modality of ["bank", "bank_cash", "bank_additional"]) {
      const [preview] = build({ modalities: [modality], hasTradeIn: false, hasDiscount: true });
      expect(preview?.items.find((item) => item.code === "reconocimiento_descuento")?.stages).toEqual([]);
    }

    const [policy] = build({
      modalities: ["bank"],
      hasTradeIn: false,
      hasDiscount: true,
      policies: [{ modality: "bank", version: 3, requirements: [{ stage: "before_invoice", document_code: "reconocimiento_descuento" }] }]
    });
    expect(policy?.items.find((item) => item.code === "reconocimiento_descuento")?.stages).toEqual(["before_invoice"]);
  });

  it("ignora reconocimiento de descuento en políticas cuando no aplica o la modalidad base es financing", () => {
    const discountPolicy = {
      modality: "bank",
      version: 1,
      requirements: [{ stage: "before_confirm", document_code: "reconocimiento_descuento" }]
    };
    const [withoutDiscount] = buildOrderChecklists({
      modalities: ["bank"],
      policies: [discountPolicy],
      documents: [],
      hasTradeIn: false,
      hasDiscount: false
    });
    expect(withoutDiscount?.items.map((item) => item.code)).not.toContain("reconocimiento_descuento");

    const financingPolicy = { ...discountPolicy, modality: "financing" };
    const [financing] = buildOrderChecklists({
      modalities: ["financing"],
      policies: [financingPolicy],
      documents: [],
      hasTradeIn: false,
      hasDiscount: true
    });
    expect(financing?.items.map((item) => item.code)).not.toContain("reconocimiento_descuento");

    const [, financingBankOverlay] = buildOrderChecklists({
      modalities: ["financing", "bank_additional"],
      policies: [{ ...discountPolicy, modality: "bank_additional" }],
      documents: [],
      hasTradeIn: false,
      hasDiscount: true
    });
    expect(financingBankOverlay?.items.map((item) => item.code)).not.toContain("reconocimiento_descuento");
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
    const checklists = buildOrderChecklists({ modalities: ["bank"], policies: [policy], documents: [{ id: "1", sale_document_code: "cuadre_operacion", created_at: "2026-11-10T00:00:00Z", review_status: "accepted" }], hasTradeIn: false });
    expect(pendingByStage(checklists)).toEqual({
      before_confirm: ["Formulario conozca su cliente"],
      before_invoice: ["Conduce de vehículo"],
      before_delivery: []
    });
    expect(pendingByStage(buildOrderChecklists({ modalities: ["bank"], policies: [], documents: [], hasTradeIn: false }))).toEqual({ before_confirm: [], before_invoice: [], before_delivery: [] });
  });

  it("expone revisión real y solo un documento aprobado satisface el requisito", () => {
    const policy = { modality: "bank", version: 1, requirements: [{ stage: "before_invoice", document_code: "conozca_cliente" }] };
    const checklist = (review_status: string) => buildOrderChecklists({
      modalities: ["bank"], policies: [policy],
      documents: [{ id: review_status, sale_document_code: "conozca_cliente", created_at: "2026-11-10T00:00:00Z", review_status }],
      hasTradeIn: false
    })[0]!;

    expect(checklist("pending_review").items[0]).toMatchObject({ reviewStatus: "pending_review", statusLabel: "Recibido, pendiente de revisión" });
    expect(checklist("accepted").items[0]).toMatchObject({ reviewStatus: "accepted", statusLabel: "Aprobado" });
    expect(checklist("rejected").items[0]).toMatchObject({ reviewStatus: "rejected", statusLabel: "Rechazado" });
    expect(pendingByStage([checklist("pending_review")]).before_invoice).toEqual(["Formulario conozca su cliente"]);
    expect(pendingByStage([checklist("rejected")]).before_invoice).toEqual(["Formulario conozca su cliente"]);
    expect(pendingByStage([checklist("accepted")]).before_invoice).toEqual([]);
  });

  it("presenta solo excepciones de la póliza, etapa y modalidad vigentes", () => {
    const policy = { id: "policy-bank", modality: "bank", version: 1, requirements: [{ stage: "before_confirm", document_code: "conozca_cliente" }] };
    const input = {
      modalities: ["bank"],
      policies: [policy],
      documents: [],
      exceptions: [{
        id: "exception-1",
        policy_id: "policy-bank",
        modality: "bank",
        stage: "before_confirm",
        document_code: "conozca_cliente",
        reason: "Aprobado por gerencia",
        actor_profile_id: "manager-1",
        created_at: "2026-11-20T12:00:00Z"
      }],
      hasTradeIn: false
    };
    const [checklist] = buildOrderChecklists(input);
    expect(checklist?.items[0]?.exceptions).toEqual([expect.objectContaining({
      stage: "before_confirm",
      reason: "Aprobado por gerencia",
      actorProfileId: "manager-1",
      createdAt: "2026-11-20T12:00:00Z"
    })]);
    expect(pendingByStage([checklist!]).before_confirm).toEqual([]);

    const changedPolicy = buildOrderChecklists({
      ...input,
      modalities: ["financing"],
      policies: [{ ...policy, id: "policy-financing", modality: "financing" }]
    });
    expect(changedPolicy[0]?.items[0]?.exceptions).toEqual([]);
    expect(pendingByStage(changedPolicy).before_confirm).toEqual(["Formulario conozca su cliente"]);
  });

  it("adjunta cada excepción solo al documento que la tiene, sin tapar otros requisitos (H-02)", () => {
    const policy = {
      id: "policy-bank",
      modality: "bank",
      version: 1,
      requirements: [
        { stage: "before_confirm", document_code: "conozca_cliente" },
        { stage: "before_invoice", document_code: "contrato_venta_vehiculo" },
        { stage: "before_invoice", document_code: "cuadre_operacion" },
        { stage: "before_delivery", document_code: "conduce_vehiculo" }
      ]
    };
    const [checklist] = buildOrderChecklists({
      modalities: ["bank"],
      policies: [policy],
      documents: [],
      exceptions: [{
        id: "exception-1",
        policy_id: "policy-bank",
        modality: "bank",
        stage: "before_confirm",
        document_code: "conozca_cliente",
        reason: "Falta firma del cliente",
        actor_profile_id: "manager-1",
        created_at: "2026-12-16T12:00:00Z"
      }],
      hasTradeIn: false
    });
    const byCode = new Map(checklist!.items.map((item) => [item.code, item]));
    expect(byCode.get("conozca_cliente")?.exceptions).toHaveLength(1);
    expect(byCode.get("contrato_venta_vehiculo")?.exceptions).toEqual([]);
    expect(byCode.get("cuadre_operacion")?.exceptions).toEqual([]);
    expect(byCode.get("conduce_vehiculo")?.exceptions).toEqual([]);
    expect(pendingByStage([checklist!]).before_confirm).toEqual([]);
    expect(pendingByStage([checklist!]).before_invoice).toEqual(["Contrato de venta de vehículo", "Cuadre de operación"]);
  });

  it("prefiere la revisión de la versión actual sobre una versión anterior aprobada", () => {
    const checklists = buildOrderChecklists({
      modalities: ["bank"],
      policies: [{ modality: "bank", version: 1, requirements: [{ stage: "before_invoice", document_code: "conozca_cliente" }] }],
      documents: [
        { id: "old", sale_document_code: "conozca_cliente", created_at: "2026-11-09T00:00:00Z", version: 1, review_status: "accepted", is_current: false },
        { id: "new", sale_document_code: "conozca_cliente", created_at: "2026-11-10T00:00:00Z", version: 2, review_status: "rejected", is_current: true }
      ],
      hasTradeIn: false
    });
    expect(checklists[0]?.items[0]).toMatchObject({ reviewStatus: "rejected", statusLabel: "Rechazado" });
    expect(pendingByStage(checklists).before_invoice).toEqual(["Formulario conozca su cliente"]);
  });
});
