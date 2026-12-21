import { beforeEach, describe, expect, it, vi } from "vitest";

const DEALER = "d0d0d0d0-0000-4000-8000-000000000001";
const VEHICLE = "d0d0d0d0-0000-4000-8000-0000000000a1";
const STOCK = "STK-2026-0001";

const mocks = vi.hoisted(() => ({
  calls: [] as Array<{ table: string; method: string; args: unknown[] }>,
  results: {} as Record<string, unknown>,
  rpc: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn(),
  syncVehicleBaseCosts: vi.fn()
}));

/** Cada tabla devuelve el resultado configurado en `mocks.results["tabla.operación"]`. */
function table(name: string) {
  let operation = "select";
  const proxy: Record<string, unknown> = new Proxy({}, {
    get(_target, method: string) {
      if (method === "then") {
        return (resolve: (value: unknown) => void) =>
          resolve(mocks.results[`${name}.${operation}`] ?? { data: null, error: null });
      }
      return (...args: unknown[]) => {
        mocks.calls.push({ table: name, method, args });
        if (method === "insert" || method === "update" || method === "upsert" || method === "delete") operation = method;
        if (method === "maybeSingle" || method === "single") {
          return Promise.resolve(mocks.results[`${name}.${operation}`] ?? { data: null, error: null });
        }
        return proxy;
      };
    }
  });
  return proxy;
}

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: table, rpc: mocks.rpc })
}));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: () => ({ from: table }) }));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit, currentDealerId: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/vehicle-costs-sync", () => ({ syncVehicleBaseCosts: mocks.syncVehicleBaseCosts }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_permission: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, DEALER, "d0d0d0d0-0000-4000-8000-000000000011")
}));

import { createExitAction, createVehicleAction, updateVehicleAction, updateVehicleStatusAction } from "@/app/(dashboard)/inventory/actions";

function form(values: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(values)) formData.set(key, value);
  return formData;
}

function vehicleFields() {
  return {
    vin: "1HGCM82633A004352",
    make: "Toyota",
    model: "Corolla",
    year: "2022",
    source: "purchase",
    status: "available"
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.calls.length = 0;
  mocks.rpc.mockResolvedValue({ data: STOCK, error: null });
  mocks.syncVehicleBaseCosts.mockResolvedValue({ success: true });
  mocks.results = {
    "vehicles.select": { data: { stock_no: STOCK, photos: [] }, error: null },
    "vehicles.insert": { data: { id: VEHICLE }, error: null },
    "sale_orders.select": { data: [], error: null }
  };
});

describe("alta y edición de vehículo: destino al guardar", () => {
  it("al crear un vehículo lleva directo a su detalle", async () => {
    await createVehicleAction({}, form(vehicleFields()));

    expect(mocks.redirect).toHaveBeenCalledWith(`/inventory/${VEHICLE}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/inventory/${VEHICLE}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/inventory");
  });

  it("al editar un vehículo lleva directo a su detalle", async () => {
    await updateVehicleAction({}, form({ ...vehicleFields(), vehicle_id: VEHICLE }));

    expect(mocks.redirect).toHaveBeenCalledWith(`/inventory/${VEHICLE}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/inventory/${VEHICLE}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/inventory");
  });
});

describe("cambios en el vehículo desde inventario: refresco de su detalle y la lista", () => {
  it("cambiar el estado refresca el detalle y la lista de inventario", async () => {
    const result = await updateVehicleStatusAction({}, form({ vehicle_id: VEHICLE, status: "available" }));

    expect(result).toEqual({ success: "Estado actualizado a available" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/inventory/${VEHICLE}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/inventory");
  });

  it("registrar una salida refresca el detalle y la lista de inventario", async () => {
    mocks.results["vehicles.select"] = { data: { id: VEHICLE, status: "available" }, error: null };
    mocks.results["vehicle_exits.select"] = { data: null, error: null };
    mocks.results["vehicle_exits.insert"] = { data: { id: "exit-1", conduce_no: "CD-2026-0001" }, error: null };

    const result = await createExitAction({}, form({ vehicle_id: VEHICLE, reason: "test_drive" }));

    expect(result).toEqual({ success: "Conduce CD-2026-0001 registrado" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/inventory/${VEHICLE}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/inventory");
  });
});
