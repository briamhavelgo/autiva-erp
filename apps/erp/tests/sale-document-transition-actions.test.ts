import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminRpc: vi.fn(),
  serverFrom: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn()
}));

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: mocks.serverFrom }),
  decryptPii: vi.fn(),
  encryptPii: vi.fn()
}));
vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ rpc: mocks.adminRpc })
}));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, "dealer-1", "user-1")
}));

import { confirmSaleOrderAction, deliverSaleOrderAction, emitInvoiceAction } from "@/app/(dashboard)/sales/actions";

function form() {
  const data = new FormData();
  data.set("order_id", "order-1");
  return data;
}

describe("sale order document transition validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.adminRpc.mockResolvedValue({
      data: { allowed: false, message: "No hay una política documental activa para esta etapa.", missing_codes: [] },
      error: null
    });
  });

  it.each([
    { name: "confirmar", action: confirmSaleOrderAction, stage: "before_confirm" },
    { name: "facturar", action: emitInvoiceAction, stage: "before_invoice" },
    { name: "entregar", action: deliverSaleOrderAction, stage: "before_delivery" }
  ])("bloquea $name si la política documental no está activa", async ({ action, stage }) => {
    const result = await action({}, form());

    expect(result).toMatchObject({ error: expect.stringMatching(/política documental activa/i) });
    expect(mocks.adminRpc).toHaveBeenCalledWith("validate_sale_order_documents", {
      p_order_id: "order-1",
      p_dealer_id: "dealer-1",
      p_stage: stage
    });
    expect(mocks.serverFrom).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });
});
