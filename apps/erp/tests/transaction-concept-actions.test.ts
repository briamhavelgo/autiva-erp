import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  requireActiveDealer: vi.fn(),
  allowed: true
}));

const accountId = "00000000-0000-4000-8000-000000000001";
const conceptId = "00000000-0000-4000-8000-000000000002";
const proposalId = "00000000-0000-4000-8000-000000000003";
const profileId = "00000000-0000-4000-8000-000000000004";

type Result = { data?: unknown; error?: { code?: string; message: string } | null };
function query(table: string, result: Result) {
  let operation = "select";
  let values: unknown;
  const filters: Record<string, unknown> = {};
  const self: Record<string, unknown> = {
    select: () => self,
    insert: (row: unknown) => { operation = "insert"; values = row; return self; },
    update: (row: unknown) => { operation = "update"; values = row; return self; },
    upsert: (row: unknown) => { operation = "upsert"; values = row; return self; },
    eq: (key: string, value: unknown) => { filters[key] = value; return self; },
    neq: () => self,
    maybeSingle: async () => result,
    single: async () => result,
    then: (resolve: (value: Result) => unknown) => Promise.resolve(result).then(resolve)
  };
  return { builder: self, details: () => ({ table, operation, values, filters }) };
}

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: mocks.from, rpc: mocks.rpc })
}));
vi.mock("@/lib/user-permissions", async () => (await import("./helpers/session-permissions")).sessionPermissionsModule());
vi.mock("@autiva/auth", () => ({
  logAudit: mocks.logAudit,
  requireActiveDealer: mocks.requireActiveDealer
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => mocks.allowed
      ? action(formData, "dealer-1", "actor-1")
      : Promise.resolve({ error: "Acceso denegado. No tienes permisos para este módulo." })
}));

import {
  activateSuggestedConceptsAction,
  createTransactionConceptAction,
  decideTransactionConceptAccountAction,
  designateConceptApproverAction,
  proposeTransactionConceptAccountAction,
  revokeConceptApproverAction,
  updateTransactionConceptAction
} from "@/app/(dashboard)/accounting/concepts/actions";
import { SUGGESTED_TRANSACTION_CONCEPTS } from "@/app/(dashboard)/accounting/concepts/suggested-concepts";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

describe("transaction concept catalog actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowed = true;
    mocks.requireActiveDealer.mockResolvedValue({
      user: { id: "actor-1" },
      profile: { id: "actor-1", role: "viewer", dealer_id: "dealer-1" }
    });
    mocks.rpc.mockResolvedValue({ data: proposalId, error: null });
    mocks.from.mockImplementation((table: string) =>
      query(table, { data: { id: conceptId, name: "Combustible" }, error: null }).builder
    );
  });

  it("creates a trimmed concept without account_id even if accountId is posted in FormData", async () => {
    let inserted: Record<string, unknown> | undefined;
    mocks.from.mockImplementation((table: string) => {
      const q = query(table, { data: { id: conceptId, name: "Combustible" }, error: null });
      const insert = q.builder.insert as (row: Record<string, unknown>) => unknown;
      q.builder.insert = (row: Record<string, unknown>) => {
        inserted = row;
        return insert(row);
      };
      return q.builder;
    });
    const result = await createTransactionConceptAction({}, form({
      name: " Combustible ", scope: "gasto", direction: "salida", accountId
    }));
    expect(inserted).toEqual({
      dealer_id: "dealer-1", name: "Combustible", scope: "gasto", direction: "salida", is_active: true
    });
    expect(inserted).not.toHaveProperty("account_id");
    expect(mocks.from).not.toHaveBeenCalledWith("accounting_accounts");
    expect(result).toMatchObject({ success: expect.any(String), concept: { id: conceptId, name: "Combustible" } });
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      action: "create", entity: "transaction_concept", entityId: conceptId, dealerId: "dealer-1"
    }));
  });

  it("translates a duplicate concept name into a field error", async () => {
    mocks.from.mockImplementation((table: string) => query(table, {
      data: null, error: table === "transaction_concepts" ? { code: "23505", message: "duplicate key" } : null
    }).builder);
    const result = await createTransactionConceptAction({}, form({
      name: "Combustible", scope: "gasto", direction: "salida"
    }));
    expect(result).toMatchObject({ error: expect.any(String), field: "name" });
  });

  it("updates and deactivates a concept without writing account_id", async () => {
    let updated: Record<string, unknown> | undefined;
    mocks.from.mockImplementation((table: string) => {
      const q = query(table, { data: { id: conceptId }, error: null });
      const update = q.builder.update as (row: Record<string, unknown>) => unknown;
      q.builder.update = (row: Record<string, unknown>) => {
        updated = row;
        return update(row);
      };
      return q.builder;
    });
    const result = await updateTransactionConceptAction({}, form({
      concept_id: conceptId, name: "Combustible", scope: "gasto", direction: "salida", is_active: "false", accountId
    }));
    expect(updated).toEqual({ name: "Combustible", scope: "gasto", direction: "salida", is_active: false });
    expect(updated).not.toHaveProperty("account_id");
    expect(result).toHaveProperty("success");
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      action: "update", entity: "transaction_concept", entityId: conceptId
    }));
  });
});

