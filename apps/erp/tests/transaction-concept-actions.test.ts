import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  allowed: true
}));

const accountId = "00000000-0000-4000-8000-000000000001";
const conceptId = "00000000-0000-4000-8000-000000000002";

type Result = { data?: any; error?: { code?: string; message: string } | null };
function query(table: string, result: Result) {
  let operation = "select";
  let values: unknown;
  const filters: Record<string, unknown> = {};
  const self: any = {
    select: () => self,
    insert: (row: unknown) => { operation = "insert"; values = row; return self; },
    update: (row: unknown) => { operation = "update"; values = row; return self; },
    eq: (key: string, value: unknown) => { filters[key] = value; return self; },
    neq: () => self,
    maybeSingle: async () => result,
    single: async () => result,
    then: (resolve: (value: Result) => unknown) => Promise.resolve(result).then(resolve)
  };
  return { builder: self, details: () => ({ table, operation, values, filters }) };
}

vi.mock("@autiva/database", () => ({ createSupabaseServerClient: async () => ({ from: mocks.from }) }));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => mocks.allowed
      ? action(formData, "dealer-1")
      : Promise.resolve({ error: "Acceso denegado. No tienes permisos para este módulo." })
}));

import { createTransactionConceptAction, updateTransactionConceptAction } from "@/app/(dashboard)/accounting/concepts/actions";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

describe("transaction concept catalog actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowed = true;
    mocks.from.mockImplementation((table: string) => query(table,
      table === "accounting_accounts"
        ? { data: { id: accountId, is_active: true, is_postable: true }, error: null }
        : { data: { id: conceptId, name: "Combustible" }, error: null }
    ).builder);
  });

  it("creates a trimmed concept for this dealer and returns it for optional selection", async () => {
    let inserted: Record<string, unknown> | undefined;
    mocks.from.mockImplementation((table: string) => {
      const q = query(table, { data: { id: conceptId, name: "Combustible" }, error: null });
      const insert = q.builder.insert;
      q.builder.insert = (row: Record<string, unknown>) => {
        inserted = row;
        return insert(row);
      };
      return q.builder;
    });
    const result = await createTransactionConceptAction({}, form({
      name: " Combustible ", scope: "gasto", direction: "salida", accountId
    }));
    expect(inserted).toMatchObject({
      dealer_id: "dealer-1", name: "Combustible", scope: "gasto", direction: "salida",
      account_id: accountId, is_active: true
    });
    expect(result).toMatchObject({ success: expect.any(String), concept: { id: conceptId, name: "Combustible" } });
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      action: "create", entity: "transaction_concept", entityId: conceptId, dealerId: "dealer-1"
    }));
  });

  it("accepts a seed account UUID without version or variant nibbles", async () => {
    const seedAccountId = "d0000000-0000-0000-0001-000000005101";
    let inserted: Record<string, unknown> | undefined;
    mocks.from.mockImplementation((table: string) => {
      const q = query(table, { data: { id: conceptId, name: "Peaje" }, error: null });
      const insert = q.builder.insert;
      q.builder.insert = (row: Record<string, unknown>) => {
        inserted = row;
        return insert(row);
      };
      return q.builder;
    });
    const result = await createTransactionConceptAction({}, form({
      name: "Peaje", scope: "gasto", direction: "salida", accountId: seedAccountId
    }));
    expect(result).toMatchObject({ success: expect.any(String) });
    expect(inserted).toMatchObject({ account_id: seedAccountId });
  });

  it("rejects an account id that is not a UUID", async () => {
    const result = await createTransactionConceptAction({}, form({
      name: "Peaje", scope: "gasto", direction: "salida", accountId: "cuenta-falsa"
    }));
    expect(result).toHaveProperty("error");
    expect(mocks.from).not.toHaveBeenCalledWith("transaction_concepts");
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

  it("rejects an account that is not active and imputable", async () => {
    mocks.from.mockImplementation((table: string) => query(table, {
      data: null,
      error: null
    }).builder);
    const result = await createTransactionConceptAction({}, form({
      name: "Combustible", scope: "gasto", direction: "salida", accountId
    }));
    expect(result).toHaveProperty("error");
    expect(mocks.from).not.toHaveBeenCalledWith("transaction_concepts");
  });

  it("updates and deactivates a concept without deleting it", async () => {
    let updated: Record<string, unknown> | undefined;
    mocks.from.mockImplementation((table: string) => {
      const q = query(table, { data: { id: conceptId }, error: null });
      const update = q.builder.update;
      q.builder.update = (row: Record<string, unknown>) => {
        updated = row;
        return update(row);
      };
      return q.builder;
    });
    const result = await updateTransactionConceptAction({}, form({
        concept_id: conceptId, name: "Combustible", scope: "gasto", direction: "salida", is_active: "false"
    }));
    expect(updated).toMatchObject({ name: "Combustible", is_active: false });
    expect(result).toHaveProperty("success");
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      action: "update", entity: "transaction_concept", entityId: conceptId
    }));
  });
});
