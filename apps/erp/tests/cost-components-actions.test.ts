import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(),
  adminFrom: vi.fn(),
  adminRpc: vi.fn(),
  adminInsert: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn()
}));

type QueryResult = { data?: unknown; error?: { message: string } | null };
type Query = {
  select: () => Query;
  insert: (row?: unknown) => Query;
  update: (row?: unknown) => Query;
  eq: () => Query;
  maybeSingle: () => Promise<QueryResult>;
  single: () => Promise<QueryResult>;
};

function tableMock(
  resultFor: (operation: "select" | "insert" | "update") => QueryResult,
  onInsert?: (row: unknown) => void
): Query {
  let operation: "select" | "insert" | "update" = "select";
  const query: Query = {
    select: () => query,
    insert: (row?: unknown) => { operation = "insert"; onInsert?.(row); return query; },
    update: () => { operation = "update"; return query; },
    eq: () => query,
    maybeSingle: async () => resultFor(operation),
    single: async () => resultFor(operation)
  };
  return query;
}

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: mocks.serverFrom })
}));
vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ from: mocks.adminFrom, rpc: mocks.adminRpc })
}));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, "d9222222-2222-4222-8222-000000000001", "d9222222-2222-4222-8222-000000000011")
}));

import {
  addProfitabilityAdjustmentAction,
  addVehicleCostComponentAction,
  resolveVehicleCostSupplierDocumentLinkAction,
  validateVehicleCostComponentAction
} from "@/app/(dashboard)/inventory/[id]/cost-actions";

const vehicleId = "d9222222-2222-4222-8222-000000000101";
const componentId = "d9222222-2222-4222-8222-000000000102";
const supplierDocumentId = "d9222222-2222-4222-8222-000000000103";

function form(overrides: Record<string, string> = {}) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(overrides)) formData.set(key, value);
  return formData;
}

