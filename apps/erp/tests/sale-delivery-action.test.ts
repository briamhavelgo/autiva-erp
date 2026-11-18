import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(),
  adminRpc: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn()
}));

type Result = { data?: unknown; error?: { code?: string; message: string; details?: string } | null };
type Query = {
  select: () => Query;
  insert: (row: unknown) => Query;
  update: (row: unknown) => Query;
  eq: () => Query;
  maybeSingle: () => Promise<Result>;
  then: (resolve: (value: Result) => unknown) => Promise<unknown>;
};

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: mocks.serverFrom }),
  decryptPii: vi.fn(),
  encryptPii: vi.fn()
}));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: () => ({ rpc: mocks.adminRpc }) }));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, "dealer-1")
}));

import { saveSaleDeliveryAction } from "@/app/(dashboard)/sales/actions";

const orderId = "11111111-1111-4111-8111-111111111111";

function form() {
  const data = new FormData();
  for (const [key, value] of Object.entries({
    order_id: orderId,
    delivered_at: "2026-11-18T14:30",
    odometer_km: "45210",
    received_by: "Juan Pérez",
    vehicle_condition: "Buen estado",
    accessories: "",
    keys_count: "2",
    documents_delivered: "Matrícula",
    pending_commitments: ""
  })) data.set(key, value);
  return data;
}

describe("saveSaleDeliveryAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.adminRpc.mockResolvedValue({ data: { allowed: true }, error: null });
  });

  it("recarga y actualiza si otra petición creó la entrega antes del insert", async () => {
    let deliveryReads = 0;
    const updatedRows: unknown[] = [];
    mocks.serverFrom.mockImplementation((table: string) => {
      if (table === "sale_deliveries") {
        let operation: "select" | "insert" | "update" = "select";
        const query: Query = {
          select: () => query,
          insert: () => { operation = "insert"; return query; },
          update: (row) => { operation = "update"; updatedRows.push(row); return query; },
          eq: () => query,
          maybeSingle: async () => {
            deliveryReads += 1;
            return deliveryReads === 1
              ? { data: null, error: null }
              : { data: { id: "delivery-created-concurrently", authorized_at: null }, error: null };
          },
          then: (resolve) => Promise.resolve(operation === "insert"
            ? { error: { code: "23505", message: "duplicate key", details: "Key violates sale_deliveries_one_per_order" } }
            : { error: null }).then(resolve)
        };
        return query;
      }
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: orderId }, error: null }) }) }) };
    });

    const result = await saveSaleDeliveryAction({}, form());

    expect(result).toMatchObject({ success: expect.stringMatching(/guardados/i) });
    expect(deliveryReads).toBe(2);
    expect(updatedRows).toHaveLength(1);
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "update" }));
  });
});