describe("concept account approval & suggested concepts actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowed = true;
    mocks.requireActiveDealer.mockResolvedValue({
      user: { id: "actor-1" },
      profile: { id: "actor-1", role: "viewer", dealer_id: "dealer-1" }
    });
    mocks.rpc.mockResolvedValue({ data: proposalId, error: null });
  });

  it("activates only missing suggested concepts without accounts", async () => {
    let insertedRows: Array<Record<string, unknown>> = [];
    mocks.from.mockImplementation(() => {
      const q = query("transaction_concepts", { data: [{ name: "Comisión bancaria" }], error: null });
      q.builder.insert = (rows: Array<Record<string, unknown>>) => {
        insertedRows = rows;
        return {
          select: () => Promise.resolve({ data: rows.map((_, i) => ({ id: `id-${i}` })), error: null })
        };
      };
      return q.builder;
    });

    const result = await activateSuggestedConceptsAction({}, new FormData());

    expect(result.success).toContain(String(SUGGESTED_TRANSACTION_CONCEPTS.length - 1));
    expect(insertedRows).toHaveLength(SUGGESTED_TRANSACTION_CONCEPTS.length - 1);
    expect(insertedRows.some((row) => row.name === "Comisión bancaria")).toBe(false);
    expect(insertedRows.every((row) => !("account_id" in row) && row.is_active === true)).toBe(true);
  });

  it("proposes an account via RPC and maps duplicate pending proposal errors", async () => {
    const ok = await proposeTransactionConceptAccountAction({}, form({ concept_id: conceptId, account_id: accountId }));
    expect(mocks.rpc).toHaveBeenCalledWith("propose_transaction_concept_account", {
      p_concept_id: conceptId,
      p_account_id: accountId
    });
    expect(ok).toEqual({ success: "Propuesta enviada al contador designado" });

    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "23505", message: "duplicate" } });
    const dup = await proposeTransactionConceptAccountAction({}, form({ concept_id: conceptId, account_id: accountId }));
    expect(dup).toEqual({ error: "Ya existe una propuesta pendiente para este concepto" });

    mocks.allowed = false;
    const denied = await proposeTransactionConceptAccountAction({}, form({ concept_id: conceptId, account_id: accountId }));
    expect(denied).toEqual({ error: "Acceso denegado. No tienes permisos para este módulo." });
  });

  it("allows designated finance viewer to decide via RPC and rejects sales without finance read", async () => {
    const approved = await decideTransactionConceptAccountAction({}, form({
      proposal_id: proposalId,
      decision: "approved",
      reason: "Revisado"
    }));
    expect(mocks.rpc).toHaveBeenCalledWith("decide_transaction_concept_account", {
      p_proposal_id: proposalId,
      p_decision: "approved",
      p_reason: "Revisado"
    });
    expect(approved).toEqual({ success: "Propuesta aprobada" });

    mocks.requireActiveDealer.mockResolvedValueOnce({
      user: { id: "sales-1" },
      profile: { id: "sales-1", role: "sales", dealer_id: "dealer-1" }
    });
    const denied = await decideTransactionConceptAccountAction({}, form({
      proposal_id: proposalId,
      decision: "approved"
    }));
    expect(denied).toEqual({ error: "Acceso denegado. No tienes permisos para este módulo." });
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("designates and revokes concept approvers", async () => {
    let upserted: Record<string, unknown> | undefined;
    let updated: Record<string, unknown> | undefined;
    mocks.from.mockImplementation((table: string) => {
      const q = query(table, { data: { id: "approver-1" }, error: null });
      q.builder.upsert = (row: Record<string, unknown>) => {
        upserted = row;
        return q.builder;
      };
      q.builder.update = (row: Record<string, unknown>) => {
        updated = row;
        return q.builder;
      };
      return q.builder;
    });

    const designated = await designateConceptApproverAction({}, form({ profile_id: profileId }));
    expect(upserted).toMatchObject({
      dealer_id: "dealer-1",
      profile_id: profileId,
      designated_by: "actor-1",
      is_active: true
    });
    expect(designated).toEqual({ success: "Contador designado" });

    const revoked = await revokeConceptApproverAction({}, form({ profile_id: profileId }));
    expect(updated).toEqual({ is_active: false });
    expect(revoked).toEqual({ success: "Designación revocada" });
  });
});
