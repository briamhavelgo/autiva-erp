import { beforeEach, describe, expect, it, vi } from "vitest";

const DEALER = "d5d5d5d5-0000-4000-8000-000000000001";
const INVOICE = "d5d5d5d5-0000-4000-8000-00000000f001";
const ORDER = "d5d5d5d5-0000-4000-8000-00000000c001";
const VEHICLE = "d5d5d5d5-0000-4000-8000-0000000000a1";

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(),
  adminFrom: vi.fn(),
  adminRpc: vi.fn(),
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
vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ from: mocks.adminFrom, rpc: mocks.adminRpc })
}));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_permission: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, DEALER, "d5d5d5d5-0000-4000-8000-000000000011")
}));
vi.mock("@/lib/ecf-transmission", () => ({ refreshEcfStatus: vi.fn(), transmitEcfInvoice: vi.fn() }));
vi.mock("@/lib/ecf-adjustment-transmission", () => ({ refreshEcfAdjustmentStatus: vi.fn(), transmitEcfAdjustment: vi.fn() }));
vi.mock("@/lib/ecf-lifecycle", () => ({ buildAdjustmentIdempotencyKey: vi.fn(), validateEcfAdjustment: vi.fn() }));
vi.mock("@/lib/ecf-annulment", () => ({ submitAnecfForUnsentInvoice: vi.fn() }));

import { cancelInvoiceAction } from "@/app/invoices/[id]/actions";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.adminRpc.mockResolvedValue({ data: null, error: null });
  mocks.serverFrom.mockImplementation((table: string) => {
    if (table === "invoices") return query({ data: { id: INVOICE, ncf: "B0100000001", status: "issued", order_id: ORDER }, error: null });
    if (table === "sale_orders") return query({ data: { vehicle_id: VEHICLE }, error: null });
    return query({ data: null, error: null });
  });
});

describe("cancelInvoiceAction: refresco del vehículo liberado", () => {
  it("anular la factura refresca el detalle del vehículo y la lista de inventario", async () => {
    const formData = new FormData();
    formData.set("invoice_id", INVOICE);
    formData.set("cancellation_type", "1");
    formData.set("notes", "Error de digitación");

    const result = await cancelInvoiceAction({}, formData);

    expect(result).toMatchObject({ success: expect.stringContaining("anulado") });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/inventory/${VEHICLE}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/inventory");
  });
});
