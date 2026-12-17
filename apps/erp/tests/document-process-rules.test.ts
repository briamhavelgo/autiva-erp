import { describe, expect, it } from "vitest";
import {
  FAMILY_LABELS,
  GLOBAL_DOCUMENT_CATALOG,
  PROCESS_LABELS,
  computeOperationFingerprint,
  isArtifactStale,
  resolveApplicableDocuments,
  resolveApplicableEvidences,
  type SaleOperationContext
} from "@/lib/document-process-rules";
import { buildSaleDocumentVariables, findMissingTemplateVariables, interpolateTemplateContent } from "@/lib/sale-document-data";

describe("global document process rules & combined modalities", () => {
  it("defines all 10 agreed functional families and 11 operational processes", () => {
    expect(Object.keys(FAMILY_LABELS)).toHaveLength(10);
    expect(Object.keys(PROCESS_LABELS)).toHaveLength(11);
    const catalogFamilies = new Set(GLOBAL_DOCUMENT_CATALOG.map((item) => item.family));
    expect(catalogFamilies.size).toBe(10);
  });

  it("keeps recovery documents and blank contracts excluded from normal sales", () => {
    const combinedSale: SaleOperationContext = {
      process: "sale",
      vehicleSource: "import",
      paymentMode: "bank",
      hasInternalAdditional: true,
      tradeInMode: "agreed_value",
      hasTradeInLoanPayoff: true,
      hasDiscount: true,
      hasDeposits: true,
      hasBankCheckOrCommission: true,
      hasPendingRegistration: true
    };
    const codes = resolveApplicableDocuments(combinedSale).map((d) => d.code);
    expect(codes).not.toContain("autorizacion_incautar_vehiculo");
    expect(codes).not.toContain("autorizacion_venta_entrega_voluntaria");
    expect(codes).not.toContain("contrato_venta_blanco");
    // Combined modalities include bank + internal additional + trade-in + discount without duplicates
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).toContain("pagare_notarial_sin_descripcion");
    expect(codes).toContain("pagare_notarial_monto_vehiculo_recibido");
    expect(codes).toContain("venta_firmada_vehiculo_recibido");
    expect(codes).toContain("reconocimiento_descuento");
    expect(codes).toContain("carta_solicitud_de_comision");
    expect(codes).toContain("autorizacion_saldar_prestamo_vehiculo");
  });

  it("includes recovery templates strictly in recovery flow", () => {
    const recoveryCodes = resolveApplicableDocuments({
      process: "recovery",
      vehicleSource: "purchase",
      paymentMode: "internal_financing",
      hasInternalAdditional: false,
      tradeInMode: "none"
    }).map((d) => d.code);
    expect(recoveryCodes).toEqual([
      "autorizacion_incautar_vehiculo",
      "autorizacion_venta_entrega_voluntaria"
    ]);
  });

  it("distinguishes agreed-value trade-in vs consignment-for-initial and keeps forms as pending_content", () => {
    const agreedDocs = resolveApplicableDocuments({
      process: "sale",
      vehicleSource: "purchase",
      paymentMode: "cash",
      hasInternalAdditional: false,
      tradeInMode: "agreed_value"
    }).map((d) => d.code);
    const consignDocs = resolveApplicableDocuments({
      process: "sale",
      vehicleSource: "purchase",
      paymentMode: "cash",
      hasInternalAdditional: false,
      tradeInMode: "consignment_for_initial"
    }).map((d) => d.code);

    expect(agreedDocs).toContain("pagare_notarial_monto_vehiculo_recibido");
    expect(consignDocs).not.toContain("pagare_notarial_monto_vehiculo_recibido");

    const forms = GLOBAL_DOCUMENT_CATALOG.filter((d) => d.family === "formularios");
    expect(forms.map((f) => f.code)).toEqual(["conozca_cliente", "solicitud_credito"]);
    expect(forms.find((f) => f.code === "conozca_cliente")).toMatchObject({ fulfillmentMode: "generable", fileName: "conozca_cliente.md", requiresSignature: true });
    expect(forms.find((f) => f.code === "solicitud_credito")?.fulfillmentMode).toBe("pending_content");

    const evidences = resolveApplicableEvidences({
      process: "sale",
      vehicleSource: "import",
      paymentMode: "bank",
      hasInternalAdditional: false,
      tradeInMode: "none",
      hasDeposits: true,
      hasPendingRegistration: true
    }).map((e) => e.code);
    expect(evidences).toContain("evidencia_aprobacion_bancaria");
    expect(evidences).toContain("evidencia_placa_provisional");
  });

  it("detects stale artifacts when operation amounts change and blocks unresolved variables", () => {
    const fp1 = computeOperationFingerprint({
      customerId: "c1",
      vehicleId: "v1",
      salePrice: 1000000,
      downPayment: 200000,
      financedAmount: 800000,
      dealerFinancedAmount: 0,
      chargeableFeesTotal: 25000,
      totalAmount: 1025000,
      saleCurrency: "DOP",
      saleType: "financed"
    });
    const fp2 = computeOperationFingerprint({
      customerId: "c1",
      vehicleId: "v1",
      salePrice: 1100000,
      downPayment: 200000,
      financedAmount: 900000,
      dealerFinancedAmount: 0,
      chargeableFeesTotal: 25000,
      totalAmount: 1125000,
      saleCurrency: "DOP",
      saleType: "financed"
    });
    expect(isArtifactStale({ _operation_fingerprint: fp1 }, fp1)).toBe(false);
    expect(isArtifactStale({ _operation_fingerprint: fp1 }, fp2)).toBe(true);

    const vars = buildSaleDocumentVariables({
      order: {
        order_no: "OV-0001",
        sale_date: "2026-11-17",
        sale_currency: "DOP",
        sale_price: 1000000,
        down_payment: 200000,
        financed_amount: 800000,
        total: 1025000
      },
      chargeableFeesTotal: 25000,
      dealer: { name: "Demo Dealer" },
      customer: { full_name: "Ana Pérez", document: "001-0000000-1" },
      vehicle: { make: "Toyota", model: "Corolla", year: 2022, vin: "VIN123", stock_no: "A-1" }
    });
    const missing = findMissingTemplateVariables("Cliente {{customer_name}}, Notario {{notary_name}}", vars);
    expect(missing).toEqual(["notary_name"]);
    expect(interpolateTemplateContent("Hola {{customer_name}}", vars)).toBe("Hola Ana Pérez");
  });

  it("resuelve las tres composiciones de D-04 y mantiene pending_content sin generación", () => {
    const cashTradeIn = resolveApplicableDocuments({
      process: "sale",
      vehicleSource: "purchase",
      paymentMode: "cash",
      hasInternalAdditional: false,
      tradeInMode: "agreed_value"
    }).map((d) => d.code);
    expect(cashTradeIn).toContain("contrato_venta_vehiculo");
    expect(cashTradeIn).toContain("venta_firmada_vehiculo_recibido");
    expect(cashTradeIn).toContain("pagare_notarial_monto_vehiculo_recibido");
    expect(cashTradeIn).not.toContain("pagare_notarial_sin_descripcion");

    const bankTradeIn = resolveApplicableDocuments({
      process: "sale",
      vehicleSource: "import",
      paymentMode: "bank",
      hasInternalAdditional: false,
      tradeInMode: "agreed_value"
    }).map((d) => d.code);
    expect(bankTradeIn).toContain("venta_firmada_vehiculo_recibido");
    expect(bankTradeIn).toContain("pagare_notarial_monto_vehiculo_recibido");
    expect(bankTradeIn).not.toContain("pagare_notarial_sin_descripcion");

    const bankTradeInAdditional = resolveApplicableDocuments({
      process: "sale",
      vehicleSource: "import",
      paymentMode: "bank",
      hasInternalAdditional: true,
      tradeInMode: "agreed_value"
    }).map((d) => d.code);
    expect(bankTradeInAdditional).toContain("pagare_notarial_sin_descripcion");
    expect(bankTradeInAdditional).toContain("pagare_notarial_monto_vehiculo_recibido");

    const pendingContentDocs = GLOBAL_DOCUMENT_CATALOG.filter((d) => d.fulfillmentMode === "pending_content");
    expect(pendingContentDocs.every((d) => d.requiresGeneration === false)).toBe(true);
  });
});
