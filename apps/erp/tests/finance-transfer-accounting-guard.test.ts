import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminFrom: vi.fn(),
  adminRpc: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn()
}));

vi.mock("@autiva/database", () => ({ createSupabaseServerClient: async () => ({ from: vi.fn() }) }));
vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ from: mocks.adminFrom, rpc: mocks.adminRpc })
}));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, "dealer-1", "user-1")
}));

import { transferFundsAction } from "@/app/(dashboard)/finance/actions";

function form() {
  const result = new FormData();
  result.set("from", "bank:bank-a");
  result.set("to", "bank:bank-b");
  result.set("amount", "3000");
  result.set("date", "2026-12-08");
  return result;
}

describe("transferFundsAction delegates accounting validation to the RPC", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.adminRpc.mockResolvedValue({ data: null, error: null });
  });

  it("calls transfer_funds without a separate configuration read", async () => {
    expect(await transferFundsAction({}, form())).toEqual({ success: "Transferencia registrada" });
    expect(mocks.adminFrom).not.toHaveBeenCalled();
    expect(mocks.adminRpc).toHaveBeenCalledWith("transfer_funds", expect.objectContaining({
      p_dealer_id: "dealer-1",
      p_actor_id: "user-1",
      p_from_bank_id: "bank-a",
      p_to_bank_id: "bank-b",
      p_amount: 3000
    }));
  });

  it("returns the atomic RPC validation error and does not audit a rejected transfer", async () => {
    mocks.adminRpc.mockResolvedValue({
      data: null,
      error: { message: "Transfer endpoints require an accounting account or transfer posting rule" }
    });

    expect(await transferFundsAction({}, form())).toEqual({
      error: "Transfer endpoints require an accounting account or transfer posting rule"
    });
    expect(mocks.adminFrom).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });
});
