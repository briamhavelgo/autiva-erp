import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminFrom: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  rpc: vi.fn(),
  withPermission: vi.fn()
}));

function query(result: unknown, onUpdate: (value: unknown) => void) {
  const self: any = {
    select: () => self,
    update: (value: unknown) => { onUpdate(value); return self; },
    eq: () => self,
    maybeSingle: async () => ({ data: result, error: null })
  };
  return self;
}

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: vi.fn(async () => ({ rpc: mocks.rpc }))
}));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: () => ({ from: mocks.adminFrom }) }));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) => {
    mocks.withPermission(module, action);
    return (_previous: unknown, formData: FormData) => action(formData, "dealer-from-session", "user-from-session");
  }
}));

import { matchBankLineAction, resolveDuplicateBankStatementMatchAction } from "@/app/(dashboard)/accounting/bank-reconciliation/actions";

describe("bank reconciliation actions", () => {
  it("protege la resolución con permiso finance", () => {
    expect(mocks.withPermission).toHaveBeenCalledWith("finance", expect.any(Function));
  });

  it("rechaza conciliar una transacción anulada sin mutar la línea", async () => {
    vi.clearAllMocks();
    const updates: unknown[] = [];
    mocks.adminFrom.mockImplementation((table: string) => query(
      table === "bank_statement_lines"
        ? { id: "line-1", bank_account_id: "bank-1", status: "unmatched" }
        : { id: "tx-1", bank_account_id: "bank-1", record_status: "voided" },
      (value) => updates.push(value)
    ));
    const formData = new FormData();
    formData.set("line_id", "line-1");
    formData.set("transaction_id", "tx-1");

    const result = await matchBankLineAction({}, formData);

    expect(result).toEqual({ error: "No se puede conciliar una transacción anulada" });
    expect(updates).toEqual([]);
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("explica que el movimiento ya está conciliado con otra línea cuando la base lo rechaza", async () => {
    vi.clearAllMocks();
    mocks.adminFrom.mockImplementation((table: string) => {
      const row = table === "bank_statement_lines"
        ? { id: "line-2", bank_account_id: "bank-1", status: "unmatched" }
        : { id: "tx-1", bank_account_id: "bank-1", record_status: "active" };
      const self: any = {
        select: () => self,
        update: () => self,
        eq: () => self,
        maybeSingle: async () => ({ data: row, error: null }),
        then: (resolve: (value: unknown) => void) =>
          resolve({ error: { code: "23505", message: "The transaction is already matched with another statement line" } })
      };
      return self;
    });
    const formData = new FormData();
    formData.set("line_id", "line-2");
    formData.set("transaction_id", "tx-1");

    const result = await matchBankLineAction({}, formData);

    expect(result).toEqual({ error: "Ese movimiento ya está conciliado con otra línea del extracto" });
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("exige permiso finance y llama al RPC solo con el dealer de sesión y un line_id UUID", async () => {
    vi.clearAllMocks();
    mocks.rpc.mockResolvedValue({ data: 2, error: null });
    const formData = new FormData();
    formData.set("line_id", "b3b93742-cc6e-49b3-9b22-6d8cecceaf12");
    formData.set("dealer_id", "forged-dealer");
    formData.set("actor_id", "forged-actor");

    const result = await resolveDuplicateBankStatementMatchAction({}, formData);

    expect(mocks.rpc).toHaveBeenCalledWith("resolve_duplicate_bank_statement_match", {
      p_dealer_id: "dealer-from-session",
      p_line_id: "b3b93742-cc6e-49b3-9b22-6d8cecceaf12"
    });
    expect(result).toEqual({ success: "Duplicado resuelto; 2 líneas liberadas" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/accounting/bank-reconciliation");
    expect(mocks.adminFrom).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("rechaza un line_id que no sea UUID sin invocar el RPC", async () => {
    vi.clearAllMocks();
    const formData = new FormData();
    formData.set("line_id", "line-1");

    const result = await resolveDuplicateBankStatementMatchAction({}, formData);

    expect(result).toEqual({ error: "Identificador de línea inválido" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it.each([
    [{ code: "55P03", message: "could not obtain lock" }, "La línea está siendo procesada. Inténtalo de nuevo."],
    [{ code: "55000", message: "The selected line is not part of a duplicate matched group" }, "El grupo ya no tiene duplicados que resolver."]
  ])("traduce errores conocidos del RPC sin exponer detalles internos", async (error, message) => {
    vi.clearAllMocks();
    mocks.rpc.mockResolvedValue({ data: null, error });
    const formData = new FormData();
    formData.set("line_id", "b3b93742-cc6e-49b3-9b22-6d8cecceaf12");

    const result = await resolveDuplicateBankStatementMatchAction({}, formData);

    expect(result).toEqual({ error: message });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
