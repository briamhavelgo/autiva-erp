import { describe, expect, it } from "vitest";
import {
  EXTERNAL_EVIDENCES_CATALOG,
  computeDocumentFingerprint,
  isDocumentArtifactStale,
  mergeCatalogRulesWithDatabase,
  resolveApplicableDocuments,
  resolveOperationContextFromPersistedOrder,
  validateManualFieldsInput
} from "@/lib/document-process-rules";
import {
  buildFingerprintDataFromVariables,
  buildSaleDocumentVariables,
  findMissingTemplateVariables,
  formatMissingVariablesGuidance
} from "@/lib/sale-document-data";
import { SALE_DOCUMENT_LABELS } from "@/lib/sale-document-requirements";

describe("Remediación del sistema global de plantillas", () => {
  it("1. refleja cambios publicados en el catálogo de BD en la resolución operativa", () => {
    const merged = mergeCatalogRulesWithDatabase([
      {
        code: "conduce_vehiculo",
        name: "Conduce de entrega personalizado",
        scope: "dealer",
        status: "active",
        rules: { stage: "before_invoice", requires_signature: false }
      },
      {
        code: "reconocimiento_operacion",
        name: "Reconocimiento",
        scope: "global",
        status: "retired",
        rules: {}
      }
    ]);

    const ctx = resolveOperationContextFromPersistedOrder({
      saleType: "cash",
      financedAmount: 0,
      dealerFinancedAmount: 0,
      hasTradeIn: false,
      hasActiveDeposits: false
    });
    const docs = resolveApplicableDocuments(ctx, merged);
    const conduce = docs.find((d) => d.code === "conduce_vehiculo");
    expect(conduce?.name).toBe("Conduce de entrega personalizado");
    expect(conduce?.stage).toBe("before_invoice");
    expect(conduce?.requiresSignature).toBe(false);
    expect(docs.some((d) => d.code === "reconocimiento_operacion")).toBe(false);
  });

  it("2. bloquea campos protegidos del ERP en manualFields y no sobrescribe datos registrados", () => {
    const validation = validateManualFieldsInput("contrato_venta_vehiculo", {
      sale_price: "1.00",
      customer_name: "Otro",
      city: "Santo Domingo"
    });
    expect(validation.valid).toEqual({ city: "Santo Domingo" });
    expect(validation.errors.length).toBe(2);

    const vars = buildSaleDocumentVariables({
      order: {
        order_no: "OV-100",
        sale_date: "2026-11-17",
        sale_currency: "DOP",
        sale_price: 900000,
        down_payment: 200000,
        financed_amount: 700000,
        total: 900000
      },
      chargeableFeesTotal: 0,
      dealer: { name: "Dealer Demo", legal_name: "Dealer Demo SRL", rnc: "130000001" },
      customer: { full_name: "Cliente Real" },
      vehicle: { make: "Toyota", model: "Corolla", vin: "JT123", stock_no: "STK-1" },
      extras: { sale_price: "1.00", city: "Santo Domingo" }
    });
    expect(vars.sale_price).toBe("900,000.00");
    expect(vars.city).toBe("Santo Domingo");
  });

  it("3. no inventa RNC del acreedor, representante legal, nacionalidad, placa ni garantía", () => {
    const vars = buildSaleDocumentVariables({
      order: {
        order_no: "OV-101",
        sale_date: "2026-11-17",
        sale_currency: "DOP",
        sale_price: 1000000,
        down_payment: 200000,
        financed_amount: 800000,
        dealer_financed_amount: 0,
        financing_institution: "Banco Personalizado",
        total: 1000000
      },
      chargeableFeesTotal: 0,
      dealer: { name: "Dealer Demo", rnc: "130000001" },
      creditor: { name: "Banco Personalizado", rnc: null },
      customer: { full_name: "Ana Pérez" },
      vehicle: { make: "Kia", model: "Sportage", vin: "KNA123", stock_no: "STK-2" },
      salespersonName: "Carlos Vendedor"
    });

    expect(vars.creditor_rnc).toBe("");
    expect(vars.dealer_manager_name).toBe("");
    expect(vars.customer_nationality).toBe("");
    expect(vars.vehicle_plate).toBe("");
    expect(vars.vehicle_type).toBe("");
    expect(vars.warranty_days).toBe("");
    expect(vars.delivery_date).toBe("");

    const missing = findMissingTemplateVariables(
      ["creditor_rnc", "dealer_manager_name", "customer_nationality", "vehicle_plate"],
      vars
    );
    expect(missing).toEqual(["creditor_rnc", "dealer_manager_name", "customer_nationality", "vehicle_plate"]);
    const guided = formatMissingVariablesGuidance(missing);
    expect(guided[0]).toContain("Configuración > Financieras");
    expect(guided[1]).toContain("Configuración > Empresa");
  });

  it("4. unifica los códigos de evidencias externas con el catálogo de carga", () => {
    for (const ev of EXTERNAL_EVIDENCES_CATALOG) {
      expect(SALE_DOCUMENT_LABELS[ev.code]).toBeTruthy();
    }
  });

  it("5. detecta desactualización de forma granular sin invalidar documentos no afectados", () => {
    const baseVars = buildSaleDocumentVariables({
      order: {
        order_no: "OV-102",
        sale_date: "2026-11-17",
        sale_currency: "DOP",
        sale_price: 1000000,
        down_payment: 200000,
        financed_amount: 800000,
        interest_rate: 14,
        term_months: 48,
        total: 1000000
      },
      chargeableFeesTotal: 0,
      dealer: { name: "Dealer Demo", legal_representative: "María Representante", rnc: "130000001" },
      customer: { full_name: "Juan López", nationality: "Dominicana" },
      vehicle: { make: "Hyundai", model: "Tucson", vin: "KM8123", stock_no: "STK-3", plate: "A123456", vehicle_type: "Jeepeta" }
    });
    const baseFpData = buildFingerprintDataFromVariables(baseVars);
    const conduceSnapshot = { _doc_fingerprint: computeDocumentFingerprint("conduce_vehiculo", baseFpData) };
    const pagareSnapshot = { _doc_fingerprint: computeDocumentFingerprint("pagare_notarial", baseFpData) };

    // Cambiar tasa de interés solo afecta documentos con scope 'financing'
    const updatedFpData = {
      ...baseFpData,
      financing: { ...baseFpData.financing, interest_rate: "16" }
    };
    expect(isDocumentArtifactStale("conduce_vehiculo", conduceSnapshot, updatedFpData)).toBe(false);
    expect(isDocumentArtifactStale("pagare_notarial", pagareSnapshot, updatedFpData)).toBe(true);
  });

  it("6. persiste y reconstruye el contexto operativo desde registros del servidor", () => {
    const ctx = resolveOperationContextFromPersistedOrder({
      saleType: "financed",
      financedAmount: 800000,
      dealerFinancedAmount: 150000,
      financingInstitution: "Financiera MiDealer",
      vehicleSource: "import",
      hasTradeIn: true,
      tradeInSettlementMode: "consignment_for_initial",
      tradeInHasPendingLoan: true,
      hasActiveDeposits: true,
      persistedContext: {
        has_discount: true,
        has_bank_check_or_commission: true,
        has_pending_registration: true
      }
    });

    expect(ctx.paymentMode).toBe("bank");
    expect(ctx.hasInternalAdditional).toBe(true);
    expect(ctx.tradeInMode).toBe("consignment_for_initial");
    expect(ctx.hasTradeInLoanPayoff).toBe(true);
    expect(ctx.hasDiscount).toBe(true);
    expect(ctx.hasPendingRegistration).toBe(true);
  });
});
