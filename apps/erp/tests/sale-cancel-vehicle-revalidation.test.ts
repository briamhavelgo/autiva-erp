import { beforeEach, describe, expect, it, vi } from "vitest";

const DEALER = "d4d4d4d4-0000-4000-8000-000000000001";
const ORDER = "d4d4d4d4-0000-4000-8000-00000000c001";
const ORDER_VEHICLE = "d4d4d4d4-0000-4000-8000-0000000000a1";
const TRADE_IN_VEHICLE = "d4d4d4d4-0000-4000-8000-0000000000a2";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  serverFrom: vi.fn(),
  adminFrom: vi.fn(),
  revalidatePath: vi.fn(),
  logAudit: vi.fn()
}));

type QueryResult = { data?: unknown; count?: number; error?: null };
type Query = PromiseLike<QueryResult> & {
  select: (...args: unknown[]) => Query;
  eq: (...args: unknown[]) => Query;
  maybeSingle: () => Promise<QueryResult>;
};

function makeQuery(result: QueryResult): Query {
  const query: Query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => result,
    then: (onFulfilled, onRejected) => Promise.resolve(result).then(onFulfilled, onRejected)
  };
  return query;
}

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: mocks.serverFrom, rpc: mocks.rpc }),
  decryptPii: vi.fn(),
  encryptPii: vi.fn()
}));
vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ from: mocks.adminFrom, rpc: mocks.rpc })
}));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, DEALER, "d4d4d4d4-0000-4000-8000-000000000011")
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/ecf-transmission", () => ({ transmitEcfInvoice: vi.fn() }));
vi.mock("@/lib/document-verification", () => ({ verifyCustomerDocuments: vi.fn() }));
vi.mock("@/lib/fiscal-document", () => ({ missingIssuerFields: vi.fn() }));
vi.mock("@/lib/document-validation", () => ({ validateDocument: vi.fn() }));
vi.mock("@/lib/fiscal-accounting-validation", () => ({ validateFiscalInvoice: vi.fn() }));
vi.mock("@/lib/ecf-lifecycle", () => ({ evaluateTraditionalNcfEmission: vi.fn() }));
vi.mock("@/lib/logger", () => ({ logEvent: vi.fn() }));

import { cancelSaleOrderAction } from "@/app/(dashboard)/sales/actions";

function form() {
  const formData = new FormData();
  formData.set("order_id", ORDER);
  formData.set("reason", "El cliente desistió de la compra");
  return formData;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockResolvedValue({ data: null, error: null });
  mocks.serverFrom.mockImplementation((table: string) => {
    if (table === "sale_orders") return makeQuery({ data: { vehicle_id: ORDER_VEHICLE }, error: null });
    if (table === "sale_trade_ins") return makeQuery({ data: { vehicle_id: TRADE_IN_VEHICLE }, error: null });
    return makeQuery({ data: null, error: null });
  });
});

describe("cancelSaleOrderAction: refresco de los vehículos afectados", () => {
  it("refresca el vehículo vendido, el recibido en permuta y la lista de inventario", async () => {
    const result = await cancelSaleOrderAction({}, form());

    expect(result).toEqual({ success: "Orden cancelada" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/inventory/${ORDER_VEHICLE}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/inventory/${TRADE_IN_VEHICLE}`);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/inventory");
  });
});
