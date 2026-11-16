import { beforeEach, describe, expect, it, vi } from "vitest";

const dealerId = "f9444444-4444-4444-8444-444444444441";
const actorId = "f9444444-4444-4444-8444-444444444442";
const versionId = "f9444444-4444-4444-8444-444444444443";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  serverFrom: vi.fn(),
  adminFrom: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  sourceVehicles: [] as Array<{ source: string; status: string }>,
  version: null as unknown
}));

type QueryResult = { data?: unknown; error?: { message: string } | null };
type Query = {
  select: (columns?: string) => Query;
  eq: (column: string, value: string) => Query;
  maybeSingle: () => Promise<QueryResult>;
  then: (onfulfilled: (value: QueryResult) => unknown) => Promise<unknown>;
};

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: mocks.serverFrom })
}));
vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    from: mocks.adminFrom,
    rpc: mocks.rpc,
    storage: { from: () => ({ upload: mocks.upload, remove: mocks.remove }) }
  })
}));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, dealerId, actorId)
}));

import { activateSaleFeePolicyAction, createSaleFeePolicyDraftAction } from "@/app/(dashboard)/settings/actions";

function mockQuery(source: "server" | "admin", table: string): Query {
  const result = source === "server"
    ? { data: mocks.sourceVehicles, error: null }
    : table === "dealer_sale_fee_policy_versions"
      ? { data: mocks.version, error: null }
      : { data: null, error: null };
  const query: Query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => result,
    then: (onfulfilled) => Promise.resolve(result).then(onfulfilled)
  };
  return query;
}

const observedSources = [
  { source: "import", status: "available" },
  { source: "dealer_purchase", status: "in_stock" },
  { source: "trade_in", status: "reserved" },
  { source: "consignment", status: "consigned" }
];

function draftForm(classes: Record<string, string> = {
  import: "imported",
  dealer_purchase: "dealer_purchase",
  trade_in: "local",
  consignment: "excluded"
}) {
  const formData = new FormData();
  formData.set("dealer_id", "f9444444-4444-4444-8444-999999999999");
  formData.set("proposed_valid_from", "2027-01-01");
  formData.set("proposed_valid_until", "2027-12-31");
  for (const { source } of observedSources) {
    formData.append("origin_source", source);
    formData.append("origin_classification", classes[source] ?? "");
  }
  return formData;
}

function approvalForm(overrides: Record<string, string | File> = {}) {
  const formData = new FormData();
  formData.set("version_id", versionId);
  formData.set("approver_name", "Profesional declarado");
  formData.set("approver_function", "Contadora");
  formData.set("approval_date", "2026-11-12");
  formData.set("evidence_reference", "ACTA-2026-11");
  formData.set("evidence_file", new File([
    new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]).buffer
  ], "approval.pdf", { type: "application/pdf" }));
  for (const [key, value] of Object.entries(overrides)) formData.set(key, value);
  return formData;
}