describe("vehicle cost component actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.serverFrom.mockImplementation((table: string) => tableMock(() => (
      table === "vehicle_cost_types"
        ? { data: { code: "freight", is_active: true }, error: null }
        : { data: { id: vehicleId }, error: null }
    )));
    mocks.adminFrom.mockImplementation(() => tableMock((operation) =>
      operation === "select" ? { data: { id: "component-1" }, error: null } : { data: { id: "component-1" }, error: null }
    , mocks.adminInsert));
    mocks.adminRpc.mockResolvedValue({ data: { component_id: "component-1", accounting_status: "posted" }, error: null });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("rechaza una fecha de costo inválida sin insertar", async () => {
    const result = await addVehicleCostComponentAction({}, form({
      vehicle_id: vehicleId, concept: "freight", amount: "100", currency: "DOP",
      capitalization: "capitalize", incurred_at: "2026-02-31"
    }));
    expect(result).toEqual({ error: "Fecha del costo inválida" });
    expect(mocks.serverFrom).not.toHaveBeenCalled();
    expect(mocks.adminInsert).not.toHaveBeenCalled();
  });

  it("registra la fecha en que se incurrió el costo", async () => {
    const result = await addVehicleCostComponentAction({}, form({
      vehicle_id: vehicleId, concept: "freight", amount: "100", currency: "DOP",
      capitalization: "capitalize", incurred_at: "2026-12-10"
    }));
    expect(result).toEqual({ success: "Costo registrado; queda pendiente de validar" });
    expect(mocks.adminInsert).toHaveBeenCalledWith(expect.objectContaining({ incurred_at: "2026-12-10" }));
  });

  it("usa la fecha de hoy cuando no se indica la fecha del costo", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-17T15:00:00.000Z"));
    const result = await addVehicleCostComponentAction({}, form({
      vehicle_id: vehicleId, concept: "freight", amount: "100", currency: "DOP",
      capitalization: "capitalize"
    }));
    expect(result).toEqual({ success: "Costo registrado; queda pendiente de validar" });
    expect(mocks.adminInsert).toHaveBeenCalledWith(expect.objectContaining({ incurred_at: "2026-12-17" }));
  });

  it("exige tasa cuando el costo está en USD", async () => {
    const result = await addVehicleCostComponentAction({}, form({
      vehicle_id: vehicleId, concept: "purchase", amount: "100", currency: "USD",
      capitalization: "capitalize"
    }));
    expect(result).toEqual({ error: "Tasa de cambio requerida" });
    expect(mocks.adminFrom).not.toHaveBeenCalled();
  });

  it("registra el costo pendiente con importe base convertido", async () => {
    const result = await addVehicleCostComponentAction({}, form({
      vehicle_id: vehicleId, concept: "freight", amount: "100", currency: "USD",
      exchange_rate: "60.5", capitalization: "capitalize", document_ref: "BL-1"
    }));
    expect(result).toEqual({ success: "Costo registrado; queda pendiente de validar" });
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      entity: "vehicle_cost_component",
      meta: expect.objectContaining({ base_amount: 6050, validation_status: "pending" })
    }));
  });

  it("rechaza un concepto inactivo del catálogo sin insertar el costo", async () => {
    mocks.serverFrom.mockImplementation((table: string) => tableMock(() => (
      table === "vehicle_cost_types"
        ? { data: { code: "freight", is_active: false }, error: null }
        : { data: { id: vehicleId }, error: null }
    )));
    const result = await addVehicleCostComponentAction({}, form({
      vehicle_id: vehicleId, concept: "freight", amount: "100", currency: "DOP",
      capitalization: "capitalize"
    }));
    expect(result).toEqual({ error: "Concepto de costo inválido o inactivo" });
    expect(mocks.adminFrom).not.toHaveBeenCalled();
  });

  it("valida un costo pendiente", async () => {
    const result = await validateVehicleCostComponentAction({}, form({
      vehicle_id: vehicleId, component_id: "component-1"
    }));
    expect(result).toEqual({ success: "Costo validado y contabilizado" });
    expect(mocks.adminRpc).toHaveBeenCalledWith("decide_vehicle_cost_component", expect.objectContaining({
      p_component_id: "component-1", p_vehicle_id: vehicleId, p_payment_channel: "accounts_payable",
      p_already_posted: false, p_reason: null
    }));
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("requiere motivo no vacío para excluir antes de llamar la RPC", async () => {
    const result = await validateVehicleCostComponentAction({}, form({
      vehicle_id: vehicleId, component_id: "component-1",
      settlement_mode: "exclude_without_supplier_document", reason: "  "
    }));

    expect(result).toEqual({ error: "El motivo de la decisión es obligatorio." });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("pasa el motivo a la decisión atómica para already_posted sin factura", async () => {
    const result = await validateVehicleCostComponentAction({}, form({
      vehicle_id: vehicleId, component_id: "component-1", settlement_mode: "already_posted",
      reason: "Pagado fuera del sistema"
    }));
    expect(result).toEqual({ success: "Costo validado y contabilizado" });
    expect(mocks.adminRpc).toHaveBeenCalledWith("decide_vehicle_cost_component", expect.objectContaining({
      p_already_posted: true, p_supplier_tax_document_id: null, p_reason: "Pagado fuera del sistema"
    }));
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("requiere motivo no vacío antes de resolver un vínculo", async () => {
    const result = await resolveVehicleCostSupplierDocumentLinkAction({}, form({
      vehicle_id: vehicleId, component_id: componentId,
      expected_supplier_tax_document_id: supplierDocumentId, reason: " \t "
    }));

    expect(result).toEqual({ error: "El motivo de la resolución es obligatorio." });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("rechaza IDs inválidos sin llamar la RPC", async () => {
    const result = await resolveVehicleCostSupplierDocumentLinkAction({}, form({
      vehicle_id: "not-a-uuid", component_id: componentId, reason: "Documento incorrecto"
    }));

    expect(result).toEqual({ error: "IDs del costo inválidos." });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("rejects unlink without the UUID of the document the user saw", async () => {
    const result = await resolveVehicleCostSupplierDocumentLinkAction({}, form({
      vehicle_id: vehicleId, component_id: componentId, reason: "Wrong document",
      confirmation: "confirm"
    }));

    expect(result).toEqual({ error: "El vínculo activo no está disponible. Recarga el costo antes de resolverlo." });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("rejects an invalid expected document UUID without calling the RPC", async () => {
    const result = await resolveVehicleCostSupplierDocumentLinkAction({}, form({
      vehicle_id: vehicleId, component_id: componentId, expected_supplier_tax_document_id: "document-1",
      reason: "Wrong document", confirmation: "confirm"
    }));

    expect(result).toEqual({ error: "El UUID esperado de la factura es inv?lido." });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("requires the exact unlink confirmation value", async () => {
    const result = await resolveVehicleCostSupplierDocumentLinkAction({}, form({
      vehicle_id: vehicleId, component_id: componentId,
      expected_supplier_tax_document_id: supplierDocumentId,
      reason: "Wrong document", confirmation: "Confirm"
    }));

    expect(result).toEqual({ error: "Confirma que quieres desligar el vínculo." });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("exige confirmación explícita antes de llamar la RPC", async () => {
    const result = await resolveVehicleCostSupplierDocumentLinkAction({}, form({
      vehicle_id: vehicleId, component_id: componentId,
      expected_supplier_tax_document_id: supplierDocumentId, reason: "Documento incorrecto"
    }));

    expect(result).toEqual({ error: "Confirma que quieres desligar el vínculo." });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("resuelve el vínculo con dealer y actor de sesión y motivo obligatorio", async () => {
    const result = await resolveVehicleCostSupplierDocumentLinkAction({}, form({
      vehicle_id: vehicleId, component_id: componentId,
      expected_supplier_tax_document_id: supplierDocumentId,
      reason: "  Documento asociado por error  ", confirmation: "confirm"
    }));

    expect(result).toHaveProperty("success");
    expect(mocks.adminRpc).toHaveBeenCalledWith("resolve_vehicle_cost_supplier_document_link", {
      p_dealer_id: "d9222222-2222-4222-8222-000000000001",
      p_actor_id: "d9222222-2222-4222-8222-000000000011",
      p_component_id: componentId,
      p_vehicle_id: vehicleId,
      p_expected_supplier_tax_document_id: supplierDocumentId,
      p_reason: "Documento asociado por error"
    });
  });

  it("preserves stale-link RPC errors and tells the user to reload", async () => {
    mocks.adminRpc.mockResolvedValue({
      data: null,
      error: { code: "23514", message: "Stale linked document" }
    });

    const result = await resolveVehicleCostSupplierDocumentLinkAction({}, form({
      vehicle_id: vehicleId, component_id: componentId,
      expected_supplier_tax_document_id: supplierDocumentId,
      reason: "Wrong document", confirmation: "confirm"
    }));

    expect(result).toEqual({ error: "Stale linked document Recarga la página antes de volver a resolver el vínculo." });
  });

  it("avisa cuando el costo a validar no existe o ya está validado", async () => {
    const missingIds = await validateVehicleCostComponentAction({}, form({ vehicle_id: vehicleId }));
    expect(missingIds).toEqual({ error: "Costo no encontrado" });

    mocks.adminRpc.mockResolvedValue({ data: null, error: { message: "El costo ya fue validado." } });
    const alreadyValidated = await validateVehicleCostComponentAction({}, form({
      vehicle_id: vehicleId, component_id: "component-1"
    }));
    expect(alreadyValidated).toEqual({ error: "El costo ya fue validado." });
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("exige motivo para el ajuste de margen", async () => {
    const result = await addProfitabilityAdjustmentAction({}, form({
      profitability_id: "profitability-1", amount: "10000"
    }));
    expect(result).toEqual({ error: "Motivo del ajuste requerido" });
    expect(mocks.adminFrom).not.toHaveBeenCalled();
  });
});
