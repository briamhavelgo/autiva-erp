import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(),
  adminFrom: vi.fn(),
  adminRpc: vi.fn(),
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

function tableMock(resultFor: (operation: "select" | "insert" | "update") => QueryResult): Query {
  let operation: "select" | "insert" | "update" = "select";
  const query: Query = {
    select: () => query,
    insert: () => { operation = "insert"; return query; },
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
  validateVehicleCostComponentAction
} from "@/app/(dashboard)/inventory/[id]/cost-actions";

const vehicleId = "d9222222-2222-4222-8222-000000000101";

function form(overrides: Record<string, string> = {}) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(overrides)) formData.set(key, value);
  return formData;
}

describe("vehicle cost component actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.serverFrom.mockImplementation(() => tableMock(() => ({ data: { id: vehicleId }, error: null })));
    mocks.adminFrom.mockImplementation(() => tableMock((operation) =>
      operation === "select" ? { data: { id: "component-1" }, error: null } : { data: { id: "component-1" }, error: null }
    ));
    mocks.adminRpc.mockResolvedValue({ data: { component_id: "component-1", accounting_status: "posted" }, error: null });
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

  it("valida un costo pendiente", async () => {
    const result = await validateVehicleCostComponentAction({}, form({
      vehicle_id: vehicleId, component_id: "component-1"
    }));
    expect(result).toEqual({ success: "Costo validado y contabilizado" });
    expect(mocks.adminRpc).toHaveBeenCalledWith("validate_vehicle_cost_component", expect.objectContaining({
      p_component_id: "component-1", p_vehicle_id: vehicleId, p_payment_channel: "accounts_payable", p_already_posted: false
    }));
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({ entity: "vehicle_cost_component" }));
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
