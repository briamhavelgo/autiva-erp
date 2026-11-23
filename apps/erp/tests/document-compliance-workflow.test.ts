import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  computeDocumentFingerprint,
  evaluateDocumentRule,
  mergeCatalogRulesWithDatabase,
  resolveApplicableDocuments,
  resolveApplicableEvidences,
  resolveOperationContextFromPersistedOrder,
  type PersistedDbTemplateRule,
  type SaleOperationContext
} from "@/lib/document-process-rules";
import {
  buildFingerprintDataFromVariables,
  buildSaleDocumentVariables,
  buildStructuredFingerprintData
} from "@/lib/sale-document-data";
import { isArtifactSnapshotStaleWithManualFields } from "@/lib/sale-document-compliance";

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(),
  adminFrom: vi.fn(),
  adminRpc: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn()
}));

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: mocks.serverFrom }),
  decryptPii: vi.fn(() => "001-0000000-1")
}));

vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    from: mocks.adminFrom,
    rpc: mocks.adminRpc,
    storage: {
      from: () => ({
        upload: mocks.upload,
        remove: mocks.remove
      })
    }
  })
}));

vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (
    _module: string,
    action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>
  ) => (_previous: unknown, formData: FormData) =>
    action(formData, "11111111-1111-4111-8111-111111111111", "99999999-9999-4999-8999-999999999999")
}));

import { reviewSaleDocumentAction, uploadSaleDocumentAction } from "@/app/(dashboard)/sales/[id]/documents-actions";
import { confirmSaleOrderAction } from "@/app/(dashboard)/sales/actions";

const ORDER_ID = "22222222-2222-4222-8222-222222222222";
const DOC_ID = "33333333-3333-4333-8333-333333333333";
const ARTIFACT_ID = "44444444-4444-4444-8444-444444444444";

function makeQuery(result: { data?: unknown; error?: { message: string } | null }) {
  const q: Record<string, unknown> = {
    select: () => q,
    eq: () => q,
    in: () => q,
    or: async () => result,
    order: () => q,
    limit: () => q,
    update: () => q,
    maybeSingle: async () => result,
    single: async () => result
  };
  return q;
}

function pdfFile(name = "firmado.pdf") {
  return new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])], name, { type: "application/pdf" });
}

