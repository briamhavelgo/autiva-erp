import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@autiva/ui/components";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  withPermission: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn()
}));

vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ rpc: mocks.rpc })
}));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (permission: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) => {
    mocks.withPermission(permission, action);
    return (_previous: unknown, formData: FormData) => action(formData, "dealer-authorized", "actor-authorized");
  }
}));
vi.mock("@/lib/use-toast-action", () => ({
  useToastAction: () => ({ submit: () => undefined, pending: false })
}));

import * as costActions from "@/app/(dashboard)/inventory/[id]/cost-actions";
import {
  canSubmitSupplierDocumentLink,
  getEffectiveValidationMode,
  EligibleSupplierDocumentsSelect,
  VehicleCostComponentsCard
} from "@/app/(dashboard)/inventory/[id]/cost-components-card";

const eligibleDocument = {
  dealer_id: "d9222222-2222-4222-8222-000000000001",
  component_id: "d9222222-2222-4222-8222-000000000101",
  document_id: "606-document-id",
  purchase_order_id: "d9222222-2222-4222-8222-000000000201",
  supplier_id: "d9222222-2222-4222-8222-000000000301",
  vehicle_id: "d9222222-2222-4222-8222-000000000401",
  ncf: "B0100000001",
  supplier_name: "Proveedor Uno",
  purchase_order_no: "OC-104",
  vehicle_vin: "VIN-123",
  currency: "DOP" as const,
  historical_base: 1200,
  allocated_amount: 300,
  available_amount: 900
};

beforeEach(() => mocks.rpc.mockReset());

