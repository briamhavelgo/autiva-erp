import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminFrom: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn()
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

vi.mock("@autiva/database", () => ({ createSupabaseServerClient: vi.fn() }));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: () => ({ from: mocks.adminFrom }) }));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, "dealer-1", "user-1")
}));

import { matchBankLineAction } from "@/app/(dashboard)/accounting/bank-reconciliation/actions";

describe("bank reconciliation actions", () => {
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
});