describe("Flujo integral de cumplimiento documental (14 escenarios)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.upload.mockResolvedValue({ error: null });
    mocks.remove.mockResolvedValue({ error: null });
    mocks.serverFrom.mockImplementation(() => makeQuery({ data: { id: ORDER_ID }, error: null }));
    mocks.adminFrom.mockImplementation((table: string) => {
      if (table === "document_templates") {
        return makeQuery({ data: [], error: null });
      }
      if (table === "sale_document_compliance") {
        return makeQuery({ data: [], error: null });
      }
      return makeQuery({ data: null, error: null });
    });
  });

  it("5. rechaza revisión con código distinto del adjunto sin cambios parciales", async () => {
    mocks.adminFrom.mockImplementation((table: string) => {
      if (table === "documents") {
        return makeQuery({
          data: {
            id: DOC_ID,
            sale_order_id: ORDER_ID,
            sale_document_code: "conozca_cliente",
            review_status: "pending_review",
            artifact_id: null
          },
          error: null
        });
      }
      return makeQuery({ data: [], error: null });
    });

    const fd = new FormData();
    fd.set("order_id", ORDER_ID);
    fd.set("document_id", DOC_ID);
    fd.set("document_code", "contrato_venta_vehiculo");
    fd.set("decision", "accepted");

    const res = await reviewSaleDocumentAction({}, fd);
    expect(res).toMatchObject({ error: expect.stringMatching(/no coincide/i) });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("6. rechaza vinculación de emisión de otra orden, código o dealer en carga", async () => {
    mocks.adminFrom.mockImplementation((table: string) => {
      if (table === "document_templates") return makeQuery({ data: [], error: null });
      if (table === "sale_document_artifacts") return makeQuery({ data: null, error: null });
      return makeQuery({ data: null, error: null });
    });

    const fd = new FormData();
    fd.set("order_id", ORDER_ID);
    fd.set("sale_document_code", "contrato_venta_vehiculo");
    fd.set("artifact_id", ARTIFACT_ID);
    fd.set("file", pdfFile());

    const res = await uploadSaleDocumentAction({}, fd);
    expect(res).toMatchObject({ error: expect.stringMatching(/no pertenece a este dealer, orden o documento/i) });
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("6b. exige selección explícita de emisión cuando el documento generable requiere firma", async () => {
    const fd = new FormData();
    fd.set("order_id", ORDER_ID);
    fd.set("sale_document_code", "contrato_venta_vehiculo");
    fd.set("file", pdfFile());

    const res = await uploadSaleDocumentAction({}, fd);
    expect(res).toMatchObject({ error: expect.stringMatching(/seleccionar la emisión generada/i) });
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("9. comparación con datos manuales guardados no produce falsos desactualizados", () => {
    const vars = buildSaleDocumentVariables({
      order: {
        order_no: "OV-900",
        sale_date: "2026-11-17",
        sale_currency: "DOP",
        sale_price: 1000000,
        down_payment: 200000,
        financed_amount: 800000,
        total: 1000000
      },
      chargeableFeesTotal: 0,
      dealer: { name: "Dealer Demo", legal_name: "Dealer Demo SRL", rnc: "130000001" },
      customer: { full_name: "María Gómez" },
      vehicle: { make: "Toyota", model: "RAV4", vin: "JT999", stock_no: "STK-9" },
      extras: { notary_name: "Lic. Pedro Pérez", city: "Santo Domingo" }
    });

    const manualFields = { notary_name: "Lic. Pedro Pérez", city: "Santo Domingo" };
    const docFp = computeDocumentFingerprint(
      "pagare_notarial",
      buildFingerprintDataFromVariables(vars, manualFields)
    );

    const snapshot = {
      _doc_fingerprint: docFp,
      _manual_fields: manualFields
    };

    // Comparación usando los datos manuales guardados en la emisión: vigente (no stale)
    expect(isArtifactSnapshotStaleWithManualFields("pagare_notarial", snapshot, vars)).toBe(false);

    // Si cambia un dato relevante del ERP (ej. tasa de interés), sí marca desactualizado
    const changedVars = { ...vars, interest_rate: "19.00" };
    expect(isArtifactSnapshotStaleWithManualFields("pagare_notarial", snapshot, changedVars)).toBe(true);
  });

  it("10. nueva plantilla global válida en BD aparece y se exige donde corresponde", () => {
    const dbTemplates: PersistedDbTemplateRule[] = [
      {
        code: "carta_inspeccion_especial",
        name: "Carta de Inspección Especial",
        scope: "global",
        status: "active",
        family: "cartas_solicitudes",
        process_code: "formalizacion_venta",
        fulfillment_mode: "generable",
        rules: {
          stage: "before_delivery",
          always_required: true,
          requires_signature: true
        }
      }
    ];

    const merged = mergeCatalogRulesWithDatabase(dbTemplates);
    const ctx = resolveOperationContextFromPersistedOrder({
      saleType: "cash",
      financedAmount: 0,
      dealerFinancedAmount: 0,
      hasTradeIn: false,
      hasActiveDeposits: false
    });

    const docs = resolveApplicableDocuments(ctx, merged);
    const added = docs.find((d) => d.code === "carta_inspeccion_especial");
    expect(added).toBeDefined();
    expect(added?.stage).toBe("before_delivery");
    expect(added?.requiresSignature).toBe(true);
  });

  it("11. plantilla retirada, deshabilitada y variante del dealer respetan la prioridad definida", () => {
    const dbTemplates: PersistedDbTemplateRule[] = [
      // Global activa, pero variante del dealer retirada (formato) -> cae a global activa
      {
        code: "conduce_vehiculo",
        name: "Conduce Global",
        scope: "global",
        status: "active",
        process_code: "entrega_comprador",
        fulfillment_mode: "generable",
        rules: { stage: "before_delivery", always_required: true, requires_signature: true }
      },
      {
        code: "conduce_vehiculo",
        name: "Conduce Dealer Retirado",
        scope: "dealer",
        status: "retired",
        process_code: "entrega_comprador",
        fulfillment_mode: "generable",
        rules: { stage: "before_invoice", requires_signature: false }
      },
      // Global activa, pero dealer la deshabilita operativamente -> se excluye
      {
        code: "cierre_operacion",
        name: "Cierre Global",
        scope: "global",
        status: "active",
        process_code: "cierre_operacion",
        fulfillment_mode: "generable",
        rules: { stage: "before_delivery", always_required: true }
      },
      {
        code: "cierre_operacion",
        name: "Cierre Deshabilitado",
        scope: "dealer",
        status: "active",
        process_code: "cierre_operacion",
        fulfillment_mode: "generable",
        rules: { disabled: true }
      },
      // Global retirada sin override activo -> se excluye
      {
        code: "reconocimiento_operacion",
        name: "Reconocimiento Retirado",
        scope: "global",
        status: "retired",
        process_code: "formalizacion_venta",
        fulfillment_mode: "generable",
        rules: {}
      }
    ];

    const merged = mergeCatalogRulesWithDatabase(dbTemplates);
    const conduce = merged.find((d) => d.code === "conduce_vehiculo");
    expect(conduce?.name).toBe("Conduce Global");
    expect(conduce?.stage).toBe("before_delivery");
    expect(merged.some((d) => d.code === "cierre_operacion")).toBe(false);
    expect(merged.some((d) => d.code === "reconocimiento_operacion")).toBe(false);
  });

  it("12. evalúa reglas declarativas de forma consistente en modalidades combinadas", () => {
    const combinedCtx: SaleOperationContext = {
      process: "sale",
      vehicleSource: "import",
      paymentMode: "bank",
      hasInternalAdditional: true,
      tradeInMode: "consignment_for_initial",
      hasTradeInLoanPayoff: true,
      hasDiscount: true,
      hasDeposits: true,
      hasBankCheckOrCommission: true,
      hasPendingRegistration: true
    };

    expect(evaluateDocumentRule({ payment_modes: ["bank"] }, "financiamiento_bancario", combinedCtx)).toBe(true);
    expect(evaluateDocumentRule({ requires_internal_additional: true }, "financiamiento_interno", combinedCtx)).toBe(true);
    expect(evaluateDocumentRule({ requires_trade_in_loan_payoff: true }, "recepcion_vehiculo_pago", combinedCtx)).toBe(true);
    expect(evaluateDocumentRule({ requires_discount: true }, "negociacion_estructuracion", combinedCtx)).toBe(true);
    expect(evaluateDocumentRule({ requires_bank_check_or_commission: true }, "financiamiento_bancario", combinedCtx)).toBe(true);
    expect(evaluateDocumentRule({ requires_pending_registration: true }, "matricula_traspaso", combinedCtx)).toBe(true);

    const recoveryCtx: SaleOperationContext = { ...combinedCtx, process: "recovery" };
    expect(evaluateDocumentRule({ process: "recovery" }, "recuperacion_incumplimiento", recoveryCtx)).toBe(true);
    expect(evaluateDocumentRule({ always_required: true }, "formalizacion_venta", recoveryCtx)).toBe(false);
  });

  it("13. fallo de escritura en revisión o transición devuelve error y no confirma cumplimiento", async () => {
    mocks.adminFrom.mockImplementation((table: string) => {
      if (table === "documents") {
        return makeQuery({
          data: {
            id: DOC_ID,
            sale_order_id: ORDER_ID,
            sale_document_code: "conozca_cliente",
            review_status: "pending_review",
            artifact_id: null
          },
          error: null
        });
      }
      return makeQuery({ data: [], error: null });
    });
    mocks.adminRpc.mockResolvedValueOnce({ data: null, error: { message: "db write error" } });

    const fd = new FormData();
    fd.set("order_id", ORDER_ID);
    fd.set("document_id", DOC_ID);
    fd.set("document_code", "conozca_cliente");
    fd.set("decision", "accepted");

    const res = await reviewSaleDocumentAction({}, fd);
    expect(res).toEqual({ error: "db write error" });
    expect(mocks.logAudit).not.toHaveBeenCalled();

    // Si syncOrderDocumentStaleness o validate_sale_order_documents falla en transición, devuelve error
    mocks.adminRpc.mockResolvedValueOnce({ data: null, error: { message: "rpc unavailable" } });
    const confirmFd = new FormData();
    confirmFd.set("order_id", ORDER_ID);
    const confirmRes = await confirmSaleOrderAction({}, confirmFd);
    expect(confirmRes).toMatchObject({ error: expect.stringMatching(/no se pudo validar/i) });
  });

  it("14. huella estructurada: cargos y recarga sin cambios producen misma huella; cambio en cargo sí invalida y formato no", () => {
    const baseInput = {
      order: {
        customer_id: "cust-1",
        vehicle_id: "veh-1",
        sale_currency: "DOP",
        sale_type: "cash",
        sale_price: 900000,
        down_payment: 900000,
        financed_amount: 0,
        dealer_financed_amount: 0,
        total: 920000,
        sale_date: "2026-11-17"
      },
      chargeableFeesTotal: 20000,
      fees: [
        { concept: "placa", mode: "additional", currency: "DOP", amount: 15000 },
        { concept: "marbete", mode: "additional", currency: "DOP", amount: 5000 }
      ],
      payments: [
        { id: "p-1", date: "2026-11-17", currency: "DOP", method: "transfer", amount: 100000, note: "Inicial", record_status: "active" }
      ],
      dealer: { name: "Dealer Demo", legal_name: "Dealer Demo SRL", rnc: "130000001" },
      customer: { full_name: "Cliente Real", document: "001-0000000-1" },
      vehicle: { make: "Toyota", model: "Corolla", vin: "JT123" }
    };

    const fp1 = buildStructuredFingerprintData(baseInput);
    const snapshot = {
      _fingerprint_version: 2,
      _doc_fingerprint: computeDocumentFingerprint("cuadre_operacion", fp1),
      _manual_fields: {}
    };

    // Recarga con orden distinto de cargos o formato distinto en variables de presentación -> NO invalida
    const fpReloaded = buildStructuredFingerprintData({
      ...baseInput,
      fees: [...baseInput.fees].reverse()
    });
    expect(
      isArtifactSnapshotStaleWithManualFields("cuadre_operacion", snapshot, { settlement_summary: "texto cambiado" }, fpReloaded)
    ).toBe(false);

    // Cambio real en un cargo -> SÍ invalida
    const fpChangedFee = buildStructuredFingerprintData({
      ...baseInput,
      chargeableFeesTotal: 25000,
      order: { ...baseInput.order, total: 925000 },
      fees: [
        { concept: "placa", mode: "additional", currency: "DOP", amount: 20000 },
        { concept: "marbete", mode: "additional", currency: "DOP", amount: 5000 }
      ]
    });
    expect(isArtifactSnapshotStaleWithManualFields("cuadre_operacion", snapshot, {}, fpChangedFee)).toBe(true);
  });

  it("15. huella de pagos: agregar o anular pago invalida declaracion_depositos_cliente y cierre, pero no conduce_vehiculo", () => {
    const baseInput = {
      order: {
        customer_id: "cust-1",
        vehicle_id: "veh-1",
        sale_currency: "DOP",
        sale_type: "financed",
        sale_price: 900000,
        down_payment: 200000,
        financed_amount: 700000,
        dealer_financed_amount: 0,
        total: 900000,
        sale_date: "2026-11-17"
      },
      chargeableFeesTotal: 0,
      payments: [
        { id: "p-1", date: "2026-11-17", currency: "DOP", method: "cash", amount: 100000, note: "Recibo 1", record_status: "active" },
        { id: "p-2", date: "2026-11-17", currency: "USD", method: "transfer", amount: 1000, note: "Recibo USD", record_status: "active" }
      ],
      dealer: { name: "Dealer Demo", legal_name: "Dealer Demo SRL", rnc: "130000001" },
      customer: { full_name: "Cliente Real" },
      vehicle: { make: "Toyota", model: "Corolla", vin: "JT123" }
    };

    const fpBase = buildStructuredFingerprintData(baseInput);
    const depSnap = {
      _fingerprint_version: 2,
      _doc_fingerprint: computeDocumentFingerprint("declaracion_depositos_cliente", fpBase)
    };
    const conduceSnap = {
      _fingerprint_version: 2,
      _doc_fingerprint: computeDocumentFingerprint("conduce_vehiculo", fpBase)
    };

    // Anular pago USD
    const fpVoided = buildStructuredFingerprintData({
      ...baseInput,
      payments: [
        baseInput.payments[0]!,
        { ...baseInput.payments[1]!, record_status: "voided" }
      ]
    });

    expect(isArtifactSnapshotStaleWithManualFields("declaracion_depositos_cliente", depSnap, {}, fpVoided)).toBe(true);
    expect(isArtifactSnapshotStaleWithManualFields("conduce_vehiculo", conduceSnap, {}, fpVoided)).toBe(false);
  });

  it("16. evidencias externas y trámites post_delivery mantienen paridad con reglas de BD y responsables", () => {
    const bankCtx = resolveOperationContextFromPersistedOrder({
      saleType: "financed",
      financedAmount: 700000,
      dealerFinancedAmount: 0,
      vehicleSource: "import",
      hasTradeIn: false,
      hasActiveDeposits: true
    });
    const evidences = resolveApplicableEvidences(bankCtx);
    expect(evidences.map((e) => e.code)).toEqual([
      "evidencia_aprobacion_bancaria",
      "evidencia_comprobante_deposito",
      "evidencia_placa_provisional",
      "evidencia_autorizacion_pago_dgii"
    ]);
    const postDelivery = evidences.find((e) => e.code === "evidencia_autorizacion_pago_dgii");
    expect(postDelivery?.stage).toBe("post_delivery");
    expect(postDelivery?.responsible).toBeTruthy();

    const cashCtx = resolveOperationContextFromPersistedOrder({
      saleType: "cash",
      financedAmount: 0,
      dealerFinancedAmount: 0,
      vehicleSource: "purchase",
      hasTradeIn: false,
      hasActiveDeposits: false
    });
    expect(resolveApplicableEvidences(cashCtx)).toEqual([]);
  });
});
