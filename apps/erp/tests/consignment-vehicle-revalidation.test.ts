import { beforeEach, describe, expect, it, vi } from "vitest";

const DEALER = "d3d3d3d3-0000-4000-8000-000000000001";
const VEHICLE = "d3d3d3d3-0000-4000-8000-0000000000a1";
const CONSIGNMENT = "d3d3d3d3-0000-4000-8000-00000000c001";

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn()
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
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: () => ({ from: mocks.serverFrom, rpc: vi.fn() }) }));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_permission: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, DEALER, "d3d3d3d3-0000-4000-8000-000000000011")
}));

import { createConsignmentAction, updateConsignmentStatusAction } from "@/app/(dashboard)/purchases/actions";

function form(values: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(values)) formData.set(key, value);
  return formData;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("consignaciones: refresco del vehículo afectado", () => {
  it("crear una consignación refresca el detalle del vehículo y el inventario", async () => {
    mocks.serverFrom.mockImplementation((table: string) => {
      if (table === "vehicles") return query({ data: { id: VEHICLE }, error: null });
      if (table === "consignments") return query({ data: { id: CONSIGNMENT }, error: null });
      return query({ data: null, error: null });
    });

    const result = await createConsignmentAction({}, form({
      vehicle_id: VEHICLE, owner_name: "Juan Pérez", received_at: "2026-12-01", agreed_currency: "DOP", commission_rate: "10"
    }));

    expect(result).toEqual({ success: "Consignación registrada" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/inventory/${VEHICLE}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/inventory");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/purchases");
  });

  it("cambiar el estado de la consignación refresca el detalle del vehículo y el inventario", async () => {
    mocks.serverFrom.mockImplementation((table: string) => {
      if (table === "consignments") {
        let operation = "select";
        const q: Record<string, unknown> = {};
        for (const method of ["eq", "update"]) q[method] = () => q;
        q.select = () => q;
        q.update = () => { operation = "update"; return q; };
        q.maybeSingle = async () => operation === "update"
          ? { data: { id: CONSIGNMENT }, error: null }
          : { data: { id: CONSIGNMENT, status: "in", vehicle_id: VEHICLE }, error: null };
        return q;
      }
      return query({ data: null, error: null });
    });

    const result = await updateConsignmentStatusAction({}, form({ consignment_id: CONSIGNMENT, status: "returned" }));

    expect(result).toEqual({ success: "Estado de consignación actualizado" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/inventory/${VEHICLE}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/inventory");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/purchases");
  });
});
