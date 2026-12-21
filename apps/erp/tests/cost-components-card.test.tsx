import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/use-toast-action", () => ({
  useToastAction: () => ({ submit: () => {}, pending: false })
}));

import {
  requiresCostDecisionReason,
  transitionCostSettlement,
  VehicleCostComponentsCard
} from "@/app/(dashboard)/inventory/[id]/cost-components-card";

function renderCost(
  baseAmount: number,
  capitalization = "capitalize",
  supplierTaxDocumentId: string | null = null,
  supplierTaxDocumentNcf: string | null = null
) {
  return renderToStaticMarkup(
    <VehicleCostComponentsCard
      vehicleId="vehicle-1"
      canValidate
      components={[{
        id: "component-1",
        concept: "repair",
        amount: baseAmount,
        currency: "DOP",
        base_amount: baseAmount,
        capitalization,
        validation_status: "pending",
        accounting_status: "pending",
        incurred_at: "2026-12-10",
        document_ref: null,
        supplier_tax_document_id: supplierTaxDocumentId,
        supplier_tax_document_ncf: supplierTaxDocumentNcf
      }]}
    />
  );
}

describe("VehicleCostComponentsCard", () => {
  it("pide y muestra la fecha en que se incurrió el costo", () => {
    const html = renderCost(100);

    expect(html).toContain('name="incurred_at"');
    expect(html).toContain('type="date"');
    expect(html).toContain('dateTime="2026-12-10"');
  });

  it("requires a decision reason for a non-positive cost base", () => {
    const html = renderCost(0);

    expect(html).toContain("Motivo de la decisión *");
    expect(html).toContain('for="cost-decision-reason-component-1"');
    expect(html).toContain('id="cost-decision-reason-component-1"');
    expect(html).toContain('name="reason"');
    expect(html).toContain("required");
  });

  it("does not require a reason for a positive cost with the default decision", () => {
    expect(renderCost(100)).not.toContain('name="reason"');
  });

  it("requires a reason for an excluded component", () => {
    expect(renderCost(100, "exclude")).toContain('name="reason"');
  });

  it("offers unlink only for a linked cost and requires confirmation and reason", () => {
    const linked = renderCost(100, "capitalize", "d9222222-2222-4222-8222-000000000103", "B0100000197");
    expect(linked).toContain("Desligar de factura");
    expect(linked).toContain("B0100000197");
    expect(linked).toContain('name="expected_supplier_tax_document_id" value="d9222222-2222-4222-8222-000000000103"');
    expect(renderCost(100, "capitalize", "d9222222-2222-4222-8222-000000000103"))
      .toContain("Factura 606 vinculada: d9222222-2222-4222-8222-000000000103");
    expect(linked).toContain('name="confirmation"');
    expect(linked).toContain("Confirmo desligar esta factura y devolver el costo a pendiente");
    expect(linked).toContain("Motivo para desligar la factura *");

    expect(renderCost(100)).not.toContain("Desligar de factura");
  });

  it("does not offer unlink to users without finance permission", () => {
    const html = renderToStaticMarkup(
      <VehicleCostComponentsCard
        vehicleId="vehicle-1"
        canValidate={false}
        components={[{
          id: "component-1",
          concept: "repair",
          amount: 100,
          currency: "DOP",
          base_amount: 100,
          capitalization: "capitalize",
          validation_status: "validated",
          accounting_status: "already_posted",
          incurred_at: "2026-12-10",
          document_ref: null,
          supplier_tax_document_id: "d9222222-2222-4222-8222-000000000103",
          supplier_tax_document_ncf: null
        }]}
      />
    );
    expect(html).not.toContain("Desligar de factura");
    expect(html).not.toContain('name="expected_supplier_tax_document_id"');
  });

  it("clears the selected 606 document when switching modes and requires a reason when returning without one", () => {
    const selected = { mode: "already_posted", supplierTaxDocumentId: "document-1" };
    const cash = transitionCostSettlement(selected, "cash");
    const alreadyPosted = transitionCostSettlement(cash, "already_posted");

    expect(cash.supplierTaxDocumentId).toBe("");
    expect(alreadyPosted.supplierTaxDocumentId).toBe("");
    expect(requiresCostDecisionReason({
      capitalization: "capitalize",
      baseAmount: 100,
      mode: alreadyPosted.mode,
      supplierTaxDocumentId: alreadyPosted.supplierTaxDocumentId
    })).toBe(true);
  });
});