describe("selector de facturas 606 para costos de vehículo", () => {
  it("carga opciones mediante RPC para el dealer autorizado y componente solicitado", async () => {
    mocks.rpc.mockResolvedValue({ data: [eligibleDocument], error: null });
    expect(costActions.listEligibleVehicleCostSupplierDocumentsAction).toBeTypeOf("function");
    expect(mocks.withPermission).toHaveBeenCalledWith("finance.profitability", expect.any(Function));
    const form = new FormData();
    form.set("component_id", "d9222222-2222-4222-8222-000000000101");
    const action = costActions.listEligibleVehicleCostSupplierDocumentsAction as unknown as (
      previous: unknown,
      formData: FormData
    ) => Promise<unknown>;

    const result = await action({}, form);

    expect(result).toEqual({ options: [eligibleDocument] });
    expect(mocks.rpc).toHaveBeenCalledWith("list_eligible_vehicle_cost_supplier_documents", {
      p_dealer_id: "dealer-authorized",
      p_component_id: "d9222222-2222-4222-8222-000000000101"
    });
  });

  it("rechaza component_id que no sea UUID sin consultar la RPC", async () => {
    expect(costActions.listEligibleVehicleCostSupplierDocumentsAction).toBeTypeOf("function");
    const form = new FormData();
    form.set("component_id", "not-a-uuid");
    const action = costActions.listEligibleVehicleCostSupplierDocumentsAction as unknown as (
      previous: unknown,
      formData: FormData
    ) => Promise<unknown>;

    expect(await action({}, form)).toMatchObject({ error: expect.any(String) });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("devuelve lista vacía y errores RPC como resultados diferenciados", async () => {
    expect(costActions.listEligibleVehicleCostSupplierDocumentsAction).toBeTypeOf("function");
    const form = new FormData();
    form.set("component_id", "d9222222-2222-4222-8222-000000000101");
    const action = costActions.listEligibleVehicleCostSupplierDocumentsAction as unknown as (
      previous: unknown,
      formData: FormData
    ) => Promise<unknown>;

    mocks.rpc.mockResolvedValueOnce({ data: [], error: null });
    expect(await action({}, form)).toEqual({ options: [] });

    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "RPC falló" } });
    expect(await action({}, form)).toEqual({ error: "RPC falló" });
  });

  it("valida con el id elegido, conserva el permiso de escritura y no acepta UUID manual", async () => {
    expect(costActions.validateVehicleCostComponentAction).toBeTypeOf("function");
    const form = new FormData();
    form.set("vehicle_id", "d9222222-2222-4222-8222-000000000101");
    form.set("component_id", "d9222222-2222-4222-8222-000000000102");
    form.set("settlement_mode", "link_supplier_document");
    form.set("supplier_tax_document_id", eligibleDocument.document_id);
    mocks.rpc.mockResolvedValue({ data: { component_id: "component-1" }, error: null });

    const action = costActions.validateVehicleCostComponentAction as unknown as (
      previous: unknown,
      formData: FormData
    ) => Promise<unknown>;
    expect(await action({}, form)).toEqual({ success: "Vínculo guardado con evidencia posteada" });

    expect(mocks.withPermission).toHaveBeenCalledWith("finance.profitability", expect.any(Function));
    expect(mocks.rpc).toHaveBeenCalledWith("decide_vehicle_cost_component", expect.objectContaining({
      p_dealer_id: "dealer-authorized",
      p_actor_id: "actor-authorized",
      p_supplier_tax_document_id: eligibleDocument.document_id
    }));
    expect(mocks.rpc.mock.calls.at(-1)?.[1]).not.toHaveProperty("p_historical_base");
    expect(mocks.rpc.mock.calls.at(-1)?.[1]).not.toHaveProperty("p_available_amount");
  });

  it("exige factura para el modo explícito de vinculación y conserva el modo sin factura separado", async () => {
    const action = costActions.validateVehicleCostComponentAction as unknown as (
      previous: unknown,
      formData: FormData
    ) => Promise<unknown>;
    const linkForm = new FormData();
    linkForm.set("vehicle_id", "d9222222-2222-4222-8222-000000000101");
    linkForm.set("component_id", "d9222222-2222-4222-8222-000000000102");
    linkForm.set("settlement_mode", "link_supplier_document");

    mocks.rpc.mockResolvedValue({ data: { component_id: "component-1" }, error: null });
    expect(await action({}, linkForm)).toMatchObject({ error: expect.any(String) });
    expect(mocks.rpc).not.toHaveBeenCalled();

    const ambiguousForm = new FormData();
    ambiguousForm.set("vehicle_id", "d9222222-2222-4222-8222-000000000101");
    ambiguousForm.set("component_id", "d9222222-2222-4222-8222-000000000102");
    ambiguousForm.set("settlement_mode", "already_posted");
    ambiguousForm.set("supplier_tax_document_id", eligibleDocument.document_id);
    expect(await action({}, ambiguousForm)).toMatchObject({ error: expect.any(String) });
    expect(mocks.rpc).not.toHaveBeenCalled();

    const alreadyPostedForm = new FormData();
    alreadyPostedForm.set("vehicle_id", "d9222222-2222-4222-8222-000000000101");
    alreadyPostedForm.set("component_id", "d9222222-2222-4222-8222-000000000102");
    alreadyPostedForm.set("settlement_mode", "already_posted");
    alreadyPostedForm.set("reason", "Ya contabilizado fuera del sistema");
    mocks.rpc.mockResolvedValue({ data: { component_id: "component-1" }, error: null });
    expect(await action({}, alreadyPostedForm)).toEqual({ success: "Costo validado y contabilizado" });
    expect(mocks.rpc).toHaveBeenCalledWith("decide_vehicle_cost_component", expect.objectContaining({
      p_already_posted: true,
      p_supplier_tax_document_id: null,
      p_reason: "Ya contabilizado fuera del sistema"
    }));

    mocks.rpc.mockReset();
    const excludeForm = new FormData();
    excludeForm.set("vehicle_id", "d9222222-2222-4222-8222-000000000101");
    excludeForm.set("component_id", "d9222222-2222-4222-8222-000000000102");
    excludeForm.set("settlement_mode", "exclude_without_supplier_document");
    excludeForm.set("reason", "Exclusión aprobada");
    mocks.rpc.mockResolvedValue({ data: { component_id: "component-1" }, error: null });
    expect(await action({}, excludeForm)).toEqual({ success: "Exclusión validada" });
    expect(mocks.rpc).toHaveBeenCalledWith("decide_vehicle_cost_component", expect.objectContaining({
      p_already_posted: false,
      p_supplier_tax_document_id: null,
      p_reason: "Exclusión aprobada"
    }));
  });

  it("no habilita envío de vínculo mientras falten carga, resultado o selección elegible", () => {
    expect(canSubmitSupplierDocumentLink({
      loading: true, error: null, options: [eligibleDocument], selectedDocumentId: eligibleDocument.document_id
    })).toBe(false);
    expect(canSubmitSupplierDocumentLink({
      loading: false, error: "falló", options: [eligibleDocument], selectedDocumentId: eligibleDocument.document_id
    })).toBe(false);
    expect(canSubmitSupplierDocumentLink({
      loading: false, error: null, options: [], selectedDocumentId: ""
    })).toBe(false);
    expect(canSubmitSupplierDocumentLink({
      loading: false, error: null, options: [eligibleDocument], selectedDocumentId: ""
    })).toBe(false);
    expect(canSubmitSupplierDocumentLink({
      loading: false, error: null, options: [eligibleDocument], selectedDocumentId: eligibleDocument.document_id
    })).toBe(true);
  });

  it("deriva el modo de vínculo al pasar a remediación aunque el modo previo fuera AP", () => {
    expect(getEffectiveValidationMode(false, "accounts_payable", false)).toBe("accounts_payable");
    expect(getEffectiveValidationMode(true, "accounts_payable", false)).toBe("link_supplier_document");
    expect(getEffectiveValidationMode(false, "exclude_without_supplier_document", true)).toBe("exclude_without_supplier_document");
    expect(getEffectiveValidationMode(false, "link_supplier_document", true)).toBe("link_supplier_document");
  });

  it("presenta la metadata de opciones elegibles y somete solo el UUID seleccionado", () => {
    const html = renderToStaticMarkup(createElement(EligibleSupplierDocumentsSelect, {
      options: [eligibleDocument],
      selectedDocumentId: eligibleDocument.document_id,
      onChange: () => undefined
    }));

    expect(html).toContain("B0100000001");
    expect(html).toContain("Proveedor Uno");
    expect(html).toContain("OC-104");
    expect(html).toContain("VIN-123");
    expect(html).toContain("1,200");
    expect(html).toContain("900");
    expect(html).toContain('name="supplier_tax_document_id"');
    expect(html).toContain('value="606-document-id"');
    expect(html).not.toContain('type="text"');
  });

  it("mantiene la factura ya vinculada en solo lectura y envía su id guardado", () => {
    const html = renderToStaticMarkup(createElement(EligibleSupplierDocumentsSelect, {
      options: [eligibleDocument],
      selectedDocumentId: eligibleDocument.document_id,
      onChange: () => undefined,
      readOnly: true
    }));

    expect(html).toContain("disabled");
    expect(html).not.toContain('<select name="supplier_tax_document_id"');
    expect(html).toContain('<input type="hidden" name="supplier_tax_document_id" value="606-document-id"/>');
  });

  it("distingue el resultado vacío de un error al mostrar el selector", () => {
    const empty = renderToStaticMarkup(createElement(EligibleSupplierDocumentsSelect, {
      options: [],
      selectedDocumentId: "",
      onChange: () => undefined
    }));
    const failed = renderToStaticMarkup(createElement(EligibleSupplierDocumentsSelect, {
      options: [],
      selectedDocumentId: "",
      onChange: () => undefined,
      error: "RPC falló"
    }));

    expect(empty).toContain("No hay facturas 606 elegibles para este costo.");
    expect(failed).toContain('role="alert"');
    expect(failed).toContain("RPC falló");
    expect(failed).not.toContain("No hay facturas 606 elegibles para este costo.");
  });

  it("remedia validated/failed solo por vínculo y permite selector en clasificación exclude", () => {
    const renderCost = (overrides: Partial<{
      validation_status: string;
      accounting_status: string;
      capitalization: string;
    }> = {}) => renderToStaticMarkup(createElement(TooltipProvider, null, createElement(VehicleCostComponentsCard, {
      vehicleId: "d9222222-2222-4222-8222-000000000101",
      canValidate: true,
      components: [{
        id: "d9222222-2222-4222-8222-000000000102",
        concept: "freight",
        amount: 300,
        currency: "DOP",
        base_amount: 300,
        capitalization: "capitalize",
        validation_status: "pending",
        accounting_status: "pending",
        incurred_at: "2026-12-10",
        document_ref: null,
        supplier_tax_document_id: null,
        supplier_tax_document_ncf: null,
        ...overrides
      }]
    })));

    for (const state of [
      { validation_status: "validated" },
      { accounting_status: "failed" }
    ]) {
      const html = renderCost(state);
      expect(html).toContain('name="settlement_mode" value="link_supplier_document"');
      expect(html).not.toContain('value="accounts_payable"');
      expect(html).not.toContain('value="already_posted"');
    }

    const excluded = renderCost({ capitalization: "exclude" });
    expect(excluded).toContain("Excluir");
    expect(excluded).toContain('value="link_supplier_document"');
    expect(excluded).toContain('value="exclude_without_supplier_document"');
    expect(excluded).toContain("Validar exclusión sin factura 606");
    expect(excluded).toContain("Vincular factura 606 posteada");
    expect(excluded).not.toContain('value="accounts_payable"');
  });
});
