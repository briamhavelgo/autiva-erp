import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  logAudit: vi.fn(),
  sourceVehicles: [] as Array<{ source: string; status: string }>
}));

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({
    from: () => ({
      select: () => ({
        eq: async () => ({ data: mocks.sourceVehicles, error: null })
      })
    })
  })
}));
vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ rpc: mocks.rpc })
}));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) =>
      action(formData, "f8444444-4444-4444-8444-444444444441", "f8444444-4444-4444-8444-444444444442")
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { createSaleFeePolicyDraftAction } from "@/app/(dashboard)/settings/actions";

describe("tenant sale fee policy drafts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.sourceVehicles = [{ source: "purchase", status: "available" }];
    mocks.rpc.mockResolvedValue({
      data: { id: "f8444444-4444-4444-8444-444444444443", version: 1 },
      error: null
    });
  });

  it("stores the Product proposal as a dealer-scoped draft and audits the generated version", async () => {
    const formData = new FormData();
    formData.set("dealer_id", "f8444444-4444-4444-8444-999999999999");
    formData.set("proposed_valid_from", "2027-01-01");
    formData.set("proposed_valid_until", "2027-12-31");
    formData.append("origin_source", "purchase");
    formData.append("origin_classification", "imported");

    const result = await createSaleFeePolicyDraftAction({}, formData);

    expect(result).toEqual({ success: "Borrador guardado; no afecta las ventas." });
    expect(mocks.rpc).toHaveBeenCalledWith("create_dealer_sale_fee_policy_draft", expect.objectContaining({
      p_dealer_id: "f8444444-4444-4444-8444-444444444441",
      p_actor_id: "f8444444-4444-4444-8444-444444444442",
      p_policy_rules: expect.objectContaining({
        schema_version: 2,
        origin_rules: { purchase: "imported" },
        effective: false,
        rules: expect.objectContaining({
          additional: expect.objectContaining({ currently_blocked: true })
        })
      }),
      p_proposed_valid_from: "2027-01-01",
      p_proposed_valid_until: "2027-12-31"
    }));
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      action: "create",
      entity: "dealer_sale_fee_policy",
      entityId: "f8444444-4444-4444-8444-444444444443",
      dealerId: "f8444444-4444-4444-8444-444444444441",
      actorId: "f8444444-4444-4444-8444-444444444442",
      meta: { version: 1, status: "draft" }
    }));
  });

  it("rejects malformed or reversed proposed dates before writing", async () => {
    const invalidDate = new FormData();
    invalidDate.set("proposed_valid_from", "2027-02-30");
    expect(await createSaleFeePolicyDraftAction({}, invalidDate)).toMatchObject({ error: expect.any(String) });

    const reversedDates = new FormData();
    reversedDates.set("proposed_valid_from", "2027-12-31");
    reversedDates.set("proposed_valid_until", "2027-01-01");
    expect(await createSaleFeePolicyDraftAction({}, reversedDates)).toMatchObject({ error: expect.any(String) });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("does not audit or report success when persistence fails", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "database unavailable" } });

    const result = await createSaleFeePolicyDraftAction({}, new FormData());

    expect(result).toMatchObject({ error: expect.any(String) });
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });
});
