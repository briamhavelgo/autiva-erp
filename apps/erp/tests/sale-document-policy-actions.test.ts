import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(),
  adminFrom: vi.fn(),
  adminRpc: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  profile: { role: "manager", dealer_id: "dealer-1", is_active: true },
  policy: { id: "11111111-1111-4111-8111-111111111111", modality: "bank_cash", version: 1, status: "verified" }
}));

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
    (_previous: unknown, formData: FormData) => action(formData, "dealer-1", "user-1")
}));

import { activateSaleDocumentPolicyAction, createSaleDocumentPolicyDraftAction } from "@/app/(dashboard)/settings/actions";

function profileQuery() {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    maybeSingle: vi.fn(async () => ({ data: mocks.profile, error: null }))
  };
  return query;
}

function policyQuery() {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    order: vi.fn(() => query),
    limit: vi.fn(() => query),
    maybeSingle: vi.fn(async () => ({ data: mocks.policy, error: null }))
  };
  return query;
}

function form(entries: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

describe("sale document policy management actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.profile = { role: "manager", dealer_id: "dealer-1", is_active: true };
    mocks.policy = { id: "11111111-1111-4111-8111-111111111111", modality: "bank_cash", version: 1, status: "verified" };
    mocks.serverFrom.mockImplementation(() => profileQuery());
    mocks.adminFrom.mockImplementation((table: string) => {
      if (table === "sale_document_policies") return policyQuery();
      throw new Error(`Unexpected table ${table}`);
    });
    mocks.adminRpc.mockResolvedValue({ data: "11111111-1111-4111-8111-111111111111", error: null });
  });

  it("denies a non-manager role before reading or mutating policies", async () => {
    mocks.profile = { role: "sales", dealer_id: "dealer-1", is_active: true };
    const result = await activateSaleDocumentPolicyAction({}, form({
      policy_id: mocks.policy.id,
      approver_function: "Gerencia",
      evidence_reference: "acta-1"
    }));

    expect(result).toMatchObject({ error: expect.stringMatching(/gerencia/i) });
    expect(mocks.adminFrom).not.toHaveBeenCalled();
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("requires the policy to belong to the current dealer before activation", async () => {
    mocks.policy = null as never;
    const result = await activateSaleDocumentPolicyAction({}, form({
      policy_id: "11111111-1111-4111-8111-111111111111",
      approver_function: "Gerencia",
      evidence_reference: "acta-1"
    }));

    expect(result).toMatchObject({ error: expect.stringMatching(/dealer|concesionario|borrador|verificada/i) });
    expect(mocks.adminFrom.mock.results[0]?.value.eq).toHaveBeenCalledWith("dealer_id", "dealer-1");
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("uses the authenticated manager and activates a verified same-dealer policy", async () => {
    const result = await activateSaleDocumentPolicyAction({}, form({
      policy_id: mocks.policy.id,
      approver_function: "Gerencia de ventas",
      evidence_reference: "acta-1"
    }));

    expect(result).toMatchObject({ success: expect.stringMatching(/activa/i) });
    expect(mocks.adminRpc).toHaveBeenCalledWith("activate_sale_document_policy", {
      p_policy_id: mocks.policy.id,
      p_actor_profile_id: "user-1"
    });
  });

  it("approves a draft and activates it through the existing RPCs", async () => {
    mocks.policy = { ...mocks.policy, status: "draft" };
    const result = await activateSaleDocumentPolicyAction({}, form({
      policy_id: mocks.policy.id,
      approver_function: "Gerencia de ventas",
      evidence_reference: "acta-1"
    }));

    expect(result).toMatchObject({ success: expect.stringMatching(/activa/i) });
    expect(mocks.adminRpc.mock.calls.map(([name]) => name)).toEqual([
      "approve_sale_document_policy",
      "activate_sale_document_policy"
    ]);
    expect(mocks.adminRpc).toHaveBeenNthCalledWith(1, "approve_sale_document_policy", {
      p_policy_id: mocks.policy.id,
      p_approver_profile_id: "user-1",
      p_approver_function: "Gerencia de ventas",
      p_evidence_reference: "acta-1"
    });
  });

  it("rejects requirement codes outside the approved modality list", async () => {
    const result = await createSaleDocumentPolicyDraftAction({}, form({
      modality: "bank_cash",
      requirement: "before_confirm:inventado"
    }));

    expect(result).toMatchObject({ error: expect.any(String) });
    expect(mocks.adminFrom).not.toHaveBeenCalled();
  });

  it("creates a dealer-scoped draft only from approved modality requirements", async () => {
    const insertedPolicy = {
      select: vi.fn(() => insertedPolicy),
      single: vi.fn(async () => ({ data: { id: mocks.policy.id }, error: null }))
    };
    const latestQuery: Record<string, any> = {
      select: vi.fn(() => latestQuery),
      eq: vi.fn(() => latestQuery),
      order: vi.fn(() => latestQuery),
      limit: vi.fn(() => latestQuery),
      maybeSingle: vi.fn(async () => ({ data: { version: 2 }, error: null })),
      insert: vi.fn(() => insertedPolicy)
    };
    const requirementsInsert = vi.fn(async () => ({ error: null }));
    mocks.adminFrom.mockImplementation((table: string) => {
      if (table === "sale_document_policies") return latestQuery;
      if (table === "sale_document_policy_requirements") return { insert: requirementsInsert };
      throw new Error(`Unexpected table ${table}`);
    });
    const data = form({ modality: "bank_cash" });
    data.append("requirement", "before_confirm:conozca_cliente");
    data.append("requirement", "before_invoice:conozca_cliente");
    data.append("requirement", "before_delivery:conozca_cliente");

    const result = await createSaleDocumentPolicyDraftAction({}, data);

    expect(result).toMatchObject({ success: expect.stringMatching(/borrador/i) });
    expect(latestQuery.eq).toHaveBeenCalledWith("dealer_id", "dealer-1");
    expect(latestQuery.eq).toHaveBeenCalledWith("modality", "bank_cash");
    expect(latestQuery.insert).toHaveBeenCalledWith({
      dealer_id: "dealer-1",
      modality: "bank_cash",
      version: 3,
      status: "draft"
    });
    expect(requirementsInsert).toHaveBeenCalledWith([
      { dealer_id: "dealer-1", policy_id: mocks.policy.id, stage: "before_confirm", document_code: "conozca_cliente" },
      { dealer_id: "dealer-1", policy_id: mocks.policy.id, stage: "before_invoice", document_code: "conozca_cliente" },
      { dealer_id: "dealer-1", policy_id: mocks.policy.id, stage: "before_delivery", document_code: "conozca_cliente" }
    ]);
  });
});