describe("sale fee policy settings actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.sourceVehicles = observedSources;
    mocks.version = {
      id: versionId,
      dealer_id: dealerId,
      version: 2,
      status: "draft",
      rules: {
        schema_version: 2,
        proposal_reference: ["F-01", "F-02"],
        review_status: "pending_professional_review",
        concept_origin_mapping: "complete",
        effective: false,
        origin_rules: {
          import: "imported",
          dealer_purchase: "dealer_purchase",
          trade_in: "local",
          consignment: "excluded"
        },
        rules: {
          imported: { proposal: "informational" },
          local: { proposal: "no_automatic_charge" },
          dealer_purchase: { proposal: "included", requirements: ["supporting_evidence", "agreed_price"] },
          additional: { proposal: "additional", requirements: ["reason", "finance_approval"], currently_blocked: true }
        }
      }
    };
    mocks.serverFrom.mockImplementation((table: string) => mockQuery("server", table));
    mocks.adminFrom.mockImplementation((table: string) => mockQuery("admin", table));
    mocks.rpc.mockResolvedValue({
      data: { id: versionId, version: 2, status: "active", activated_at: "2026-11-13T12:00:00Z" },
      error: null
    });
    mocks.upload.mockResolvedValue({ error: null });
    mocks.remove.mockResolvedValue({ error: null });
    mocks.logAudit.mockResolvedValue(undefined);
  });

  it("creates a v2 draft from this dealer's observed sources and submitted classifications", async () => {
    mocks.rpc.mockResolvedValue({ data: { id: versionId, version: 2 }, error: null });

    const result = await createSaleFeePolicyDraftAction({}, draftForm());

    expect(result).toEqual({ success: "Borrador guardado; no afecta las ventas." });
    expect(mocks.serverFrom).toHaveBeenCalledWith("vehicles");
    expect(mocks.rpc).toHaveBeenCalledWith("create_dealer_sale_fee_policy_draft", expect.objectContaining({
      p_dealer_id: dealerId,
      p_actor_id: actorId,
      p_policy_rules: expect.objectContaining({
        schema_version: 2,
        origin_rules: {
          import: "imported",
          dealer_purchase: "dealer_purchase",
          trade_in: "local",
          consignment: "excluded"
        },
        rules: expect.objectContaining({
          additional: expect.objectContaining({ currently_blocked: true })
        })
      }),
      p_proposed_valid_from: "2027-01-01",
      p_proposed_valid_until: "2027-12-31"
    }));
    expect(mocks.rpc.mock.calls[0]?.[1].p_dealer_id).not.toBe("f9444444-4444-4444-8444-999999999999");
  });

  it("rejects a classification outside the approved origin classes", async () => {
    const result = await createSaleFeePolicyDraftAction({}, draftForm({ import: "additional" }));

    expect(result).toMatchObject({ error: expect.stringMatching(/clasificaci[oó]n/i) });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("requires all declared approval fields before uploading evidence", async () => {
    const result = await activateSaleFeePolicyAction({}, approvalForm({ approver_name: " " }));

    expect(result).toMatchObject({ error: expect.any(String) });
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects an invalid or future approval date before upload", async () => {
    const invalid = await activateSaleFeePolicyAction({}, approvalForm({ approval_date: "2026-02-30" }));
    const future = await activateSaleFeePolicyAction({}, approvalForm({ approval_date: "2099-01-01" }));

    expect(invalid).toMatchObject({ error: expect.any(String) });
    expect(future).toMatchObject({ error: expect.any(String) });
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("rejects a file whose PDF extension is not backed by a PDF header", async () => {
    const result = await activateSaleFeePolicyAction({}, approvalForm({
      evidence_file: new File(["not a PDF"], "approval.pdf", { type: "application/pdf" })
    }));

    expect(result).toMatchObject({ error: expect.stringMatching(/PDF/i) });
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("does not upload evidence or call activation for a v1 draft", async () => {
    mocks.version = {
      ...(mocks.version as object),
      rules: { schema_version: 1 }
    };

    const result = await activateSaleFeePolicyAction({}, approvalForm());

    expect(result).toMatchObject({ error: expect.stringMatching(/v2/i) });
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("activates through the RPC using server actor/dealer and records only declared evidence", async () => {
    const result = await activateSaleFeePolicyAction({}, approvalForm({
      dealer_id: "f9444444-4444-4444-8444-999999999999",
      actor_id: "f9444444-4444-4444-8444-999999999998"
    }));

    expect(result).toEqual({ success: "La versión 2 quedó activa." });
    expect(mocks.upload).toHaveBeenCalledWith(
      expect.stringMatching(new RegExp(`^${dealerId}/sale-fee-policy/${versionId}/[\\da-f-]+\\.pdf$`)),
      expect.any(File),
      { contentType: "application/pdf", upsert: false }
    );
    expect(mocks.rpc).toHaveBeenCalledWith("activate_dealer_sale_fee_policy", expect.objectContaining({
      p_dealer_id: dealerId,
      p_actor_id: actorId,
      p_version_id: versionId,
      p_approver_name: "Profesional declarado",
      p_approver_function: "Contadora",
      p_approval_date: "2026-11-12",
      p_evidence_reference: "ACTA-2026-11",
      p_evidence_file_path: expect.stringMatching(new RegExp(`^${dealerId}/sale-fee-policy/${versionId}/`))
    }));
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      action: "status_change",
      entity: "dealer_sale_fee_policy",
      dealerId,
      actorId,
      meta: expect.objectContaining({ status: "active", evidence: "declared" })
    }));
  });

  it("cleans the uploaded PDF when the activation RPC fails and does not report success", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "activation failed" } });

    const result = await activateSaleFeePolicyAction({}, approvalForm());

    expect(result).toMatchObject({ error: expect.stringMatching(/activation failed/i) });
    expect(mocks.remove).toHaveBeenCalledWith([expect.stringContaining(`${dealerId}/sale-fee-policy/${versionId}/`)]);
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("reports failed cleanup without claiming the policy activated", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "activation failed" } });
    mocks.remove.mockResolvedValue({ error: { message: "cleanup failed" } });

    const result = await activateSaleFeePolicyAction({}, approvalForm());

    expect(result).toMatchObject({ error: expect.stringMatching(/no se pudo limpiar/i) });
    expect(result).not.toHaveProperty("success");
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });
});
