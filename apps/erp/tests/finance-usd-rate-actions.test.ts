import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(), adminFrom: vi.fn(), adminRpc: vi.fn(), logAudit: vi.fn(), revalidatePath: vi.fn()
}));

type Result = { data?: unknown; error?: { message: string } | null };
function query(result: (op: string, values?: unknown, filters?: Record<string, unknown>) => Result) {
  let op = "select";
  let values: unknown;
  const filters: Record<string, unknown> = {};
  const self: Record<string, unknown> = {
    select: () => self,
    insert: (v: unknown) => { op = "insert"; values = v; return self; },
    update: (v: unknown) => { op = "update"; values = v; return self; },
    eq: (k: string, v: unknown) => { filters[k] = v; return self; },
    is: () => self,
    maybeSingle: async () => result(op, values, filters),
    single: async () => result(op, values, filters),
    then: (resolve: (value: Result) => unknown) => Promise.resolve(result(op, values, filters)).then(resolve)
  };
  return self;
}

vi.mock("@autiva/database", () => ({ createSupabaseServerClient: async () => ({ from: mocks.serverFrom }) }));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: () => ({ from: mocks.adminFrom, rpc: mocks.adminRpc }) }));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, "dealer-1", "user-1")
}));

import { createTransactionAction, postTransactionAction } from "@/app/(dashboard)/finance/actions";

function form(values: Record<string, string>) {
  const result = new FormData();
  for (const [key, value] of Object.entries(values)) result.set(key, value);
  return result;
}

describe("movimientos en USD: tasa DOP por USD", () => {
  let inserted: Record<string, unknown> | undefined;
  let updated: { values: unknown; filters: Record<string, unknown> } | undefined;
  let transaction: Record<string, unknown>;

  beforeEach(() => {
    vi.clearAllMocks();
    inserted = undefined;
    updated = undefined;
    transaction = { id: "tx-1", origin_type: "manual", record_status: "active", currency: "USD", exchange_rate: null };
    mocks.serverFrom.mockImplementation((table: string) => query((op, values) => {
      if (table === "transactions" && op === "insert") {
        inserted = values as Record<string, unknown>;
        return { data: { id: "tx-1" }, error: null };
      }
      if (table === "bank_accounts") return { data: { currency: "USD", is_active: true }, error: null };
      return { data: null, error: null };
    }));
    mocks.adminFrom.mockImplementation((table: string) => query((op, values, filters) => {
      if (table === "transactions" && op === "update") {
        updated = { values, filters: filters ?? {} };
        return { data: null, error: null };
      }
      return table === "transactions" ? { data: transaction, error: null } : { data: null, error: null };
    }));
    mocks.adminRpc.mockResolvedValue({ data: "entry-1", error: null });
  });

  const base = { source: "bank:bank-usd", type: "expense", amount: "100", date: "2026-12-08" };

  it("pide la tasa antes de guardar un movimiento en dólares", async () => {
    const result = await createTransactionAction({}, form(base));
    expect(result).toEqual({ error: "Indica la tasa DOP por USD: el asiento de un movimiento en dólares se convierte a pesos con ella." });
    expect(inserted).toBeUndefined();
  });

  it("rechaza una tasa que no es mayor que cero", async () => {
    for (const bad of ["0", "-5", "abc"]) {
      expect(await createTransactionAction({}, form({ ...base, exchange_rate: bad }))).toEqual({ error: "La tasa de cambio debe ser mayor que cero" });
    }
    expect(inserted).toBeUndefined();
  });

  it("preserva la tasa del borrador USD sin asiento", async () => {
    const result = await createTransactionAction({}, form({ ...base, exchange_rate: "60.5" }));
    expect(result).toEqual({ success: "Movimiento registrado", transactionId: "tx-1" });
    expect(inserted).toMatchObject({ currency: "USD", exchange_rate: 60.5 });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("el diálogo USD envía la tasa al RPC que contabiliza atómicamente", async () => {
    const result = await createTransactionAction({}, form({ ...base, exchange_rate: "60.5", counterparty_account_id: "acc-1" }));
    expect(result).toEqual({ success: "Movimiento registrado", transactionId: "tx-1" });
    expect(inserted).toMatchObject({ currency: "USD", exchange_rate: 60.5 });
    expect(mocks.adminRpc).toHaveBeenCalledWith("post_manual_transaction", {
      p_transaction_id: "tx-1",
      p_counterparty_account_id: "acc-1",
      p_exchange_rate: 60.5
    });
  });

  it("preserva la tasa USD del movimiento guardado si falla el auto-asiento", async () => {
    mocks.adminRpc.mockResolvedValueOnce({ data: null, error: { message: "fallo contable" } });
    const result = await createTransactionAction({}, form({ ...base, exchange_rate: "60.5", counterparty_account_id: "acc-1" }));
    // develop traduce el error de Postgres a un mensaje para el usuario (accountingFailureMessage).
    expect(result).toMatchObject({ posted: false, postingReason: expect.stringContaining("No se pudo contabilizar el evento") });
    expect(inserted).toMatchObject({ currency: "USD", exchange_rate: 60.5 });
  });

  it("no pide tasa en un movimiento en pesos", async () => {
    mocks.serverFrom.mockImplementation((table: string) => query((op, values) => {
      if (table === "transactions" && op === "insert") { inserted = values as Record<string, unknown>; return { data: { id: "tx-1" }, error: null }; }
      if (table === "bank_accounts") return { data: { currency: "DOP", is_active: true }, error: null };
      return { data: null, error: null };
    }));
    expect(await createTransactionAction({}, form(base))).toEqual({ success: "Movimiento registrado", transactionId: "tx-1" });
    expect(inserted).toMatchObject({ currency: "DOP", exchange_rate: null });
  });

  it("contabilizar un movimiento en USD sin tasa pide la tasa y no llama al RPC", async () => {
    const result = await postTransactionAction({}, form({ transaction_id: "tx-1", counterparty_account_id: "acc-1" }));
    expect(result).toEqual({ error: "Indica la tasa DOP por USD para contabilizar este movimiento en dólares." });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("contabilizar delega la tasa al RPC atómico y no la persiste por separado", async () => {
    const result = await postTransactionAction({}, form({ transaction_id: "tx-1", counterparty_account_id: "acc-1", exchange_rate: "61.25" }));
    expect(result).toEqual({ success: "Movimiento contabilizado" });
    expect(updated).toBeUndefined();
    expect(mocks.adminRpc).toHaveBeenCalledWith("post_manual_transaction", {
      p_transaction_id: "tx-1",
      p_counterparty_account_id: "acc-1",
      p_exchange_rate: 61.25
    });
  });

  it("si el movimiento ya tiene tasa, contabiliza sin pedirla ni reescribirla", async () => {
    transaction = { ...transaction, exchange_rate: "60.5" };
    const result = await postTransactionAction({}, form({ transaction_id: "tx-1", counterparty_account_id: "acc-1" }));
    expect(result).toEqual({ success: "Movimiento contabilizado" });
    expect(updated).toBeUndefined();
    expect(mocks.adminRpc).toHaveBeenCalledWith("post_manual_transaction", {
      p_transaction_id: "tx-1",
      p_counterparty_account_id: "acc-1",
      p_exchange_rate: 60.5
    });
  });
});
