import { beforeEach, describe, expect, it, vi } from "vitest";

const DEALER = "d1d1d1d1-0000-4000-8000-000000000001";
const VEHICLE = "d1d1d1d1-0000-4000-8000-0000000000a1";
const ORDER = "d1d1d1d1-0000-4000-8000-00000000c001";

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(),
  adminFrom: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  syncRepairOrderCost: vi.fn()
}));

function query(result: unknown) {
  const q: Record<string, unknown> = {};
  const resolveValue = () => (typeof result === "function" ? (result as () => unknown)() : result);
  for (const method of ["select", "eq", "neq", "in", "is", "update", "insert", "order", "limit"]) {
    q[method] = () => q;
  }
  q.maybeSingle = async () => resolveValue();
  q.single = async () => resolveValue();
  q.then = (resolve: (value: unknown) => void, reject?: (reason: unknown) => void) =>
    Promise.resolve(resolveValue()).then(resolve, reject);
  return q;
}

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: mocks.serverFrom })
}));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: () => ({ from: mocks.adminFrom }) }));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/vehicle-costs-sync", () => ({ syncRepairOrderCost: mocks.syncRepairOrderCost }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_permission: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, DEALER, "d1d1d1d1-0000-4000-8000-000000000011")
}));

import { addRepairItemAction, setRepairStatusAction } from "@/app/(dashboard)/workshop/actions";

function form(values: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(values)) formData.set(key, value);
  return formData;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.syncRepairOrderCost.mockResolvedValue({ success: true });
  mocks.adminFrom.mockImplementation(() => query({ data: null, error: null }));
});

describe("taller: cualquier cambio al vehículo refresca su detalle y la lista", () => {
  it("agregar una partida a la orden refresca el detalle del vehículo y el inventario", async () => {
    // La partida se inserta y luego se lee para recalcular los totales de la orden.
    mocks.serverFrom.mockImplementation((table: string) => {
      if (table === "repair_orders") return query({ data: { vehicle_id: VEHICLE }, error: null });
      if (table === "repair_order_items") {
        let operation = "select";
        const q: Record<string, unknown> = {};
        for (const method of ["eq", "update", "order", "limit"]) q[method] = () => q;
        q.insert = () => { operation = "insert"; return q; };
        q.select = () => { operation = "select"; return q; };
        q.then = (resolve: (value: unknown) => void, reject?: (reason: unknown) => void) =>
          Promise.resolve(operation === "insert"
            ? { error: null }
            : { data: [{ item_type: "part", amount: 150 }], error: null }
          ).then(resolve, reject);
        return q;
      }
      return query({ data: null, error: null });
    });

    const result = await addRepairItemAction({}, form({
      order_id: ORDER, description: "Pastillas delanteras", item_type: "part", cost: "150", qty: "1", currency: "DOP"
    }));

    expect(result).toEqual({ success: "Partida agregada" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/inventory/${VEHICLE}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/inventory");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/workshop");
  });

  it("cambiar el estado de la orden refresca el detalle del vehículo y el inventario", async () => {
    mocks.serverFrom.mockImplementation((table: string) => {
      if (table === "repair_orders") return query({ data: { vehicle_id: VEHICLE, vehicle_status_before: "available" }, error: null });
      return query({ data: null, error: null });
    });

    const result = await setRepairStatusAction({}, form({ order_id: ORDER, status: "in_progress" }));

    expect(result).toEqual({ success: "Estado actualizado" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/inventory/${VEHICLE}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/inventory");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/workshop");
  });
});
